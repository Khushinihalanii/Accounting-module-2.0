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

/**
 * Pure mapping helpers mirroring docs/INVENTORY_BREEDER_HATCHERY_MAPPING.md
 * (kept in test scope so existing Breeder/Hatchery operational files remain untouched).
 */
function mapBreederFeedToConsumePayload(feedDetail, { flock, unitConfig }) {
  return {
    branchId: feedDetail.branch,
    warehouseId: feedDetail.godown || unitConfig.warehouses.finishedFeed,
    transactionDate: feedDetail.logDate,
    sourceModule: 'BreederFeed',
    sourceDocId: feedDetail._id,
    sourceRefId: `BREEDER:FEED:${feedDetail.company}:${feedDetail._id}`,
    operationalBatchId: flock.operationalBatch,
    costCentreId: flock.costCentre,
    narration: `Feed Entry ${feedDetail.feedEntryNumber}`,
    items: [
      {
        stockItem: feedDetail.feedItem,
        quantity: feedDetail.quantity,
        uom: feedDetail.unit,
      },
    ],
  };
}

function mapBreederVaccinationToConsumePayload(vaccLog, { flock, unitConfig }) {
  return {
    branchId: vaccLog.branch,
    warehouseId: unitConfig.warehouses.medicalStore,
    transactionDate: vaccLog.administeredDate,
    sourceModule: 'BreederVaccination',
    sourceDocId: vaccLog._id,
    sourceRefId: `BREEDER:VACC:${vaccLog.company}:${vaccLog._id}`,
    operationalBatchId: flock.operationalBatch,
    costCentreId: flock.costCentre,
    narration: `Vaccination ${vaccLog.vaccLogId}`,
    items: [
      {
        stockItem: vaccLog.medicineItem,
        quantity: vaccLog.doseQuantity,
        uom: vaccLog.unit,
      },
    ],
  };
}

function mapBreederEggGradingToProducePayload(grading, { flock, unitConfig, eggItems }) {
  const outputs = [];
  if (grading.hatchingEggs > 0) {
    outputs.push({
      stockItem: eggItems.hatchingEggItem,
      quantity: grading.hatchingEggs,
      uom: 'NOS',
      lotNumber: `${grading.eggGradingId}-HE`,
      manufactureDate: grading.logDate,
      expiryDate: new Date(new Date(grading.logDate).getTime() + 10 * 86400000),
      isByProduct: false,
    });
  }
  if (grading.commercialTableEggs > 0) {
    outputs.push({
      stockItem: eggItems.commercialEggItem,
      quantity: grading.commercialTableEggs,
      uom: 'NOS',
      lotNumber: `${grading.eggGradingId}-CE`,
      manufactureDate: grading.logDate,
      isByProduct: true,
    });
  }
  return {
    branchId: grading.branch,
    sourceWarehouseId: unitConfig.warehouses.eggStorage,
    targetWarehouseId: unitConfig.warehouses.eggStorage,
    transactionDate: grading.logDate,
    sourceModule: 'BreederEggGrading',
    sourceDocId: grading._id,
    sourceRefId: `BREEDER:EGG_PROD:${grading.company}:${grading._id}`,
    operationalBatchId: flock.operationalBatch,
    costCentreId: flock.costCentre,
    additionalWipCost: 0,
    processLossQty: grading.wasteEggs || 0,
    narration: `Daily Egg Grading ${grading.eggGradingId}`,
    inputs: [],
    outputs,
  };
}

function mapHatcheryFumigationToConsumePayload(fumigation, { hatcheryConfig, stockItemId }) {
  return {
    branchId: fumigation.branch,
    warehouseId: hatcheryConfig.warehouses.vaccineStore,
    transactionDate: fumigation.fumigationDate,
    sourceModule: 'HatcheryFumigation',
    sourceDocId: fumigation._id,
    sourceRefId: `HATCHERY:FUMIGATION:${fumigation.company}:${fumigation._id}`,
    narration: `Fumigation ${fumigation.fumigationNumber}`,
    items: [
      {
        stockItem: stockItemId,
        quantity: fumigation.quantity,
        uom: fumigation.unit,
      },
    ],
  };
}

