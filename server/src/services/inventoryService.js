import mongoose from 'mongoose';
import ItemCategory from '../models/ItemCategory.js';
import UnitOfMeasurement from '../models/UnitOfMeasurement.js';
import Warehouse from '../models/Warehouse.js';
import StockItem from '../models/StockItem.js';
import StockMovement from '../models/StockMovement.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Branch from '../models/Branch.js';
import Company from '../models/Company.js';
import Fpo from '../models/Fpo.js';
import FpoBranchMapping from '../models/FpoBranchMapping.js';
import InventoryVoucher from '../models/InventoryVoucher.js';
import Voucher from '../models/Voucher.js';
import BreederShedFeedDetail from '../models/BreederShedFeedDetail.js';
import BreederVaccinationLog from '../models/BreederVaccinationLog.js';
import BreederUnitConfig from '../models/BreederUnitConfig.js';
import HatcheryConfig from '../models/HatcheryConfig.js';
import OperationalBatch from '../models/OperationalBatch.js';
import Customer from '../models/Customer.js';
import Vendor from '../models/Vendor.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { escapeRegex } from '../utils/regex.js';
import {
  assertDocumentBranchAccess,
  getUserBranchAuthContext,
  validateAndAuthorizeBranch,
  validateCompanyBranch,
} from '../utils/branchAccess.js';
import { PIN_CODE_REGEX } from '../utils/branchProfileUtils.js';
import { GODOWN_TYPES } from '../config/erpDropdowns.js';
import { cleanName } from '../utils/textInput.js';
import { seedCompanyGstLedgers } from './ledgerService.js';
import {
  applyStockMovements,
  assertStockMasters,
  assertStockSufficient,
  removeStockMovements,
  requireQuantity,
} from './stockBalanceService.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { readItemCategoryForm } from './itemCategoryForm.js';
import { itemError, readStockItemForm } from './stockItemForm.js';
import { readUomForm } from './uomForm.js';

/**
 * Seed standard Inventory Masters for a company:
 * - Units of Measurement (PCS, PRS, BOX, NOS, KGS)
 * - Default Warehouse (Main Godown)
 * - Purchase & Sales Trading Ledgers
 * - Optional Initial Stock Items (no legacy Footwear/Accessories/General demo categories)
 */
export async function seedCompanyInventoryMasters(companyId, { seedDemoItems = true } = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);

  // 1. Ensure GST ledgers exist
  await seedCompanyGstLedgers(companyId);

  // 2. Ensure Sales and Purchase Ledgers exist
  const [salesGroup, purchaseGroup, debtorsGroup, creditorsGroup] = await Promise.all([
    AccountingGroup.findOne({ company: compId, name: 'Sales Accounts' }).lean(),
    AccountingGroup.findOne({ company: compId, name: 'Purchase Accounts' }).lean(),
    AccountingGroup.findOne({ company: compId, name: 'Sundry Debtors' }).lean(),
    AccountingGroup.findOne({ company: compId, name: 'Sundry Creditors' }).lean(),
  ]);

  let salesLedger = await Ledger.findOne({ company: compId, name: 'Sales Account' });
  if (!salesLedger && salesGroup) {
    salesLedger = await Ledger.create({
      company: compId,
      name: 'Sales Account',
      alias: 'Sales A/c',
      code: 'SALES-ACC',
      group: salesGroup._id,
      accountType: 'General Ledger',
      openingBalance: 0,
      openingBalanceType: 'Cr',
      description: 'Default sales revenue ledger for inventory sales',
    });
  }

  let purchaseLedger = await Ledger.findOne({ company: compId, name: 'Purchase Account' });
  if (!purchaseLedger && purchaseGroup) {
    purchaseLedger = await Ledger.create({
      company: compId,
      name: 'Purchase Account',
      alias: 'Purchase A/c',
      code: 'PUR-ACC',
      group: purchaseGroup._id,
      accountType: 'General Ledger',
      openingBalance: 0,
      openingBalanceType: 'Dr',
      description: 'Default purchase expense ledger for inventory purchases',
    });
  }

  // 3. Ensure a default Customer and Vendor exist for quick party selection
  let defaultCustomer = await Ledger.findOne({ company: compId, accountType: 'Customer' });
  if (!defaultCustomer && debtorsGroup) {
    defaultCustomer = await Ledger.create({
      company: compId,
      name: 'Standard Customer',
      alias: 'Regular Client',
      code: 'CUST-001',
      group: debtorsGroup._id,
      accountType: 'Customer',
      openingBalance: 0,
      openingBalanceType: 'Dr',
      creditLimit: 100000,
    });
  }

  let defaultVendor = await Ledger.findOne({ company: compId, accountType: 'Vendor' });
  if (!defaultVendor && creditorsGroup) {
    defaultVendor = await Ledger.create({
      company: compId,
      name: 'Standard Supplier',
      alias: 'Main Supplier',
      code: 'VEND-001',
      group: creditorsGroup._id,
      accountType: 'Vendor',
      openingBalance: 0,
      openingBalanceType: 'Cr',
    });
  }

  // 4. Seed Standard Units of Measurement (UOM)
  const defaultUoms = [
    { name: 'Pairs', symbol: 'PRS', code: 'UOM-001', uomType: 'Quantity', decimalPlaces: 0 },
    { name: 'Pieces', symbol: 'PCS', code: 'UOM-002', uomType: 'Quantity', decimalPlaces: 0 },
    { name: 'Boxes', symbol: 'BOX', code: 'UOM-003', uomType: 'Packaging', decimalPlaces: 0 },
    { name: 'Numbers', symbol: 'NOS', code: 'UOM-004', uomType: 'Quantity', decimalPlaces: 0 },
    { name: 'Kilograms', symbol: 'KGS', code: 'UOM-005', uomType: 'Weight', decimalPlaces: 2 },
  ];

  const uomMap = new Map();
  for (const u of defaultUoms) {
    let doc = await UnitOfMeasurement.findOne({ company: compId, symbol: u.symbol });
    if (!doc) {
      // A unit made in the UOM Master may already have this code
      const code = (await UnitOfMeasurement.exists({ company: compId, code: u.code }))
        ? (await allocateNextCode({ companyId, branchId: null, ...MASTER_CODE_CONFIG.UnitOfMeasurement, model: UnitOfMeasurement })).code
        : u.code;
      doc = await UnitOfMeasurement.create({ company: compId, ...u, code });
    }
    uomMap.set(u.symbol, doc);
  }

  // 5. Seed Default Warehouses / Godowns (attached to branches if branch exists)
  const branch = await Branch.findOne({ company: compId, status: 'active' });
  let defaultWarehouse = await Warehouse.findOne({ company: compId, isDefault: true });
  if (!defaultWarehouse) {
    defaultWarehouse = await Warehouse.create({
      company: compId,
      branch: branch ? branch._id : null,
      name: branch ? `${branch.name} Godown` : 'Main Central Godown',
      code: 'WH-001',
      address: 'Central Warehouse Depot',
      isDefault: true,
      status: 'active',
    });
  }

  // 6. Seed Initial Stock Items (optional demo items; never recreate removed legacy categories)
  const pairsUom = uomMap.get('PRS') || uomMap.get('PCS');

  const defaultItems = [
    {
      name: 'Leather Formal Shoes (Black)',
      code: 'SKU-SHOE-001',
      category: null,
      uom: pairsUom?._id || null,
      hsnCode: '6403',
      gstRate: 18,
      defaultWarehouse: defaultWarehouse._id,
      purchaseAccount: purchaseLedger?._id || null,
      salesAccount: salesLedger?._id || null,
      standardPurchaseRate: 1200,
      standardSellingRate: 1800,
      openingStock: 100,
      openingRate: 1200,
      currentStock: 100,
    },
    {
      name: 'Sports Running Shoes (Blue)',
      code: 'SKU-SHOE-002',
      category: null,
      uom: pairsUom?._id || null,
      hsnCode: '6404',
      gstRate: 12,
      defaultWarehouse: defaultWarehouse._id,
      purchaseAccount: purchaseLedger?._id || null,
      salesAccount: salesLedger?._id || null,
      standardPurchaseRate: 800,
      standardSellingRate: 1400,
      openingStock: 150,
      openingRate: 800,
      currentStock: 150,
    },
    {
      name: 'Casual Canvas Sneakers',
      code: 'SKU-SHOE-003',
      category: null,
      uom: pairsUom?._id || null,
      hsnCode: '6404',
      gstRate: 12,
      defaultWarehouse: defaultWarehouse._id,
      purchaseAccount: purchaseLedger?._id || null,
      salesAccount: salesLedger?._id || null,
      standardPurchaseRate: 600,
      standardSellingRate: 999,
      openingStock: 80,
      openingRate: 600,
      currentStock: 80,
    },
  ];

  if (seedDemoItems) {
    for (const itm of defaultItems) {
      const existing = await StockItem.findOne({ company: compId, code: itm.code });
      if (!existing) {
        await StockItem.create({
          company: compId,
          ...itm,
        });
      }
    }
  }

  return true;
}

/**
 * Fetch all inventory masters required for the integrated voucher screen:
 * Items, Categories, UOMs, Warehouses, and Parties
 */
