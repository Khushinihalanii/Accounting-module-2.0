import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Ledger from '../src/models/Ledger.js';
import Voucher from '../src/models/Voucher.js';
import VoucherType from '../src/models/VoucherType.js';
import StockItem from '../src/models/StockItem.js';
import Warehouse from '../src/models/Warehouse.js';
import StockMovement from '../src/models/StockMovement.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyInventoryMasters } from '../src/services/inventoryService.js';
import { seedCompanyGstLedgers, seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';

describe('Integrated Accounting & Inventory Voucher Tests', () => {
  let authToken;
  let company;
  let branch;
  let purchaseType;
  let salesType;
  let creditNoteType;
  let debitNoteType;
  let paymentType;
  let stockItem;
  let warehouse;
  let vendorLedger;
  let customerLedger;
  let purchaseLedger;
  let salesLedger;
  let inputCgstLedger;
  let inputSgstLedger;
  let outputCgstLedger;
  let outputSgstLedger;
  let cashLedger;

  before(async () => {
    await connectDB();
    const adminUser = await User.findOne({ email: /admin/i });
    authToken = generateToken(adminUser);

    company = await Company.findOne({ name: /Aakash/i });
    assert.ok(company, 'Company Aakash Boot House must exist');

    branch = await Branch.findOne({ company: company._id, code: '002' });
    if (!branch) {
      branch = await Branch.findOne({ company: company._id });
    }

    // Ensure inventory and GST masters seeded
    await seedCompanyPredefinedLedgers(company._id);
    await seedCompanyGstLedgers(company._id);
    await seedCompanyInventoryMasters(company._id);

    // Fetch Voucher Types
    purchaseType = await VoucherType.findOne({ company: company._id, category: 'Purchase' });
    salesType = await VoucherType.findOne({ company: company._id, category: 'Sales' });
    creditNoteType = await VoucherType.findOne({ company: company._id, category: 'Credit Note' });
    debitNoteType = await VoucherType.findOne({ company: company._id, category: 'Debit Note' });
    paymentType = await VoucherType.findOne({ company: company._id, category: 'Payment' });

    assert.ok(purchaseType, 'Purchase voucher type must exist');
    assert.ok(salesType, 'Sales voucher type must exist');

    // Fetch Warehouses & Stock Items
    warehouse = await Warehouse.findOne({ company: company._id });
    assert.ok(warehouse, 'Warehouse must exist');

    stockItem = await StockItem.findOne({ company: company._id, code: 'SKU-SHOE-001' });
    assert.ok(stockItem, 'Leather Formal Shoes must exist');

    // Fetch Ledgers
    vendorLedger = await Ledger.findOne({ company: company._id, accountType: 'Vendor' });
    customerLedger = await Ledger.findOne({ company: company._id, accountType: 'Customer' });
    purchaseLedger = await Ledger.findOne({ company: company._id, name: /Purchase Account/i });
    salesLedger = await Ledger.findOne({ company: company._id, name: /Sales Account/i });
    inputCgstLedger = await Ledger.findOne({ company: company._id, name: /Input CGST/i });
    inputSgstLedger = await Ledger.findOne({ company: company._id, name: /Input SGST/i });
    outputCgstLedger = await Ledger.findOne({ company: company._id, name: /Output CGST/i });
    outputSgstLedger = await Ledger.findOne({ company: company._id, name: /Output SGST/i });
    cashLedger = await Ledger.findOne({ company: company._id, name: /Cash/i }) || await Ledger.findOne({ company: company._id, isSystem: true });

    assert.ok(vendorLedger, 'Vendor ledger must exist');
    assert.ok(customerLedger, 'Customer ledger must exist');
    assert.ok(purchaseLedger, 'Purchase ledger must exist');
    assert.ok(salesLedger, 'Sales ledger must exist');
    assert.ok(inputCgstLedger, 'Input CGST ledger must exist');
    assert.ok(inputSgstLedger, 'Input SGST ledger must exist');
    assert.ok(outputCgstLedger, 'Output CGST ledger must exist');
    assert.ok(outputSgstLedger, 'Output SGST ledger must exist');
    assert.ok(cashLedger, 'Cash ledger must exist');
  });

  after(async () => {
    await disconnectDB();
  });

  test('1. Master Data Integration - GET /api/companies/:companyId/inventory/masters', async () => {
    const res = await request(app)
      .get(`/api/companies/${company._id}/inventory/masters`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data || res.body;
    assert.ok(Array.isArray(data.items));
    assert.ok(data.items.length >= 1);
    assert.ok(Array.isArray(data.warehouses));
    assert.ok(data.warehouses.length >= 1);
    assert.ok(Array.isArray(data.parties));
    assert.ok(data.parties.length >= 1);
    assert.ok(data.defaultPurchaseLedgerId);
    assert.ok(data.defaultSalesLedgerId);
  });

  test('2. Automatic Entry Calculation API - POST /api/companies/:companyId/inventory/calculate-entries', async () => {
    const payload = {
      voucherTypeCategory: 'Purchase',
      partyLedgerId: vendorLedger._id,
      isInterstate: false,
      inventoryItems: [
        {
          stockItem: stockItem._id,
          quantity: 10,
          rate: 1000,
          discount: 0,
          discountType: 'percent',
          gstRate: 18,
        },
      ],
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/inventory/calculate-entries`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(payload);

    assert.equal(res.status, 200);
    const data = res.body.data || res.body;
    assert.equal(data.subtotal, 10000);
    assert.equal(data.taxTotal, 1800);
    assert.equal(data.grandTotal, 11800);
    assert.ok(Array.isArray(data.entries));
    assert.equal(data.entries.length, 4); // Dr Purchase, Dr CGST, Dr SGST, Cr Vendor
  });

  test('3. Purchase Voucher - Atomically increases stock & posts balanced accounting entries', async () => {
    stockItem = await StockItem.findById(stockItem._id);
    const initialStock = stockItem.currentStock;
    const qtyPurchased = 10;
    const rate = 1000;
    const subtotal = qtyPurchased * rate;
    const cgst = 900;
    const sgst = 900;
    const grandTotal = 11800;

    const voucherPayload = {
      voucherType: purchaseType._id,
      voucherNumber: `TEST-PUR-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      referenceNumber: 'BILL-PUR-001',
      status: 'posted',
      branch: branch._id,
      party: vendorLedger._id,
      isInterstate: false,
      inventoryItems: [
        {
          stockItem: stockItem._id,
          itemCode: stockItem.code,
          itemName: stockItem.name,
          warehouse: warehouse._id,
          quantity: qtyPurchased,
          uom: 'PRS',
          rate: rate,
          discount: 0,
          taxableAmount: subtotal,
          gstRate: 18,
          gstAmount: 1800,
          cgstAmount: cgst,
          sgstAmount: sgst,
          igstAmount: 0,
          totalAmount: grandTotal,
        },
      ],
      entries: [
        {
          rowNumber: 1,
          type: 'Dr',
          ledger: purchaseLedger._id,
          amount: subtotal,
          narration: 'Purchase of footwear stock',
        },
        {
          rowNumber: 2,
          type: 'Dr',
          ledger: inputCgstLedger._id,
          amount: cgst,
          narration: 'Input CGST',
        },
        {
          rowNumber: 3,
          type: 'Dr',
          ledger: inputSgstLedger._id,
          amount: sgst,
          narration: 'Input SGST',
        },
        {
          rowNumber: 4,
          type: 'Cr',
          ledger: vendorLedger._id,
          amount: grandTotal,
          narration: 'Payable to supplier',
        },
      ],
      narration: 'Integrated inventory purchase test',
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(voucherPayload);

    assert.equal(res.status, 201, `Failed to post purchase voucher: ${JSON.stringify(res.body)}`);
    const savedVoucher = res.body.data?.voucher || res.body.voucher;
    assert.ok(savedVoucher._id);
    assert.equal(savedVoucher.isIntegrated, true);
    assert.equal(savedVoucher.inventoryItems.length, 1);

    // Verify StockItem currentStock incremented
    const updatedStockItem = await StockItem.findById(stockItem._id);
    assert.equal(updatedStockItem.currentStock, initialStock + qtyPurchased);

    // Verify StockMovement audit trail recorded
    const movements = await StockMovement.find({ voucher: savedVoucher._id });
    assert.equal(movements.length, 1);
    assert.equal(movements[0].movementType, 'in');
    assert.equal(movements[0].quantity, qtyPurchased);
    assert.equal(movements[0].rate, rate);

    stockItem = updatedStockItem;
  });

  test('4. Sales Voucher - Decreases stock, validates outward movement & posts balanced entries', async () => {
    stockItem = await StockItem.findById(stockItem._id);
    const initialStock = stockItem.currentStock;
    const qtySold = 4;
    const rate = 1500;
    const subtotal = qtySold * rate; // 6000
    const cgst = 540;
    const sgst = 540;
    const grandTotal = 7080;

    const voucherPayload = {
      voucherType: salesType._id,
      voucherNumber: `TEST-SAL-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      referenceNumber: 'INV-SAL-001',
      status: 'posted',
      branch: branch._id,
      party: customerLedger._id,
      isInterstate: false,
      inventoryItems: [
        {
          stockItem: stockItem._id,
          itemCode: stockItem.code,
          itemName: stockItem.name,
          warehouse: warehouse._id,
          quantity: qtySold,
          uom: 'PRS',
          rate: rate,
          discount: 0,
          taxableAmount: subtotal,
          gstRate: 18,
          gstAmount: 1080,
          cgstAmount: cgst,
          sgstAmount: sgst,
          igstAmount: 0,
          totalAmount: grandTotal,
        },
      ],
      entries: [
        {
          rowNumber: 1,
          type: 'Dr',
          ledger: customerLedger._id,
          amount: grandTotal,
          narration: 'Receivable from customer',
        },
        {
          rowNumber: 2,
          type: 'Cr',
          ledger: salesLedger._id,
          amount: subtotal,
          narration: 'Sales revenue',
        },
        {
          rowNumber: 3,
          type: 'Cr',
          ledger: outputCgstLedger._id,
          amount: cgst,
          narration: 'Output CGST',
        },
        {
          rowNumber: 4,
          type: 'Cr',
          ledger: outputSgstLedger._id,
          amount: sgst,
          narration: 'Output SGST',
        },
      ],
      narration: 'Integrated inventory sales test',
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(voucherPayload);

    assert.equal(res.status, 201, `Failed to post sales voucher: ${JSON.stringify(res.body)}`);
    const savedVoucher = res.body.data?.voucher || res.body.voucher;

    // Verify StockItem currentStock decremented
    const updatedStockItem = await StockItem.findById(stockItem._id);
    assert.equal(updatedStockItem.currentStock, initialStock - qtySold);

    // Verify StockMovement recorded
    const movements = await StockMovement.find({ voucher: savedVoucher._id });
    assert.equal(movements.length, 1);
    assert.equal(movements[0].movementType, 'out');
    assert.equal(movements[0].quantity, qtySold);

    stockItem = updatedStockItem;
  });

  test('5. Stock Validation - Outward sales with quantity exceeding available stock is rejected', async () => {
    stockItem = await StockItem.findById(stockItem._id);
    const excessiveQty = stockItem.currentStock + 50000;
    const voucherPayload = {
      voucherType: salesType._id,
      voucherNumber: `TEST-EXCESS-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      status: 'posted',
      party: customerLedger._id,
      inventoryItems: [
        {
          stockItem: stockItem._id,
          warehouse: warehouse._id,
          quantity: excessiveQty,
          rate: 1500,
          taxableAmount: excessiveQty * 1500,
          totalAmount: excessiveQty * 1500 * 1.18,
        },
      ],
      entries: [
        {
          rowNumber: 1,
          type: 'Dr',
          ledger: customerLedger._id,
          amount: excessiveQty * 1500 * 1.18,
        },
        {
          rowNumber: 2,
          type: 'Cr',
          ledger: salesLedger._id,
          amount: excessiveQty * 1500 * 1.18,
        },
      ],
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(voucherPayload);

    assert.equal(res.status, 400);
    assert.ok(res.body.error);
    assert.match(res.body.error.message, /insufficient stock/i);
  });

  test('6. Non-Trade Voucher (Payment) - Does not generate unnecessary stock movements', async () => {
    stockItem = await StockItem.findById(stockItem._id);
    const stockBefore = stockItem.currentStock;

    const paymentPayload = {
      voucherType: paymentType._id,
      voucherNumber: `TEST-PMT-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      status: 'posted',
      entries: [
        {
          rowNumber: 1,
          type: 'Dr',
          ledger: vendorLedger._id,
          amount: 2000,
          narration: 'Supplier settlement',
        },
        {
          rowNumber: 2,
          type: 'Cr',
          ledger: cashLedger._id,
          amount: 2000,
          narration: 'Cash outflow',
        },
      ],
      narration: 'Pure financial payment voucher',
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(paymentPayload);

    assert.equal(res.status, 201);
    const savedVoucher = res.body.data?.voucher || res.body.voucher;

    // Verify zero stock movements
    const movements = await StockMovement.find({ voucher: savedVoucher._id });
    assert.equal(movements.length, 0);

    const stockAfter = (await StockItem.findById(stockItem._id)).currentStock;
    assert.equal(stockAfter, stockBefore);
  });

  test('7. Atomic Reversal - Cancelling a posted integrated voucher restores stock', async () => {
    stockItem = await StockItem.findById(stockItem._id);
    const initialStock = stockItem.currentStock;
    const qty = 5;

    const voucherPayload = {
      voucherType: purchaseType._id,
      voucherNumber: `TEST-REVERT-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      status: 'posted',
      party: vendorLedger._id,
      inventoryItems: [
        {
          stockItem: stockItem._id,
          warehouse: warehouse._id,
          quantity: qty,
          rate: 1000,
          taxableAmount: 5000,
          totalAmount: 5000,
        },
      ],
      entries: [
        {
          rowNumber: 1,
          type: 'Dr',
          ledger: purchaseLedger._id,
          amount: 5000,
        },
        {
          rowNumber: 2,
          type: 'Cr',
          ledger: vendorLedger._id,
          amount: 5000,
        },
      ],
    };

    const createRes = await request(app)
      .post(`/api/companies/${company._id}/vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(voucherPayload);

    assert.equal(createRes.status, 201);
    const savedVoucher = createRes.body.data?.voucher || createRes.body.voucher;
    const voucherId = savedVoucher._id;

    // Check stock was increased
    const stockAfterPost = (await StockItem.findById(stockItem._id)).currentStock;
    assert.equal(stockAfterPost, initialStock + qty);

    // Cancel the voucher
    const cancelRes = await request(app)
      .post(`/api/companies/${company._id}/vouchers/${voucherId}/cancel`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ reason: 'Transaction cancelled by user' });

    assert.equal(cancelRes.status, 200);

    // Verify stock was reverted back
    const stockAfterCancel = (await StockItem.findById(stockItem._id)).currentStock;
    assert.equal(stockAfterCancel, initialStock);

    // Verify stock movements were cleaned up
    const activeMovements = await StockMovement.find({ voucher: voucherId });
    assert.equal(activeMovements.length, 0);
  });

  test('8. Stock Summary Report - GET /api/companies/:companyId/inventory/stock-summary', async () => {
    const res = await request(app)
      .get(`/api/companies/${company._id}/inventory/stock-summary`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data || res.body;
    assert.ok(Array.isArray(data.items));
    assert.ok(data.items.length >= 1);
    const shoeItem = data.items.find((i) => i.code === 'SKU-SHOE-001');
    assert.ok(shoeItem);
    assert.ok(shoeItem.currentStock >= 0);
  });
});