function mapHatcheryPulloutToProducePayload(pullout, { batch, hatcheryConfig, hatchingEggItem, docItem }) {
  const processLossQty =
    (pullout.weakChicks || 0) +
    (pullout.deformedChicks || 0) +
    (pullout.unhatchedEggs || 0) +
    (pullout.rottenOrOtherWaste || 0);

  return {
    branchId: pullout.branch,
    sourceWarehouseId: hatcheryConfig.warehouses.eggColdRoom,
    targetWarehouseId: hatcheryConfig.warehouses.docHoldingRoom,
    transactionDate: pullout.pulloutDate,
    sourceModule: 'HatcheryPullout',
    sourceDocId: pullout._id,
    sourceRefId: `HATCHERY:DOC_PROD:${pullout.company}:${pullout._id}`,
    operationalBatchId: batch.operationalBatch,
    costCentreId: batch.costCentre,
    additionalWipCost: 1200,
    processLossQty,
    narration: `Hatchery Pullout ${pullout.pulloutNumber} (${batch.batchNumber})`,
    inputs: [
      {
        stockItem: hatchingEggItem,
        quantity: pullout.totalEggsSet,
        uom: 'NOS',
      },
    ],
    outputs: [
      {
        stockItem: docItem,
        quantity: pullout.gradeASaleableDOCs,
        uom: 'NOS',
        lotNumber: `${batch.batchNumber}-DOC`,
        manufactureDate: pullout.pulloutDate,
        isByProduct: false,
      },
    ],
  };
}

