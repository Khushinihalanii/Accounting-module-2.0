import mongoose from 'mongoose';
import ReceivableInvoice from '../models/ReceivableInvoice.js';
import Company from '../models/Company.js';
import Customer from '../models/Customer.js';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import Transaction from '../models/Transaction.js';
import AccountingGroup from '../models/AccountingGroup.js';
import AuditLog from '../models/AuditLog.js';
import { cancelVoucher, processAndValidateEntries, resolveRequestedStatus } from './voucherService.js';
import { getOutstandingReport } from './outstandingService.js';
import { enforceCreditLimits, recordCreditLimitOverride } from './creditLimitService.js';
import { checkVoucherBudgetImpact } from './budgetService.js';
import { validateNarration } from '../utils/narrationValidator.js';
import { escapeRegex } from '../utils/regex.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import {
  round2,
  resolveSupplyType,
  validateCompanyBranchAndDate,
  resolveVoucherTypeByCategory,
  resolveGstLedgers,
  computeLineItemsAndTaxes,
  getNextInvoiceOrBillNumber,
  getFinancialYearBounds,
  getFinancialYearLabel,
  sanitizeAttachment,
  runAtomicTransaction,
  enrichDocumentsWithSettlementStatus,
  resolveCounterLedger,
  assertItemLedgers,
  groupItemsByLedger,
  inheritDraftSupply,
  resolveDueDate,
  assertVoucherNumberFree,
  trailingNumber,
} from './invoiceBillingHelper.js';
import { resolveInvoiceAllocation } from '../config/billAllocation.js';

const SOURCE_DOCUMENT = 'receivableInvoice';

async function enforceInvoiceCreditLimit(companyId, { customerLedger, totalAmount, invoiceDate, data }) {
  return enforceCreditLimits(
    companyId,
    [{ ledger: customerLedger._id, type: 'Dr', amount: totalAmount }],
    {
      voucherDate: invoiceDate,
      override: {
        requested: Boolean(data.overrideCreditLimit),
        reason: data.overrideReason,
        permitted: data.canOverrideCreditLimit === true,
      },
    }
  );
}

async function recordInvoiceOverrides(companyId, { overrides, invoice, voucherTypeId, userId }) {
  for (const { ledgerId, amount, check, reason } of overrides) {
    try {
      await recordCreditLimitOverride(
        companyId,
        {
          ledgerId,
          voucherId: invoice.voucher,
          voucherNumber: invoice.invoiceNumber,
          voucherTypeId,
          voucherDate: invoice.invoiceDate,
          voucherAmount: amount,
          creditLimit: check.creditLimit,
          currentOutstanding: check.currentOutstanding,
          projectedOutstanding: check.projectedOutstanding,
          exceededAmount: check.exceededAmount,
          overrideReason: reason,
        },
        userId
      );
    } catch (e) {
      console.warn('Credit limit override log warning:', e.message);
    }
  }
}

