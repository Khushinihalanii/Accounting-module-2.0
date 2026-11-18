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
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import VoucherLink from '../src/models/VoucherLink.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyInventoryMasters } from '../src/services/inventoryService.js';
import { seedCompanyGstLedgers, seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';

describe('Inventory Vouchers & Hybrid Linking System End-to-End Tests', () => {
  let authToken;
  let company;
  let branch;
  let stockItem;
  let warehouse1;
  let warehouse2;
  let customerLedger;
  let supplierLedger;
  let salesType;

  before(async () => {
    await connectDB();
    const adminUser = await User.findOne({ email: /admin/i });
    assert.ok(adminUser, 'Admin user must exist');
    authToken = generateToken(adminUser);

    company = await Company.findOne({ name: /Aakash/i });
    assert.ok(company, 'Company Aakash Boot House must exist');

    branch = await Branch.findOne({ company: company._id });

    await seedCompanyPredefinedLedgers(company._id);
    await seedCompanyGstLedgers(company._id);
    await seedCompanyInventoryMasters(company._id);

    stockItem = await StockItem.findOne({ company: company._id });
    assert.ok(stockItem, 'StockItem must exist');

    const warehouses = await Warehouse.find({ company: company._id });
    warehouse1 = warehouses[0];
    if (warehouses.length > 1) {
      warehouse2 = warehouses[1];
    } else {
      warehouse2 = await Warehouse.create({
        company: company._id,
        name: 'Secondary Warehouse',
        code: 'WH-SEC',
        isDefault: false,
      });
    }

    customerLedger = await Ledger.findOne({ company: company._id, accountType: 'Customer' });
    supplierLedger = await Ledger.findOne({ company: company._id, accountType: 'Vendor' });
    salesType = await VoucherType.findOne({ company: company._id, category: 'Sales' });
  });

  after(async () => {
    await disconnectDB();
  });

  let createdReceiptId;
  let createdIssueId;
  let createdTransferId;

  test('1. Create and Post Stock Receipt (Inward Movement)', async () => {
    const initialStock = stockItem.currentStock || 0;

    const receiptPayload = {
      voucherType: 'Stock Receipt',
      voucherNumber: `TEST-REC-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      branch: branch._id,
      party: supplierLedger?._id,
      referenceNumber: 'PO-TEST-100',
      status: 'posted',
      items: [
        {
          stockItem: stockItem._id,
          itemCode: stockItem.code,
          itemName: stockItem.name,
          warehouse: warehouse1._id,
          quantity: 25,
          uom: 'PCS',
          rate: 1000,
          discount: 0,
          discountType: 'percent',
          taxableAmount: 25000,
          gstRate: 18,
          gstAmount: 4500,
          totalAmount: 29500,
        },
      ],
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/inventory-vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(receiptPayload);

    assert.equal(res.status, 201, `Expected 201 Created: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.voucherType, 'Stock Receipt');
    assert.equal(res.body.data.status, 'posted');

    createdReceiptId = res.body.data._id;

    // Check stock was updated
    const updatedItem = await StockItem.findById(stockItem._id);
    assert.equal(updatedItem.currentStock, initialStock + 25);
  });

  test('2. Create and Post Stock Issue (Outward Movement with Stock Check)', async () => {
    const currentItem = await StockItem.findById(stockItem._id);
    const initialStock = currentItem.currentStock;

    const issuePayload = {
      voucherType: 'Stock Issue',
      voucherNumber: `TEST-ISS-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      branch: branch._id,
      party: customerLedger?._id,
      referenceNumber: 'SO-TEST-200',
      status: 'posted',
      items: [
        {
          stockItem: stockItem._id,
          itemCode: stockItem.code,
          itemName: stockItem.name,
          warehouse: warehouse1._id,
          quantity: 10,
          uom: 'PCS',
          rate: 1500,
          discount: 0,
          discountType: 'percent',
          taxableAmount: 15000,
          gstRate: 18,
          gstAmount: 2700,
          totalAmount: 17700,
        },
      ],
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/inventory-vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(issuePayload);

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.voucherType, 'Stock Issue');
    createdIssueId = res.body.data._id;

    // Check stock was decremented
    const updatedItem = await StockItem.findById(stockItem._id);
    assert.equal(updatedItem.currentStock, initialStock - 10);
  });

  test('3. Create and Post Inter-Godown Stock Transfer', async () => {
    const transferPayload = {
      voucherType: 'Stock Transfer',
      voucherNumber: `TEST-TRF-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      branch: branch._id,
      sourceWarehouse: warehouse1._id,
      destinationWarehouse: warehouse2._id,
      status: 'posted',
      items: [
        {
          stockItem: stockItem._id,
          itemCode: stockItem.code,
          itemName: stockItem.name,
          warehouse: warehouse2._id,
          sourceWarehouse: warehouse1._id,
          destinationWarehouse: warehouse2._id,
          quantity: 5,
          uom: 'PCS',
          rate: 1000,
          totalAmount: 5000,
        },
      ],
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/inventory-vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(transferPayload);

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.voucherType, 'Stock Transfer');
    createdTransferId = res.body.data._id;

    // Verify stock movements recorded: one OUT and one IN
    const movements = await StockMovement.find({
      inventoryVoucher: createdTransferId,
    });
    assert.equal(movements.length, 2, 'Should create 2 movements (OUT from WH1, IN to WH2)');
    const outMove = movements.find((m) => m.movementType === 'out');
    const inMove = movements.find((m) => m.movementType === 'in');
    assert.ok(outMove && inMove);
    assert.equal(outMove.warehouse.toString(), warehouse1._id.toString());
    assert.equal(inMove.warehouse.toString(), warehouse2._id.toString());
  });

  test('4. Physical Stock Verification & Stock Reconciliation', async () => {
    const currentItem = await StockItem.findById(stockItem._id);
    const systemQty = currentItem.currentStock;
    const countedQty = systemQty + 2; // Surplus of 2

    const reconPayload = {
      voucherType: 'Stock Reconciliation',
      voucherNumber: `TEST-REC-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      branch: branch._id,
      status: 'posted',
      items: [
        {
          stockItem: stockItem._id,
          itemCode: stockItem.code,
          itemName: stockItem.name,
          warehouse: warehouse1._id,
          systemQuantity: systemQty,
          countedQuantity: countedQty,
          varianceQuantity: 2,
          quantity: 2,
          uom: 'PCS',
          rate: 1000,
          totalAmount: 2000,
        },
      ],
    };

    const res = await request(app)
      .post(`/api/companies/${company._id}/inventory-vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(reconPayload);

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);

    const afterRecon = await StockItem.findById(stockItem._id);
    assert.equal(afterRecon.currentStock, countedQty, 'StockItem current stock should match counted quantity');
  });

  test('5. Manual Linking: Fetch Candidates, Link Vouchers, and Verify Link Register', async () => {
    // Create an unlinked Accounting Sales Voucher
    const salesLedger = await Ledger.findOne({ company: company._id, name: 'Sales Account' });
    const accVoucherRes = await request(app)
      .post(`/api/companies/${company._id}/vouchers`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        voucherTypeId: salesType._id,
        voucherNumber: `TEST-ACC-SALES-${Date.now()}`,
        date: new Date().toISOString().split('T')[0],
        branch: branch._id,
        entries: [
          { ledger: customerLedger._id, type: 'Dr', amount: 17700 },
          { ledger: salesLedger._id, type: 'Cr', amount: 17700 },
        ],
        narration: 'Accounting sales entry for manual linking test',
      });

    assert.equal(accVoucherRes.status, 201);
    const accVoucher = accVoucherRes.body.data;
    assert.ok(accVoucher._id);

    // Get candidate unlinked vouchers
    const candRes = await request(app)
      .get(`/api/companies/${company._id}/voucher-links/candidates?accountingVoucherId=${accVoucher._id}`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(candRes.status, 200);
    assert.equal(candRes.body.success, true);
    assert.ok(Array.isArray(candRes.body.data.inventoryCandidates));

    // Perform manual linking between accVoucher and createdIssueId
    const linkRes = await request(app)
      .post(`/api/companies/${company._id}/voucher-links/link`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        accountingVoucherId: accVoucher._id,
        inventoryVoucherId: createdIssueId,
      });

    assert.equal(linkRes.status, 201);
    assert.equal(linkRes.body.success, true);
    assert.equal(linkRes.body.data.linkType, 'MANUAL');
    assert.equal(linkRes.body.data.status, 'linked');

    const linkId = linkRes.body.data._id;

    // Verify both vouchers updated
    const updatedAcc = await Voucher.findById(accVoucher._id);
    const updatedInv = await InventoryVoucher.findById(createdIssueId);
    assert.equal(updatedAcc.linkingStatus, 'linked');
    assert.equal(updatedInv.linkingStatus, 'linked');
    assert.equal(updatedAcc.linkedInventoryVoucher.toString(), createdIssueId.toString());
    assert.equal(updatedInv.linkedAccountingVoucher.toString(), accVoucher._id.toString());

    // Verify in Link Register
    const regRes = await request(app)
      .get(`/api/companies/${company._id}/voucher-links/register`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(regRes.status, 200);
    assert.equal(regRes.body.success, true);
    const foundLink = regRes.body.data.find((l) => l._id.toString() === linkId.toString());
    assert.ok(foundLink, 'Link must be present in register');

    // Test Unlinking
    const unlinkRes = await request(app)
      .post(`/api/companies/${company._id}/voucher-links/unlink/${linkId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ reason: 'Testing decoupling workflow' });

    assert.equal(unlinkRes.status, 200);
    assert.equal(unlinkRes.body.success, true);

    const revertedAcc = await Voucher.findById(accVoucher._id);
    const revertedInv = await InventoryVoucher.findById(createdIssueId);
    assert.equal(revertedAcc.linkingStatus, 'unlinked');
    assert.equal(revertedInv.linkingStatus, 'unlinked');
    assert.equal(revertedAcc.linkedInventoryVoucher, null);
    assert.equal(revertedInv.linkedAccountingVoucher, null);
  });
});
