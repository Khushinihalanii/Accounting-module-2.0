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
import { itemError, readStockItemForm } from './stockItemForm.js';

/**
 * Seed standard Inventory Masters for a company:
 * - Categories (e.g. Footwear & Shoes, Accessories)
 * - Units of Measurement (PCS, PRS, BOX, NOS)
 * - Default Warehouse (Main Godown)
 * - Purchase & Sales Trading Ledgers
 * - Initial Stock Items with opening stock for immediate testing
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
    { name: 'Pairs', symbol: 'PRS', code: 'UOM-001', decimalPlaces: 0 },
    { name: 'Pieces', symbol: 'PCS', code: 'UOM-002', decimalPlaces: 0 },
    { name: 'Boxes', symbol: 'BOX', code: 'UOM-003', decimalPlaces: 0 },
    { name: 'Numbers', symbol: 'NOS', code: 'UOM-004', decimalPlaces: 0 },
    { name: 'Kilograms', symbol: 'KGS', code: 'UOM-005', decimalPlaces: 2 },
  ];

  const uomMap = new Map();
  for (const u of defaultUoms) {
    let doc = await UnitOfMeasurement.findOne({ company: compId, symbol: u.symbol });
    if (!doc) {
      doc = await UnitOfMeasurement.create({ company: compId, ...u });
    }
    uomMap.set(u.symbol, doc);
  }

  // 5. Seed Standard Item Categories
  const defaultCategories = [
    { name: 'Footwear & Shoes', code: 'CAT-FOOTWEAR', description: 'Formal, Casual and Sports Footwear' },
    { name: 'Accessories & Polish', code: 'CAT-ACC', description: 'Shoe Polish, Brushes, Laces & Socks' },
    { name: 'General Merchandise', code: 'CAT-GEN', description: 'General retail items' },
  ];

  const catMap = new Map();
  for (const c of defaultCategories) {
    let doc = await ItemCategory.findOne({ company: compId, name: c.name });
    if (!doc) {
      doc = await ItemCategory.create({ company: compId, ...c });
    }
    catMap.set(c.name, doc);
  }

  // 6. Seed Default Warehouses / Godowns (attached to branches if branch exists)
  const branch = await Branch.findOne({ company: compId, isActive: true });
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

  // 7. Seed Initial Stock Items (e.g. for Aakash Boot House)
  const footwearCat = catMap.get('Footwear & Shoes');
  const pairsUom = uomMap.get('PRS') || uomMap.get('PCS');

  const defaultItems = [
    {
      name: 'Leather Formal Shoes (Black)',
      code: 'SKU-SHOE-001',
      category: footwearCat?._id || null,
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
      category: footwearCat?._id || null,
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
      category: footwearCat?._id || null,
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
    Warehouse.find({ company: compId, status: 'active' }).populate('branch', 'name code').sort({ isDefault: -1, name: 1 }).lean(),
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

// --- 1. WAREHOUSE / GODOWN (Unit-Wise: {UNITPREFIX}-WH-001 or WH-001) ---
export async function getNextWarehouseCode(companyId, branchId = null) {
  const result = await previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Warehouse,
    model: Warehouse,
  });
  return result.code;
}

export async function createWarehouse(companyId, data, userId = null) {
  const name = (data.name || '').trim();
  if (!name) {
    const err = new Error('Warehouse name is required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  await assertUniqueMasterName(Warehouse, companyId, name, 'Warehouse');

  const branchId = data.branch || data.branchId || null;
  const saved = await saveWithCodeRetry(
    async (assignedCode) => {
      const doc = new Warehouse({
        company: companyId,
        branch: branchId || null,
        name,
        code: assignedCode,
        address: (data.address || '').trim(),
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
        branchId: branchId || null,
        ...MASTER_CODE_CONFIG.Warehouse,
        model: Warehouse,
      })
  );

  return Warehouse.findById(saved._id).populate('branch', 'name code').lean();
}

export async function updateWarehouse(companyId, warehouseId, data, userId = null) {
  const existing = await Warehouse.findOne({ _id: warehouseId, company: companyId });
  if (!existing) {
    const err = new Error('Warehouse not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  assertCodeImmutable(existing.code, data.code, 'Warehouse');

  if (data.name !== undefined) {
    const nm = (data.name || '').trim();
    if (!nm) {
      const err = new Error('Warehouse name is required.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
    if (nm !== existing.name) await assertUniqueMasterName(Warehouse, companyId, nm, 'Warehouse', existing._id);
    existing.name = nm;
  }
  if (data.branch !== undefined || data.branchId !== undefined) {
    existing.branch = data.branch || data.branchId || null;
  }
  if (data.address !== undefined) existing.address = (data.address || '').trim();
  if (data.isDefault !== undefined) existing.isDefault = Boolean(data.isDefault);
  if (data.status && ['active', 'inactive'].includes(data.status)) existing.status = data.status;
  existing.updatedBy = userId;

  await existing.save();
  return Warehouse.findById(existing._id).populate('branch', 'name code').lean();
}

export async function deleteWarehouse(companyId, warehouseId) {
  const existing = await Warehouse.findOne({ _id: warehouseId, company: companyId });
  if (!existing) {
    const err = new Error('Warehouse not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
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

export async function createUom(companyId, data, userId = null) {
  const name = (data.name || '').trim();
  const symbol = (data.symbol || '').trim().toUpperCase();
  if (!name || !symbol) {
    const err = new Error('UOM name and symbol are required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const saved = await saveWithCodeRetry(
    async (assignedCode) => {
      const doc = new UnitOfMeasurement({
        company: companyId,
        name,
        symbol,
        code: assignedCode,
        decimalPlaces: Math.min(4, Math.max(0, parseInt(data.decimalPlaces, 10) || 0)),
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
        ...MASTER_CODE_CONFIG.UnitOfMeasurement,
        model: UnitOfMeasurement,
      })
  );

  return saved.toObject();
}

export async function updateUom(companyId, uomId, data, userId = null) {
  const existing = await UnitOfMeasurement.findOne({ _id: uomId, company: companyId });
  if (!existing) {
    const err = new Error('Unit of Measurement not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  assertCodeImmutable(existing.code, data.code, 'Unit of Measurement');
  if (data.name !== undefined && data.name.trim()) existing.name = data.name.trim();
  if (data.symbol !== undefined && data.symbol.trim()) existing.symbol = data.symbol.trim().toUpperCase();
  if (data.decimalPlaces !== undefined) {
    existing.decimalPlaces = Math.min(4, Math.max(0, parseInt(data.decimalPlaces, 10) || 0));
  }
  if (data.status && ['active', 'inactive'].includes(data.status)) existing.status = data.status;
  existing.updatedBy = userId;

  await existing.save();
  return existing.toObject();
}

export async function deleteUom(companyId, uomId) {
  const existing = await UnitOfMeasurement.findOne({ _id: uomId, company: companyId });
  if (!existing) {
    const err = new Error('Unit of Measurement not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }
  await assertMasterUnused(`Unit "${existing.name}"`, [
    [StockItem, { $or: ['uom', 'uomLargest', 'uomSmallest', 'uomPurchase'].map((field) => ({ [field]: existing._id })) }, 'stock items'],
  ]);
  await UnitOfMeasurement.deleteOne({ _id: uomId, company: companyId });
  return { deleted: true, uomId, message: `UOM "${existing.name}" (${existing.code || existing.symbol}) deleted.` };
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

export async function createItemCategory(companyId, data, userId = null) {
  const name = (data.name || '').trim();
  if (!name) {
    const err = new Error('Category name is required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const saved = await saveWithCodeRetry(
    async (assignedCode) => {
      const doc = new ItemCategory({
        company: companyId,
        name,
        code: assignedCode,
        parent: data.parent && mongoose.Types.ObjectId.isValid(data.parent) ? data.parent : null,
        description: (data.description || '').trim(),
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
        ...MASTER_CODE_CONFIG.ItemCategory,
        model: ItemCategory,
      })
  );

  return saved.toObject();
}

export async function updateItemCategory(companyId, catId, data, userId = null) {
  const existing = await ItemCategory.findOne({ _id: catId, company: companyId });
  if (!existing) {
    const err = new Error('Item category not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  assertCodeImmutable(existing.code, data.code, 'Item Category');
  if (data.name !== undefined && data.name.trim()) existing.name = data.name.trim();
  if (data.description !== undefined) existing.description = (data.description || '').trim();
  if (data.status && ['active', 'inactive'].includes(data.status)) existing.status = data.status;
  existing.updatedBy = userId;

  await existing.save();
  return existing.toObject();
}

export async function deleteItemCategory(companyId, catId) {
  const existing = await ItemCategory.findOne({ _id: catId, company: companyId });
  if (!existing) {
    const err = new Error('Item category not found.');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }
  await assertMasterUnused(`Item category "${existing.name}"`, [
    [StockItem, { category: existing._id }, 'stock items'],
    [ItemCategory, { parent: existing._id }, 'other categories as their parent'],
  ]);
  await ItemCategory.deleteOne({ _id: catId, company: companyId });
  return { deleted: true, catId, message: `Item category "${existing.name}" (${existing.code}) deleted.` };
}