export async function getInventoryMasters(companyId, branchId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);

  // Auto-seed structural masters (UOMs, categories, warehouses, trading ledgers) without re-seeding demo stock items
  await seedCompanyInventoryMasters(companyId, { seedDemoItems: false });

  const [items, categories, uoms, warehouses, parties, accounts] = await Promise.all([
    StockItem.find({ company: compId, status: 'active' })
      .populate('category', 'name code')
      .populate('uom', 'name symbol decimalPlaces')
      .populate('defaultWarehouse', 'name code')
      .populate('purchaseAccount', 'name code')
      .populate('salesAccount', 'name code')
      .sort({ name: 1 })
      .lean(),
    ItemCategory.find({ company: compId, status: 'active' }).sort({ name: 1 }).lean(),
    UnitOfMeasurement.find({ company: compId, status: 'active' }).sort({ symbol: 1 }).lean(),
    Warehouse.find({ company: compId, status: 'active' })
      .populate('branch', 'name code district state country pinCode fpoId fpoCode fpoName')
      .populate('fpoId', 'fpoCode fpoName status')
      .sort({ isDefault: -1, name: 1 })
      .lean(),
    Ledger.find({
      company: compId,
      accountType: { $in: ['Customer', 'Vendor', 'Cash', 'Bank'] },
      isActive: true,
    })
      .populate('group', 'name nature')
      .sort({ name: 1 })
      .lean(),
    Ledger.find({
      company: compId,
      isActive: true,
    })
      .populate('group', 'name nature')
      .sort({ name: 1 })
      .lean(),
  ]);

  // Lookup default sales and purchase ledgers
  const defaultSalesLedger = accounts.find((a) => a.name === 'Sales Account' || a.group?.name === 'Sales Accounts');
  const defaultPurchaseLedger = accounts.find((a) => a.name === 'Purchase Account' || a.group?.name === 'Purchase Accounts');

  return {
    items,
    categories,
    uoms,
    warehouses,
    parties,
    defaultSalesLedgerId: defaultSalesLedger?._id || null,
    defaultPurchaseLedgerId: defaultPurchaseLedger?._id || null,
  };
}

/**
 * Calculate line item math:
 * Gross = Qty * Rate
 * Discount = % or fixed amount
 * Taxable = Gross - Discount
 * GST = Taxable * Rate / 100
 * Split = CGST + SGST (intra-state) or IGST (inter-state)
 */
export function calculateInventoryRow(row, isInterstate = false) {
  const quantity = Math.max(0, Number(row.quantity || 0));
  const rate = Math.max(0, Number(row.rate || 0));
  const gross = Math.round(quantity * rate * 100) / 100;

  const discountVal = Math.max(0, Number(row.discount || 0));
  let discountAmount = 0;
  if (row.discountType === 'amount') {
    discountAmount = Math.min(gross, discountVal);
  } else {
    // Percent
    discountAmount = Math.round((gross * (discountVal / 100)) * 100) / 100;
  }
  discountAmount = Math.min(gross, discountAmount);

  const taxableAmount = Math.max(0, Math.round((gross - discountAmount) * 100) / 100);
  const gstRate = Math.max(0, Number(row.gstRate || 0));
  const gstAmount = Math.round((taxableAmount * (gstRate / 100)) * 100) / 100;

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (isInterstate) {
    igstAmount = gstAmount;
  } else {
    cgstAmount = Math.round((gstAmount / 2) * 100) / 100;
    sgstAmount = Math.round((gstAmount - cgstAmount) * 100) / 100;
  }

  const totalAmount = Math.round((taxableAmount + gstAmount) * 100) / 100;

  return {
    quantity,
    rate,
    grossAmount: gross,
    discount: discountVal,
    discountType: row.discountType || 'percent',
    discountAmount,
    taxableAmount,
    gstRate,
    gstAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalAmount,
  };
}

/**
 * Generate balanced double-entry accounting entries automatically from inventory items
 */
export async function generateAccountingEntriesFromInventory({
  companyId,
  voucherTypeCategory,
  partyLedgerId,
  inventoryItems = [],
  isInterstate = false,
}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const category = (voucherTypeCategory || '').trim().toLowerCase();

  // If not an inventory-accounting category, return empty
  if (!['purchase', 'sales', 'credit note', 'debit note'].includes(category)) {
    return { entries: [], subtotal: 0, taxTotal: 0, grandTotal: 0 };
  }

  let subtotal = 0;
  let totalCGST = 0;
  let totalSGST = 0;
  let totalIGST = 0;
  let grandTotal = 0;

  for (const item of inventoryItems) {
    const calc = calculateInventoryRow(item, isInterstate);
    subtotal += calc.taxableAmount;
    totalCGST += calc.cgstAmount;
    totalSGST += calc.sgstAmount;
    totalIGST += calc.igstAmount;
    grandTotal += calc.totalAmount;
  }

  subtotal = Math.round(subtotal * 100) / 100;
  totalCGST = Math.round(totalCGST * 100) / 100;
  totalSGST = Math.round(totalSGST * 100) / 100;
  totalIGST = Math.round(totalIGST * 100) / 100;
  const taxTotal = Math.round((totalCGST + totalSGST + totalIGST) * 100) / 100;
  grandTotal = Math.round((subtotal + taxTotal) * 100) / 100;

  if (grandTotal <= 0) {
    return { entries: [], subtotal: 0, taxTotal: 0, grandTotal: 0 };
  }

  // Fetch standard Ledgers for tax and trading
  const ledgers = await Ledger.find({ company: compId, isActive: true }).populate('group', 'name nature').lean();
  const ledgerMap = new Map();
  for (const l of ledgers) {
    ledgerMap.set(l.name.toLowerCase(), l);
  }

  const findLedger = (...names) => {
    for (const n of names) {
      const match = ledgerMap.get(n.toLowerCase());
      if (match) return match;
    }
    return null;
  };

  const purchaseLedger = findLedger('Purchase Account', 'Purchases', 'Raw Material Purchases');
  const salesLedger = findLedger('Sales Account', 'Sales', 'Domestic Sales');
  const inputCgst = findLedger('Input CGST', 'CGST Input');
  const inputSgst = findLedger('Input SGST', 'SGST Input');
  const inputIgst = findLedger('Input IGST', 'IGST Input');
  const outputCgst = findLedger('Output CGST', 'CGST Output');
  const outputSgst = findLedger('Output SGST', 'SGST Output');
  const outputIgst = findLedger('Output IGST', 'IGST Output');

  const partyLedger = partyLedgerId
    ? ledgers.find((l) => l._id.toString() === partyLedgerId.toString())
    : null;

  const entries = [];
  let rowId = 1;

  if (category === 'purchase') {
    // Dr: Purchase Account (Subtotal)
    if (purchaseLedger) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: purchaseLedger._id.toString(),
        ledgerName: purchaseLedger.name,
        group: purchaseLedger.group?._id?.toString() || null,
        debit: subtotal,
        credit: 0,
        amount: subtotal,
        narration: 'Purchases outward inventory items',
      });
    }

    // Dr: Input Taxes
    if (totalCGST > 0 && inputCgst) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: inputCgst._id.toString(),
        ledgerName: inputCgst.name,
        group: inputCgst.group?._id?.toString() || null,
        debit: totalCGST,
        credit: 0,
        amount: totalCGST,
        narration: 'Input CGST on purchases',
      });
    }
    if (totalSGST > 0 && inputSgst) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: inputSgst._id.toString(),
        ledgerName: inputSgst.name,
        group: inputSgst.group?._id?.toString() || null,
        debit: totalSGST,
        credit: 0,
        amount: totalSGST,
        narration: 'Input SGST on purchases',
      });
    }
    if (totalIGST > 0 && inputIgst) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: inputIgst._id.toString(),
        ledgerName: inputIgst.name,
        group: inputIgst.group?._id?.toString() || null,
        debit: totalIGST,
        credit: 0,
        amount: totalIGST,
        narration: 'Input IGST on purchases',
      });
    }

    // Cr: Party / Supplier Account (Grand Total)
    if (partyLedger) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: partyLedger._id.toString(),
        ledgerName: partyLedger.name,
        group: partyLedger.group?._id?.toString() || null,
        debit: 0,
        credit: grandTotal,
        amount: grandTotal,
        narration: `Payable to supplier ${partyLedger.name}`,
      });
    }
  } else if (category === 'sales') {
    // Dr: Party / Customer Account (Grand Total)
    if (partyLedger) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: partyLedger._id.toString(),
        ledgerName: partyLedger.name,
        group: partyLedger.group?._id?.toString() || null,
        debit: grandTotal,
        credit: 0,
        amount: grandTotal,
        narration: `Receivable from customer ${partyLedger.name}`,
      });
    }

    // Cr: Sales Account (Subtotal)
    if (salesLedger) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: salesLedger._id.toString(),
        ledgerName: salesLedger.name,
        group: salesLedger.group?._id?.toString() || null,
        debit: 0,
        credit: subtotal,
        amount: subtotal,
        narration: 'Sales revenue from merchandise',
      });
    }

    // Cr: Output Taxes
    if (totalCGST > 0 && outputCgst) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: outputCgst._id.toString(),
        ledgerName: outputCgst.name,
        group: outputCgst.group?._id?.toString() || null,
        debit: 0,
        credit: totalCGST,
        amount: totalCGST,
        narration: 'Output CGST on sales',
      });
    }
    if (totalSGST > 0 && outputSgst) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: outputSgst._id.toString(),
        ledgerName: outputSgst.name,
        group: outputSgst.group?._id?.toString() || null,
        debit: 0,
        credit: totalSGST,
        amount: totalSGST,
        narration: 'Output SGST on sales',
      });
    }
    if (totalIGST > 0 && outputIgst) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: outputIgst._id.toString(),
        ledgerName: outputIgst.name,
        group: outputIgst.group?._id?.toString() || null,
        debit: 0,
        credit: totalIGST,
        amount: totalIGST,
        narration: 'Output IGST on sales',
      });
    }
  } else if (category === 'credit note') {
    // Sales Return Reversal: Dr Sales Return, Dr Output Tax, Cr Customer
    if (salesLedger) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: salesLedger._id.toString(),
        ledgerName: salesLedger.name,
        group: salesLedger.group?._id?.toString() || null,
        debit: subtotal,
        credit: 0,
        amount: subtotal,
        narration: 'Sales return adjustment',
      });
    }
    if (totalCGST > 0 && outputCgst) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: outputCgst._id.toString(),
        ledgerName: outputCgst.name,
        group: outputCgst.group?._id?.toString() || null,
        debit: totalCGST,
        credit: 0,
        amount: totalCGST,
        narration: 'Output CGST reversal on return',
      });
    }
    if (totalSGST > 0 && outputSgst) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: outputSgst._id.toString(),
        ledgerName: outputSgst.name,
        group: outputSgst.group?._id?.toString() || null,
        debit: totalSGST,
        credit: 0,
        amount: totalSGST,
        narration: 'Output SGST reversal on return',
      });
    }
    if (totalIGST > 0 && outputIgst) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: outputIgst._id.toString(),
        ledgerName: outputIgst.name,
        group: outputIgst.group?._id?.toString() || null,
        debit: totalIGST,
        credit: 0,
        amount: totalIGST,
        narration: 'Output IGST reversal on return',
      });
    }
    if (partyLedger) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: partyLedger._id.toString(),
        ledgerName: partyLedger.name,
        group: partyLedger.group?._id?.toString() || null,
        debit: 0,
        credit: grandTotal,
        amount: grandTotal,
        narration: `Credit allowed to ${partyLedger.name}`,
      });
    }
  } else if (category === 'debit note') {
    // Purchase Return Reversal: Dr Supplier, Cr Purchase, Cr Input Tax
    if (partyLedger) {
      entries.push({
        id: String(rowId++),
        type: 'Dr',
        ledger: partyLedger._id.toString(),
        ledgerName: partyLedger.name,
        group: partyLedger.group?._id?.toString() || null,
        debit: grandTotal,
        credit: 0,
        amount: grandTotal,
        narration: `Debit claim against supplier ${partyLedger.name}`,
      });
    }
    if (purchaseLedger) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: purchaseLedger._id.toString(),
        ledgerName: purchaseLedger.name,
        group: purchaseLedger.group?._id?.toString() || null,
        debit: 0,
        credit: subtotal,
        amount: subtotal,
        narration: 'Purchase return adjustment',
      });
    }
    if (totalCGST > 0 && inputCgst) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: inputCgst._id.toString(),
        ledgerName: inputCgst.name,
        group: inputCgst.group?._id?.toString() || null,
        debit: 0,
        credit: totalCGST,
        amount: totalCGST,
        narration: 'Input CGST reversal on return',
      });
    }
    if (totalSGST > 0 && inputSgst) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: inputSgst._id.toString(),
        ledgerName: inputSgst.name,
        group: inputSgst.group?._id?.toString() || null,
        debit: 0,
        credit: totalSGST,
        amount: totalSGST,
        narration: 'Input SGST reversal on return',
      });
    }
    if (totalIGST > 0 && inputIgst) {
      entries.push({
        id: String(rowId++),
        type: 'Cr',
        ledger: inputIgst._id.toString(),
        ledgerName: inputIgst.name,
        group: inputIgst.group?._id?.toString() || null,
        debit: 0,
        credit: totalIGST,
        amount: totalIGST,
        narration: 'Input IGST reversal on return',
      });
    }
  }

  return {
    entries,
    subtotal,
    taxTotal,
    grandTotal,
  };
}

