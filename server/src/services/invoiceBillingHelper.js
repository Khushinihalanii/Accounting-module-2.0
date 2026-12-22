import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import GstConfiguration from '../models/GstConfiguration.js';
import MasterSequence from '../models/MasterSequence.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import { seedCompanyPredefinedLedgers, seedCompanyGstLedgers } from './ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from './voucherTypeService.js';
import { getPartyOutstanding } from './outstandingService.js';

export const GST_STATE_CODES = [
  { code: '01', name: 'Jammu and Kashmir', abbr: ['JK', 'J&K'] },
  { code: '02', name: 'Himachal Pradesh', abbr: ['HP'] },
  { code: '03', name: 'Punjab', abbr: ['PB'] },
  { code: '04', name: 'Chandigarh', abbr: ['CH'] },
  { code: '05', name: 'Uttarakhand', abbr: ['UK', 'UA'] },
  { code: '06', name: 'Haryana', abbr: ['HR'] },
  { code: '07', name: 'Delhi', abbr: ['DL'] },
  { code: '08', name: 'Rajasthan', abbr: ['RJ'] },
  { code: '09', name: 'Uttar Pradesh', abbr: ['UP'] },
  { code: '10', name: 'Bihar', abbr: ['BR', 'BH'] },
  { code: '11', name: 'Sikkim', abbr: ['SK'] },
  { code: '12', name: 'Arunachal Pradesh', abbr: ['AR'] },
  { code: '13', name: 'Nagaland', abbr: ['NL'] },
  { code: '14', name: 'Manipur', abbr: ['MN'] },
  { code: '15', name: 'Mizoram', abbr: ['MZ'] },
  { code: '16', name: 'Tripura', abbr: ['TR'] },
  { code: '17', name: 'Meghalaya', abbr: ['ML'] },
  { code: '18', name: 'Assam', abbr: ['AS'] },
  { code: '19', name: 'West Bengal', abbr: ['WB'] },
  { code: '20', name: 'Jharkhand', abbr: ['JH'] },
  { code: '21', name: 'Odisha', abbr: ['OD', 'OR'] },
  { code: '22', name: 'Chhattisgarh', abbr: ['CG', 'CT'] },
  { code: '23', name: 'Madhya Pradesh', abbr: ['MP'] },
  { code: '24', name: 'Gujarat', abbr: ['GJ'] },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', abbr: ['DNHDD', 'DD', 'DN'] },
  { code: '27', name: 'Maharashtra', abbr: ['MH'] },
  { code: '29', name: 'Karnataka', abbr: ['KA'] },
  { code: '30', name: 'Goa', abbr: ['GA'] },
  { code: '31', name: 'Lakshadweep', abbr: ['LD'] },
  { code: '32', name: 'Kerala', abbr: ['KL'] },
  { code: '33', name: 'Tamil Nadu', abbr: ['TN'] },
  { code: '34', name: 'Puducherry', abbr: ['PY'] },
  { code: '35', name: 'Andaman and Nicobar Islands', abbr: ['AN'] },
  { code: '36', name: 'Telangana', abbr: ['TS', 'TG'] },
  { code: '37', name: 'Andhra Pradesh', abbr: ['AP'] },
  { code: '38', name: 'Ladakh', abbr: ['LA'] },
  { code: '97', name: 'Other Territory', abbr: ['OT'] },
];

export function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function normalizeIndianState(stateStr = '', gstinStr = '') {
  let rawState = stateStr;
  if (rawState && typeof rawState === 'object') {
    rawState = rawState.name || rawState.code || (Array.isArray(rawState.abbr) ? rawState.abbr[0] : '') || '';
  }
  const cleanState = String(rawState || '').trim();
  const cleanGstin = String(gstinStr || '').trim().toUpperCase();

  if (cleanState) {
    if (/^\d{2}$/.test(cleanState)) {
      const m = GST_STATE_CODES.find((s) => s.code === cleanState);
      if (m) return { code: m.code, name: m.name };
    }
    const rawClean = cleanState.toLowerCase().replace(/[^a-z0-9]/g, '');
    let m = GST_STATE_CODES.find((s) => s.name.toLowerCase().replace(/[^a-z0-9]/g, '') === rawClean);
    if (m) return { code: m.code, name: m.name };

    m = GST_STATE_CODES.find((s) => s.abbr.some((a) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === rawClean));
    if (m) return { code: m.code, name: m.name };

    m = GST_STATE_CODES.find((s) => {
      const sn = s.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return sn && rawClean && (sn.includes(rawClean) || rawClean.includes(sn));
    });
    if (m) return { code: m.code, name: m.name };
  }

  if (cleanGstin.length >= 2) {
    const code = cleanGstin.slice(0, 2);
    if (/^\d{2}$/.test(code)) {
      const m = GST_STATE_CODES.find((s) => s.code === code);
      if (m) return { code: m.code, name: m.name };
    }
  }

  return { code: '', name: cleanState };
}