function formatPartyAddress(customerMaster, customerLedger) {
  if (customerMaster) {
    const parts = [
      customerMaster.address,
      customerMaster.addressLine2,
      [customerMaster.city, customerMaster.state, customerMaster.pinCode].filter(Boolean).join(', '),
      customerMaster.country && customerMaster.country !== 'India' ? customerMaster.country : '',
    ].filter((p) => p && String(p).trim());
    if (parts.length > 0) return parts.join(', ');
  }
  const md = customerLedger?.mailingDetails;
  if (md) {
    const parts = [
      md.address,
      md.addressLine2,
      [md.city, md.state, md.pincode].filter(Boolean).join(', '),
      md.country && md.country !== 'India' ? md.country : '',
    ].filter((p) => p && String(p).trim());
    if (parts.length > 0) return parts.join(', ');
  }
  return '';
}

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
  for (const row of groupItemsByLedger(processedItems, 'salesLedger', salesLedger._id)) {
    entries.push({
      ledger: row.ledgerId,
      type: 'Cr',
      amount: row.amount,
      narration: `Sales / Income for Invoice #${invoiceNumber}`,
      hsnCode: row.hsnCode,
      gstRate: row.gstRate,
      taxAmount: row.taxAmount,
    });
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
      if (!cgstLedger) {
        const err = new Error('Output CGST ledger not found for this company. Configure Output CGST under Duties & Taxes.');
        err.code = 'MISSING_GST_LEDGER';
        err.statusCode = 400;
        throw err;
      }
      entries.push({
        ledger: cgstLedger._id,
        type: 'Cr',
        amount: cgstTotal,
        narration: `Output CGST on Invoice #${invoiceNumber}`,
      });
    }
    if (sgstTotal > 0) {
      if (!sgstLedger) {
        const err = new Error('Output SGST ledger not found for this company. Configure Output SGST under Duties & Taxes.');
        err.code = 'MISSING_GST_LEDGER';
        err.statusCode = 400;
        throw err;
      }
      entries.push({
        ledger: sgstLedger._id,
        type: 'Cr',
        amount: sgstTotal,
        narration: `Output SGST on Invoice #${invoiceNumber}`,
      });
    }
    if (igstTotal > 0) {
      if (!igstLedger) {
        const err = new Error('Output IGST ledger not found for this company. Configure Output IGST under Duties & Taxes.');
        err.code = 'MISSING_GST_LEDGER';
        err.statusCode = 400;
        throw err;
      }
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
  return withCompanyBooksLock(companyId, () => createReceivableInvoiceLocked(companyId, data, userId));
}

async function createReceivableInvoiceLocked(companyId, data, userId) {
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

  const targetStatus = resolveRequestedStatus(data.status);
  const branchId = data.branch || null;
  const { company, branch, parsedDate: invoiceDate } = await validateCompanyBranchAndDate(
    companyId,
    branchId,
    data.invoiceDate
  );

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

  const dueDate = resolveDueDate(data.dueDate, invoiceDate, customerLedger.defaultCreditPeriod, 'invoice');
  const salesLedger = await resolveCounterLedger(companyId, data.salesLedger, 'Sales / Income', { required: true });
  const otherChargesLedger = await resolveCounterLedger(companyId, data.otherChargesLedger, 'Other Charges');
  await assertItemLedgers(companyId, data.items, 'salesLedger', 'Sales / Income');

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

  // Resolve or auto-generate Invoice Number (with retry on concurrent auto-allocation)
  const explicitInvoiceNumber = String(data.invoiceNumber || '').trim().toUpperCase();
  const isAutoNumber = !explicitInvoiceNumber;
  let invoiceNumber = explicitInvoiceNumber;
  let numericalNumber = 0;

  if (!isAutoNumber) {
    numericalNumber = trailingNumber(invoiceNumber);

    const dupInv = await ReceivableInvoice.findOne({
      company: companyId,
      invoiceNumber,
    })
      .collation({ locale: 'en', strength: 2 })
      .lean();
    if (dupInv) {
      const err = new Error(`Invoice number "${invoiceNumber}" already exists in this company.`);
      err.code = 'DUPLICATE_INVOICE_NUMBER';
      err.statusCode = 409;
      throw err;
    }

    await assertVoucherNumberFree(companyId, branchId, salesVoucherType, invoiceNumber);
  }

  const sanitizedAttachment = sanitizeAttachment(data.attachment);
  const resolvedBillingAddress =
    data.billingAddress !== undefined
      ? String(data.billingAddress || '').trim()
      : formatPartyAddress(customerMaster, customerLedger);
  const resolvedShippingAddress =
    data.shippingAddress !== undefined ? String(data.shippingAddress || '').trim() : resolvedBillingAddress;

  // Credit Limit enforcement when posting
  let credit = { warnings: [], overrides: [] };
  if (targetStatus === 'posted') {
    credit = await enforceInvoiceCreditLimit(companyId, {
      customerLedger,
      totalAmount: calc.totalAmount,
      invoiceDate,
      data,
    });
  }

  // Atomic save of Invoice + Sales Voucher + Transaction (retries auto-number on rare concurrent duplicate)
  let savedInvoice = null;
  let finalProcessedEntries = [];
  const maxAttempts = isAutoNumber ? 5 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (isAutoNumber) {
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
      finalProcessedEntries = processedEntries;
    }

    try {
      savedInvoice = await runAtomicTransaction(async (session) => {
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
            referenceType: resolveInvoiceAllocation(data.billingType),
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
          financialYear: getFinancialYearLabel(invoiceDate, company.financialYearFrom),
          dueDate,
          billingType: resolveInvoiceAllocation(data.billingType),
          referenceNumber: String(data.referenceNumber || '').trim(),
          customerLedger: customerLedger._id,
          customerMaster: customerMaster?._id || null,
          customerName: customerLedger.name,
          customerGstin: partyGstin,
          customerState: supplyMeta.placeOfSupplyState,
          customerStateCode: supplyMeta.placeOfSupplyCode,
          billingAddress: resolvedBillingAddress,
          shippingAddress: resolvedShippingAddress,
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
          overrideCreditLimit: credit.overrides.length > 0,
          overrideReason: credit.overrides[0]?.reason || '',
          postedAt: targetStatus === 'posted' ? new Date() : null,
          postedBy: targetStatus === 'posted' ? userId : null,
          createdBy: userId,
          updatedBy: userId,
        });

        return await invoiceDoc.save(session ? { session } : {});
      });
      break;
    } catch (saveErr) {
      if (isAutoNumber && saveErr?.code === 11000 && attempt < maxAttempts) {
        continue;
      }
      throw saveErr;
    }
  }

  const processedEntries = finalProcessedEntries;

  await recordInvoiceOverrides(companyId, {
    overrides: credit.overrides,
    invoice: savedInvoice,
    voucherTypeId: salesVoucherType._id,
    userId,
  });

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
  result.creditLimitWarnings = credit.warnings;
  result.budgetWarnings = budgetWarnings;
  return result;
}

