import test, { describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import mongoose from 'mongoose';

import InventoryVoucher from '../src/models/InventoryVoucher.js';
import StockBatchLot from '../src/models/StockBatchLot.js';
import StockItem from '../src/models/StockItem.js';
import StockMovement from '../src/models/StockMovement.js';
import Warehouse from '../src/models/Warehouse.js';
import { produceStock } from '../src/services/stockProductionService.js';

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

describe('produceStock Service Unit Tests', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  test('Consumes input lots and creates finished StockBatchLot with sourceType PRODUCTION and auto-generated lotNumber', async () => {
    const companyId = oid();
    const sourceWh = oid();
    const targetWh = oid();
    const rawItemId = oid();
    const finishedItemId = oid();
    const uomId = oid();
    const userId = oid();
    const txDate = new Date('2026-07-01T00:00:00.000Z');
    const outExpiry = new Date('2026-12-31T00:00:00.000Z');

    const inputLot = {
      _id: oid(),
      lotNumber: 'RM-LOT-1',
      receivedDate: new Date('2026-06-01T00:00:00.000Z'),
      remainingQty: 100,
      unitCost: 40,
      status: 'active',
      updatedBy: null,
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () =>
      chainable([
        { _id: sourceWh, name: 'Raw WH', status: 'active' },
        { _id: targetWh, name: 'Finished WH', status: 'active' },
      ])
    );
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: rawItemId,
          name: 'Maize',
          code: 'RM-1',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: false,
          uom: { _id: uomId, symbol: 'KGS', name: 'Kilograms' },
        },
        {
          _id: finishedItemId,
          name: 'Broiler Feed',
          code: 'FG-1',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: true,
          uom: { _id: uomId, symbol: 'KGS', name: 'Kilograms' },
        },
      ])
    );
    mock.method(StockBatchLot, 'find', () => chainable([inputLot]));

    const lotUpdates = [];
    mock.method(StockBatchLot, 'updateOne', async (filter, update) => {
      lotUpdates.push({ id: String(filter._id), set: update.$set });
      return { modifiedCount: 1 };
    });

    const voucherId = oid();
    let createdVoucher = null;
    mock.method(InventoryVoucher, 'create', async (doc) => {
      createdVoucher = doc;
      return { ...doc, _id: voucherId };
    });

    let insertedMovements = [];
    mock.method(StockMovement, 'insertMany', async (docs) => {
      insertedMovements = docs;
      return docs.map((d) => ({ ...d, _id: oid() }));
    });
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));

    let insertedOutputLots = [];
    mock.method(StockBatchLot, 'insertMany', async (docs) => {
      insertedOutputLots = docs;
      return docs;
    });

    const result = await produceStock(
      companyId,
      {
        sourceWarehouseId: sourceWh,
        targetWarehouseId: targetWh,
        transactionDate: txDate,
        sourceModule: 'FeedMill',
        sourceDocId: oid(),
        sourceRefId: 'PROD-RUN-01',
        bomId: oid(),
        operationalBatchId: oid(),
        costCentreId: oid(),
        narration: 'Feed milling batch 1',
        inputs: [{ stockItem: rawItemId, quantity: 50, uom: 'KGS' }],
        outputs: [{ stockItem: finishedItemId, quantity: 50, uom: 'KGS', expiryDate: outExpiry }],
      },
      userId
    );

    assert.equal(result.duplicate, false);
    assert.equal(result.status, 'posted');
    assert.equal(result.voucherNumber, 'REC-0001');
    assert.equal(result.totalInputCost, 2000);
    assert.equal(result.totalProductionCost, 2000);
    assert.equal(result.processLossQty, 0);

    assert.equal(lotUpdates.length, 1);
    assert.equal(lotUpdates[0].id, String(inputLot._id));
    assert.equal(lotUpdates[0].set.remainingQty, 50);
    assert.equal(lotUpdates[0].set.status, 'active');

    assert.equal(insertedOutputLots.length, 1);
    assert.equal(insertedOutputLots[0].sourceType, 'PRODUCTION');
    assert.equal(String(insertedOutputLots[0].sourceDocId), String(voucherId));
    assert.equal(insertedOutputLots[0].lotNumber, 'REC-0001-01');
    assert.equal(insertedOutputLots[0].initialQty, 50);
    assert.equal(insertedOutputLots[0].remainingQty, 50);
    assert.equal(insertedOutputLots[0].unitCost, 40);
    assert.equal(String(insertedOutputLots[0].warehouse), String(targetWh));
    assert.equal(insertedOutputLots[0].sourceRefId, 'PROD-RUN-01:OUT:1');

    assert.equal(createdVoucher.voucherType, 'Stock Receipt');
    assert.equal(createdVoucher.yieldPercentage, 100);
    assert.equal(insertedMovements.length, 2);
    assert.deepEqual(
      insertedMovements.map((m) => [m.movementType, String(m.warehouse), m.quantity, m.rate]),
      [
        ['out', String(sourceWh), 50, 40],
        ['in', String(targetWh), 50, 40],
      ]
    );
  });

  test('Allocates input cost + additionalWipCost to primary output unitCost and tracks processLossQty & by-products', async () => {
    const companyId = oid();
    const wh = oid();
    const rm1 = oid();
    const rm2 = oid();
    const fgPrimary = oid();
    const fgByProduct = oid();
    const uomId = oid();

    const lotA = {
      _id: oid(),
      lotNumber: 'LOT-A',
      receivedDate: new Date('2026-06-01T00:00:00.000Z'),
      remainingQty: 60,
      unitCost: 50,
      status: 'active',
    };
    const lotB = {
      _id: oid(),
      lotNumber: 'LOT-B',
      receivedDate: new Date('2026-06-02T00:00:00.000Z'),
      remainingQty: 40,
      unitCost: 25,
      status: 'active',
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: wh, name: 'Mill WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        { _id: rm1, name: 'Maize', code: 'RM1', status: 'active', isInventoryItem: true, expiryRequired: false, uom: { _id: uomId, symbol: 'KGS' } },
        { _id: rm2, name: 'Soya', code: 'RM2', status: 'active', isInventoryItem: true, expiryRequired: false, uom: { _id: uomId, symbol: 'KGS' } },
        { _id: fgPrimary, name: 'Starter Crumble', code: 'FG1', status: 'active', isInventoryItem: true, expiryRequired: false, uom: { _id: uomId, symbol: 'KGS' } },
        { _id: fgByProduct, name: 'Husk', code: 'BP1', status: 'active', isInventoryItem: true, expiryRequired: false, uom: { _id: uomId, symbol: 'KGS' } },
      ])
    );

    let findCall = 0;
    mock.method(StockBatchLot, 'find', () => chainable(++findCall === 1 ? [lotA] : [lotB]));
    mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));

    let savedVoucher = null;
    mock.method(InventoryVoucher, 'create', async (doc) => {
      savedVoucher = doc;
      return { ...doc, _id: oid() };
    });
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: oid() })));
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));

    let createdOutputLots = [];
    mock.method(StockBatchLot, 'insertMany', async (docs) => {
      createdOutputLots = docs;
      return docs;
    });

    // Inputs: 60*50 (3000) + 40*25 (1000) = 4000; additionalWipCost = 500 => totalProductionCost = 4500
    // Primary output: 90 KGS => unitCost = 4500 / 90 = 50; By-product: 5 KGS => unitCost = 0; processLossQty = 5
    const result = await produceStock(companyId, {
      sourceWarehouseId: wh,
      sourceRefId: 'PROD-WIP-1',
      additionalWipCost: 500,
      processLossQty: 5,
      inputs: [
        { stockItem: rm1, quantity: 60, uom: 'KGS' },
        { stockItem: rm2, quantity: 40, uom: 'KGS' },
      ],
      outputs: [
        { stockItem: fgPrimary, quantity: 90, uom: 'KGS', lotNumber: 'CRUMBLE-01' },
        { stockItem: fgByProduct, quantity: 5, uom: 'KGS', lotNumber: 'HUSK-01', isByProduct: true },
      ],
    });

    assert.equal(result.totalInputCost, 4000);
    assert.equal(result.totalProductionCost, 4500);
    assert.equal(result.processLossQty, 5);
    assert.equal(savedVoucher.additionalWipCost, 500);
    assert.equal(savedVoucher.processLossQty, 5);
    assert.equal(savedVoucher.yieldPercentage, 95); // 95 / (95 + 5) * 100

    assert.equal(createdOutputLots.length, 2);
    assert.equal(createdOutputLots[0].lotNumber, 'CRUMBLE-01');
    assert.equal(createdOutputLots[0].unitCost, 50);
    assert.equal(createdOutputLots[1].lotNumber, 'HUSK-01');
    assert.equal(createdOutputLots[1].unitCost, 0);
  });

  test('INSUFFICIENT_STOCK aborts before mutating lots, outputs, movements, or voucher; failure during output lot insert rolls back everything', async () => {
    const companyId = oid();
    const wh = oid();
    const rm1 = oid();
    const fg1 = oid();
    const uomId = oid();

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: wh, name: 'Mill WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        { _id: rm1, name: 'Maize', code: 'RM1', status: 'active', isInventoryItem: true, expiryRequired: false, uom: { _id: uomId, symbol: 'KGS' } },
        { _id: fg1, name: 'Feed', code: 'FG1', status: 'active', isInventoryItem: true, expiryRequired: false, uom: { _id: uomId, symbol: 'KGS' } },
      ])
    );
    mock.method(StockBatchLot, 'find', () =>
      chainable([{ _id: oid(), lotNumber: 'LOT-SHORT', receivedDate: new Date(), remainingQty: 10, unitCost: 20, status: 'active' }])
    );

    const lotUpdateSpy = mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));
    const voucherCreateSpy = mock.method(InventoryVoucher, 'create', async (d) => ({ ...d, _id: oid() }));
    const lotInsertSpy = mock.method(StockBatchLot, 'insertMany', async () => []);

    await assert.rejects(
      () =>
        produceStock(companyId, {
          sourceWarehouseId: wh,
          sourceRefId: 'PROD-SHORT-1',
          inputs: [{ stockItem: rm1, quantity: 25, uom: 'KGS' }],
          outputs: [{ stockItem: fg1, quantity: 20, uom: 'KGS' }],
        }),
      (err) => err.code === 'INSUFFICIENT_STOCK' && err.statusCode === 400
    );
    assert.equal(lotUpdateSpy.mock.callCount(), 0);
    assert.equal(voucherCreateSpy.mock.callCount(), 0);
    assert.equal(lotInsertSpy.mock.callCount(), 0);

    // Verify full rollback if StockBatchLot.insertMany fails after applyStockMovements
    mock.restoreAll();
    const inputLot = {
      _id: oid(),
      lotNumber: 'LOT-RB',
      receivedDate: new Date('2026-06-01T00:00:00.000Z'),
      remainingQty: 30,
      unitCost: 15,
      status: 'active',
      updatedBy: null,
    };
    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: wh, name: 'Mill WH', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        { _id: rm1, name: 'Maize', code: 'RM1', status: 'active', isInventoryItem: true, expiryRequired: false, uom: { _id: uomId, symbol: 'KGS' } },
        { _id: fg1, name: 'Feed', code: 'FG1', status: 'active', isInventoryItem: true, expiryRequired: false, uom: { _id: uomId, symbol: 'KGS' } },
      ])
    );
    mock.method(StockBatchLot, 'find', () => chainable([inputLot]));

    const lotUpdateStates = [];
    mock.method(StockBatchLot, 'updateOne', async (f, u) => {
      lotUpdateStates.push(u.$set);
      return { modifiedCount: 1 };
    });

    const createdVoucherId = oid();
    mock.method(InventoryVoucher, 'create', async (doc) => ({ ...doc, _id: createdVoucherId }));
    const voucherDeleteSpy = mock.method(InventoryVoucher, 'deleteOne', async () => ({ deletedCount: 1 }));
    const lotDeleteManySpy = mock.method(StockBatchLot, 'deleteMany', async () => ({ deletedCount: 0 }));

    const movOutId = oid();
    const movInId = oid();
    mock.method(StockMovement, 'insertMany', async (docs) =>
      docs.map((d, idx) => ({ ...d, _id: idx === 0 ? movOutId : movInId }))
    );
    mock.method(StockMovement, 'find', () =>
      chainable([
        { _id: movOutId, company: companyId, stockItem: rm1, movementType: 'out', quantity: 30, status: 'posted' },
        { _id: movInId, company: companyId, stockItem: fg1, movementType: 'in', quantity: 30, status: 'posted' },
      ])
    );
    const movDeleteSpy = mock.method(StockMovement, 'deleteOne', async () => ({ deletedCount: 1 }));
    const itemIncUpdates = [];
    mock.method(StockItem, 'updateOne', async (f, u) => {
      itemIncUpdates.push({ item: String(f._id), inc: u.$inc.currentStock });
      return { modifiedCount: 1 };
    });
    mock.method(StockBatchLot, 'insertMany', async () => {
      throw new Error('output lot insert failed');
    });

    await assert.rejects(
      () =>
        produceStock(companyId, {
          sourceWarehouseId: wh,
          sourceRefId: 'PROD-RB-1',
          inputs: [{ stockItem: rm1, quantity: 30, uom: 'KGS' }],
          outputs: [{ stockItem: fg1, quantity: 30, uom: 'KGS' }],
        }),
      /output lot insert failed/
    );

    assert.equal(movDeleteSpy.mock.callCount(), 2);
    assert.equal(lotDeleteManySpy.mock.callCount(), 1);
    assert.equal(voucherDeleteSpy.mock.callCount(), 1);
    assert.deepEqual(lotUpdateStates, [
      { remainingQty: 0, status: 'exhausted', updatedBy: null },
      { remainingQty: 30, status: 'active', updatedBy: null },
    ]);
    // Net StockItem.currentStock delta across forward + rollback = 0 for both rm1 and fg1
    const netByItem = itemIncUpdates.reduce((acc, row) => {
      acc[row.item] = (acc[row.item] || 0) + row.inc;
      return acc;
    }, {});
    assert.equal(netByItem[String(rm1)], 0);
    assert.equal(netByItem[String(fg1)], 0);
  });

  test('sourceRefId idempotency returns existing production voucher with duplicate: true without re-posting', async () => {
    const companyId = oid();
    const wh = oid();
    const rm1 = oid();
    const fg1 = oid();
    const existingVoucherId = oid();
    const inLotId = oid();
    const outLotId = oid();

    mock.method(InventoryVoucher, 'findOne', () =>
      chainable({
        _id: existingVoucherId,
        voucherNumber: 'REC-0099',
        status: 'posted',
        processLossQty: 2,
        totalInputCost: 800,
        totalProductionCost: 900,
        inputAllocations: [{ stockItem: rm1, lotId: inLotId, lotNumber: 'RM-1', quantity: 20, unitCost: 40 }],
        outputLots: [{ stockItem: fg1, lotId: outLotId, lotNumber: 'REC-0099-01', quantity: 18, unitCost: 50, isByProduct: false }],
      })
    );
    const lotFindSpy = mock.method(StockBatchLot, 'find', () => chainable([]));
    const lotInsertSpy = mock.method(StockBatchLot, 'insertMany', async () => []);
    const movementSpy = mock.method(StockMovement, 'insertMany', async () => []);

    const result = await produceStock(companyId, {
      sourceWarehouseId: wh,
      sourceRefId: 'PROD-IDEMP-99',
      inputs: [{ stockItem: rm1, quantity: 20, uom: 'KGS' }],
      outputs: [{ stockItem: fg1, quantity: 18, uom: 'KGS' }],
    });

    assert.equal(result.duplicate, true);
    assert.equal(String(result.voucherId), String(existingVoucherId));
    assert.equal(result.voucherNumber, 'REC-0099');
    assert.equal(result.status, 'posted');
    assert.equal(result.processLossQty, 2);
    assert.equal(result.totalInputCost, 800);
    assert.equal(result.totalProductionCost, 900);
    assert.equal(result.inputAllocations.length, 1);
    assert.equal(result.outputLots.length, 1);
    assert.equal(lotFindSpy.mock.callCount(), 0);
    assert.equal(lotInsertSpy.mock.callCount(), 0);
    assert.equal(movementSpy.mock.callCount(), 0);
  });
});
