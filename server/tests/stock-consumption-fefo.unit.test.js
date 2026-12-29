import test, { describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import mongoose from 'mongoose';

import InventoryVoucher from '../src/models/InventoryVoucher.js';
import StockBatchLot from '../src/models/StockBatchLot.js';
import StockItem from '../src/models/StockItem.js';
import StockMovement from '../src/models/StockMovement.js';
import Warehouse from '../src/models/Warehouse.js';
import { consumeStockFEFO } from '../src/services/stockConsumptionService.js';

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

describe('consumeStockFEFO Service Unit Tests', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  test('FEFO ordering for expiry-tracked items excludes expired lots and allocates earliest expiry first', async () => {
    const companyId = oid();
    const warehouseId = oid();
    const itemId = oid();
    const uomId = oid();
    const userId = oid();
    const txDate = new Date('2026-06-15T00:00:00.000Z');

    const expiredLot = {
      _id: oid(),
      company: companyId,
      warehouse: warehouseId,
      stockItem: itemId,
      lotNumber: 'LOT-EXPIRED',
      receivedDate: new Date('2026-01-01T00:00:00.000Z'),
      expiryDate: new Date('2026-06-14T00:00:00.000Z'),
      remainingQty: 100,
      unitCost: 10,
      status: 'active',
    };
    const laterLot = {
      _id: oid(),
      company: companyId,
      warehouse: warehouseId,
      stockItem: itemId,
      lotNumber: 'LOT-LATER',
      receivedDate: new Date('2026-02-01T00:00:00.000Z'),
      expiryDate: new Date('2026-09-01T00:00:00.000Z'),
      remainingQty: 20,
      unitCost: 25,
      status: 'active',
    };
    const soonestLot = {
      _id: oid(),
      company: companyId,
      warehouse: warehouseId,
      stockItem: itemId,
      lotNumber: 'LOT-SOONEST',
      receivedDate: new Date('2026-03-01T00:00:00.000Z'),
      expiryDate: new Date('2026-07-01T00:00:00.000Z'),
      remainingQty: 15,
      unitCost: 20,
      status: 'active',
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: warehouseId, name: 'Main WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: itemId,
          name: 'ND Vaccine',
          code: 'VAC-1',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: true,
          uom: { _id: uomId, symbol: 'VIAL', name: 'Vials', code: 'VIAL' },
        },
      ])
    );

    let capturedFilter = null;
    let capturedSort = null;
    mock.method(StockBatchLot, 'find', (filter) => {
      capturedFilter = filter;
      return {
        sort(s) {
          capturedSort = s;
          return chainable([laterLot, expiredLot, soonestLot]);
        },
      };
    });

    const lotUpdates = [];
    mock.method(StockBatchLot, 'updateOne', async (filter, update) => {
      lotUpdates.push({ id: String(filter._id), set: update.$set });
      return { modifiedCount: 1 };
    });

    const createdVoucherId = oid();
    let createdVoucherPayload = null;
    mock.method(InventoryVoucher, 'create', async (doc) => {
      createdVoucherPayload = doc;
      return { ...doc, _id: createdVoucherId };
    });

    let createdMovements = [];
    mock.method(StockMovement, 'insertMany', async (docs) => {
      createdMovements = docs;
      return docs.map((d) => ({ ...d, _id: oid() }));
    });
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));

    const result = await consumeStockFEFO(
      companyId,
      {
        warehouseId,
        transactionDate: txDate,
        sourceModule: 'BreederVaccination',
        sourceDocId: oid(),
        sourceRefId: 'VACC-100',
        operationalBatchId: oid(),
        costCentreId: oid(),
        narration: 'Flock vaccination issue',
        items: [{ stockItem: itemId, quantity: 10, uom: 'VIAL' }],
      },
      userId
    );

    assert.deepEqual(capturedSort, { expiryDate: 1, receivedDate: 1 });
    assert.deepEqual(capturedFilter.expiryDate, { $gte: txDate });
    assert.equal(result.duplicate, false);
    assert.equal(result.status, 'posted');
    assert.equal(result.voucherNumber, 'ISS-0001');
    assert.equal(result.totalCost, 200);
    assert.equal(result.allocations.length, 1);
    assert.equal(result.allocations[0].lotNumber, 'LOT-SOONEST');
    assert.equal(result.allocations[0].quantity, 10);
    assert.equal(result.allocations[0].unitCost, 20);

    assert.equal(lotUpdates.length, 1);
    assert.equal(lotUpdates[0].id, String(soonestLot._id));
    assert.equal(lotUpdates[0].set.remainingQty, 5);
    assert.equal(lotUpdates[0].set.status, 'active');

    assert.equal(createdVoucherPayload.voucherType, 'Stock Issue');
    assert.equal(createdVoucherPayload.sourceRefId, 'VACC-100');
    assert.equal(createdVoucherPayload.items[0].lotAllocations.length, 1);
    assert.equal(createdMovements.length, 1);
    assert.equal(createdMovements[0].movementType, 'out');
    assert.equal(createdMovements[0].rate, 20);
  });

  test('FIFO ordering for non-expiry items allocates earliest receivedDate first', async () => {
    const companyId = oid();
    const warehouseId = oid();
    const itemId = oid();
    const uomId = oid();

    const newerLot = {
      _id: oid(),
      lotNumber: 'LOT-NEW',
      receivedDate: new Date('2026-05-10T00:00:00.000Z'),
      createdAt: new Date('2026-05-10T08:00:00.000Z'),
      expiryDate: new Date('2026-06-01T00:00:00.000Z'),
      remainingQty: 30,
      unitCost: 60,
      status: 'active',
    };
    const olderLot = {
      _id: oid(),
      lotNumber: 'LOT-OLD',
      receivedDate: new Date('2026-04-01T00:00:00.000Z'),
      createdAt: new Date('2026-04-01T09:00:00.000Z'),
      expiryDate: new Date('2027-01-01T00:00:00.000Z'),
      remainingQty: 25,
      unitCost: 45,
      status: 'active',
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: warehouseId, name: 'Feed WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: itemId,
          name: 'Layer Feed',
          code: 'FEED-1',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: false,
          uom: { _id: uomId, symbol: 'KGS', name: 'Kilograms' },
        },
      ])
    );

    let capturedSort = null;
    mock.method(StockBatchLot, 'find', () => ({
      sort(s) {
        capturedSort = s;
        return chainable([newerLot, olderLot]);
      },
    }));
    mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));
    mock.method(InventoryVoucher, 'create', async (doc) => ({ ...doc, _id: oid() }));
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: oid() })));
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));

    const result = await consumeStockFEFO(companyId, {
      warehouseId,
      sourceRefId: 'FEED-FIFO-1',
      items: [{ stockItem: itemId, quantity: 10, uom: 'KGS' }],
    });

    assert.deepEqual(capturedSort, { receivedDate: 1, createdAt: 1 });
    assert.equal(result.allocations.length, 1);
    assert.equal(result.allocations[0].lotNumber, 'LOT-OLD');
    assert.equal(result.allocations[0].unitCost, 45);
    assert.equal(result.totalCost, 450);
  });

  test('Multi-lot partial allocation exhausts first lot, partially deducts second lot, and posts per-lot movements', async () => {
    const companyId = oid();
    const warehouseId = oid();
    const itemId = oid();
    const uomId = oid();

    const lot1 = {
      _id: oid(),
      lotNumber: 'LOT-1',
      receivedDate: new Date('2026-04-01T00:00:00.000Z'),
      remainingQty: 10,
      unitCost: 40,
      status: 'active',
    };
    const lot2 = {
      _id: oid(),
      lotNumber: 'LOT-2',
      receivedDate: new Date('2026-04-05T00:00:00.000Z'),
      remainingQty: 20,
      unitCost: 50,
      status: 'active',
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: warehouseId, name: 'Main WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: itemId,
          name: 'Starter Feed',
          code: 'FEED-2',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: false,
          uom: { _id: uomId, symbol: 'KGS' },
        },
      ])
    );
    mock.method(StockBatchLot, 'find', () => chainable([lot1, lot2]));

    const lotUpdates = [];
    mock.method(StockBatchLot, 'updateOne', async (filter, update) => {
      lotUpdates.push({ id: String(filter._id), set: update.$set });
      return { modifiedCount: 1 };
    });
    mock.method(InventoryVoucher, 'create', async (doc) => ({ ...doc, _id: oid() }));
    let insertedMovements = [];
    mock.method(StockMovement, 'insertMany', async (docs) => {
      insertedMovements = docs;
      return docs.map((d) => ({ ...d, _id: oid() }));
    });
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));

    const result = await consumeStockFEFO(companyId, {
      warehouseId,
      sourceRefId: 'MULTI-LOT-1',
      items: [{ stockItem: itemId, quantity: 15, uom: 'KGS' }],
    });

    assert.equal(result.allocations.length, 2);
    assert.deepEqual(
      result.allocations.map((a) => ({ lotNumber: a.lotNumber, quantity: a.quantity, unitCost: a.unitCost })),
      [
        { lotNumber: 'LOT-1', quantity: 10, unitCost: 40 },
        { lotNumber: 'LOT-2', quantity: 5, unitCost: 50 },
      ]
    );
    assert.equal(result.totalCost, 650);

    assert.deepEqual(lotUpdates, [
      { id: String(lot1._id), set: { remainingQty: 0, status: 'exhausted', updatedBy: null } },
      { id: String(lot2._id), set: { remainingQty: 15, status: 'active', updatedBy: null } },
    ]);
    assert.equal(insertedMovements.length, 2);
    assert.deepEqual(
      insertedMovements.map((m) => [m.movementType, m.quantity, m.rate, m.amount]),
      [
        ['out', 10, 40, 400],
        ['out', 5, 50, 250],
      ]
    );
  });

  test('Throws INSUFFICIENT_STOCK when eligible lots cannot cover requested quantity and mutates nothing', async () => {
    const companyId = oid();
    const warehouseId = oid();
    const itemId = oid();
    const uomId = oid();
    const txDate = new Date('2026-06-15T00:00:00.000Z');

    const eligibleLot = {
      _id: oid(),
      lotNumber: 'LOT-OK',
      receivedDate: new Date('2026-05-01T00:00:00.000Z'),
      expiryDate: new Date('2026-07-01T00:00:00.000Z'),
      remainingQty: 8,
      unitCost: 20,
      status: 'active',
    };
    const expiredLot = {
      _id: oid(),
      lotNumber: 'LOT-OLD-EXP',
      receivedDate: new Date('2026-01-01T00:00:00.000Z'),
      expiryDate: new Date('2026-06-01T00:00:00.000Z'),
      remainingQty: 50,
      unitCost: 20,
      status: 'active',
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: warehouseId, name: 'Main WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: itemId,
          name: 'Vaccine',
          code: 'VAC-2',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: true,
          uom: { _id: uomId, symbol: 'VIAL' },
        },
      ])
    );
    mock.method(StockBatchLot, 'find', () => chainable([eligibleLot, expiredLot]));
    const lotUpdateSpy = mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));
    const voucherCreateSpy = mock.method(InventoryVoucher, 'create', async () => ({}));

    await assert.rejects(
      () =>
        consumeStockFEFO(companyId, {
          warehouseId,
          transactionDate: txDate,
          sourceRefId: 'INSUFF-1',
          items: [{ stockItem: itemId, quantity: 10, uom: 'VIAL' }],
        }),
      (err) => err.code === 'INSUFFICIENT_STOCK' && err.statusCode === 400 && /Requested: 10, available: 8/.test(err.message)
    );
    assert.equal(lotUpdateSpy.mock.callCount(), 0);
    assert.equal(voucherCreateSpy.mock.callCount(), 0);
  });

  test('sourceRefId idempotency returns existing voucher with duplicate: true without deducting stock again', async () => {
    const companyId = oid();
    const warehouseId = oid();
    const itemId = oid();
    const lotId = oid();
    const existingVoucherId = oid();

    mock.method(InventoryVoucher, 'findOne', () =>
      chainable({
        _id: existingVoucherId,
        voucherNumber: 'ISS-0042',
        status: 'posted',
        grandTotal: 300,
        items: [
          {
            stockItem: itemId,
            lotAllocations: [{ lotId, lotNumber: 'LOT-42', quantity: 6, unitCost: 50 }],
          },
        ],
      })
    );
    const lotFindSpy = mock.method(StockBatchLot, 'find', () => chainable([]));
    const lotUpdateSpy = mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));
    const movementSpy = mock.method(StockMovement, 'insertMany', async () => []);

    const result = await consumeStockFEFO(companyId, {
      warehouseId,
      sourceRefId: 'IDEMP-42',
      items: [{ stockItem: itemId, quantity: 6, uom: 'KGS' }],
    });

    assert.equal(result.duplicate, true);
    assert.equal(String(result.voucherId), String(existingVoucherId));
    assert.equal(result.voucherNumber, 'ISS-0042');
    assert.equal(result.status, 'posted');
    assert.equal(result.totalCost, 300);
    assert.deepEqual(result.allocations, [
      { stockItem: itemId, lotId, lotNumber: 'LOT-42', quantity: 6, unitCost: 50 },
    ]);
    assert.equal(lotFindSpy.mock.callCount(), 0);
    assert.equal(lotUpdateSpy.mock.callCount(), 0);
    assert.equal(movementSpy.mock.callCount(), 0);
  });

  test('Rejects mismatched UOM and rolls back lots and voucher if applyStockMovements fails', async () => {
    const companyId = oid();
    const warehouseId = oid();
    const itemId = oid();
    const uomId = oid();

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: warehouseId, name: 'Main WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: itemId,
          name: 'Layer Feed',
          code: 'FEED-3',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: false,
          uom: { _id: uomId, symbol: 'KGS', name: 'Kilograms' },
        },
      ])
    );

    await assert.rejects(
      () =>
        consumeStockFEFO(companyId, {
          warehouseId,
          sourceRefId: 'BAD-UOM-1',
          items: [{ stockItem: itemId, quantity: 5, uom: 'BOX' }],
        }),
      (err) => err.code === 'INVALID_UOM' && err.statusCode === 400
    );

    const lot = {
      _id: oid(),
      lotNumber: 'LOT-RB',
      receivedDate: new Date('2026-04-01T00:00:00.000Z'),
      remainingQty: 10,
      unitCost: 30,
      status: 'active',
      updatedBy: null,
    };
    mock.method(StockBatchLot, 'find', () => chainable([lot]));
    const lotUpdates = [];
    mock.method(StockBatchLot, 'updateOne', async (filter, update) => {
      lotUpdates.push(update.$set);
      return { modifiedCount: 1 };
    });
    const createdVoucherId = oid();
    mock.method(InventoryVoucher, 'create', async (doc) => ({ ...doc, _id: createdVoucherId }));
    const deleteVoucherSpy = mock.method(InventoryVoucher, 'deleteOne', async () => ({ deletedCount: 1 }));
    mock.method(StockMovement, 'insertMany', async () => {
      throw new Error('movement write failed');
    });
    mock.method(StockMovement, 'deleteMany', async () => ({ deletedCount: 0 }));

    await assert.rejects(
      () =>
        consumeStockFEFO(companyId, {
          warehouseId,
          sourceRefId: 'ROLLBACK-1',
          items: [{ stockItem: itemId, quantity: 10, uom: 'KGS' }],
        }),
      /movement write failed/
    );

    assert.equal(deleteVoucherSpy.mock.callCount(), 1);
    assert.deepEqual(lotUpdates, [
      { remainingQty: 0, status: 'exhausted', updatedBy: null },
      { remainingQty: 10, status: 'active', updatedBy: null },
    ]);
  });
});