/**
 * Update a draft Receivable Invoice (and optionally post it).
 */
export async function updateReceivableInvoice(companyId, invoiceId, data, userId = null) {
  return withCompanyBooksLock(companyId, () => updateReceivableInvoiceLocked(companyId, invoiceId, data, userId));
}

async function updateReceivableInvoiceLocked(companyId, invoiceId, data, userId) {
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
  const targetStatus = data.status ? resolveRequestedStatus(data.status) : 'draft';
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

  const salesLedger = await resolveCounterLedger(
    companyId,
    data.salesLedger || existing.salesLedger,
    'Sales / Income',
    { required: true }
  );
  const otherChargesLedger = await resolveCounterLedger(
    companyId,
    data.otherChargesLedger !== undefined ? data.otherChargesLedger : existing.otherChargesLedger,
    'Other Charges'
  );
  await assertItemLedgers(companyId, data.items || existing.items, 'salesLedger', 'Sales / Income');

  const partyGstin = customerMaster?.gstin || customerLedger.taxDetails?.gstin || '';
  const partyState = customerMaster?.state || customerLedger.mailingDetails?.state || '';
  const draftSupply = inheritDraftSupply(
    existing,
    data,
    String(customerLedger._id) !== String(existing.customerLedger) ||
      String(branchId || '') !== String(existing.branch || '')
  );
  const supplyMeta = resolveSupplyType({
    companyState: company.state,
    companyGstin: company.gstNumber || company.gstin,
    branchState: branch?.state,
    branchGstin: branch?.gstin,
    partyState: draftSupply.placeOfSupplyState || partyState,
    partyGstin,
    explicitSupplyType: draftSupply.supplyType,
  });

  const calc = await computeLineItemsAndTaxes({
    companyId,
    items: data.items || existing.items,
    headerGstConfigId: data.gstConfiguration !== undefined ? data.gstConfiguration : existing.gstConfiguration,
    isGstExempt: data.isGstExempt !== undefined ? Boolean(data.isGstExempt) : existing.isGstExempt,
    supplyType: supplyMeta.supplyType,
    otherCharges: data.otherCharges !== undefined ? data.otherCharges : existing.otherCharges,
    roundOff: data.roundOff !== undefined ? data.roundOff : existing.roundOff,
    savedGstConfigIds: [existing.gstConfiguration, ...existing.items.map((item) => item.gstConfiguration)],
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
  })
    .collation({ locale: 'en', strength: 2 })
    .lean();
  if (dupInv) {
    const err = new Error(`Invoice number "${invoiceNumber}" already exists.`);
    err.code = 'DUPLICATE_INVOICE_NUMBER';
    err.statusCode = 409;
    throw err;
  }
  await assertVoucherNumberFree(companyId, branchId, salesVoucherType, invoiceNumber);
  const numericalNumber =
    invoiceNumber === existing.invoiceNumber ? existing.numericalNumber || 0 : trailingNumber(invoiceNumber);

  let processedEntries = [];
  let totalDebit = 0;
  let totalCredit = 0;
  let credit = { warnings: [], overrides: [] };

  if (targetStatus === 'posted') {
    credit = await enforceInvoiceCreditLimit(companyId, {
      customerLedger,
      totalAmount: calc.totalAmount,
      invoiceDate,
      data,
    });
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
        numericalNumber,
        date: invoiceDate,
        referenceNumber: refNum,
        referenceDate: invoiceDate,
        dueDate,
        referenceType: resolveInvoiceAllocation(data.billingType, existing.billingType),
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
      existing.postedBy = userId;
      existing.overrideCreditLimit = credit.overrides.length > 0;
      existing.overrideReason = credit.overrides[0]?.reason || '';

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
    existing.numericalNumber = numericalNumber;
    existing.invoiceDate = invoiceDate;
    existing.financialYear = getFinancialYearLabel(invoiceDate, company.financialYearFrom);
    existing.dueDate = dueDate;
    existing.billingType = resolveInvoiceAllocation(data.billingType, existing.billingType);
    existing.referenceNumber = String(data.referenceNumber !== undefined ? data.referenceNumber : existing.referenceNumber).trim();
    existing.customerLedger = customerLedger._id;
    existing.customerMaster = customerMaster?._id || null;
    existing.customerName = customerLedger.name;
    existing.customerGstin = partyGstin;
    existing.customerState = supplyMeta.placeOfSupplyState;
    existing.customerStateCode = supplyMeta.placeOfSupplyCode;
    existing.billingAddress =
      data.billingAddress !== undefined
        ? String(data.billingAddress || '').trim()
        : existing.billingAddress || formatPartyAddress(customerMaster, customerLedger);
    existing.shippingAddress =
      data.shippingAddress !== undefined
        ? String(data.shippingAddress || '').trim()
        : existing.shippingAddress || existing.billingAddress;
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
    existing.postingLock = false;
    existing.updatedBy = userId;

    await existing.save(session ? { session } : {});
  });

  await recordInvoiceOverrides(companyId, {
    overrides: credit.overrides,
    invoice: existing,
    voucherTypeId: salesVoucherType._id,
    userId,
  });

  const result = await getReceivableInvoiceById(companyId, existing._id);
  result.creditLimitWarnings = credit.warnings;
  return result;
}

