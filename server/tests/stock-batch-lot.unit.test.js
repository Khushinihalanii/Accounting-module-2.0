import test, { describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import mongoose from 'mongoose';

import AuditLog from '../src/models/AuditLog.js';
import Branch from '../src/models/Branch.js';
import Company from '../src/models/Company.js';
import InventoryVoucher, { GOODS_RECEIPT_TYPE } from '../src/models/InventoryVoucher.js';
import StockBatchLot from '../src/models/StockBatchLot.js';
import StockItem from '../src/models/StockItem.js';
import StockMovement from '../src/models/StockMovement.js';
import Vendor from '../src/models/Vendor.js';
import VoucherLink from '../src/models/VoucherLink.js';
import Warehouse from '../src/models/Warehouse.js';
import { approveGoodsReceipt, cancelGoodsReceipt } from '../src/services/goodsReceiptService.js';

const oid = () => new mongoose.Types.ObjectId();

const chainable = (value) => {
  const query = {
    select: () => query,
    populate: () => query,
    sort: () => query,
    limit: () => query,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return query;
};

describe('StockBatchLot Model, InventoryVoucher & GRN Lifecycle Unit Tests', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  test('StockBatchLot schema defines required fields, defaults, enums, and FEFO/FIFO + sourceRefId indexes', () => {
    const companyId = oid();
    const warehouseId = oid();
    const stockItemId = oid();

    const doc = new StockBatchLot({
      company: companyId,
      warehouse: warehouseId,
      stockItem: stockItemId,
      lotNumber: '  LOT-001  ',
      initialQty: 50,
      remainingQty: 50,
      unitCost: 125.5,
    });

    assert.equal(doc.validateSync(), undefined);
    assert.equal(doc.lotNumber, 'LOT-001');
    assert.equal(doc.branch, null);
    assert.equal(doc.manufactureDate, null);
    assert.equal(doc.expiryDate, null);
    assert.equal(doc.sourceType, 'GRN');
    assert.equal(doc.sourceDocId, null);
    assert.equal(doc.sourceRefId, null);
    assert.equal(doc.status, 'active');
    assert.ok(doc.receivedDate instanceof Date);

    const invalidEnum = new StockBatchLot({
      company: companyId,
      warehouse: warehouseId,
      stockItem: stockItemId,
      lotNumber: 'LOT-002',
      initialQty: -1,
      remainingQty: -2,
      unitCost: -5,
      sourceType: 'INVALID',
      status: 'unknown',
    });
    const validation = invalidEnum.validateSync();
    assert.ok(validation.errors.initialQty);
    assert.ok(validation.errors.remainingQty);
    assert.ok(validation.errors.unitCost);
    assert.ok(validation.errors.sourceType);
    assert.ok(validation.errors.status);

    const indexes = StockBatchLot.schema.indexes();
    const fefoIndex = indexes.find(
      ([keys]) =>
        keys.company === 1 &&
        keys.warehouse === 1 &&
        keys.stockItem === 1 &&
        keys.status === 1 &&
        keys.expiryDate === 1 &&
        keys.receivedDate === 1
    );
    assert.ok(fefoIndex, 'FEFO/FIFO compound index must exist on StockBatchLot');

    const sourceRefIndex = indexes.find(([keys]) => keys.company === 1 && keys.sourceRefId === 1);
    assert.ok(sourceRefIndex, 'company + sourceRefId index must exist on StockBatchLot');
    assert.equal(sourceRefIndex[1].unique, true);
    assert.deepEqual(sourceRefIndex[1].partialFilterExpression, { sourceRefId: { $type: 'string', $gt: '' } });
  });

  test('InventoryVoucher supports optional GRN item lot/date fields and header sourceRefId', () => {
    const voucher = new InventoryVoucher({
      company: oid(),
      voucherNumber: 'GRN-0001',
      voucherType: GOODS_RECEIPT_TYPE,
      sourceRefId: '  EXT-GRN-1  ',
      items: [
        {
          stockItem: oid(),
          warehouse: oid(),
          quantity: 10,
          lotNumber: '  BATCH-A ',
          manufactureDate: new Date('2026-01-01T00:00:00Z'),
          expiryDate: new Date('2027-01-01T00:00:00Z'),
        },
      ],
    });

    assert.equal(voucher.validateSync(), undefined);
    assert.equal(voucher.sourceRefId, 'EXT-GRN-1');
    assert.equal(voucher.items[0].lotNumber, 'BATCH-A');
    assert.ok(voucher.items[0].manufactureDate instanceof Date);
    assert.ok(voucher.items[0].expiryDate instanceof Date);

    const indexes = InventoryVoucher.schema.indexes();
    const sourceRefIndex = indexes.find(([keys]) => keys.company === 1 && keys.sourceRefId === 1);
    assert.ok(sourceRefIndex, 'company + sourceRefId index must exist on InventoryVoucher');
    assert.equal(sourceRefIndex[1].unique, true);
    assert.deepEqual(sourceRefIndex[1].partialFilterExpression, { sourceRefId: { $type: 'string', $gt: '' } });
  });

  test('approveGoodsReceipt enforces expiryDate when StockItem.expiryRequired is true', async () => {
    const companyId = oid();
    const branchId = oid();
    const warehouseId = oid();
    const supplierId = oid();
    const itemId = oid();
    const makerId = oid();
    const checkerId = oid();
    const grnId = oid();

    const receiptDoc = {
      _id: grnId,
      company: companyId,
      branch: branchId,
      voucherType: GOODS_RECEIPT_TYPE,
      voucherNumber: 'GRN-0001',
      date: new Date('2026-12-01T00:00:00Z'),
      destinationWarehouse: warehouseId,
      status: 'pending_approval',
      createdBy: makerId,
      items: [
        {
          _id: oid(),
          stockItem: itemId,
          itemName: 'ND Vaccine',
          warehouse: warehouseId,
          receivedQuantity: 10,
          rejectedQuantity: 0,
          quantity: 10,
          rate: 200,
          taxableAmount: 2000,
          lotNumber: 'VAC-01',
          expiryDate: null,
        },
      ],
      goodsReceipt: {
        supplier: supplierId,
        challanNumber: 'DC-1',
        challanDate: new Date('2026-12-01T00:00:00Z'),
        submittedBy: makerId,
        history: [{ action: 'created', by: makerId }, { action: 'submitted', by: makerId }],
      },
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(receiptDoc));
    mock.method(Company, 'findById', () => chainable({ _id: companyId, booksBeginningFrom: new Date('2020-04-01') }));
    mock.method(Branch, 'findOne', () => chainable({ _id: branchId, company: companyId, status: 'active' }));
    mock.method(Vendor, 'findOne', () => chainable({ _id: supplierId, companyId, vendorName: 'Sup', status: 'Active' }));
    mock.method(Warehouse, 'findOne', () => chainable({ _id: warehouseId, company: companyId, branch: branchId, name: 'Main WH', status: 'active' }));
    mock.method(Warehouse, 'find', () => chainable([{ _id: warehouseId, name: 'Main WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([{ _id: itemId, name: 'ND Vaccine', status: 'active', isInventoryItem: true, expiryRequired: true }])
    );
    mock.method(StockMovement, 'exists', async () => null);
    const moveSpy = mock.method(InventoryVoucher, 'findOneAndUpdate', async () => receiptDoc);
    const lotSpy = mock.method(StockBatchLot, 'insertMany', async () => []);

    await assert.rejects(
      () => approveGoodsReceipt(companyId, grnId, checkerId),
      (err) => err.statusCode === 400 && err.code === 'EXPIRY_DATE_REQUIRED' && /Expiry date is required/.test(err.message)
    );
    assert.equal(moveSpy.mock.callCount(), 0);
    assert.equal(lotSpy.mock.callCount(), 0);
  });

  test('approveGoodsReceipt creates StockBatchLot per accepted line and auto-generates missing lotNumber', async () => {
    const companyId = oid();
    const branchId = oid();
    const warehouseId = oid();
    const supplierId = oid();
    const itemA = oid();
    const itemB = oid();
    const itemC = oid();
    const makerId = oid();
    const checkerId = oid();
    const grnId = oid();
    const grnDate = new Date('2026-12-01T00:00:00Z');
    const expDate = new Date('2027-06-01T00:00:00Z');

    const receiptDoc = {
      _id: grnId,
      company: companyId,
      branch: branchId,
      voucherType: GOODS_RECEIPT_TYPE,
      voucherNumber: 'GRN-0007',
      sourceRefId: 'SYNC-7',
      date: grnDate,
      destinationWarehouse: warehouseId,
      status: 'pending_approval',
      createdBy: makerId,
      items: [
        {
          _id: oid(),
          stockItem: itemA,
          itemName: 'Feed',
          warehouse: warehouseId,
          receivedQuantity: 50,
          rejectedQuantity: 5,
          rejectionReason: 'Torn bags',
          quantity: 45,
          rate: 40,
          taxableAmount: 1800,
          lotNumber: '',
          manufactureDate: null,
          expiryDate: null,
        },
        {
          _id: oid(),
          stockItem: itemB,
          itemName: 'Vaccine',
          warehouse: warehouseId,
          receivedQuantity: 10,
          rejectedQuantity: 0,
          quantity: 10,
          rate: 200,
          taxableAmount: 2000,
          lotNumber: 'LOT-VAC-99',
          manufactureDate: new Date('2026-11-01T00:00:00Z'),
          expiryDate: expDate,
        },
        {
          _id: oid(),
          stockItem: itemC,
          itemName: 'Rejected Item',
          warehouse: warehouseId,
          receivedQuantity: 5,
          rejectedQuantity: 5,
          quantity: 0,
          rate: 10,
          taxableAmount: 0,
          rejectionReason: 'Damaged',
        },
      ],
      goodsReceipt: {
        supplier: supplierId,
        challanNumber: 'DC-7',
        challanDate: grnDate,
        submittedBy: makerId,
        history: [{ action: 'created', by: makerId }, { action: 'submitted', by: makerId }],
      },
    };

    const postedDoc = { ...receiptDoc, status: 'posted' };

    mock.method(InventoryVoucher, 'findOne', () => chainable(receiptDoc));
    mock.method(InventoryVoucher, 'findById', () => chainable(postedDoc));
    mock.method(InventoryVoucher, 'find', () => chainable([]));
    mock.method(Company, 'findById', () => chainable({ _id: companyId, booksBeginningFrom: new Date('2020-04-01') }));
    mock.method(Branch, 'findOne', () => chainable({ _id: branchId, company: companyId, status: 'active' }));
    mock.method(Vendor, 'findOne', () => chainable({ _id: supplierId, companyId, vendorName: 'Sup', status: 'Active' }));
    mock.method(Warehouse, 'findOne', () => chainable({ _id: warehouseId, company: companyId, branch: branchId, name: 'Main WH', status: 'active' }));
    mock.method(Warehouse, 'find', () => chainable([{ _id: warehouseId, name: 'Main WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        { _id: itemA, name: 'Feed', status: 'active', isInventoryItem: true, expiryRequired: false },
        { _id: itemB, name: 'Vaccine', status: 'active', isInventoryItem: true, expiryRequired: true },
        { _id: itemC, name: 'Rejected Item', status: 'active', isInventoryItem: true, expiryRequired: true },
      ])
    );
    mock.method(StockMovement, 'exists', async () => null);
    mock.method(StockMovement, 'find', () => chainable([]));
    const fakeSession = {
      withTransaction: async (cb) => cb(),
      endSession: async () => {},
    };
    mock.method(mongoose, 'startSession', async () => fakeSession);
    mock.method(InventoryVoucher, 'findOneAndUpdate', async () => postedDoc);
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: oid() })));
    const itemIncSpy = mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));
    let insertedLots = [];
    let lotInsertOptions = null;
    mock.method(StockBatchLot, 'insertMany', async (docs, options) => {
      insertedLots = docs;
      lotInsertOptions = options;
      return docs.map((d) => ({ ...d, _id: oid() }));
    });
    mock.method(AuditLog, 'create', async () => ({}));

    const result = await approveGoodsReceipt(companyId, grnId, checkerId);
    assert.equal(result.receipt.status, 'posted');
    assert.equal(itemIncSpy.mock.callCount(), 2);
    assert.equal(lotInsertOptions?.session, fakeSession, 'StockBatchLot.insertMany must receive the active transaction session');
    assert.equal(insertedLots.length, 2, 'Should create 1 lot per accepted line and skip fully rejected line');

    assert.equal(insertedLots[0].lotNumber, 'GRN-0007-01');
    assert.equal(insertedLots[0].initialQty, 45);
    assert.equal(insertedLots[0].remainingQty, 45);
    assert.equal(insertedLots[0].unitCost, 40);
    assert.equal(insertedLots[0].sourceType, 'GRN');
    assert.equal(String(insertedLots[0].sourceDocId), String(grnId));
    assert.equal(insertedLots[0].status, 'active');

    assert.equal(insertedLots[1].lotNumber, 'LOT-VAC-99');
    assert.equal(insertedLots[1].initialQty, 10);
    assert.equal(insertedLots[1].remainingQty, 10);
    assert.equal(insertedLots[1].unitCost, 200);
    assert.deepEqual(insertedLots[1].expiryDate, expDate);
  });

  test('cancelGoodsReceipt refuses cancellation when any created lot has been consumed', async () => {
    const companyId = oid();
    const grnId = oid();
    const checkerId = oid();

    const receiptDoc = {
      _id: grnId,
      company: companyId,
      voucherType: GOODS_RECEIPT_TYPE,
      voucherNumber: 'GRN-0010',
      status: 'posted',
      items: [],
      goodsReceipt: { history: [] },
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(receiptDoc));
    mock.method(StockMovement, 'find', () => chainable([]));
    mock.method(VoucherLink, 'find', () => chainable([]));
    mock.method(StockBatchLot, 'find', () =>
      chainable([
        { _id: oid(), lotNumber: 'GRN-0010-01', initialQty: 50, remainingQty: 30, status: 'active' },
      ])
    );
    const updateLotsSpy = mock.method(StockBatchLot, 'updateMany', async () => ({ modifiedCount: 0 }));
    const moveSpy = mock.method(InventoryVoucher, 'findOneAndUpdate', async () => receiptDoc);

    await assert.rejects(
      () => cancelGoodsReceipt(companyId, grnId, 'Duplicate entry', checkerId, { canCancelApproved: true }),
      (err) => err.statusCode === 400 && err.code === 'LOT_ALREADY_CONSUMED' && /already been consumed/.test(err.message)
    );
    assert.equal(updateLotsSpy.mock.callCount(), 0);
    assert.equal(moveSpy.mock.callCount(), 0);
  });

  test('cancelGoodsReceipt cancels unconsumed lots (status: cancelled, remainingQty: 0) alongside stock movements', async () => {
    const companyId = oid();
    const grnId = oid();
    const checkerId = oid();
    const lotId = oid();

    const receiptDoc = {
      _id: grnId,
      company: companyId,
      voucherType: GOODS_RECEIPT_TYPE,
      voucherNumber: 'GRN-0011',
      status: 'posted',
      items: [],
      goodsReceipt: { history: [] },
    };
    const cancelledDoc = { ...receiptDoc, status: 'cancelled', cancelReason: 'Wrong entry' };

    mock.method(InventoryVoucher, 'findOne', () => chainable(receiptDoc));
    mock.method(InventoryVoucher, 'findById', () => chainable(cancelledDoc));
    mock.method(InventoryVoucher, 'find', () => chainable([]));
    mock.method(StockMovement, 'find', () => chainable([]));
    mock.method(VoucherLink, 'find', () => chainable([]));
    mock.method(StockBatchLot, 'find', () =>
      chainable([
        { _id: lotId, lotNumber: 'GRN-0011-01', initialQty: 50, remainingQty: 50, status: 'active', updatedBy: null },
      ])
    );
    mock.method(InventoryVoucher, 'findOneAndUpdate', async () => cancelledDoc);
    let lotUpdateFilter = null;
    let lotUpdatePayload = null;
    mock.method(StockBatchLot, 'updateMany', async (filter, update) => {
      lotUpdateFilter = filter;
      lotUpdatePayload = update;
      return { modifiedCount: 1 };
    });
    mock.method(AuditLog, 'create', async () => ({}));

    const result = await cancelGoodsReceipt(companyId, grnId, 'Wrong entry', checkerId, { canCancelApproved: true });
    assert.equal(result.receipt.status, 'cancelled');
    assert.equal(String(lotUpdateFilter.sourceDocId), String(grnId));
    assert.equal(lotUpdateFilter.sourceType, 'GRN');
    assert.deepEqual(lotUpdatePayload.$set, {
      status: 'cancelled',
      remainingQty: 0,
      updatedBy: checkerId,
    });
  });

  test('approveGoodsReceipt rolls back stock movements and GRN status if StockBatchLot creation fails', async () => {
    const companyId = oid();
    const branchId = oid();
    const warehouseId = oid();
    const supplierId = oid();
    const itemA = oid();
    const makerId = oid();
    const checkerId = oid();
    const grnId = oid();
    const grnDate = new Date('2026-12-01T00:00:00Z');

    const receiptDoc = {
      _id: grnId,
      company: companyId,
      branch: branchId,
      voucherType: GOODS_RECEIPT_TYPE,
      voucherNumber: 'GRN-0012',
      date: grnDate,
      destinationWarehouse: warehouseId,
      status: 'pending_approval',
      createdBy: makerId,
      items: [
        {
          _id: oid(),
          stockItem: itemA,
          itemName: 'Feed',
          warehouse: warehouseId,
          receivedQuantity: 20,
          rejectedQuantity: 0,
          quantity: 20,
          rate: 30,
          taxableAmount: 600,
        },
      ],
      goodsReceipt: {
        supplier: supplierId,
        challanNumber: 'DC-12',
        challanDate: grnDate,
        submittedBy: makerId,
        history: [{ action: 'created', by: makerId }, { action: 'submitted', by: makerId }],
      },
    };
    const postedDoc = { ...receiptDoc, status: 'posted' };

    mock.method(InventoryVoucher, 'findOne', () => chainable(receiptDoc));
    mock.method(Company, 'findById', () => chainable({ _id: companyId, booksBeginningFrom: new Date('2020-04-01') }));
    mock.method(Branch, 'findOne', () => chainable({ _id: branchId, company: companyId, status: 'active' }));
    mock.method(Vendor, 'findOne', () => chainable({ _id: supplierId, companyId, vendorName: 'Sup', status: 'Active' }));
    mock.method(Warehouse, 'findOne', () => chainable({ _id: warehouseId, company: companyId, branch: branchId, name: 'Main WH', status: 'active' }));
    mock.method(Warehouse, 'find', () => chainable([{ _id: warehouseId, name: 'Main WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([{ _id: itemA, name: 'Feed', status: 'active', isInventoryItem: true, expiryRequired: false }])
    );
    mock.method(StockMovement, 'exists', async () => null);
    mock.method(mongoose, 'startSession', async () => ({
      withTransaction: async () => {
        const err = new Error('Transaction numbers are only allowed on a replica set member or mongos');
        err.code = 20;
        throw err;
      },
      endSession: async () => {},
    }));
    mock.method(InventoryVoucher, 'findOneAndUpdate', async () => postedDoc);
    const createdMovId = oid();
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: createdMovId })));
    mock.method(StockMovement, 'find', () =>
      chainable([{ _id: createdMovId, company: companyId, stockItem: itemA, movementType: 'in', quantity: 20, status: 'posted' }])
    );
    const deleteMovSpy = mock.method(StockMovement, 'deleteOne', async () => ({ deletedCount: 1 }));
    const itemUpdates = [];
    mock.method(StockItem, 'updateOne', async (filter, update) => {
      itemUpdates.push(update);
      return { modifiedCount: 1 };
    });
    mock.method(StockBatchLot, 'insertMany', async () => {
      throw new Error('lot insert failed');
    });
    const deleteLotsSpy = mock.method(StockBatchLot, 'deleteMany', async () => ({ deletedCount: 0 }));
    const rollbackVoucherSpy = mock.method(InventoryVoucher, 'updateOne', async () => ({ modifiedCount: 1 }));

    await assert.rejects(() => approveGoodsReceipt(companyId, grnId, checkerId), /lot insert failed/);
    assert.deepEqual(itemUpdates, [{ $inc: { currentStock: 20 } }, { $inc: { currentStock: -20 } }]);
    assert.equal(deleteMovSpy.mock.callCount(), 1);
    assert.equal(deleteLotsSpy.mock.callCount(), 1);
    assert.equal(rollbackVoucherSpy.mock.callCount(), 1);
  });
});