describe('Breeder & Hatchery Inventory Integration Readiness Mapping Tests', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  test('Breeder daily feed & medicine consumption map cleanly to consumeStockFEFO with deterministic sourceRefId idempotency', async () => {
    const companyId = oid();
    const branchId = oid();
    const feedGodownId = oid();
    const medStoreId = oid();
    const feedItemId = oid();
    const medItemId = oid();
    const operationalBatchId = oid();
    const costCentreId = oid();
    const userId = oid();

    const flock = { _id: oid(), operationalBatch: operationalBatchId, costCentre: costCentreId };
    const unitConfig = { warehouses: { finishedFeed: feedGodownId, medicalStore: medStoreId } };

    const feedDetail = {
      _id: oid(),
      company: companyId,
      branch: branchId,
      feedEntryNumber: 'FD-0001',
      logDate: new Date('2026-08-10T00:00:00.000Z'),
      feedItem: feedItemId,
      godown: feedGodownId,
      quantity: 120,
      unit: 'KGS',
    };

    const feedPayload = mapBreederFeedToConsumePayload(feedDetail, { flock, unitConfig });
    assert.equal(feedPayload.sourceRefId, `BREEDER:FEED:${companyId}:${feedDetail._id}`);

    const feedLot = {
      _id: oid(),
      lotNumber: 'GRN-0001-01',
      receivedDate: new Date('2026-08-01T00:00:00.000Z'),
      remainingQty: 200,
      unitCost: 35,
      status: 'active',
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: feedGodownId, name: 'Feed Store', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: feedItemId,
          name: 'Layer Feed',
          code: 'FD-1',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: false,
          uom: { _id: oid(), symbol: 'KGS' },
        },
      ])
    );
    mock.method(StockBatchLot, 'find', () => chainable([feedLot]));
    mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));
    let savedFeedVoucher = null;
    mock.method(InventoryVoucher, 'create', async (doc) => {
      savedFeedVoucher = { ...doc, _id: oid() };
      return savedFeedVoucher;
    });
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: oid() })));
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));

    const feedResult = await consumeStockFEFO(companyId, feedPayload, userId);
    assert.equal(feedResult.duplicate, false);
    assert.equal(feedResult.totalCost, 4200);
    assert.equal(savedFeedVoucher.sourceModule, 'BreederFeed');
    assert.equal(String(savedFeedVoucher.operationalBatch), String(operationalBatchId));

    // Idempotent retry on same Breeder feed approval
    mock.method(InventoryVoucher, 'findOne', () => chainable(savedFeedVoucher));
    const feedRetry = await consumeStockFEFO(companyId, feedPayload, userId);
    assert.equal(feedRetry.duplicate, true);
    assert.equal(String(feedRetry.voucherId), String(savedFeedVoucher._id));
    assert.equal(feedRetry.totalCost, 4200);

    // Breeder Vaccination FEFO consumption
    mock.restoreAll();
    const vaccLog = {
      _id: oid(),
      company: companyId,
      branch: branchId,
      vaccLogId: 'VAC-0005',
      administeredDate: new Date('2026-08-11T00:00:00.000Z'),
      medicineItem: medItemId,
      doseQuantity: 500,
      unit: 'DOSES',
    };
    const vaccPayload = mapBreederVaccinationToConsumePayload(vaccLog, { flock, unitConfig });
    assert.equal(vaccPayload.sourceRefId, `BREEDER:VACC:${companyId}:${vaccLog._id}`);

    const medLotSoon = {
      _id: oid(),
      lotNumber: 'MED-LOT-A',
      receivedDate: new Date('2026-07-01T00:00:00.000Z'),
      expiryDate: new Date('2026-09-01T00:00:00.000Z'),
      remainingQty: 1000,
      unitCost: 2.5,
      status: 'active',
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: medStoreId, name: 'Medical Store', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: medItemId,
          name: 'ND Vaccine',
          code: 'MED-1',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: true,
          uom: { _id: oid(), symbol: 'DOSES' },
        },
      ])
    );
    mock.method(StockBatchLot, 'find', () => chainable([medLotSoon]));
    mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));
    mock.method(InventoryVoucher, 'create', async (doc) => ({ ...doc, _id: oid() }));
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: oid() })));
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));

    const vaccResult = await consumeStockFEFO(companyId, vaccPayload, userId);
    assert.equal(vaccResult.duplicate, false);
    assert.equal(vaccResult.allocations[0].lotNumber, 'MED-LOT-A');
    assert.equal(vaccResult.totalCost, 1250);
  });

  test('Breeder egg production grading maps to produceStock with hatching & commercial egg lots and waste processLossQty', async () => {
    const companyId = oid();
    const branchId = oid();
    const eggStorageId = oid();
    const hatchingEggItem = oid();
    const commercialEggItem = oid();
    const flock = { _id: oid(), operationalBatch: oid(), costCentre: oid() };
    const unitConfig = { warehouses: { eggStorage: eggStorageId } };

    const grading = {
      _id: oid(),
      company: companyId,
      branch: branchId,
      eggGradingId: 'EGD-0012',
      logDate: new Date('2026-08-12T00:00:00.000Z'),
      hatchingEggs: 4500,
      commercialTableEggs: 300,
      crackedEggs: 50,
      wasteEggs: 25,
    };

    const payload = mapBreederEggGradingToProducePayload(grading, {
      flock,
      unitConfig,
      eggItems: { hatchingEggItem, commercialEggItem },
    });
    assert.equal(payload.sourceRefId, `BREEDER:EGG_PROD:${companyId}:${grading._id}`);
    assert.equal(payload.processLossQty, 25);

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: eggStorageId, name: 'Egg Storage', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: hatchingEggItem,
          name: 'Hatching Eggs',
          code: 'EGG-H',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: true,
          uom: { _id: oid(), symbol: 'NOS' },
        },
        {
          _id: commercialEggItem,
          name: 'Table Eggs',
          code: 'EGG-C',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: false,
          uom: { _id: oid(), symbol: 'NOS' },
        },
      ])
    );

    let savedVoucher = null;
    mock.method(InventoryVoucher, 'create', async (doc) => {
      savedVoucher = { ...doc, _id: oid() };
      return savedVoucher;
    });
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: oid() })));
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));
    let createdLots = [];
    mock.method(StockBatchLot, 'insertMany', async (docs) => {
      createdLots = docs;
      return docs;
    });

    const result = await produceStock(companyId, payload);
    assert.equal(result.duplicate, false);
    assert.equal(result.outputLots.length, 2);
    assert.equal(result.processLossQty, 25);
    assert.equal(createdLots[0].lotNumber, 'EGD-0012-HE');
    assert.equal(createdLots[1].lotNumber, 'EGD-0012-CE');
    assert.equal(createdLots[0].sourceType, 'PRODUCTION');

    // Idempotent retry
    mock.method(InventoryVoucher, 'findOne', () => chainable(savedVoucher));
    const retry = await produceStock(companyId, payload);
    assert.equal(retry.duplicate, true);
    assert.equal(retry.outputLots.length, 2);
  });

  test('Hatchery fumigation (consumeStockFEFO) & DOC output (produceStock) map cleanly with deterministic sourceRefId idempotency', async () => {
    const companyId = oid();
    const branchId = oid();
    const vaccineStoreId = oid();
    const eggColdRoomId = oid();
    const docHoldingRoomId = oid();
    const fumigantStockItem = oid();
    const hatchingEggItem = oid();
    const docItem = oid();

    const hatcheryConfig = {
      warehouses: {
        vaccineStore: vaccineStoreId,
        eggColdRoom: eggColdRoomId,
        docHoldingRoom: docHoldingRoomId,
      },
    };

    // 1. Hatchery Fumigation -> consumeStockFEFO
    const fumigation = {
      _id: oid(),
      company: companyId,
      branch: branchId,
      fumigationNumber: 'FUM-0003',
      fumigationDate: new Date('2026-08-14T00:00:00.000Z'),
      quantity: 250,
      unit: 'ML',
    };
    const fumPayload = mapHatcheryFumigationToConsumePayload(fumigation, {
      hatcheryConfig,
      stockItemId: fumigantStockItem,
    });
    assert.equal(fumPayload.sourceRefId, `HATCHERY:FUMIGATION:${companyId}:${fumigation._id}`);

    const fumLot = {
      _id: oid(),
      lotNumber: 'CHEM-01',
      receivedDate: new Date('2026-07-10T00:00:00.000Z'),
      expiryDate: new Date('2027-01-01T00:00:00.000Z'),
      remainingQty: 1000,
      unitCost: 4,
      status: 'active',
    };
    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () => chainable([{ _id: vaccineStoreId, name: 'Vaccine/Chem Store', status: 'active' }]));
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: fumigantStockItem,
          name: 'Formalin Fumigant',
          code: 'CHM-1',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: true,
          uom: { _id: oid(), symbol: 'ML' },
        },
      ])
    );
    mock.method(StockBatchLot, 'find', () => chainable([fumLot]));
    mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));
    mock.method(InventoryVoucher, 'create', async (doc) => ({ ...doc, _id: oid() }));
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: oid() })));
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));

    const fumResult = await consumeStockFEFO(companyId, fumPayload);
    assert.equal(fumResult.duplicate, false);
    assert.equal(fumResult.totalCost, 1000);

    // 2. Hatchery Pullout / DOC output -> produceStock
    mock.restoreAll();
    const batch = {
      _id: oid(),
      batchNumber: 'HIB-0008',
      operationalBatch: oid(),
      costCentre: oid(),
    };
    const pullout = {
      _id: oid(),
      company: companyId,
      branch: branchId,
      pulloutNumber: 'HPL-0008',
      pulloutDate: new Date('2026-09-04T00:00:00.000Z'),
      totalEggsSet: 10000,
      gradeASaleableDOCs: 8500,
      weakChicks: 150,
      deformedChicks: 50,
      unhatchedEggs: 1100,
      rottenOrOtherWaste: 200,
    };

    const docPayload = mapHatcheryPulloutToProducePayload(pullout, {
      batch,
      hatcheryConfig,
      hatchingEggItem,
      docItem,
    });
    assert.equal(docPayload.sourceRefId, `HATCHERY:DOC_PROD:${companyId}:${pullout._id}`);
    assert.equal(docPayload.processLossQty, 1500);

    const eggLot = {
      _id: oid(),
      lotNumber: 'EGD-0012-HE',
      receivedDate: new Date('2026-08-12T00:00:00.000Z'),
      expiryDate: new Date('2026-09-10T00:00:00.000Z'),
      remainingQty: 10000,
      unitCost: 18,
      status: 'active',
    };

    mock.method(InventoryVoucher, 'findOne', () => chainable(null));
    mock.method(Warehouse, 'find', () =>
      chainable([
        { _id: eggColdRoomId, name: 'Egg Cold Room', status: 'active' },
        { _id: docHoldingRoomId, name: 'DOC Holding Room', status: 'active' },
      ])
    );
    mock.method(StockItem, 'find', () =>
      chainable([
        {
          _id: hatchingEggItem,
          name: 'Hatching Eggs',
          code: 'EGG-H',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: true,
          uom: { _id: oid(), symbol: 'NOS' },
        },
        {
          _id: docItem,
          name: 'Broiler DOC Grade-A',
          code: 'DOC-A',
          status: 'active',
          isInventoryItem: true,
          expiryRequired: false,
          uom: { _id: oid(), symbol: 'NOS' },
        },
      ])
    );
    mock.method(StockBatchLot, 'find', () => chainable([eggLot]));
    mock.method(StockBatchLot, 'updateOne', async () => ({ modifiedCount: 1 }));
    let savedDocVoucher = null;
    mock.method(InventoryVoucher, 'create', async (doc) => {
      savedDocVoucher = { ...doc, _id: oid() };
      return savedDocVoucher;
    });
    mock.method(StockMovement, 'insertMany', async (docs) => docs.map((d) => ({ ...d, _id: oid() })));
    mock.method(StockItem, 'updateOne', async () => ({ modifiedCount: 1 }));
    let createdDocLots = [];
    mock.method(StockBatchLot, 'insertMany', async (docs) => {
      createdDocLots = docs;
      return docs;
    });

    const docResult = await produceStock(companyId, docPayload);
    // Input cost: 10000 * 18 = 180000 + WIP 1200 = 181200 across 8500 DOCs -> unitCost ~ 21.3176
    assert.equal(docResult.duplicate, false);
    assert.equal(docResult.totalInputCost, 180000);
    assert.equal(docResult.totalProductionCost, 181200);
    assert.equal(docResult.processLossQty, 1500);
    assert.equal(createdDocLots[0].lotNumber, 'HIB-0008-DOC');
    assert.equal(createdDocLots[0].sourceType, 'PRODUCTION');

    // Idempotent retry on DOC production
    mock.method(InventoryVoucher, 'findOne', () => chainable(savedDocVoucher));
    const docRetry = await produceStock(companyId, docPayload);
    assert.equal(docRetry.duplicate, true);
    assert.equal(String(docRetry.voucherId), String(savedDocVoucher._id));
    assert.equal(docRetry.totalProductionCost, 181200);
  });
});