/**
 * Post an existing Draft Receivable Invoice (idempotent & concurrency-safe if clicked repeatedly).
 */
export async function postReceivableInvoice(companyId, invoiceId, userId = null, overrideData = {}) {
  return withCompanyBooksLock(companyId, () => postReceivableInvoiceLocked(companyId, invoiceId, userId, overrideData));
}

async function postReceivableInvoiceLocked(companyId, invoiceId, userId, overrideData) {
  if (!mongoose.Types.ObjectId.isValid(invoiceId)) {
    const err = new Error('Invalid invoice ID.');
    err.code = 'INVALID_ID';
    err.statusCode = 400;
    throw err;
  }

  // Fast idempotency check
  const current = await ReceivableInvoice.findOne({ _id: invoiceId, company: companyId }).select('status voucher').lean();
  if (!current) {
    const err = new Error('Receivable invoice not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }
  if (current.status === 'posted' && current.voucher) {
    return await getReceivableInvoiceById(companyId, invoiceId);
  }
  if (current.status === 'cancelled') {
    const err = new Error('Cannot post a cancelled invoice.');
    err.code = 'CANNOT_POST_CANCELLED';
    err.statusCode = 400;
    throw err;
  }

  // Atomic conditional lock to prevent duplicate voucher creation from concurrent post clicks
  const locked = await ReceivableInvoice.findOneAndUpdate(
    { _id: invoiceId, company: companyId, status: 'draft', postingLock: { $ne: true } },
    { $set: { postingLock: true } },
    { new: true }
  );

  if (!locked) {
    // Another request is either posting right now or just finished
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 60));
      const polled = await ReceivableInvoice.findOne({ _id: invoiceId, company: companyId }).select('status voucher postingLock').lean();
      if (!polled) break;
      if (polled.status === 'posted' && polled.voucher) {
        return await getReceivableInvoiceById(companyId, invoiceId);
      }
      if (polled.status === 'cancelled') {
        const err = new Error('Cannot post a cancelled invoice.');
        err.code = 'CANNOT_POST_CANCELLED';
        err.statusCode = 400;
        throw err;
      }
      if (!polled.postingLock) break;
    }
    const afterWait = await ReceivableInvoice.findOne({ _id: invoiceId, company: companyId }).select('status voucher').lean();
    if (afterWait?.status === 'posted' && afterWait.voucher) {
      return await getReceivableInvoiceById(companyId, invoiceId);
    }
    const err = new Error('Invoice posting is currently in progress. Please retry in a moment.');
    err.code = 'POST_IN_PROGRESS';
    err.statusCode = 409;
    throw err;
  }

  try {
    return await updateReceivableInvoice(
      companyId,
      invoiceId,
      {
        status: 'posted',
        overrideCreditLimit: overrideData.overrideCreditLimit,
        overrideReason: overrideData.overrideReason,
        canOverrideCreditLimit: overrideData.canOverrideCreditLimit === true,
      },
      userId
    );
  } finally {
    await ReceivableInvoice.updateOne(
      { _id: invoiceId, company: companyId, postingLock: true },
      { $set: { postingLock: false } }
    ).catch(() => {});
  }
}