export function resolveSupplyType({ companyState, companyGstin, branchState, branchGstin, partyState, partyGstin, explicitSupplyType }) {
  if (explicitSupplyType === 'Intrastate' || explicitSupplyType === 'Interstate') {
    const partyNorm = normalizeIndianState(partyState, partyGstin);
    return {
      supplyType: explicitSupplyType,
      placeOfSupplyState: partyNorm.name || partyState || '',
      placeOfSupplyCode: partyNorm.code || '',
    };
  }

  const originNorm = normalizeIndianState(branchState || companyState, branchGstin || companyGstin);
  const partyNorm = normalizeIndianState(partyState, partyGstin);

  let supplyType = 'Intrastate';
  if (originNorm.code && partyNorm.code) {
    supplyType = originNorm.code === partyNorm.code ? 'Intrastate' : 'Interstate';
  } else if (originNorm.name && partyNorm.name) {
    supplyType = originNorm.name.toLowerCase() === partyNorm.name.toLowerCase() ? 'Intrastate' : 'Interstate';
  }

  return {
    supplyType,
    placeOfSupplyState: partyNorm.name || originNorm.name || '',
    placeOfSupplyCode: partyNorm.code || originNorm.code || '',
  };
}

/**
 * Determine Financial Year start/end dates for a company and target date.
 */
export function getFinancialYearBounds(targetDate = new Date(), financialYearFrom = null) {
  const d = new Date(targetDate);
  if (isNaN(d.getTime())) {
    throw new Error('Invalid date provided.');
  }

  let fyMonth = 3; // April
  let fyDay = 1;
  if (financialYearFrom) {
    const fyDate = new Date(financialYearFrom);
    if (!isNaN(fyDate.getTime())) {
      fyMonth = fyDate.getMonth();
      fyDay = fyDate.getDate();
    }
  }

  let start = new Date(d.getFullYear(), fyMonth, fyDay, 0, 0, 0, 0);
  if (d < start) {
    start = new Date(d.getFullYear() - 1, fyMonth, fyDay, 0, 0, 0, 0);
  }
  const end = new Date(start.getFullYear() + 1, fyMonth, fyDay, 0, 0, 0, 0);
  end.setMilliseconds(end.getMilliseconds() - 1);

  return { start, end, fyStartYear: start.getFullYear() };
}

export function getFinancialYearLabel(targetDate = new Date(), financialYearFrom = null) {
  const { fyStartYear } = getFinancialYearBounds(targetDate, financialYearFrom);
  return `${fyStartYear}-${String(fyStartYear + 1).slice(-2)}`;
}

/**
 * Validate company, optional branch, and booksBeginningFrom / financial year boundary.
 */