/**
 * Purchase -> in, Sales -> out, Credit Note (Sales Return) -> in, Debit Note (Purchase Return) -> out.
 * Other categories like Payment, Receipt, Contra do not alter stock.
 */
function getMovementType(voucherCategory) {
  const cat = (voucherCategory || '').toLowerCase();
  if (cat === 'purchase' || cat === 'credit note') return 'in';
  if (cat === 'sales' || cat === 'debit note') return 'out';
  return null;
}

/**
 * Checks the stock rows of an accounting voucher before it is posted: items and warehouses
 * belong to the company, quantities are valid, and no warehouse is left with negative stock.
 *
 * `excludeVoucherId` leaves out the stock already moved by the voucher being replaced.
 * `voucherTotal` (optional) refuses items worth more than the voucher itself.
 */
export async function validateStockAvailability({
  companyId,
  inventoryItems = [],
  voucherCategory,
  excludeVoucherId = null,
  voucherTotal = null,
}) {
  const movementType = getMovementType(voucherCategory);
  const rows = movementType ? inventoryItems || [] : [];
  if (rows.length === 0 && !excludeVoucherId) {
    return { isValid: true };
  }

  const quantities = rows.map((row, i) => requireQuantity(row.quantity, `Item row #${i + 1}: Quantity`));
  if (rows.length > 0) {
    const isRepost = excludeVoucherId
      ? Boolean(await StockMovement.exists({ company: companyId, voucher: excludeVoucherId }))
      : false;
    await assertStockMasters(
      companyId,
      { itemIds: rows.map((r) => r.stockItem), warehouseIds: rows.map((r) => r.warehouse) },
      { requireActive: !isRepost }
    );
  }

  if (voucherTotal !== null) {
    const itemsTotal = rows.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);
    // Up to one rupee may be a round-off entry
    if (itemsTotal > Number(voucherTotal) + 1) {
      const err = new Error(
        `Stock items total ₹${itemsTotal.toFixed(2)} but the voucher total is ₹${Number(voucherTotal).toFixed(2)}. Please correct the items or the entries.`
      );
      err.statusCode = 400;
      err.code = 'ITEMS_TOTAL_MISMATCH';
      throw err;
    }
  }

  await assertStockSufficient(
    companyId,
    rows.map((row, i) => ({
      stockItem: row.stockItem,
      warehouse: row.warehouse,
      quantity: movementType === 'in' ? quantities[i] : -quantities[i],
    })),
    { excludeMovements: excludeVoucherId ? { voucher: excludeVoucherId } : {} }
  );

  return { isValid: true };
}

/**
 * Refuses to cancel or delete a voucher when goods it brought in were already used.
 */
export async function assertInventoryReversible(companyId, voucherId) {
  await assertStockSufficient(companyId, [], {
    excludeMovements: { voucher: voucherId },
    action: 'This voucher cannot be cancelled or deleted.',
  });
}

/**
 * Post inventory movements atomically when a voucher is posted
 */
export async function postInventoryMovements({ companyId, branchId, voucher, voucherCategory }) {
  const compId = new mongoose.Types.ObjectId(companyId);

  // If draft or no inventory items, do not update actual stock movements
  if (voucher.status === 'draft' || !voucher.inventoryItems || voucher.inventoryItems.length === 0) {
    return [];
  }

  const movementType = getMovementType(voucherCategory);
  if (!movementType) {
    return [];
  }

  // First purge any existing stock movements for this voucher (if re-posting/updating)
  await revertInventoryMovements(voucher._id);

  const movements = voucher.inventoryItems.map((item) => {
    const qty = Number(item.quantity || 0);
    const rate = Number(item.rate || 0);
    return {
      company: compId,
      branch: branchId || voucher.branch || null,
      voucher: voucher._id,
      voucherType: voucher.voucherType?._id || voucher.voucherType,
      voucherNumber: voucher.voucherNumber,
      date: voucher.date,
      stockItem: item.stockItem?._id || item.stockItem,
      warehouse: item.warehouse?._id || item.warehouse,
      movementType,
      quantity: qty,
      rate,
      amount: Number(item.taxableAmount || qty * rate),
      status: 'posted',
      narration: item.narration || `${voucherCategory.toUpperCase()} #${voucher.voucherNumber}`,
      createdBy: voucher.createdBy?._id || voucher.createdBy,
    };
  });

  return applyStockMovements(compId, movements);
}

/**
 * Revert stock movements when a voucher is edited, cancelled, or deleted
 */
export async function revertInventoryMovements(voucherId) {
  if (!voucherId || !mongoose.Types.ObjectId.isValid(voucherId)) {
    return;
  }

  await removeStockMovements({ voucher: voucherId });
}