/** Cancels the invoice's voucher, which also frees receipts and advances settled against it. */
async function takeInvoiceVoucherOutOfBooks(companyId, invoice, reason, userId) {
  if (!invoice.voucher) return;
  const active = await Voucher.exists({ _id: invoice.voucher, company: companyId, status: { $ne: 'cancelled' } });
  if (active) {
    await cancelVoucher(companyId, invoice.voucher, reason, userId, { sourceDocument: SOURCE_DOCUMENT });
  }
}

/**
 * Cancel a Receivable Invoice together with its linked Sales Voucher & Transaction.
 */
export async function cancelReceivableInvoice(companyId, invoiceId, reason, userId = null) {
  return withCompanyBooksLock(companyId, () => cancelReceivableInvoiceLocked(companyId, invoiceId, reason, userId));
}

async function cancelReceivableInvoiceLocked(companyId, invoiceId, reason, userId) {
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

  await takeInvoiceVoucherOutOfBooks(companyId, invoice, String(reason).trim(), userId);

  invoice.status = 'cancelled';
  invoice.cancelledAt = new Date();
  invoice.cancelledBy = userId;
  invoice.cancellationReason = String(reason).trim();
  invoice.updatedBy = userId;
  await invoice.save();

  return await getReceivableInvoiceById(companyId, invoice._id);
}