export async function validateCompanyBranchAndDate(companyId, branchId, docDate) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    const err = new Error('Invalid company ID.');
    err.code = 'INVALID_COMPANY_ID';
    err.statusCode = 400;
    throw err;
  }

  const company = await Company.findById(companyId).lean();
  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  let branch = null;
  if (branchId) {
    if (!mongoose.Types.ObjectId.isValid(branchId)) {
      const err = new Error('Invalid branch ID.');
      err.code = 'INVALID_BRANCH_ID';
      err.statusCode = 400;
      throw err;
    }
    branch = await Branch.findOne({ _id: branchId, company: companyId }).lean();
    if (!branch) {
      const err = new Error('Selected branch does not belong to this company.');
      err.code = 'BRANCH_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
  }

  const parsedDate = docDate ? new Date(docDate) : new Date();
  if (isNaN(parsedDate.getTime())) {
    const err = new Error('Invalid document date provided.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  if (company.booksBeginningFrom) {
    const booksStart = new Date(company.booksBeginningFrom);
    booksStart.setHours(0, 0, 0, 0);
    const dOnly = new Date(parsedDate);
    dOnly.setHours(0, 0, 0, 0);
    if (dOnly < booksStart) {
      const err = new Error(
        `Document date (${dOnly.toISOString().split('T')[0]}) cannot precede company books beginning date (${booksStart.toISOString().split('T')[0]}).`
      );
      err.code = 'DATE_BEFORE_BOOKS_BEGINNING';
      err.statusCode = 400;
      throw err;
    }
  }

  return { company, branch, parsedDate };
}

/**
 * Resolve VoucherType by category ('Sales' or 'Purchase'), seeding defaults if missing.
 */
export async function resolveVoucherTypeByCategory(companyId, categoryName) {
  let vType = await VoucherType.findOne({
    company: companyId,
    category: categoryName,
    isActive: true,
  }).lean();

  if (!vType) {
    await seedCompanyPredefinedVoucherTypes(companyId);
    vType = await VoucherType.findOne({
      company: companyId,
      category: categoryName,
      isActive: true,
    }).lean();
  }

  if (!vType) {
    const err = new Error(`Active "${categoryName}" voucher type not found for this company.`);
    err.code = 'VOUCHER_TYPE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  return vType;
}

/**
 * Resolve standard Output or Input GST ledgers for a company, checking GstConfiguration overrides first.
 */
export async function resolveGstLedgers(companyId, direction = 'output', gstConfigDoc = null) {
  await seedCompanyPredefinedGroups(companyId);
  await seedCompanyPredefinedLedgers(companyId);
  await seedCompanyGstLedgers(companyId);

  const isOutput = direction === 'output';
  const configuredCgstId = isOutput ? gstConfigDoc?.outputCgstLedgerId : gstConfigDoc?.inputCgstLedgerId;
  const configuredSgstId = isOutput ? gstConfigDoc?.outputSgstLedgerId : gstConfigDoc?.inputSgstLedgerId;
  const configuredIgstId = isOutput ? gstConfigDoc?.outputIgstLedgerId : gstConfigDoc?.inputIgstLedgerId;

  const [cgstName, sgstName, igstName] = isOutput
    ? ['Output CGST', 'Output SGST', 'Output IGST']
    : ['Input CGST', 'Input SGST', 'Input IGST'];

  const [cgstFallback, sgstFallback, igstFallback] = await Promise.all([
    configuredCgstId
      ? Ledger.findOne({ _id: configuredCgstId, company: companyId }).lean()
      : Ledger.findOne({ company: companyId, name: cgstName }).collation({ locale: 'en', strength: 2 }).lean(),
    configuredSgstId
      ? Ledger.findOne({ _id: configuredSgstId, company: companyId }).lean()
      : Ledger.findOne({ company: companyId, name: sgstName }).collation({ locale: 'en', strength: 2 }).lean(),
    configuredIgstId
      ? Ledger.findOne({ _id: configuredIgstId, company: companyId }).lean()
      : Ledger.findOne({ company: companyId, name: igstName }).collation({ locale: 'en', strength: 2 }).lean(),
  ]);

  return {
    cgstLedger: cgstFallback,
    sgstLedger: sgstFallback,
    igstLedger: igstFallback,
  };
}

/**
 * Compute normalized line items & tax totals driven by company GstConfiguration rules.
 * Does not hardcode statutory tax rates — derives from the GstConfiguration master or explicit 0%/exempt.
 */
export async function computeLineItemsAndTaxes({
  companyId,
  items = [],
  headerGstConfigId = null,
  isGstExempt = false,
  supplyType = 'Intrastate',
  otherCharges = 0,
  roundOff = 0,
}) {
  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('At least one line item is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // Load any referenced GstConfigurations from DB
  const configIds = new Set();
  if (headerGstConfigId && mongoose.Types.ObjectId.isValid(headerGstConfigId)) {
    configIds.add(headerGstConfigId.toString());
  }
  for (const itm of items) {
    if (itm.gstConfiguration && mongoose.Types.ObjectId.isValid(itm.gstConfiguration)) {
      configIds.add(itm.gstConfiguration.toString());
    }
  }

  const gstConfigMap = new Map();
  if (configIds.size > 0) {
    const configs = await GstConfiguration.find({
      _id: { $in: Array.from(configIds) },
      companyId,
      status: 'Active',
    }).lean();
    configs.forEach((c) => gstConfigMap.set(c._id.toString(), c));
  }

  const headerGstConfig = headerGstConfigId ? gstConfigMap.get(headerGstConfigId.toString()) || null : null;

  const processedItems = [];
  let subtotal = 0;
  let discountTotal = 0;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    const rowNum = i + 1;
    const itemName = String(row.itemName || '').trim();
    const rawDesc = String(row.description || '').trim();
    const desc = rawDesc || itemName;
    if (!desc) {
      const err = new Error(`Line #${rowNum}: Item/Service name or description is required.`);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const qty = Number(row.quantity);
    const rate = Number(row.rate);
    if (isNaN(qty) || qty <= 0) {
      const err = new Error(`Line #${rowNum}: Quantity must be greater than zero.`);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    if (isNaN(rate) || rate < 0) {
      const err = new Error(`Line #${rowNum}: Rate cannot be negative.`);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const grossLine = round2(qty * rate);
    const discPct = Math.max(0, Math.min(100, Number(row.discountPercent) || 0));
    const discAmt =
      row.discountAmount !== undefined && row.discountAmount !== '' && Number(row.discountAmount) > 0 && discPct === 0
        ? Math.min(grossLine, round2(Number(row.discountAmount)))
        : round2((grossLine * discPct) / 100);

    const lineTaxable = Math.max(0, round2(grossLine - discAmt));

    const itemConfig = row.gstConfiguration
      ? gstConfigMap.get(row.gstConfiguration.toString()) || headerGstConfig
      : headerGstConfig;

    let effectiveGstRate = 0;
    let cgstRate = 0;
    let sgstRate = 0;
    let igstRate = 0;

    if (!isGstExempt) {
      if (itemConfig) {
        effectiveGstRate = Number(itemConfig.gstRate) || 0;
        if (supplyType === 'Intrastate') {
          cgstRate = itemConfig.cgstRate > 0 ? Number(itemConfig.cgstRate) : effectiveGstRate / 2;
          sgstRate = itemConfig.sgstRate > 0 ? Number(itemConfig.sgstRate) : effectiveGstRate / 2;
        } else {
          igstRate = itemConfig.igstRate > 0 ? Number(itemConfig.igstRate) : effectiveGstRate;
        }
      } else if (row.gstRate !== undefined && row.gstRate !== null && Number(row.gstRate) > 0) {
        effectiveGstRate = Math.max(0, Math.min(100, Number(row.gstRate)));
        if (supplyType === 'Intrastate') {
          cgstRate = effectiveGstRate / 2;
          sgstRate = effectiveGstRate / 2;
        } else {
          igstRate = effectiveGstRate;
        }
      }
    }

    const cgstAmount = supplyType === 'Intrastate' ? round2((lineTaxable * cgstRate) / 100) : 0;
    const sgstAmount = supplyType === 'Intrastate' ? round2((lineTaxable * sgstRate) / 100) : 0;
    const igstAmount = supplyType === 'Interstate' ? round2((lineTaxable * igstRate) / 100) : 0;
    const gstAmount = round2(cgstAmount + sgstAmount + igstAmount);
    const lineTotal = round2(lineTaxable + gstAmount);

    subtotal = round2(subtotal + grossLine);
    discountTotal = round2(discountTotal + discAmt);
    taxableTotal = round2(taxableTotal + lineTaxable);
    cgstTotal = round2(cgstTotal + cgstAmount);
    sgstTotal = round2(sgstTotal + sgstAmount);
    igstTotal = round2(igstTotal + igstAmount);

    processedItems.push({
      itemName: itemName || desc,
      description: desc,
      hsnSacCode: String(row.hsnSacCode || itemConfig?.hsnSacCode || '').trim(),
      quantity: qty,
      unit: String(row.unit || 'NOS').trim() || 'NOS',
      rate: round2(rate),
      discountPercent: discPct,
      discountAmount: discAmt,
      taxableAmount: lineTaxable,
      gstConfiguration: itemConfig?._id || null,
      gstRate: effectiveGstRate,
      cgstRate,
      cgstAmount,
      sgstRate,
      sgstAmount,
      igstRate,
      igstAmount,
      gstAmount,
      totalAmount: lineTotal,
      salesLedger: row.salesLedger && mongoose.Types.ObjectId.isValid(row.salesLedger) ? row.salesLedger : null,
      purchaseLedger: row.purchaseLedger && mongoose.Types.ObjectId.isValid(row.purchaseLedger) ? row.purchaseLedger : null,
    });
  }

  const gstTotal = round2(cgstTotal + sgstTotal + igstTotal);
  const cleanOtherCharges = Math.max(0, round2(otherCharges));
  const cleanRoundOff = round2(roundOff);
  const totalAmount = Math.max(0, round2(taxableTotal + gstTotal + cleanOtherCharges + cleanRoundOff));

  return {
    processedItems,
    headerGstConfig,
    subtotal,
    discountTotal,
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    gstTotal,
    otherCharges: cleanOtherCharges,
    roundOff: cleanRoundOff,
    totalAmount,
  };
}

/**
 * Peek or allocate next sequential document number (without skipping numbers on preview).
 */
export async function getNextInvoiceOrBillNumber({
  companyId,
  prefix = 'INV',
  targetDate = new Date(),
  financialYearFrom = null,
  model,
  numberField,
  voucherTypeId = null,
  branchId = null,
}) {
  const { fyStartYear } = getFinancialYearBounds(targetDate, financialYearFrom);
  const fyLabel = `${fyStartYear}-${String(fyStartYear + 1).slice(-2)}`;
  const fullPrefix = `${prefix}-${fyLabel}-`;

  const docs = await model
    .find({
      company: companyId,
      [numberField]: new RegExp(`^${fullPrefix}\\d+$`, 'i'),
    })
    .select(`${numberField} numericalNumber`)
    .sort({ numericalNumber: -1 })
    .limit(20)
    .lean();

  let nextNum = 1;
  for (const d of docs) {
    const raw = String(d[numberField] || '');
    const m = raw.match(/(\d+)$/);
    if (m) {
      const parsed = parseInt(m[1], 10);
      if (parsed >= nextNum) nextNum = parsed + 1;
    }
  }

  let candidate = `${fullPrefix}${String(nextNum).padStart(4, '0')}`;

  // Ensure zero collision with Voucher collection too
  while (true) {
    const [docExists, voucherExists] = await Promise.all([
      model.findOne({ company: companyId, [numberField]: candidate }).collation({ locale: 'en', strength: 2 }).lean(),
      voucherTypeId
        ? Voucher.findOne({
            company: companyId,
            branch: branchId || null,
            voucherType: voucherTypeId,
            voucherNumber: candidate,
            status: { $ne: 'cancelled' },
          })
            .collation({ locale: 'en', strength: 2 })
            .lean()
        : null,
    ]);

    if (!docExists && !voucherExists) break;
    nextNum += 1;
    candidate = `${fullPrefix}${String(nextNum).padStart(4, '0')}`;
  }

  return {
    nextNumber: candidate,
    numericalNumber: nextNum,
    prefix: fullPrefix,
  };
}

/**
 * Sanitize optional attachment metadata/dataUrl (capped at 1.5MB binary equivalent).
 */
const SAFE_ATTACHMENT_DATA_URL_RE =
  /^data:(?:application\/pdf|image\/(?:png|jpeg|jpg|webp)|text\/csv|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|application\/vnd\.ms-excel);base64,[A-Za-z0-9+/=]+$/i;

export function sanitizeAttachment(attachment) {
  if (!attachment || !attachment.fileName) return null;
  const dataUrl = String(attachment.dataUrl || '').trim();
  if (dataUrl.length > 2 * 1024 * 1024) {
    const err = new Error('Attachment file exceeds the maximum allowed size (1.5 MB).');
    err.code = 'ATTACHMENT_TOO_LARGE';
    err.statusCode = 400;
    throw err;
  }
  if (dataUrl && !SAFE_ATTACHMENT_DATA_URL_RE.test(dataUrl)) {
    const err = new Error(
      'Unsupported or unsafe attachment format. Allowed types: PDF, PNG, JPG, WEBP, CSV, and Excel.'
    );
    err.code = 'INVALID_ATTACHMENT_TYPE';
    err.statusCode = 400;
    throw err;
  }
  return {
    fileName: String(attachment.fileName).replace(/[/\\<>:"|?*\r\n\0]/g, '_').trim().slice(0, 200),
    mimeType: String(attachment.mimeType || 'application/octet-stream').trim().slice(0, 100),
    size: Number(attachment.size) || 0,
    dataUrl,
    uploadedAt: attachment.uploadedAt ? new Date(attachment.uploadedAt) : new Date(),
  };
}

/**
 * Run a database operation inside a MongoDB multi-document transaction if supported by topology,
 * otherwise execute cleanly without session errors.
 */
export async function runAtomicTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    try {
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result;
    } catch (txErr) {
      const msg = txErr?.message || '';
      if (
        msg.includes('Transaction numbers are only allowed on a replica set') ||
        msg.includes('replica set') ||
        txErr?.code === 20
      ) {
        return await fn(null);
      }
      throw txErr;
    }
  } finally {
    await session.endSession();
  }
}

/**
 * Enrich a list of invoices or vendor bills with live settlement status from outstandingService.
 */
export async function enrichDocumentsWithSettlementStatus(companyId, docs = [], partyField = 'customerLedger', totalField = 'totalAmount') {
  const partyIds = Array.from(
    new Set(
      docs
        .filter((d) => d.status === 'posted' && d[partyField])
        .map((d) => (d[partyField]._id || d[partyField]).toString())
    )
  );

  const maxDocTime = docs.reduce((acc, d) => {
    const dt = new Date(d.invoiceDate || d.billDate || 0).getTime();
    return Number.isFinite(dt) && dt > acc ? dt : acc;
  }, Date.now());
  const asOfQueryDate = new Date(maxDocTime);

  const partyOutstandingMap = new Map();
  await Promise.all(
    partyIds.map(async (pId) => {
      try {
        const out = await getPartyOutstanding(companyId, pId, asOfQueryDate);
        partyOutstandingMap.set(pId, out);
      } catch {
        // Ignore if party outstanding cannot be computed
      }
    })
  );

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  return docs.map((doc) => {
    const totalVal = round2(doc[totalField] || 0);
    if (doc.status === 'draft') {
      return {
        ...doc,
        settledAmount: 0,
        balanceDue: totalVal,
        paymentStatus: 'Draft',
        overdueDays: 0,
        settlementRecords: [],
      };
    }
    if (doc.status === 'cancelled') {
      return {
        ...doc,
        settledAmount: 0,
        balanceDue: 0,
        paymentStatus: 'Cancelled',
        overdueDays: 0,
        settlementRecords: [],
      };
    }

    const pId = (doc[partyField]?._id || doc[partyField])?.toString();
    const partyOut = pId ? partyOutstandingMap.get(pId) : null;
    const voucherIdStr = doc.voucher ? (doc.voucher._id || doc.voucher).toString() : '';

    let matchedBill = null;
    if (partyOut && Array.isArray(partyOut.openBills) && voucherIdStr) {
      matchedBill = partyOut.openBills.find(
        (b) => b.voucherId && b.voucherId.toString() === voucherIdStr
      );
    }

    let balanceDue = 0;
    let settledAmount = totalVal;
    let settlementRecords = [];

    if (matchedBill) {
      balanceDue = round2(matchedBill.remainingAmount);
      settledAmount = round2(matchedBill.settledAmount);
      settlementRecords = matchedBill.settlementRecords || [];
    } else if (partyOut) {
      // If not in openBills (meaning remainingAmount <= 0 and thus excluded from openBills), it is settled!
      balanceDue = 0;
      settledAmount = totalVal;
    } else {
      balanceDue = totalVal;
      settledAmount = 0;
    }

    const due = doc.dueDate ? new Date(doc.dueDate) : null;
    let overdueDays = 0;
    if (due && !isNaN(due.getTime()) && balanceDue > 0) {
      const dueDay = new Date(due);
      dueDay.setHours(0, 0, 0, 0);
      const diff = Math.floor((now.getTime() - dueDay.getTime()) / 86400000);
      if (diff > 0) overdueDays = diff;
    }

    let paymentStatus = 'Pending';
    if (balanceDue <= 0.009) {
      paymentStatus = 'Paid';
    } else if (overdueDays > 0) {
      paymentStatus = 'Overdue';
    } else if (settledAmount > 0.009) {
      paymentStatus = 'Partial';
    }

    return {
      ...doc,
      settledAmount,
      balanceDue,
      paymentStatus,
      overdueDays,
      settlementRecords,
    };
  });
}