// =========================================================================
// INVENTORY MASTER CRUD WITH CENTRALIZED AUTO-CODE GENERATION
// =========================================================================

async function assertUniqueMasterName(Model, companyId, name, label, excludeId = null) {
  const duplicate = await Model.exists({
    company: companyId,
    name: new RegExp(`^${escapeRegex(name, 200)}$`, 'i'),
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  });
  if (duplicate) {
    const err = new Error(`${label} "${name}" already exists in this company.`);
    err.statusCode = 409;
    err.code = 'DUPLICATE_NAME';
    throw err;
  }
}

function requireMasterNumber(value, label) {
  const num = value === undefined || value === null || value === '' ? 0 : Number(value);
  if (!Number.isFinite(num) || num < 0) {
    const err = new Error(`${label} must be a number and cannot be negative.`);
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  return num;
}

async function assertMasterUnused(label, checks) {
  for (const [Model, filter, usedIn] of checks) {
    if (await Model.exists(filter)) {
      const err = new Error(`${label} is used in ${usedIn} and cannot be deleted. Mark it inactive instead.`);
      err.statusCode = 409;
      err.code = 'MASTER_IN_USE';
      throw err;
    }
  }
}

// --- 1. WAREHOUSE / GODOWN (Org-Wide: GDN-0001) ---
const WAREHOUSE_BRANCH_POPULATE = 'name code district state country pinCode officeAddress address fpoId fpoCode fpoName';
const WAREHOUSE_FPO_POPULATE = 'fpoCode fpoName status';
const MAX_RENT_AGREEMENT_BYTES = 1.5 * 1024 * 1024;
const ALLOWED_AGREEMENT_DATA_URI = /^data:(application\/pdf|image\/png|image\/jpeg|image\/jpg);base64,([A-Za-z0-9+/=\s]+)$/i;

function validationError(message, code = 'VALIDATION_ERROR', statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function normalizeNullableId(val) {
  if (val === undefined || val === null) return null;
  if (typeof val === 'object' && val._id) return String(val._id).trim() || null;
  const str = String(val).trim();
  if (!str || str === 'null' || str === 'undefined') return null;
  return str;
}

async function resolveVerifiedFpoById(companyId, fpoId, { allowInactiveId = null } = {}) {
  if (!mongoose.Types.ObjectId.isValid(fpoId)) {
    throw validationError('Invalid FPO reference format.');
  }

  const fpo = await Fpo.findById(fpoId).select('_id fpoCode fpoName status company').lean();
  if (!fpo) {
    const isCompanyId = await Company.exists({ _id: fpoId });
    if (isCompanyId) {
      throw validationError(
        'A Company ID cannot be stored as fpoId. Select a verified FPO Master record.'
      );
    }
    throw validationError('Selected FPO was not found in FPO Master.', 'NOT_FOUND', 404);
  }

  if (fpo.company && String(fpo.company) !== String(companyId)) {
    throw validationError('Selected FPO belongs to a different company.', 'FORBIDDEN', 403);
  }

  const isSameExistingFpo = allowInactiveId && String(fpo._id) === String(allowInactiveId);
  if (!isSameExistingFpo && fpo.status !== 'active') {
    throw validationError(
      `FPO "${fpo.fpoName}" (${fpo.fpoCode}) is inactive and cannot be selected.`,
      'FPO_INACTIVE',
      400
    );
  }

  return fpo;
}

async function getActiveBranchMappedFpos(companyId, branchId) {
  if (!branchId) return [];
  const rows = await FpoBranchMapping.find({
    company_id: companyId,
    branch_id: branchId,
    status: 'active',
  })
    .populate('fpo_id', '_id fpoCode fpoName status company')
    .sort({ is_primary: -1, effective_from: 1 })
    .lean();

  const seen = new Set();
  const mapped = [];
  for (const row of rows) {
    const fpo = row.fpo_id;
    if (!fpo || fpo.status !== 'active') continue;
    if (fpo.company && String(fpo.company) !== String(companyId)) continue;
    const key = String(fpo._id);
    if (seen.has(key)) continue;
    seen.add(key);
    mapped.push({
      _id: fpo._id,
      fpoCode: fpo.fpoCode,
      fpoName: fpo.fpoName,
      status: fpo.status,
      isPrimary: Boolean(row.is_primary),
      source: 'fpo_branch_mapping',
    });
  }
  return mapped;
}

function serializeBranchSummary(branchDoc) {
  return {
    _id: branchDoc._id,
    code: branchDoc.code,
    name: branchDoc.name,
    address: branchDoc.officeAddress || branchDoc.address || '',
    country: branchDoc.country || 'India',
    state: branchDoc.state || '',
    district: branchDoc.district || branchDoc.city || '',
    pinCode: branchDoc.pinCode || '',
  };
}

async function getBranchesLinkedToFpo(companyId, fpoId, actorReq = null) {
  const cleanFpoId = normalizeNullableId(fpoId);
  if (!cleanFpoId || !mongoose.Types.ObjectId.isValid(cleanFpoId)) return [];

  const branchQuery = { company: companyId, status: 'active' };
  if (actorReq) {
    const branchCtx = getUserBranchAuthContext(actorReq);
    if (!branchCtx.canAccessAllBranches) {
      branchQuery._id = { $in: branchCtx.allowedBranchIds };
    }
  }

  const [mappingRows, allActiveBranches] = await Promise.all([
    FpoBranchMapping.find({
      company_id: companyId,
      fpo_id: cleanFpoId,
      status: 'active',
    })
      .select('branch_id')
      .lean(),
    Branch.find(branchQuery)
      .select('_id code name officeAddress address country state district city pinCode fpoId')
      .sort({ code: 1 })
      .lean(),
  ]);

  const mappedBranchIds = new Set(mappingRows.map((m) => String(m.branch_id)));
  return allActiveBranches
    .filter((b) => mappedBranchIds.has(String(b._id)) || (b.fpoId && String(b.fpoId) === String(cleanFpoId)))
    .map(serializeBranchSummary);
}

async function isBranchLinkedToFpo(companyId, branchDoc, fpoId) {
  if (!branchDoc || !fpoId) return false;
  if (branchDoc.fpoId && String(branchDoc.fpoId) === String(fpoId)) {
    return true;
  }
  const mappingExists = await FpoBranchMapping.exists({
    company_id: companyId,
    fpo_id: fpoId,
    branch_id: branchDoc._id,
    status: 'active',
  });
  return Boolean(mappingExists);
}

function validateAndNormalizeRentAgreement(rawAgreement, isRented, strictGodownValidation) {
  if (!isRented) {
    return null;
  }

  if (!rawAgreement || typeof rawAgreement !== 'object') {
    if (strictGodownValidation) {
      throw validationError('Godown Rent Agreement is mandatory when the Godown is rented.');
    }
    return null;
  }

  const fileName = String(rawAgreement.fileName || '').trim();
  const dataUrl = String(rawAgreement.dataUrl || '').trim();
  const mimeType = String(rawAgreement.mimeType || '').trim().toLowerCase();

  if (!fileName || !dataUrl) {
    if (strictGodownValidation) {
      throw validationError('Godown Rent Agreement is mandatory when the Godown is rented.');
    }
    return null;
  }

  const uriMatch = ALLOWED_AGREEMENT_DATA_URI.exec(dataUrl);
  if (!uriMatch) {
    throw validationError('Godown Rent Agreement must be a valid PDF, PNG, JPG, or JPEG file.');
  }

  const base64Body = uriMatch[2].replace(/\s+/g, '');
  const decodedBytes = Math.floor((base64Body.length * 3) / 4);
  if (decodedBytes > MAX_RENT_AGREEMENT_BYTES) {
    throw validationError('Godown Rent Agreement file size must not exceed 1.5 MB.');
  }

  const resolvedMime = mimeType || uriMatch[1].toLowerCase();
  const parsedDate = rawAgreement.uploadedAt ? new Date(rawAgreement.uploadedAt) : new Date();
  const uploadedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  return {
    fileName: fileName.slice(0, 200),
    mimeType: resolvedMime,
    size: Number(rawAgreement.size) > 0 ? Number(rawAgreement.size) : decodedBytes,
    dataUrl,
    uploadedAt,
  };
}

export async function getWarehouseFpoOptions(companyId, opts = null) {
  const isObj = opts && typeof opts === 'object' && !Array.isArray(opts);
  const branchId = isObj ? opts.branchId : opts;
  const fpoId = isObj ? opts.fpoId : null;
  const actorReq = isObj ? opts.actorReq : null;

  const cleanBranchId = normalizeNullableId(branchId);
  const cleanFpoId = normalizeNullableId(fpoId);
  let branchDoc = null;
  let mappedFpos = [];
  let branchMasterFpo = null;

  if (cleanBranchId) {
    branchDoc = await validateCompanyBranch(companyId, cleanBranchId);
    mappedFpos = await getActiveBranchMappedFpos(companyId, branchDoc._id);

    if (branchDoc.fpoId && mongoose.Types.ObjectId.isValid(branchDoc.fpoId)) {
      const fpo = await Fpo.findById(branchDoc.fpoId)
        .select('_id fpoCode fpoName status company')
        .lean();
      if (fpo && fpo.status === 'active' && (!fpo.company || String(fpo.company) === String(companyId))) {
        branchMasterFpo = {
          _id: fpo._id,
          fpoCode: fpo.fpoCode,
          fpoName: fpo.fpoName,
          status: fpo.status,
          isPrimary: false,
          source: 'branch_fpo_master',
        };
      }
    }
  }

  const branchQuery = { company: companyId, status: 'active' };
  if (actorReq) {
    const branchCtx = getUserBranchAuthContext(actorReq);
    if (!branchCtx.canAccessAllBranches) {
      branchQuery._id = { $in: branchCtx.allowedBranchIds };
    }
  }

  const [companyFpos, activeBranches, activeMappings] = await Promise.all([
    Fpo.find({
      status: 'active',
      $or: [{ company: null }, { company: companyId }],
    })
      .select('_id fpoCode fpoName status')
      .sort({ fpoCode: 1 })
      .lean(),
    Branch.find(branchQuery)
      .select('_id code name officeAddress address country state district city pinCode fpoId')
      .sort({ code: 1 })
      .lean(),
    FpoBranchMapping.find({ company_id: companyId, status: 'active' })
      .select('fpo_id branch_id')
      .lean(),
  ]);

  const fpos = companyFpos.map((f) => ({
    _id: f._id,
    fpoCode: f.fpoCode,
    fpoName: f.fpoName,
    status: f.status,
  }));

  const fpoIdSet = new Set(fpos.map((f) => String(f._id)));
  const branchById = new Map(activeBranches.map((b) => [String(b._id), serializeBranchSummary(b)]));
  const branchesByFpo = {};
  for (const f of fpos) {
    branchesByFpo[String(f._id)] = [];
  }

  const seenPerFpo = new Map();
  const addBranchToFpo = (targetFpoId, bId) => {
    const fKey = String(targetFpoId);
    const bKey = String(bId);
    if (!fpoIdSet.has(fKey) || !branchById.has(bKey)) return;
    if (!seenPerFpo.has(fKey)) seenPerFpo.set(fKey, new Set());
    const set = seenPerFpo.get(fKey);
    if (set.has(bKey)) return;
    set.add(bKey);
    branchesByFpo[fKey].push(branchById.get(bKey));
  };

  for (const m of activeMappings) {
    addBranchToFpo(m.fpo_id, m.branch_id);
  }
  for (const b of activeBranches) {
    if (b.fpoId && fpoIdSet.has(String(b.fpoId))) {
      addBranchToFpo(b.fpoId, b._id);
    }
  }

  let resolutionMode = 'no_fpo_master_link';
  let options = [];
  let defaultFpo = null;

  if (mappedFpos.length === 1) {
    resolutionMode = 'single_mapping';
    options = mappedFpos;
    defaultFpo = mappedFpos[0];
  } else if (mappedFpos.length > 1) {
    resolutionMode = 'multiple_mappings';
    options = mappedFpos;
    defaultFpo = null;
  } else if (branchMasterFpo) {
    resolutionMode = 'branch_fpo_master';
    options = [branchMasterFpo];
    defaultFpo = branchMasterFpo;
  } else {
    options = fpos.map((f) => ({
      ...f,
      isPrimary: false,
      source: 'company_fpo_master',
    }));
  }

  const branches = cleanFpoId
    ? branchesByFpo[cleanFpoId] || (await getBranchesLinkedToFpo(companyId, cleanFpoId, actorReq))
    : [];

  return {
    fpos,
    branchesByFpo,
    branches,
    branch: branchDoc ? serializeBranchSummary(branchDoc) : null,
    resolutionMode,
    requiresSelection: resolutionMode === 'multiple_mappings',
    options,
    defaultFpo,
  };
}

async function resolveWarehouseFpoFields({
  companyId,
  branchDoc,
  incomingFpoId,
  hasFpoIdKey,
  strictGodownValidation,
  existingWarehouse = null,
  branchChanged = false,
}) {
  const existingFpoId = existingWarehouse?.fpoId ? String(existingWarehouse.fpoId) : null;
  const requestedFpoId = normalizeNullableId(incomingFpoId);
  const fpoChanged = hasFpoIdKey && requestedFpoId !== existingFpoId;
  const mappedFpos = branchDoc ? await getActiveBranchMappedFpos(companyId, branchDoc._id) : [];

  if (requestedFpoId) {
    const fpo = await resolveVerifiedFpoById(companyId, requestedFpoId, {
      allowInactiveId: existingFpoId,
    });

    if (mappedFpos.length > 0 && (!existingWarehouse || fpoChanged || branchChanged)) {
      const isMapped = mappedFpos.some((m) => String(m._id) === String(fpo._id));
      if (!isMapped) {
        throw validationError(
          'Selected FPO is not actively mapped to the selected Branch in FPO Branch Mapping.'
        );
      }
    }

    return {
      fpoId: fpo._id,
      fpoCode: (fpo.fpoCode || '').trim().toUpperCase(),
      fpoName: (fpo.fpoName || '').trim(),
    };
  }

  // Explicitly cleared or not supplied
  if (!branchDoc) {
    return { fpoId: null, fpoCode: '', fpoName: '' };
  }

  if (mappedFpos.length === 1) {
    if (hasFpoIdKey && requestedFpoId === null && strictGodownValidation) {
      throw validationError('FPO selection is required for the selected Branch.');
    }
    return {
      fpoId: mappedFpos[0]._id,
      fpoCode: mappedFpos[0].fpoCode,
      fpoName: mappedFpos[0].fpoName,
    };
  }

  if (mappedFpos.length > 1) {
    if (strictGodownValidation) {
      throw validationError(
        'Selected Branch has multiple active FPO mappings. Please select an FPO.'
      );
    }
    return { fpoId: null, fpoCode: '', fpoName: '' };
  }

  // Check if Branch has a verified FPO Master reference (ignore legacy Company IDs)
  if (branchDoc.fpoId && mongoose.Types.ObjectId.isValid(branchDoc.fpoId)) {
    const fpo = await Fpo.findById(branchDoc.fpoId).select('_id fpoCode fpoName status company').lean();
    if (fpo && (!fpo.company || String(fpo.company) === String(companyId))) {
      const sameExisting = existingFpoId && String(fpo._id) === existingFpoId;
      if (fpo.status === 'active' || sameExisting) {
        if (hasFpoIdKey && requestedFpoId === null && strictGodownValidation) {
          throw validationError('FPO selection is required for the selected Branch.');
        }
        return {
          fpoId: fpo._id,
          fpoCode: (fpo.fpoCode || '').trim().toUpperCase(),
          fpoName: (fpo.fpoName || '').trim(),
        };
      }
    }
  }

  return { fpoId: null, fpoCode: '', fpoName: '' };
}

function validateAndNormalizeWarehouseFields({
  isCreate,
  strictGodownValidation,
  data,
  existing = null,
  effectiveBranchId = null,
  effectiveFpoId = null,
}) {
  const hasKey = (k) => Object.prototype.hasOwnProperty.call(data, k) && data[k] !== undefined;

  const address = hasKey('address')
    ? String(data.address || '').trim()
    : isCreate
      ? ''
      : existing?.address || '';
  const godownType = hasKey('godownType')
    ? String(data.godownType || '').trim()
    : isCreate
      ? ''
      : existing?.godownType || '';
  const country = hasKey('country')
    ? String(data.country || '').trim()
    : isCreate
      ? 'India'
      : existing?.country || 'India';
  const state = hasKey('state') || hasKey('stateName')
    ? String(hasKey('state') ? data.state || '' : data.stateName || '').trim()
    : isCreate
      ? ''
      : existing?.state || '';
  const district = hasKey('district')
    ? String(data.district || '').trim()
    : isCreate
      ? ''
      : existing?.district || '';
  const pinCode = hasKey('pinCode') || hasKey('pincode')
    ? String(hasKey('pinCode') ? data.pinCode || '' : data.pincode || '').trim()
    : isCreate
      ? ''
      : existing?.pinCode || '';
  const migrationNote = hasKey('migrationNote')
    ? String(data.migrationNote || '').trim()
    : isCreate
      ? ''
      : existing?.migrationNote || '';
  const isRented = hasKey('isRented')
    ? Boolean(data.isRented)
    : isCreate
      ? false
      : Boolean(existing?.isRented);
  const rawAgreement = hasKey('rentAgreement')
    ? data.rentAgreement
    : isCreate
      ? null
      : existing?.rentAgreement || null;

  if (godownType && !GODOWN_TYPES.includes(godownType)) {
    throw validationError(`Godown Type must be one of: ${GODOWN_TYPES.join(', ')}.`);
  }

  if (pinCode && !PIN_CODE_REGEX.test(pinCode)) {
    throw validationError('Pin Code must be exactly 6 numeric digits.');
  }

  const isLegacyUnassignedEdit =
    !isCreate && !existing?.branch && !existing?.fpoId && !effectiveBranchId && !effectiveFpoId;

  if (strictGodownValidation) {
    if (!effectiveFpoId && !isLegacyUnassignedEdit) {
      throw validationError('FPO Code is required.');
    }
    if (!effectiveBranchId && !isLegacyUnassignedEdit) {
      throw validationError('Branch Code is required.');
    }
    if ((!isLegacyUnassignedEdit || hasKey('godownType')) && !godownType) {
      throw validationError('Godown Type is required.');
    }
    if (!address) {
      throw validationError('Address is required.');
    }

    const requireGeoFields =
      isCreate ||
      !isLegacyUnassignedEdit ||
      hasKey('country') ||
      hasKey('state') ||
      hasKey('stateName') ||
      hasKey('district') ||
      hasKey('pinCode') ||
      hasKey('pincode');

    if (requireGeoFields) {
      if (!country) throw validationError('Country is required.');
      if (!state) throw validationError('State Name is required.');
      if (!district) throw validationError('District is required.');
      if (!pinCode || !PIN_CODE_REGEX.test(pinCode)) {
        throw validationError('Pin Code is required and must be exactly 6 numeric digits.');
      }
    }
  }

  const rentAgreement = validateAndNormalizeRentAgreement(
    rawAgreement,
    isRented,
    strictGodownValidation
  );

  return {
    address,
    godownType,
    country: country || 'India',
    state,
    district,
    pinCode,
    migrationNote,
    isRented,
    rentAgreement,
  };
}

export async function getNextWarehouseCode(companyId) {
  const result = await previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.Warehouse,
    model: Warehouse,
  });
  return result.code;
}