/**
 * Delete a Draft Receivable Invoice. Posted or cancelled invoices cannot be deleted by regular users.
 */
export async function deleteReceivableInvoice(companyId, invoiceId, isSuperAdmin = false, userId = null) {
  return withCompanyBooksLock(companyId, () =>
    deleteReceivableInvoiceLocked(companyId, invoiceId, isSuperAdmin, userId)
  );
}

async function deleteReceivableInvoiceLocked(companyId, invoiceId, isSuperAdmin, userId) {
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

  await takeInvoiceVoucherOutOfBooks(companyId, invoice, 'Invoice deleted', userId);
  const voucher = invoice.voucher
    ? await Voucher.findOne({ _id: invoice.voucher, company: companyId }).select('branch voucherType voucherNumber').lean()
    : null;

  await runAtomicTransaction(async (session) => {
    if (voucher) {
      await Voucher.deleteOne({ _id: voucher._id, company: companyId }, session ? { session } : {});
      await Transaction.deleteMany(
        {
          company: companyId,
          branch: voucher.branch || null,
          voucherType: voucher.voucherType,
          referenceNumber: voucher.voucherNumber,
        },
        session ? { session } : {}
      );
    }
    await ReceivableInvoice.deleteOne({ _id: invoice._id, company: companyId }, session ? { session } : {});
  });

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: 'RECEIVABLE_INVOICE_DELETED',
      targetType: 'ReceivableInvoice',
      targetId: invoice._id,
      targetName: invoice.invoiceNumber,
      details: { status: invoice.status, totalAmount: invoice.totalAmount },
    });
  } catch (auditErr) {
    console.warn('Failed to record AuditLog on receivable invoice delete:', auditErr.message);
  }

  return { deleted: true, invoiceId: invoice._id, invoiceNumber: invoice.invoiceNumber };
}

function isConsolidatedBranchSentinel(val) {
  if (val === null || val === undefined) return true;
  const s = String(val).trim().toLowerCase();
  return !s || s === 'all' || s === 'all branches' || s === 'consolidated' || s === 'null' || s === 'undefined';
}

/**
 * List Receivable Invoices + Live Settlement Status + AR Summary KPIs.
 */
