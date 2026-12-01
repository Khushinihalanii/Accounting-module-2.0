import mongoose from 'mongoose';
import ReceivableInvoice from '../models/ReceivableInvoice.js';
import Customer from '../models/Customer.js';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import Transaction from '../models/Transaction.js';
import AccountingGroup from '../models/AccountingGroup.js';
import { processAndValidateEntries } from './voucherService.js';
import { checkCreditLimit, recordCreditLimitOverride, getOutstandingReport } from './outstandingService.js';
import { checkVoucherBudgetImpact } from './budgetService.js';
import { validateNarration } from '../utils/narrationValidator.js';
import {
  round2,
  resolveSupplyType,
  validateCompanyBranchAndDate,
  resolveVoucherTypeByCategory,
  resolveGstLedgers,
  computeLineItemsAndTaxes,
  getNextInvoiceOrBillNumber,
  sanitizeAttachment,
  runAtomicTransaction,
  enrichDocumentsWithSettlementStatus,
} from './invoiceBillingHelper.js';

/**
 * Resolve Customer ledger + optional Customer master record.
 */
async function resolveCustomerLedgerAndMaster(companyId, customerLedgerId) {
  if (!customerLedgerId || !mongoose.Types.ObjectId.isValid(customerLedgerId)) {
    const err = new Error('Valid Customer / Debtor ledger selection is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const ledger = await Ledger.findOne({ _id: customerLedgerId, company: companyId })
    .populate('group', 'name nature')
    .lean();

  if (!ledger) {
    const err = new Error('Selected Customer / Debtor ledger does not belong to this company.');
    err.code = 'LEDGER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const accType = (ledger.accountType || '').toLowerCase();
  const gName = (ledger.group?.name || '').toLowerCase();
  const isDebtorOrCustomer =
    accType === 'customer' ||
    gName.includes('debtor') ||
    gName.includes('customer') ||
    gName.includes('receivable');

  if (!isDebtorOrCustomer) {
    const err = new Error(`Ledger "${ledger.name}" is not a Customer / Sundry Debtor ledger.`);
    err.code = 'INVALID_PARTY_LEDGER';
    err.statusCode = 400;
    throw err;
  }

  const customerMaster = await Customer.findOne({
    companyId,
    linkedLedgerId: ledger._id,
  }).lean();

  return { ledger, customerMaster };
}

/**
 * Build balanced double-entry accounting rows for a Customer Receivable Invoice.
 * Dr Customer Ledger (totalAmount)
 * Cr Sales / Income Ledger(s) (taxableTotal)
 * Cr Other Charges Ledger (otherCharges)
 * Cr Output CGST / SGST / IGST Ledgers (gst amounts)
 */
async function buildInvoiceVoucherEntries({
  companyId,
  customerLedger,
  salesLedger,
  otherChargesLedger,
  processedItems,
  headerGstConfig,
  taxableTotal,
  cgstTotal,
  sgstTotal,
  igstTotal,
  otherCharges,
  roundOff,
  totalAmount,
  invoiceNumber,
}) {
  const entries = [];

  // 1. Debit Customer / Debtor Ledger for full Receivable Total
  entries.push({
    ledger: customerLedger._id,
    type: 'Dr',
    amount: totalAmount,
    narration: `Receivable against Invoice #${invoiceNumber}`,
  });

  // 2. Credit Sales / Income Ledger(s) grouped by row-level or header salesLedger
  const salesByLedger = new Map();
  for (const item of processedItems) {
    const targetSalesId = (item.salesLedger || salesLedger._id).toString();
    salesByLedger.set(targetSalesId, round2((salesByLedger.get(targetSalesId) || 0) + item.taxableAmount));
  }

  for (const [sLedgerId, amt] of salesByLedger.entries()) {
    if (amt > 0) {
      entries.push({
        ledger: sLedgerId,
        type: 'Cr',
        amount: amt,
        narration: `Sales / Income for Invoice #${invoiceNumber}`,
        hsnCode: processedItems[0]?.hsnSacCode || '',
        gstRate: processedItems[0]?.gstRate || 0,
        taxAmount: round2(cgstTotal + sgstTotal + igstTotal),
      });
    }
  }

  // 3. Other Charges (if > 0)
  if (otherCharges > 0) {
    const ocLedgerId = otherChargesLedger?._id || salesLedger._id;
    entries.push({
      ledger: ocLedgerId,
      type: 'Cr',
      amount: otherCharges,
      narration: `Other charges on Invoice #${invoiceNumber}`,
    });
  }

  // 4. Output GST Ledgers
  if (cgstTotal > 0 || sgstTotal > 0 || igstTotal > 0) {
    const { cgstLedger, sgstLedger, igstLedger } = await resolveGstLedgers(
      companyId,
      'output',
      headerGstConfig
    );

    if (cgstTotal > 0) {
      if (!cgstLedger) throw new Error('Output CGST ledger not found for this company.');
      entries.push({
        ledger: cgstLedger._id,
        type: 'Cr',
        amount: cgstTotal,
        narration: `Output CGST on Invoice #${invoiceNumber}`,
      });
    }
    if (sgstTotal > 0) {
      if (!sgstLedger) throw new Error('Output SGST ledger not found for this company.');
      entries.push({
        ledger: sgstLedger._id,
        type: 'Cr',
        amount: sgstTotal,
        narration: `Output SGST on Invoice #${invoiceNumber}`,
      });
    }
    if (igstTotal > 0) {
      if (!igstLedger) throw new Error('Output IGST ledger not found for this company.');
      entries.push({
        ledger: igstLedger._id,
        type: 'Cr',
        amount: igstTotal,
        narration: `Output IGST on Invoice #${invoiceNumber}`,
      });
    }
  }

  // 5. Round Off (if any non-zero difference)
  if (Math.abs(roundOff) >= 0.01) {
    entries.push({
      ledger: salesLedger._id,
      type: roundOff > 0 ? 'Cr' : 'Dr',
      amount: Math.abs(round2(roundOff)),
      narration: `Round-off adjustment on Invoice #${invoiceNumber}`,
    });
  }

  return entries;
}

/**
 * Get next sequential Receivable Invoice number.
 */
export async function getNextReceivableInvoiceNumber(companyId, branchId = null, targetDate = new Date()) {
  const { company, parsedDate } = await validateCompanyBranchAndDate(companyId, branchId || null, targetDate);
  const salesVoucherType = await resolveVoucherTypeByCategory(companyId, 'Sales');

  return await getNextInvoiceOrBillNumber({
    companyId,
    prefix: 'INV',
    targetDate: parsedDate,
    financialYearFrom: company.financialYearFrom,
    model: ReceivableInvoice,
    numberField: 'invoiceNumber',
    voucherTypeId: salesVoucherType._id,
    branchId: branchId || null,
  });
}

/**
 * Create a new Receivable Invoice (Draft or Posted).
 */
export async function createReceivableInvoice(companyId, data, userId = null) {
  const idempotencyKey = String(data.idempotencyKey || '').trim();
  if (idempotencyKey) {
    const existing = await ReceivableInvoice.findOne({ company: companyId, idempotencyKey })
      .populate('branch', 'name code')
      .populate('customerLedger', 'name code accountType')
      .populate('salesLedger', 'name code')
      .populate('voucher', 'voucherNumber status totalDebit totalCredit')
      .lean();
    if (existing) {
      return existing;
    }
  }

  const targetStatus = data.status === 'draft' ? 'draft' : 'posted';
  const branchId = data.branch || null;
  const { company, branch, parsedDate: invoiceDate } = await validateCompanyBranchAndDate(
    companyId,
    branchId,
    data.invoiceDate
  );

  const dueDate = data.dueDate ? new Date(data.dueDate) : new Date(invoiceDate.getTime());
  if (isNaN(dueDate.getTime())) {
    const err = new Error('Invalid due date provided.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }
  if (dueDate < invoiceDate) {
    const err = new Error('Due date cannot be earlier than the invoice date.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const narrationCheck = validateNarration(data.narration || '');
  if (!narrationCheck.isValid) {
    const err = new Error(narrationCheck.error);
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const { ledger: customerLedger, customerMaster } = await resolveCustomerLedgerAndMaster(
    companyId,
    data.customerLedger
  );

  if (!data.salesLedger || !mongoose.Types.ObjectId.isValid(data.salesLedger)) {
    const err = new Error('Valid Sales / Income ledger selection is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }
  const salesLedger = await Ledger.findOne({ _id: data.salesLedger, company: companyId }).lean();
  if (!salesLedger) {
    const err = new Error('Selected Sales / Income ledger not found in this company.');
    err.code = 'LEDGER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  let otherChargesLedger = null;
  if (data.otherChargesLedger && mongoose.Types.ObjectId.isValid(data.otherChargesLedger)) {
    otherChargesLedger = await Ledger.findOne({ _id: data.otherChargesLedger, company: companyId }).lean();
  }

  const partyGstin = customerMaster?.gstin || customerLedger.taxDetails?.gstin || '';
  const partyState = customerMaster?.state || customerLedger.mailingDetails?.state || '';
  const supplyMeta = resolveSupplyType({
    companyState: company.state,
    companyGstin: company.gstNumber || company.gstin,
    branchState: branch?.state,
    branchGstin: branch?.gstin,
    partyState: data.placeOfSupplyState || partyState,
    partyGstin,
    explicitSupplyType: data.supplyType,
  });

  const calc = await computeLineItemsAndTaxes({
    companyId,
    items: data.items,
    headerGstConfigId: data.gstConfiguration || null,
    isGstExempt: Boolean(data.isGstExempt),
    supplyType: supplyMeta.supplyType,
    otherCharges: data.otherCharges || 0,
    roundOff: data.roundOff || 0,
  });

  if (targetStatus === 'posted' && calc.totalAmount <= 0) {
    const err = new Error('Posted invoice total amount must be greater than zero.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const salesVoucherType = await resolveVoucherTypeByCategory(companyId, 'Sales');

  // Resolve or auto-generate Invoice Number
  let invoiceNumber = String(data.invoiceNumber || '').trim().toUpperCase();
  let numericalNumber = 0;

  if (!invoiceNumber) {
    const seq = await getNextInvoiceOrBillNumber({
      companyId,
      prefix: 'INV',
      targetDate: invoiceDate,
      financialYearFrom: company.financialYearFrom,
      model: ReceivableInvoice,
      numberField: 'invoiceNumber',
      voucherTypeId: salesVoucherType._id,
      branchId,
    });
    invoiceNumber = seq.nextNumber;
    numericalNumber = seq.numericalNumber;
  } else {
    const match = invoiceNumber.match(/(\d+)$/);
    numericalNumber = match ? parseInt(match[1], 10) : 0;

    const dupInv = await ReceivableInvoice.findOne({
      company: companyId,
      invoiceNumber,
      status: { $ne: 'cancelled' },
    })
      .collation({ locale: 'en', strength: 2 })
      .lean();
    if (dupInv) {
      const err = new Error(`Invoice number "${invoiceNumber}" already exists in this company.`);
      err.code = 'DUPLICATE_INVOICE_NUMBER';
      err.statusCode = 409;
      throw err;
    }

    const dupVoucher = await Voucher.findOne({
      company: companyId,
      branch: branchId || null,
      voucherType: salesVoucherType._id,
      voucherNumber: invoiceNumber,
      status: { $ne: 'cancelled' },
    })
      .collation({ locale: 'en', strength: 2 })
      .lean();
    if (dupVoucher) {
      const err = new Error(`Voucher number "${invoiceNumber}" already exists for Sales vouchers.`);
      err.code = 'DUPLICATE_VOUCHER_NUMBER';
      err.statusCode = 409;
      throw err;
    }
  }

  const sanitizedAttachment = sanitizeAttachment(data.attachment);

  // Credit Limit enforcement when posting
  let creditLimitWarnings = [];
  let overrideCheck = null;
  if (targetStatus === 'posted' && customerLedger.creditLimit > 0) {
    const clCheck = await checkCreditLimit(companyId, customerLedger._id, calc.totalAmount, invoiceDate);
    if (clCheck.requiresOverride) {
      if (data.overrideCreditLimit && String(data.overrideReason || '').trim()) {
        overrideCheck = { check: clCheck, reason: String(data.overrideReason).trim() };
      } else {
        const err = new Error(
          `Credit limit exceeded for "${clCheck.ledgerName}". Limit: ₹${clCheck.creditLimit}, Current Outstanding: ₹${clCheck.currentOutstanding}, Projected: ₹${clCheck.projectedOutstanding}, Exceeded by: ₹${clCheck.exceededAmount}.`
        );
        err.code = 'CREDIT_LIMIT_EXCEEDED';
        err.statusCode = 400;
        err.creditLimitDetails = clCheck;
        throw err;
      }
    } else if (clCheck.warning) {
      creditLimitWarnings.push(clCheck);
    }
  }

  // Build and validate accounting entries
  let processedEntries = [];
  let totalDebit = 0;
  let totalCredit = 0;

  if (targetStatus === 'posted') {
    const rawEntries = await buildInvoiceVoucherEntries({
      companyId,
      customerLedger,
      salesLedger,
      otherChargesLedger,
      processedItems: calc.processedItems,
      headerGstConfig: calc.headerGstConfig,
      taxableTotal: calc.taxableTotal,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      otherCharges: calc.otherCharges,
      roundOff: calc.roundOff,
      totalAmount: calc.totalAmount,
      invoiceNumber,
    });

    const validated = await processAndValidateEntries(
      companyId,
      rawEntries,
      false,
      salesVoucherType.allowZeroValuedTransactions,
      salesVoucherType
    );
    processedEntries = validated.processedEntries;
    totalDebit = validated.totalDebit;
    totalCredit = validated.totalCredit;
  }

  // Atomic save of Invoice + Sales Voucher + Transaction
  const savedInvoice = await runAtomicTransaction(async (session) => {
    let savedVoucherId = null;
    let savedVoucherNumber = '';

    if (targetStatus === 'posted') {
      const refNum = String(data.referenceNumber || '').trim() || invoiceNumber;
      const voucherDoc = new Voucher({
        company: companyId,
        branch: branchId || null,
        voucherType: salesVoucherType._id,
        voucherNumber: invoiceNumber,
        numericalNumber,
        date: invoiceDate,
        referenceNumber: refNum,
        referenceDate: invoiceDate,
        dueDate,
        referenceType: data.billingType || 'Bill-to-Bill',
        docValue: calc.totalAmount,
        taxAmount: calc.gstTotal,
        status: 'posted',
        party: customerLedger._id,
        allocationMethod: 'None',
        entries: processedEntries,
        narration: narrationCheck.value || `Sales Invoice #${invoiceNumber} - ${customerLedger.name}`,
        totalDebit,
        totalCredit,
        difference: 0,
        postedAt: new Date(),
        createdBy: userId,
        updatedBy: userId,
      });

      const savedVoucher = await voucherDoc.save(session ? { session } : {});
      savedVoucherId = savedVoucher._id;
      savedVoucherNumber = savedVoucher.voucherNumber;

      await Transaction.create(
        [
          {
            company: companyId,
            branch: branchId || null,
            date: invoiceDate,
            type: 'sales',
            voucherType: salesVoucherType._id,
            status: 'posted',
            referenceNumber: invoiceNumber,
            description: narrationCheck.value || `Receivable Invoice #${invoiceNumber} (${customerLedger.name})`,
            createdBy: userId,
          },
        ],
        session ? { session } : {}
      );
    }

    const invoiceDoc = new ReceivableInvoice({
      company: companyId,
      branch: branchId || null,
      invoiceNumber,
      numericalNumber,
      invoiceDate,
      dueDate,
      billingType: data.billingType === 'On Account' ? 'On Account' : 'Bill-to-Bill',
      referenceNumber: String(data.referenceNumber || '').trim(),
      customerLedger: customerLedger._id,
      customerMaster: customerMaster?._id || null,
      customerName: customerLedger.name,
      customerGstin: partyGstin,
      customerState: supplyMeta.placeOfSupplyState,
      customerStateCode: supplyMeta.placeOfSupplyCode,
      salesLedger: salesLedger._id,
      placeOfSupplyState: supplyMeta.placeOfSupplyState,
      placeOfSupplyCode: supplyMeta.placeOfSupplyCode,
      supplyType: supplyMeta.supplyType,
      gstConfiguration: calc.headerGstConfig?._id || null,
      isGstExempt: Boolean(data.isGstExempt),
      items: calc.processedItems,
      subtotal: calc.subtotal,
      discountTotal: calc.discountTotal,
      taxableTotal: calc.taxableTotal,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      gstTotal: calc.gstTotal,
      otherCharges: calc.otherCharges,
      otherChargesLedger: otherChargesLedger?._id || null,
      otherChargesDescription: String(data.otherChargesDescription || '').trim(),
      roundOff: calc.roundOff,
      totalAmount: calc.totalAmount,
      narration: narrationCheck.value,
      attachment: sanitizedAttachment,
      status: targetStatus,
      voucher: savedVoucherId,
      voucherNumber: savedVoucherNumber,
      idempotencyKey,
      overrideCreditLimit: Boolean(overrideCheck),
      overrideReason: overrideCheck?.reason || '',
      postedAt: targetStatus === 'posted' ? new Date() : null,
      createdBy: userId,
      updatedBy: userId,
    });

    return await invoiceDoc.save(session ? { session } : {});
  });

  if (targetStatus === 'posted' && overrideCheck) {
    try {
      await recordCreditLimitOverride(
        companyId,
        {
          ledgerId: customerLedger._id,
          voucherId: savedInvoice.voucher,
          voucherNumber: savedInvoice.invoiceNumber,
          voucherTypeId: salesVoucherType._id,
          voucherDate: invoiceDate,
          voucherAmount: calc.totalAmount,
          creditLimit: overrideCheck.check.creditLimit,
          currentOutstanding: overrideCheck.check.currentOutstanding,
          projectedOutstanding: overrideCheck.check.projectedOutstanding,
          exceededAmount: overrideCheck.check.exceededAmount,
          overrideReason: overrideCheck.reason,
        },
        userId
      );
    } catch (e) {
      console.warn('Credit limit override log warning:', e.message);
    }
  }

  let budgetWarnings = [];
  if (targetStatus === 'posted') {
    try {
      const budgetCheck = await checkVoucherBudgetImpact(companyId, {
        date: invoiceDate,
        branch: branchId || null,
        entries: processedEntries,
        voucherId: savedInvoice.voucher,
      });
      budgetWarnings = budgetCheck.warnings || [];
    } catch {}
  }

  const result = await getReceivableInvoiceById(companyId, savedInvoice._id);
  result.creditLimitWarnings = creditLimitWarnings;
  result.budgetWarnings = budgetWarnings;
  return result;
}

/**
 * Update a draft Receivable Invoice (and optionally post it).
 */
export async function updateReceivableInvoice(companyId, invoiceId, data, userId = null) {
  const existing = await ReceivableInvoice.findOne({ _id: invoiceId, company: companyId });
  if (!existing) {
    const err = new Error('Receivable invoice not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (existing.status !== 'draft') {
    const err = new Error('Only draft invoices can be modified. Posted invoices must be cancelled or credited via Credit Note.');
    err.code = 'IMMUTABLE_POSTED_INVOICE';
    err.statusCode = 400;
    throw err;
  }

  // Delete draft safely and recreate/update cleanly or update in place:
  // Updating in place preserves _id while running full validation & posting if status === 'posted'
  const targetStatus = data.status === 'posted' ? 'posted' : 'draft';
  const branchId = data.branch !== undefined ? (data.branch || null) : existing.branch;
  const { company, branch, parsedDate: invoiceDate } = await validateCompanyBranchAndDate(
    companyId,
    branchId,
    data.invoiceDate || existing.invoiceDate
  );

  const dueDate = data.dueDate ? new Date(data.dueDate) : new Date(existing.dueDate);
  if (isNaN(dueDate.getTime()) || dueDate < invoiceDate) {
    const err = new Error('Due date must be valid and not earlier than invoice date.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const narrationCheck = validateNarration(data.narration !== undefined ? data.narration : existing.narration);
  if (!narrationCheck.isValid) {
    const err = new Error(narrationCheck.error);
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const { ledger: customerLedger, customerMaster } = await resolveCustomerLedgerAndMaster(
    companyId,
    data.customerLedger || existing.customerLedger
  );

  const salesLedgerId = data.salesLedger || existing.salesLedger;
  const salesLedger = await Ledger.findOne({ _id: salesLedgerId, company: companyId }).lean();
  if (!salesLedger) {
    const err = new Error('Selected Sales / Income ledger not found.');
    err.code = 'LEDGER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  let otherChargesLedger = null;
  const ocLedgerId = data.otherChargesLedger !== undefined ? data.otherChargesLedger : existing.otherChargesLedger;
  if (ocLedgerId && mongoose.Types.ObjectId.isValid(ocLedgerId)) {
    otherChargesLedger = await Ledger.findOne({ _id: ocLedgerId, company: companyId }).lean();
  }

  const partyGstin = customerMaster?.gstin || customerLedger.taxDetails?.gstin || '';
  const partyState = customerMaster?.state || customerLedger.mailingDetails?.state || '';
  const supplyMeta = resolveSupplyType({
    companyState: company.state,
    companyGstin: company.gstNumber || company.gstin,
    branchState: branch?.state,
    branchGstin: branch?.gstin,
    partyState: data.placeOfSupplyState || partyState,
    partyGstin,
    explicitSupplyType: data.supplyType || existing.supplyType,
  });

  const calc = await computeLineItemsAndTaxes({
    companyId,
    items: data.items || existing.items,
    headerGstConfigId: data.gstConfiguration !== undefined ? data.gstConfiguration : existing.gstConfiguration,
    isGstExempt: data.isGstExempt !== undefined ? Boolean(data.isGstExempt) : existing.isGstExempt,
    supplyType: supplyMeta.supplyType,
    otherCharges: data.otherCharges !== undefined ? data.otherCharges : existing.otherCharges,
    roundOff: data.roundOff !== undefined ? data.roundOff : existing.roundOff,
  });

  if (targetStatus === 'posted' && calc.totalAmount <= 0) {
    const err = new Error('Posted invoice total amount must be greater than zero.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const salesVoucherType = await resolveVoucherTypeByCategory(companyId, 'Sales');
  const invoiceNumber = String(data.invoiceNumber || existing.invoiceNumber).trim().toUpperCase();

  const dupInv = await ReceivableInvoice.findOne({
    _id: { $ne: existing._id },
    company: companyId,
    invoiceNumber,
    status: { $ne: 'cancelled' },
  })
    .collation({ locale: 'en', strength: 2 })
    .lean();
  if (dupInv) {
    const err = new Error(`Invoice number "${invoiceNumber}" already exists.`);
    err.code = 'DUPLICATE_INVOICE_NUMBER';
    err.statusCode = 409;
    throw err;
  }

  let processedEntries = [];
  let totalDebit = 0;
  let totalCredit = 0;

  if (targetStatus === 'posted') {
    const rawEntries = await buildInvoiceVoucherEntries({
      companyId,
      customerLedger,
      salesLedger,
      otherChargesLedger,
      processedItems: calc.processedItems,
      headerGstConfig: calc.headerGstConfig,
      taxableTotal: calc.taxableTotal,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      otherCharges: calc.otherCharges,
      roundOff: calc.roundOff,
      totalAmount: calc.totalAmount,
      invoiceNumber,
    });
    const validated = await processAndValidateEntries(
      companyId,
      rawEntries,
      false,
      salesVoucherType.allowZeroValuedTransactions,
      salesVoucherType
    );
    processedEntries = validated.processedEntries;
    totalDebit = validated.totalDebit;
    totalCredit = validated.totalCredit;
  }

  await runAtomicTransaction(async (session) => {
    if (targetStatus === 'posted') {
      const refNum = String(data.referenceNumber !== undefined ? data.referenceNumber : existing.referenceNumber).trim() || invoiceNumber;
      const voucherDoc = new Voucher({
        company: companyId,
        branch: branchId || null,
        voucherType: salesVoucherType._id,
        voucherNumber: invoiceNumber,
        numericalNumber: existing.numericalNumber || 0,
        date: invoiceDate,
        referenceNumber: refNum,
        referenceDate: invoiceDate,
        dueDate,
        referenceType: data.billingType || existing.billingType || 'Bill-to-Bill',
        docValue: calc.totalAmount,
        taxAmount: calc.gstTotal,
        status: 'posted',
        party: customerLedger._id,
        allocationMethod: 'None',
        entries: processedEntries,
        narration: narrationCheck.value || `Sales Invoice #${invoiceNumber} - ${customerLedger.name}`,
        totalDebit,
        totalCredit,
        difference: 0,
        postedAt: new Date(),
        createdBy: existing.createdBy || userId,
        updatedBy: userId,
      });

      const savedVoucher = await voucherDoc.save(session ? { session } : {});
      existing.voucher = savedVoucher._id;
      existing.voucherNumber = savedVoucher.voucherNumber;
      existing.postedAt = new Date();

      await Transaction.create(
        [
          {
            company: companyId,
            branch: branchId || null,
            date: invoiceDate,
            type: 'sales',
            voucherType: salesVoucherType._id,
            status: 'posted',
            referenceNumber: invoiceNumber,
            description: narrationCheck.value || `Receivable Invoice #${invoiceNumber} (${customerLedger.name})`,
            createdBy: userId,
          },
        ],
        session ? { session } : {}
      );
    }

    existing.branch = branchId || null;
    existing.invoiceNumber = invoiceNumber;
    existing.invoiceDate = invoiceDate;
    existing.dueDate = dueDate;
    existing.billingType = (data.billingType || existing.billingType) === 'On Account' ? 'On Account' : 'Bill-to-Bill';
    existing.referenceNumber = String(data.referenceNumber !== undefined ? data.referenceNumber : existing.referenceNumber).trim();
    existing.customerLedger = customerLedger._id;
    existing.customerMaster = customerMaster?._id || null;
    existing.customerName = customerLedger.name;
    existing.customerGstin = partyGstin;
    existing.customerState = supplyMeta.placeOfSupplyState;
    existing.customerStateCode = supplyMeta.placeOfSupplyCode;
    existing.salesLedger = salesLedger._id;
    existing.placeOfSupplyState = supplyMeta.placeOfSupplyState;
    existing.placeOfSupplyCode = supplyMeta.placeOfSupplyCode;
    existing.supplyType = supplyMeta.supplyType;
    existing.gstConfiguration = calc.headerGstConfig?._id || null;
    existing.isGstExempt = data.isGstExempt !== undefined ? Boolean(data.isGstExempt) : existing.isGstExempt;
    existing.items = calc.processedItems;
    existing.subtotal = calc.subtotal;
    existing.discountTotal = calc.discountTotal;
    existing.taxableTotal = calc.taxableTotal;
    existing.cgstTotal = calc.cgstTotal;
    existing.sgstTotal = calc.sgstTotal;
    existing.igstTotal = calc.igstTotal;
    existing.gstTotal = calc.gstTotal;
    existing.otherCharges = calc.otherCharges;
    existing.otherChargesLedger = otherChargesLedger?._id || null;
    existing.otherChargesDescription = String(
      data.otherChargesDescription !== undefined ? data.otherChargesDescription : existing.otherChargesDescription
    ).trim();
    existing.roundOff = calc.roundOff;
    existing.totalAmount = calc.totalAmount;
    existing.narration = narrationCheck.value;
    if (data.attachment !== undefined) {
      existing.attachment = sanitizeAttachment(data.attachment);
    }
    existing.status = targetStatus;
    existing.updatedBy = userId;

    await existing.save(session ? { session } : {});
  });

  return await getReceivableInvoiceById(companyId, existing._id);
}

/**
 * Post an existing Draft Receivable Invoice (idempotent if already posted).
 */
export async function postReceivableInvoice(companyId, invoiceId, userId = null, overrideData = {}) {
  const existing = await ReceivableInvoice.findOne({ _id: invoiceId, company: companyId });
  if (!existing) {
    const err = new Error('Receivable invoice not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (existing.status === 'posted' && existing.voucher) {
    return await getReceivableInvoiceById(companyId, existing._id);
  }

  if (existing.status === 'cancelled') {
    const err = new Error('Cannot post a cancelled invoice.');
    err.code = 'CANNOT_POST_CANCELLED';
    err.statusCode = 400;
    throw err;
  }

  return await updateReceivableInvoice(
    companyId,
    invoiceId,
    {
      status: 'posted',
      overrideCreditLimit: overrideData.overrideCreditLimit,
      overrideReason: overrideData.overrideReason,
    },
    userId
  );
}

/**
 * Cancel a Receivable Invoice and atomically cancel its linked Sales Voucher & Transaction.
 */
export async function cancelReceivableInvoice(companyId, invoiceId, reason, userId = null) {
  if (!reason || !String(reason).trim()) {
    const err = new Error('Cancellation reason is required.');
    err.code = 'CANCELLATION_REASON_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  const invoice = await ReceivableInvoice.findOne({ _id: invoiceId, company: companyId });
  if (!invoice) {
    const err = new Error('Receivable invoice not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (invoice.status === 'cancelled') {
    const err = new Error('Invoice is already cancelled.');
    err.code = 'ALREADY_CANCELLED';
    err.statusCode = 400;
    throw err;
  }

  await runAtomicTransaction(async (session) => {
    const now = new Date();
    invoice.status = 'cancelled';
    invoice.cancelledAt = now;
    invoice.cancelledBy = userId;
    invoice.cancellationReason = String(reason).trim();
    invoice.updatedBy = userId;
    await invoice.save(session ? { session } : {});

    if (invoice.voucher) {
      await Voucher.updateOne(
        { _id: invoice.voucher, company: companyId },
        {
          $set: {
            status: 'cancelled',
            cancelledAt: now,
            cancelledBy: userId,
            cancellationReason: String(reason).trim(),
            updatedBy: userId,
          },
        },
        session ? { session } : {}
      );

      await Transaction.updateMany(
        { company: companyId, referenceNumber: invoice.invoiceNumber },
        { $set: { status: 'cancelled' } },
        session ? { session } : {}
      );
    }
  });

  return await getReceivableInvoiceById(companyId, invoice._id);
}

/**
 * Delete a Draft Receivable Invoice. Posted or cancelled invoices cannot be deleted by regular users.
 */
export async function deleteReceivableInvoice(companyId, invoiceId, isSuperAdmin = false) {
  const invoice = await ReceivableInvoice.findOne({ _id: invoiceId, company: companyId });
  if (!invoice) {
    const err = new Error('Receivable invoice not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (invoice.status !== 'draft' && !isSuperAdmin) {
    const err = new Error('Only draft invoices can be deleted. Posted invoices must be cancelled.');
    err.code = 'CANNOT_DELETE_POSTED';
    err.statusCode = 403;
    throw err;
  }

  await runAtomicTransaction(async (session) => {
    if (invoice.voucher) {
      await Voucher.deleteOne({ _id: invoice.voucher, company: companyId }, session ? { session } : {});
      await Transaction.deleteMany(
        { company: companyId, referenceNumber: invoice.invoiceNumber },
        session ? { session } : {}
      );
    }
    await ReceivableInvoice.deleteOne({ _id: invoice._id, company: companyId }, session ? { session } : {});
  });

  return { deleted: true, invoiceId: invoice._id, invoiceNumber: invoice.invoiceNumber };
}

/**
 * List Receivable Invoices + Live Settlement Status + AR Summary KPIs.
 */
export async function listReceivableInvoices(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    search = '',
    branch = '',
    status = 'ALL',
    tab = 'ALL',
    fromDate = '',
    toDate = '',
    customerLedger = '',
    page = 1,
    limit = 50,
  } = query;

  const filter = { company: compId };

  if (branch && branch !== 'ALL' && mongoose.Types.ObjectId.isValid(branch)) {
    filter.branch = new mongoose.Types.ObjectId(branch);
  }
  if (customerLedger && mongoose.Types.ObjectId.isValid(customerLedger)) {
    filter.customerLedger = new mongoose.Types.ObjectId(customerLedger);
  }
  if (fromDate || toDate) {
    filter.invoiceDate = {};
    if (fromDate) filter.invoiceDate.$gte = new Date(fromDate);
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      filter.invoiceDate.$lte = end;
    }
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(String(search).trim(), 'i');
    filter.$or = [
      { invoiceNumber: rx },
      { referenceNumber: rx },
      { customerName: rx },
      { customerGstin: rx },
      { narration: rx },
    ];
  }

  const rawDocs = await ReceivableInvoice.find(filter)
    .populate('branch', 'name code state gstin')
    .populate('customerLedger', 'name code accountType creditPeriod creditLimit')
    .populate('salesLedger', 'name code')
    .populate('gstConfiguration', 'taxCode taxName gstRate')
    .populate('voucher', 'voucherNumber status')
    .sort({ invoiceDate: -1, createdAt: -1 })
    .lean();

  const enriched = await enrichDocumentsWithSettlementStatus(
    companyId,
    rawDocs,
    'customerLedger',
    'totalAmount'
  );

  const tabCounts = {
    ALL: enriched.filter((d) => d.status !== 'cancelled').length,
    PENDING: enriched.filter((d) => d.status === 'posted' && (d.paymentStatus === 'Pending' || d.paymentStatus === 'Partial')).length,
    OVERDUE: enriched.filter((d) => d.status === 'posted' && d.paymentStatus === 'Overdue').length,
    SETTLED: enriched.filter((d) => d.status === 'posted' && d.paymentStatus === 'Paid').length,
    DRAFT: enriched.filter((d) => d.status === 'draft').length,
    CANCELLED: enriched.filter((d) => d.status === 'cancelled').length,
  };

  // Apply tab & status filters
  let filtered = enriched;
  const upperTab = String(tab || 'ALL').toUpperCase();
  const upperStatus = String(status || 'ALL').toUpperCase();

  if (upperTab === 'PENDING') {
    filtered = filtered.filter((d) => d.status === 'posted' && (d.paymentStatus === 'Pending' || d.paymentStatus === 'Partial'));
  } else if (upperTab === 'OVERDUE') {
    filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Overdue');
  } else if (upperTab === 'SETTLED') {
    filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Paid');
  } else if (upperTab === 'DRAFT') {
    filtered = filtered.filter((d) => d.status === 'draft');
  } else if (upperTab === 'CANCELLED') {
    filtered = filtered.filter((d) => d.status === 'cancelled');
  }

  if (upperStatus !== 'ALL') {
    if (upperStatus === 'PENDING') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Pending');
    } else if (upperStatus === 'PARTIAL') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Partial');
    } else if (upperStatus === 'OVERDUE') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Overdue');
    } else if (upperStatus === 'PAID') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Paid');
    } else if (upperStatus === 'DRAFT') {
      filtered = filtered.filter((d) => d.status === 'draft');
    } else if (upperStatus === 'CANCELLED') {
      filtered = filtered.filter((d) => d.status === 'cancelled');
    }
  }

  const numPage = Math.max(1, parseInt(page, 10) || 1);
  const numLimit = Math.max(1, parseInt(limit, 10) || 50);
  const total = filtered.length;
  const paginated = filtered.slice((numPage - 1) * numLimit, numPage * numLimit);

  // Compute AR Summary KPIs from live Outstanding engine + MTD collections
  let arSummary = {
    totalReceivables: 0,
    notDueAmount: 0,
    overdueAmount: 0,
    collectionsMtd: 0,
  };

  try {
    const outReport = await getOutstandingReport(companyId, { type: 'receivable' });
    arSummary.totalReceivables = round2(outReport?.summary?.totalOutstanding || 0);
    arSummary.notDueAmount = round2(outReport?.summary?.notDueAmount || 0);
    arSummary.overdueAmount = round2(outReport?.summary?.overdueAmount || 0);

    // Collections MTD (Receipt / Credit Note Cr on Customer / Sundry Debtors ledgers in current month)
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const debtorLedgers = await Ledger.find({
      company: compId,
      isActive: true,
      $or: [{ accountType: 'Customer' }],
    }).select('_id').lean();
    const debtorGroupIds = (
      await AccountingGroup.find({ company: compId, name: /^(sundry debtors|debtors|customers)/i }).select('_id').lean()
    ).map((g) => g._id);
    const groupLedgers = debtorGroupIds.length
      ? await Ledger.find({ company: compId, group: { $in: debtorGroupIds } }).select('_id').lean()
      : [];
    const customerLedgerIdSet = new Set([
      ...debtorLedgers.map((l) => l._id.toString()),
      ...groupLedgers.map((l) => l._id.toString()),
    ]);

    if (customerLedgerIdSet.size > 0) {
      const mtdVouchers = await Voucher.find({
        company: compId,
        status: 'posted',
        date: { $gte: monthStart, $lte: now },
        'entries.ledger': { $in: Array.from(customerLedgerIdSet).map((id) => new mongoose.Types.ObjectId(id)) },
      })
        .populate('voucherType', 'category')
        .lean();

      let collections = 0;
      for (const v of mtdVouchers) {
        const cat = (v.voucherType?.category || '').toLowerCase();
        if (cat === 'receipt' || cat === 'credit note') {
          for (const e of v.entries || []) {
            if (e.type === 'Cr' && customerLedgerIdSet.has((e.ledger?._id || e.ledger).toString())) {
              collections += Number(e.amount) || 0;
            }
          }
        }
      }
      arSummary.collectionsMtd = round2(collections);
    }
  } catch (e) {
    console.warn('AR KPI calculation note:', e.message);
  }

  return {
    invoices: paginated,
    tabCounts,
    summary: arSummary,
    pagination: {
      total,
      page: numPage,
      limit: numLimit,
      totalPages: Math.ceil(total / numLimit) || 1,
    },
  };
}

/**
 * Get single Receivable Invoice by ID with live settlement status.
 */
export async function getReceivableInvoiceById(companyId, invoiceId) {
  if (!mongoose.Types.ObjectId.isValid(invoiceId)) {
    const err = new Error('Invalid invoice ID.');
    err.code = 'INVALID_ID';
    err.statusCode = 400;
    throw err;
  }

  const doc = await ReceivableInvoice.findOne({ _id: invoiceId, company: companyId })
    .populate('branch', 'name code state gstin')
    .populate('customerLedger', 'name code accountType mailingDetails taxDetails creditPeriod creditLimit')
    .populate('customerMaster', 'customerCode customerName gstin pan state')
    .populate('salesLedger', 'name code')
    .populate('otherChargesLedger', 'name code')
    .populate('gstConfiguration', 'taxCode taxName gstRate cgstRate sgstRate igstRate')
    .populate('voucher', 'voucherNumber status date entries totalDebit totalCredit')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!doc) {
    const err = new Error('Receivable invoice not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const [enriched] = await enrichDocumentsWithSettlementStatus(
    companyId,
    [doc],
    'customerLedger',
    'totalAmount'
  );
  return enriched;
}