export async function createWarehouse(companyId, data, userId = null, actorReq = null) {
  const name = (data.name || '').trim();
  if (!name) {
    throw validationError('Godown Name is required.');
  }

  await assertUniqueMasterName(Warehouse, companyId, name, 'Godown');

  const branchId = normalizeNullableId(data.branch !== undefined ? data.branch : data.branchId);
  const strictGodownValidation = data.strictGodownValidation === true;

  let branchDoc = null;
  if (branchId) {
    branchDoc = actorReq
      ? await validateAndAuthorizeBranch(actorReq, companyId, branchId, {
          requireActive: true,
          actionLabel: 'create a godown for',
        })
      : await validateCompanyBranch(companyId, branchId, { requireActive: true });
  } else if (actorReq) {
    const branchCtx = getUserBranchAuthContext(actorReq);
    if (!branchCtx.canAccessAllBranches) {
      throw validationError(
        'Access denied. Only administrators with all-branch access can create unassigned central godowns.',
        'FORBIDDEN',
        403
      );
    }
  }

  const hasFpoIdKey = Object.prototype.hasOwnProperty.call(data, 'fpoId');
  const fpoFields = await resolveWarehouseFpoFields({
    companyId,
    branchDoc,
    incomingFpoId: data.fpoId,
    hasFpoIdKey,
    strictGodownValidation,
  });

  if (strictGodownValidation && branchDoc && fpoFields.fpoId) {
    const linked = await isBranchLinkedToFpo(companyId, branchDoc, fpoFields.fpoId);
    if (!linked) {
      throw validationError('Selected Branch does not belong to the selected FPO.');
    }
  }

  const normalizedFields = validateAndNormalizeWarehouseFields({
    isCreate: true,
    strictGodownValidation,
    data,
    effectiveBranchId: branchId,
    effectiveFpoId: fpoFields.fpoId,
  });

  const saved = await saveWithCodeRetry(
    async (assignedCode) => {
      const doc = new Warehouse({
        company: companyId,
        branch: branchId || null,
        name,
        code: assignedCode,
        godownType: normalizedFields.godownType,
        fpoId: fpoFields.fpoId,
        fpoCode: fpoFields.fpoCode,
        fpoName: fpoFields.fpoName,
        address: normalizedFields.address,
        country: normalizedFields.country,
        state: normalizedFields.state,
        district: normalizedFields.district,
        pinCode: normalizedFields.pinCode,
        migrationNote: normalizedFields.migrationNote,
        isRented: normalizedFields.isRented,
        rentAgreement: normalizedFields.rentAgreement,
        isDefault: Boolean(data.isDefault),
        status: data.status === 'inactive' ? 'inactive' : 'active',
        createdBy: userId,
        updatedBy: userId,
      });
      return doc.save();
    },
    () =>
      allocateNextCode({
        companyId,
        branchId: null,
        ...MASTER_CODE_CONFIG.Warehouse,
        model: Warehouse,
      })
  );

  return Warehouse.findById(saved._id)
    .populate('branch', WAREHOUSE_BRANCH_POPULATE)
    .populate('fpoId', WAREHOUSE_FPO_POPULATE)
    .lean();
}