export async function listReceivableInvoices(companyId, query = {}, branchContext = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    search = '',
    branch = '',
    branchId: queryBranchId = '',
    financialYear = '',
    status = 'ALL',
    tab = 'ALL',
    fromDate = '',
    toDate = '',
    customerLedger = '',
    page = 1,
    limit = 50,
  } = query;

  const filter = { company: compId };
  const andConditions = [];

  // Enforce branch scope: server-resolved branchScope wins when available
  const rawBranchInput = queryBranchId || branch;
  if (branchContext && branchContext.branchScope) {
    if (branchContext.branchScope.isFiltered) {
      filter.branch = branchContext.branchScope.mongoFilter;
    }
  } else if (branchContext && branchContext.isConsolidated === false && branchContext.branchId) {
    filter.branch = new mongoose.Types.ObjectId(branchContext.branchId);
  } else if (!isConsolidatedBranchSentinel(rawBranchInput)) {
    const trimmedBranch = String(rawBranchInput).trim();
    if (!mongoose.Types.ObjectId.isValid(trimmedBranch)) {
      const err = new Error('Invalid branch ID format.');
      err.code = 'INVALID_BRANCH_ID';
      err.statusCode = 400;
      throw err;
    }
    filter.branch = new mongoose.Types.ObjectId(trimmedBranch);
  }

  if (customerLedger && mongoose.Types.ObjectId.isValid(customerLedger)) {
    filter.customerLedger = new mongoose.Types.ObjectId(customerLedger);
  }

  let fyApplied = '';
  const companyDoc = await Company.findById(compId).select('financialYearFrom').lean();
  const fyFromDate = companyDoc?.financialYearFrom || null;

  if (financialYear && !isConsolidatedBranchSentinel(financialYear)) {
    const fyMatch = String(financialYear).trim().match(/^(\d{4})(?:-(\d{2,4}))?$/);
    if (!fyMatch) {
      const err = new Error('Invalid financial year format. Expected e.g. 2026-27.');
      err.code = 'INVALID_FINANCIAL_YEAR';
      err.statusCode = 400;
      throw err;
    }
    const startYear = parseInt(fyMatch[1], 10);
    fyApplied = `${startYear}-${String(startYear + 1).slice(-2)}`;
    const sampleDate = new Date(startYear, 6, 1); // July falls inside the FY starting in startYear
    const { start: fyStart, end: fyEnd } = getFinancialYearBounds(sampleDate, fyFromDate);
    andConditions.push({
      $or: [
        { financialYear: fyApplied },
        { financialYear: { $in: ['', null] }, invoiceDate: { $gte: fyStart, $lte: fyEnd } },
      ],
    });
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
  const safeSearch = escapeRegex(search);
  if (safeSearch) {
    const rx = new RegExp(safeSearch, 'i');
    andConditions.push({
      $or: [
        { invoiceNumber: rx },
        { referenceNumber: rx },
        { customerName: rx },
        { customerGstin: rx },
        { narration: rx },
      ],
    });
  }
  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  const rawDocs = await ReceivableInvoice.find(filter)
    .populate('branch', 'name code state gstin')
    .populate('customerLedger', 'name code accountType creditPeriod creditLimit')
    .populate('salesLedger', 'name code')
    .populate('gstConfiguration', 'taxCode taxName gstRate')
    .populate('voucher', 'voucherNumber status')
    .sort({ invoiceDate: -1, createdAt: -1 })
    .lean();

  // Discover distinct financial years present for this company for UI filter options
  const currentFy = getFinancialYearLabel(new Date(), fyFromDate);
  const fySet = new Set([currentFy]);
  for (const d of rawDocs) {
    if (d.financialYear) fySet.add(d.financialYear);
    else if (d.invoiceDate) fySet.add(getFinancialYearLabel(d.invoiceDate, fyFromDate));
  }
  const availableFinancialYears = Array.from(fySet).sort().reverse();

  const enriched = await enrichDocumentsWithSettlementStatus(
    companyId,
    rawDocs,
    'customerLedger',
    'totalAmount'
  );

  const tabCounts = {
    ALL: enriched.filter((d) => d.paymentStatus !== 'Cancelled').length,
    PENDING: enriched.filter((d) => d.status === 'posted' && (d.paymentStatus === 'Pending' || d.paymentStatus === 'Partial')).length,
    OVERDUE: enriched.filter((d) => d.status === 'posted' && d.paymentStatus === 'Overdue').length,
    SETTLED: enriched.filter((d) => d.status === 'posted' && d.paymentStatus === 'Paid').length,
    DRAFT: enriched.filter((d) => d.status === 'draft').length,
    CANCELLED: enriched.filter((d) => d.paymentStatus === 'Cancelled').length,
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
    filtered = filtered.filter((d) => d.paymentStatus === 'Cancelled');
  }

  if (upperStatus !== 'ALL') {
    if (upperStatus === 'PENDING' || upperStatus === 'POSTED') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Pending');
    } else if (upperStatus === 'PARTIAL' || upperStatus === 'PARTIALLY PAID') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Partial');
    } else if (upperStatus === 'OVERDUE') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Overdue');
    } else if (upperStatus === 'PAID') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Paid');
    } else if (upperStatus === 'DRAFT') {
      filtered = filtered.filter((d) => d.status === 'draft');
    } else if (upperStatus === 'CANCELLED') {
      filtered = filtered.filter((d) => d.paymentStatus === 'Cancelled');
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
    const isScopedByBranchOrFy = Boolean(filter.branch || fyApplied);
    if (!isScopedByBranchOrFy) {
      const outReport = await getOutstandingReport(companyId, { type: 'receivable' });
      arSummary.totalReceivables = round2(outReport?.summary?.totalOutstanding || 0);
      arSummary.notDueAmount = round2(outReport?.summary?.notDueAmount || 0);
      arSummary.overdueAmount = round2(outReport?.summary?.overdueAmount || 0);
    } else {
      const postedDocs = enriched.filter((d) => d.status === 'posted');
      let tot = 0;
      let notDue = 0;
      let over = 0;
      for (const d of postedDocs) {
        const bal = round2(d.balanceDue ?? d.totalAmount ?? 0);
        if (bal > 0) {
          tot += bal;
          if ((d.overdueDays || 0) > 0) over += bal;
          else notDue += bal;
        }
      }
      arSummary.totalReceivables = round2(tot);
      arSummary.notDueAmount = round2(notDue);
      arSummary.overdueAmount = round2(over);
    }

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
      const mtdVoucherQuery = {
        company: compId,
        status: 'posted',
        date: { $gte: monthStart, $lte: now },
        'entries.ledger': { $in: Array.from(customerLedgerIdSet).map((id) => new mongoose.Types.ObjectId(id)) },
      };
      if (filter.branch) {
        mtdVoucherQuery.branch = filter.branch;
      }

      const mtdVouchers = await Voucher.find(mtdVoucherQuery)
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
    financialYear: fyApplied || 'ALL',
    availableFinancialYears,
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
    .populate('branch', 'name code address city state stateCode pinCode gstin phone email')
    .populate('customerLedger', 'name code accountType mailingDetails taxDetails creditPeriod creditLimit')
    .populate('customerMaster', 'customerCode customerName gstin pan address addressLine2 city state stateCode pinCode country phone mobile email')
    .populate('salesLedger', 'name code')
    .populate('otherChargesLedger', 'name code')
    .populate('gstConfiguration', 'taxCode taxName gstRate cgstRate sgstRate igstRate')
    .populate({
      path: 'voucher',
      select: 'voucherNumber voucherType status date entries totalDebit totalCredit narration postedAt referenceNumber dueDate',
      populate: [
        { path: 'voucherType', select: 'name category' },
        { path: 'entries.ledger', select: 'name code accountType' },
      ],
    })
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .populate('postedBy', 'name email')
    .populate('cancelledBy', 'name email')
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

  const accountingImpact = doc.voucher
    ? {
        voucherId: doc.voucher._id,
        voucherNumber: doc.voucher.voucherNumber,
        voucherType: doc.voucher.voucherType?.name || 'Sales',
        voucherTypeCategory: doc.voucher.voucherType?.category || 'Sales',
        postingDate: doc.voucher.postedAt || doc.voucher.date || doc.postedAt,
        status: doc.voucher.status,
        totalDebit: doc.voucher.totalDebit || 0,
        totalCredit: doc.voucher.totalCredit || 0,
        narration: doc.voucher.narration || '',
        entries: (doc.voucher.entries || []).map((e) => ({
          ledgerId: e.ledger?._id || e.ledger || null,
          ledgerName: e.ledger?.name || 'Ledger',
          ledgerCode: e.ledger?.code || '',
          type: e.type,
          amount: e.amount || 0,
          debit: e.type === 'Dr' ? e.amount || 0 : 0,
          credit: e.type === 'Cr' ? e.amount || 0 : 0,
          narration: e.narration || '',
        })),
      }
    : null;

  return {
    ...enriched,
    accountingImpact,
    paymentHistory: Array.isArray(enriched.settlementRecords) ? enriched.settlementRecords : [],
  };
}