export async function updateWarehouse(companyId, warehouseId, data, userId = null, actorReq = null) {
  const existing = await Warehouse.findOne({ _id: warehouseId, company: companyId });
  if (!existing) {
    throw validationError('Godown not found.', 'NOT_FOUND', 404);
  }

  if (actorReq) {
    assertDocumentBranchAccess(actorReq, existing, 'update godowns for');
  }

  assertCodeImmutable(existing.code, data.code, 'Godown');

  if (data.name !== undefined) {
    const nm = (data.name || '').trim();
    if (!nm) {
      throw validationError('Godown Name is required.');
    }
    if (nm !== existing.name) await assertUniqueMasterName(Warehouse, companyId, nm, 'Godown', existing._id);
    existing.name = nm;
  }

  const hasBranchKey = data.branch !== undefined || data.branchId !== undefined;
  const existingBranchId = existing.branch ? String(existing.branch) : null;
  const nextBranchId = hasBranchKey
    ? normalizeNullableId(data.branch !== undefined ? data.branch : data.branchId)
    : existingBranchId;
  const branchChanged = nextBranchId !== existingBranchId;

  let branchDoc = null;
  if (nextBranchId) {
    branchDoc = actorReq
      ? await validateAndAuthorizeBranch(actorReq, companyId, nextBranchId, {
          requireActive: branchChanged,
          actionLabel: 'update a godown for',
        })
      : await validateCompanyBranch(companyId, nextBranchId, { requireActive: branchChanged });
  } else if (branchChanged && actorReq) {
    const branchCtx = getUserBranchAuthContext(actorReq);
    if (!branchCtx.canAccessAllBranches) {
      throw validationError(
        'Access denied. Only administrators with all-branch access can unassign a godown branch.',
        'FORBIDDEN',
        403
      );
    }
  }

  const strictGodownValidation = data.strictGodownValidation === true;
  const hasFpoIdKey = Object.prototype.hasOwnProperty.call(data, 'fpoId');
  const requestedFpoId = hasFpoIdKey
    ? normalizeNullableId(data.fpoId)
    : existing.fpoId
      ? String(existing.fpoId)
      : null;
  const fpoChanged = hasFpoIdKey && requestedFpoId !== (existing.fpoId ? String(existing.fpoId) : null);

  let resolvedFpoFields = {
    fpoId: existing.fpoId || null,
    fpoCode: existing.fpoCode || '',
    fpoName: existing.fpoName || '',
  };

  if (hasFpoIdKey || branchChanged || strictGodownValidation) {
    resolvedFpoFields = await resolveWarehouseFpoFields({
      companyId,
      branchDoc,
      incomingFpoId: hasFpoIdKey ? data.fpoId : branchChanged ? undefined : existing.fpoId,
      hasFpoIdKey,
      strictGodownValidation,
      existingWarehouse: existing,
      branchChanged,
    });
  }

  if (strictGodownValidation && branchDoc && resolvedFpoFields.fpoId && (branchChanged || fpoChanged || !existing.fpoId)) {
    const linked = await isBranchLinkedToFpo(companyId, branchDoc, resolvedFpoFields.fpoId);
    if (!linked) {
      throw validationError('Selected Branch does not belong to the selected FPO.');
    }
  }

  const normalizedFields = validateAndNormalizeWarehouseFields({
    isCreate: false,
    strictGodownValidation,
    data,
    existing,
    effectiveBranchId: nextBranchId,
    effectiveFpoId: resolvedFpoFields.fpoId,
  });

  if (hasBranchKey) {
    existing.branch = nextBranchId || null;
  }
  existing.fpoId = resolvedFpoFields.fpoId;
  existing.fpoCode = resolvedFpoFields.fpoCode;
  existing.fpoName = resolvedFpoFields.fpoName;
  existing.godownType = normalizedFields.godownType;
  existing.address = normalizedFields.address;
  existing.country = normalizedFields.country;
  existing.state = normalizedFields.state;
  existing.district = normalizedFields.district;
  existing.pinCode = normalizedFields.pinCode;
  existing.migrationNote = normalizedFields.migrationNote;
  existing.isRented = normalizedFields.isRented;
  existing.rentAgreement = normalizedFields.rentAgreement;
  if (data.isDefault !== undefined) existing.isDefault = Boolean(data.isDefault);
  if (data.status && ['active', 'inactive'].includes(data.status)) existing.status = data.status;
  existing.updatedBy = userId;

  await existing.save();
  return Warehouse.findById(existing._id)
    .populate('branch', WAREHOUSE_BRANCH_POPULATE)
    .populate('fpoId', WAREHOUSE_FPO_POPULATE)
    .lean();
}

export async function deleteWarehouse(companyId, warehouseId, actorReq = null) {
  const existing = await Warehouse.findOne({ _id: warehouseId, company: companyId });
  if (!existing) {
    throw validationError('Warehouse not found.', 'NOT_FOUND', 404);
  }
  if (actorReq) {
    assertDocumentBranchAccess(actorReq, existing, 'delete godowns for');
  }
  const id = existing._id;
  await assertMasterUnused(`Warehouse "${existing.name}"`, [
    [StockMovement, { warehouse: id }, 'stock movements'],
    [
      InventoryVoucher,
      {
        $or: [
          { 'items.warehouse': id },
          { 'items.sourceWarehouse': id },
          { 'items.destinationWarehouse': id },
          { sourceWarehouse: id },
          { destinationWarehouse: id },
        ],
      },
      'inventory vouchers',
    ],
    [Voucher, { 'inventoryItems.warehouse': id }, 'accounting vouchers'],
    [StockItem, { defaultWarehouse: id }, 'stock items as their default warehouse'],
    [BreederShedFeedDetail, { godown: id }, 'breeder feed entries'],
    [
      BreederUnitConfig,
      { $or: ['rawMaterial', 'finishedFeed', 'medicalStore', 'eggStorage'].map((f) => ({ [`warehouses.${f}`]: id })) },
      'the breeder unit settings',
    ],
    [
      HatcheryConfig,
      { $or: ['eggColdRoom', 'vaccineStore', 'packingStore', 'docHoldingRoom'].map((f) => ({ [`warehouses.${f}`]: id })) },
      'the hatchery settings',
    ],
    [OperationalBatch, { warehouse: id }, 'operational batches'],
  ]);
  await Warehouse.deleteOne({ _id: warehouseId, company: companyId });
  return { deleted: true, warehouseId, message: `Warehouse "${existing.name}" (${existing.code}) deleted.` };
}

// --- 2. STOCK ITEM (Common Organization-Level: ITM-001) ---
export async function getNextStockItemCode(companyId) {
  const result = await previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.StockItem,
    model: StockItem,
  });
  return result.code;
}

const populateStockItem = (query) =>
  query
    .populate('category', 'name code')
    .populate('uom', 'name symbol code decimalPlaces')
    .populate('uomLargest', 'name symbol code')
    .populate('uomSmallest', 'name symbol code')
    .populate('uomPurchase', 'name symbol code')
    .populate('parentItem', 'name code')
    .populate('defaultWarehouse', 'name code');

async function loadStockItem(companyId, itemId) {
  const item = mongoose.Types.ObjectId.isValid(itemId)
    ? await StockItem.findOne({ _id: itemId, company: companyId })
    : null;
  if (!item) throw itemError('Stock item not found.', 404, 'NOT_FOUND');
  return item;
}

/** Transactions that already refer to an item. Such an item keeps its stock unit and cannot be deleted. */
const itemTransactionChecks = (id) => [
  [StockMovement, { stockItem: id }, 'stock movements'],
  [InventoryVoucher, { 'items.stockItem': id }, 'inventory vouchers'],
  [Voucher, { 'inventoryItems.stockItem': id }, 'accounting vouchers'],
  [BreederShedFeedDetail, { feedItem: id }, 'breeder feed entries'],
  [BreederVaccinationLog, { medicineItem: id }, 'breeder vaccination entries'],
];

async function isStockItemUsed(item) {
  if (item.currentStock || item.openingStock) return true;
  for (const [Model, filter] of itemTransactionChecks(item._id)) {
    if (await Model.exists(filter)) return true;
  }
  return false;
}

/**
 * Without `page` every matching item is returned, as the transaction screens need;
 * with `page` one page and the totals are returned for the Item Master list.
 */
export async function listStockItems(companyId, query = {}) {
  const text = (value) => (typeof value === 'string' ? value.trim() : '');
  const filter = { company: companyId };
  if (text(query.status) && query.status !== 'all') filter.status = text(query.status);
  if (text(query.itemGroup)) filter.itemGroup = text(query.itemGroup);
  if (text(query.category)) {
    if (!mongoose.Types.ObjectId.isValid(query.category)) throw itemError('The category filter is not valid.');
    filter.category = query.category;
  }
  const search = escapeRegex(query.search);
  if (search) filter.$or = ['code', 'name', 'partNo'].map((field) => ({ [field]: { $regex: search, $options: 'i' } }));

  const find = () => populateStockItem(StockItem.find(filter)).sort({ createdAt: -1, _id: -1 });
  if (query.page === undefined) return { items: await find().lean() };

  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const total = await StockItem.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, parseInt(query.page, 10) || 1));
  const items = await find().skip((page - 1) * limit).limit(limit).lean();
  return { items, pagination: { page, limit, total, totalPages } };
}

export async function getStockItem(companyId, itemId) {
  const { _id } = await loadStockItem(companyId, itemId);
  const item = await populateStockItem(StockItem.findById(_id)).lean();
  return { item, isUsed: await isStockItemUsed(item) };
}

export async function createStockItem(companyId, data, userId = null) {
  const fields = await readStockItemForm(companyId, data);
  const code = cleanName(data.code, 'Item Code').toUpperCase();
  if (code && (await StockItem.exists({ company: companyId, code }))) {
    throw itemError(`Item Code "${code}" already exists in this company.`, 409, 'DUPLICATE_CODE');
  }
  await assertUniqueMasterName(StockItem, companyId, fields.name, 'Stock item');
  const openingStock = requireMasterNumber(data.openingStock, 'Opening stock');
  if (fields.isInventoryItem === false && openingStock > 0) {
    throw itemError('An item that is not an Inventory Item cannot have opening stock.');
  }

  const saved = await saveWithCodeRetry(
    async (assignedCode) => {
      const doc = new StockItem({
        ...fields,
        company: companyId,
        code: assignedCode,
        purchaseAccount:
          data.purchaseAccount && mongoose.Types.ObjectId.isValid(data.purchaseAccount) ? data.purchaseAccount : null,
        salesAccount: data.salesAccount && mongoose.Types.ObjectId.isValid(data.salesAccount) ? data.salesAccount : null,
        costingMethod: ['FIFO', 'Weighted Average', 'Standard Cost'].includes(data.costingMethod)
          ? data.costingMethod
          : 'FIFO',
        openingStock,
        openingRate: requireMasterNumber(data.openingRate, 'Opening rate'),
        currentStock: openingStock,
        createdBy: userId,
        updatedBy: userId,
      });
      return doc.save();
    },
    () =>
      allocateNextCode({
        companyId,
        branchId: null,
        ...MASTER_CODE_CONFIG.StockItem,
        model: StockItem,
      })
  );

  return populateStockItem(StockItem.findById(saved._id)).lean();
}

export async function updateStockItem(companyId, itemId, data, userId = null) {
  // The lock keeps stock from being posted between the checks below and the save
  return withCompanyBooksLock(companyId, async () => {
    const existing = await loadStockItem(companyId, itemId);
    assertCodeImmutable(existing.code, data.code, 'Stock Item');
    const fields = await readStockItemForm(companyId, data, existing);

    if (fields.name !== undefined && fields.name !== existing.name) {
      await assertUniqueMasterName(StockItem, companyId, fields.name, 'Stock item', existing._id);
    }
    if (fields.uom && existing.uom && String(fields.uom) !== String(existing.uom) && (await isStockItemUsed(existing))) {
      throw itemError(
        `UOM Stock of "${existing.name}" cannot be changed because the item is already used: its quantities are in the old unit.`,
        409,
        'STOCK_UOM_LOCKED'
      );
    }
    if (fields.isInventoryItem === false && existing.isInventoryItem !== false && existing.currentStock !== 0) {
      throw itemError(`"${existing.name}" still has ${existing.currentStock} in stock and must stay an Inventory Item.`, 409, 'ITEM_HAS_STOCK');
    }

    existing.set({ ...fields, updatedBy: userId });
    await existing.save();
    return populateStockItem(StockItem.findById(existing._id)).lean();
  });
}

export async function deleteStockItem(companyId, itemId) {
  return withCompanyBooksLock(companyId, async () => {
    const existing = await loadStockItem(companyId, itemId);
    const id = existing._id;
    if (existing.currentStock !== 0) {
      throw itemError(
        `Stock item "${existing.name}" still has ${existing.currentStock} in stock and cannot be deleted. Mark it inactive instead.`,
        409,
        'MASTER_IN_USE'
      );
    }
    await assertMasterUnused(`Stock item "${existing.name}"`, [
      ...itemTransactionChecks(id),
      [StockItem, { parentItem: id }, 'other items as their parent item'],
      [Vendor, { mappedStockItemIds: id }, 'supplier profiles'],
      [Customer, { mappedStockItemIds: id }, 'buyer profiles'],
    ]);
    await StockItem.deleteOne({ _id: id, company: companyId });
    return { deleted: true, itemId, message: `Stock item "${existing.name}" (${existing.code}) deleted.` };
  });
}

// --- 3. UNIT OF MEASUREMENT (Common Organization-Level: UOM-001) ---
export async function getNextUomCode(companyId) {
  const result = await previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.UnitOfMeasurement,
    model: UnitOfMeasurement,
  });
  return result.code;
}

const populateUom = (query) => query.populate('baseUom', 'name symbol code status');

async function loadUom(companyId, uomId) {
  const uom = mongoose.Types.ObjectId.isValid(uomId)
    ? await UnitOfMeasurement.findOne({ _id: uomId, company: companyId })
    : null;
  if (!uom) throw itemError('Unit of Measurement not found.', 404, 'NOT_FOUND');
  return uom;
}

async function assertUniqueUom(companyId, { name, symbol }, existing = null) {
  if (symbol !== undefined && symbol !== existing?.symbol) {
    const same = await UnitOfMeasurement.findOne({
      company: companyId,
      symbol: new RegExp(`^${escapeRegex(symbol)}$`, 'i'),
      _id: { $ne: existing?._id },
    }).select('name').lean();
    if (same) throw itemError(`UOM symbol "${symbol}" already exists in this company (${same.name}).`, 409, 'DUPLICATE_SYMBOL');
  }
  if (name !== undefined && name !== existing?.name) {
    await assertUniqueMasterName(UnitOfMeasurement, companyId, name, 'UOM', existing?._id);
  }
}

/**
 * Without `page` all matching units are returned, as the dropdowns need; with `page` one page and the totals are
 * returned for the UOM Master list. `uomType=none` finds the units without a type.
 */
export async function listUoms(companyId, query = {}) {
  const filter = { company: companyId };
  if (['active', 'inactive'].includes(query.status)) filter.status = query.status;
  if (query.uomType === 'none') filter.uomType = { $in: ['', null] };
  else if (typeof query.uomType === 'string' && query.uomType) filter.uomType = query.uomType;
  const search = escapeRegex(query.search);
  if (search) filter.$or = ['code', 'name', 'symbol'].map((field) => ({ [field]: { $regex: search, $options: 'i' } }));

  const find = () => populateUom(UnitOfMeasurement.find(filter)).sort({ createdAt: -1, _id: -1 });
  if (query.page === undefined) return { uoms: await find().lean() };

  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const total = await UnitOfMeasurement.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, parseInt(query.page, 10) || 1));
  const uoms = await find().skip((page - 1) * limit).limit(limit).lean();
  return { uoms, pagination: { page, limit, total, totalPages } };
}

export async function getUom(companyId, uomId) {
  const { _id } = await loadUom(companyId, uomId);
  return populateUom(UnitOfMeasurement.findById(_id)).lean();
}

export async function createUom(companyId, data, userId = null) {
  // The lock keeps two requests from saving the same symbol or a circular conversion at the same moment
  return withCompanyBooksLock(companyId, async () => {
    const fields = await readUomForm(companyId, data);
    const code = cleanName(data.code, 'UOM Code').toUpperCase();
    if (code && (await UnitOfMeasurement.exists({ company: companyId, code }))) {
      throw itemError(`UOM Code "${code}" already exists in this company.`, 409, 'DUPLICATE_CODE');
    }
    await assertUniqueUom(companyId, fields);

    const saved = await saveWithCodeRetry(
      (assignedCode) =>
        new UnitOfMeasurement({ ...fields, company: companyId, code: assignedCode, createdBy: userId, updatedBy: userId }).save(),
      () =>
        allocateNextCode({
          companyId,
          branchId: null,
          ...MASTER_CODE_CONFIG.UnitOfMeasurement,
          model: UnitOfMeasurement,
        })
    );
    return getUom(companyId, saved._id);
  });
}

export async function updateUom(companyId, uomId, data, userId = null) {
  return withCompanyBooksLock(companyId, async () => {
    const existing = await loadUom(companyId, uomId);
    assertCodeImmutable(existing.code, data.code, 'Unit of Measurement');
    const fields = await readUomForm(companyId, data, existing);
    await assertUniqueUom(companyId, fields, existing);
    existing.set({ ...fields, updatedBy: userId });
    await existing.save();
    return getUom(companyId, existing._id);
  });
}

export async function deleteUom(companyId, uomId) {
  return withCompanyBooksLock(companyId, async () => {
    const existing = await loadUom(companyId, uomId);
    const id = existing._id;
    await assertMasterUnused(`Unit "${existing.name}"`, [
      [StockItem, { $or: ['uom', 'uomLargest', 'uomSmallest', 'uomPurchase'].map((field) => ({ [field]: id })) }, 'stock items'],
      [UnitOfMeasurement, { baseUom: id }, 'other units as their base UOM'],
    ]);
    await UnitOfMeasurement.deleteOne({ _id: id, company: companyId });
    return { deleted: true, uomId, message: `UOM "${existing.name}" (${existing.code || existing.symbol}) deleted.` };
  });
}

// --- 4. ITEM CATEGORY (Common Organization-Level: ICAT-001) ---
export async function getNextItemCategoryCode(companyId) {
  const result = await previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.ItemCategory,
    model: ItemCategory,
  });
  return result.code;
}

const populateItemCategory = (query) =>
  query.populate({ path: 'parent', select: 'name code status parent', populate: { path: 'parent', select: 'name code status' } });

async function loadItemCategory(companyId, catId) {
  const category = mongoose.Types.ObjectId.isValid(catId)
    ? await ItemCategory.findOne({ _id: catId, company: companyId })
    : null;
  if (!category) throw itemError('Item category not found.', 404, 'NOT_FOUND');
  return category;
}

/**
 * Every category comes with its parent, and the parent with the grand parent. Without `page` all matching categories
 * are returned, as the dropdowns need; with `page` one page and the totals are returned for the Item Category Master list.
 */
export async function listItemCategories(companyId, query = {}) {
  const filter = { company: companyId };
  if (['active', 'inactive'].includes(query.status)) filter.status = query.status;
  if (query.parent === 'none') filter.parent = null;
  else if (query.parent) {
    if (!mongoose.Types.ObjectId.isValid(query.parent)) throw itemError('The parent category filter is not valid.');
    filter.parent = query.parent;
  }
  const search = escapeRegex(query.search);
  if (search) filter.$or = ['code', 'name'].map((field) => ({ [field]: { $regex: search, $options: 'i' } }));

  const find = () => populateItemCategory(ItemCategory.find(filter)).sort({ createdAt: -1, _id: -1 });
  if (query.page === undefined) return { categories: await find().lean() };

  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const total = await ItemCategory.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(totalPages, Math.max(1, parseInt(query.page, 10) || 1));
  const categories = await find().skip((page - 1) * limit).limit(limit).lean();
  return { categories, pagination: { page, limit, total, totalPages } };
}

export async function getItemCategory(companyId, catId) {
  const { _id } = await loadItemCategory(companyId, catId);
  return populateItemCategory(ItemCategory.findById(_id)).lean();
}

export async function createItemCategory(companyId, data, userId = null) {
  // The lock keeps two requests from saving the same name or a circular hierarchy at the same moment
  return withCompanyBooksLock(companyId, async () => {
    const fields = await readItemCategoryForm(companyId, data);
    const code = cleanName(data.code, 'Category Code').toUpperCase();
    if (code && (await ItemCategory.exists({ company: companyId, code }))) {
      throw itemError(`Category Code "${code}" already exists in this company.`, 409, 'DUPLICATE_CODE');
    }
    await assertUniqueMasterName(ItemCategory, companyId, fields.name, 'Item category');

    const saved = await saveWithCodeRetry(
      (assignedCode) =>
        new ItemCategory({ ...fields, company: companyId, code: assignedCode, createdBy: userId, updatedBy: userId }).save(),
      () =>
        allocateNextCode({
          companyId,
          branchId: null,
          ...MASTER_CODE_CONFIG.ItemCategory,
          model: ItemCategory,
        })
    );
    return getItemCategory(companyId, saved._id);
  });
}

export async function updateItemCategory(companyId, catId, data, userId = null) {
  return withCompanyBooksLock(companyId, async () => {
    const existing = await loadItemCategory(companyId, catId);
    assertCodeImmutable(existing.code, data.code, 'Item Category');
    const fields = await readItemCategoryForm(companyId, data, existing);
    if (fields.name !== undefined && fields.name !== existing.name) {
      await assertUniqueMasterName(ItemCategory, companyId, fields.name, 'Item category', existing._id);
    }
    existing.set({ ...fields, updatedBy: userId });
    await existing.save();
    return getItemCategory(companyId, existing._id);
  });
}

export async function deleteItemCategory(companyId, catId) {
  return withCompanyBooksLock(companyId, async () => {
    const existing = await loadItemCategory(companyId, catId);
    const id = existing._id;
    await assertMasterUnused(`Item category "${existing.name}"`, [
      [StockItem, { category: id }, 'stock items'],
      [ItemCategory, { parent: id }, 'other categories as their parent'],
      [InventoryVoucher, { 'items.itemCategory': id }, 'inventory vouchers'],
      [Voucher, { 'inventoryItems.itemCategory': id }, 'accounting vouchers'],
      [Vendor, { mappedStockCategoryIds: id }, 'supplier profiles'],
      [Customer, { mappedStockCategoryIds: id }, 'buyer profiles'],
    ]);
    await ItemCategory.deleteOne({ _id: id, company: companyId });
    return { deleted: true, catId, message: `Item category "${existing.name}" (${existing.code}) deleted.` };
  });
}
