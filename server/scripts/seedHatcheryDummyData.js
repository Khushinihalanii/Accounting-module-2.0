/**
 * Safe, Idempotent Hatchery Dummy Data Seeder & Cleanup Script
 *
 * Usage:
 *   Seed dummy data:    node server/scripts/seedHatcheryDummyData.js
 *   Cleanup dummy data: node server/scripts/seedHatcheryDummyData.js --cleanup
 *
 * Safety guarantees:
 * 1. Never deletes or overwrites genuine user records.
 * 2. Marks every generated record explicitly with "[TEST/DUMMY DATA]".
 * 3. "--cleanup" removes ONLY documents carrying the "[TEST/DUMMY DATA]" marker.
 * 4. Runs all operational stages through the real Hatchery service layer (no lifecycle bypassing).
 */
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import '../src/app.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Vendor from '../src/models/Vendor.js';
import Customer from '../src/models/Customer.js';
import Transporter from '../src/models/Transporter.js';
import OperationalBatch from '../src/models/OperationalBatch.js';
import CostCentre from '../src/models/CostCentre.js';
import '../src/models/User.js';
import '../src/models/Employee.js';
import '../src/models/BreederBreed.js';
import '../src/models/BreederFlock.js';
import '../src/models/BreederShed.js';
import '../src/models/BreederEggDispatch.js';
import '../src/models/Fpo.js';
import '../src/models/VillageMaster.js';

import HatcheryConfig from '../src/models/HatcheryConfig.js';
import HatcheryMachine from '../src/models/HatcheryMachine.js';
import HatcheryIncubationSetting from '../src/models/HatcheryIncubationSetting.js';
import HatcheryTestInventoryMaster from '../src/models/HatcheryTestInventoryMaster.js';
import HatcheryEggInward from '../src/models/HatcheryEggInward.js';
import HatcheryEggGrading from '../src/models/HatcheryEggGrading.js';
import HatcheryFumigation from '../src/models/HatcheryFumigation.js';
import HatcheryIncubationBatch from '../src/models/HatcheryIncubationBatch.js';
import HatcherySetterLoading from '../src/models/HatcherySetterLoading.js';
import HatcheryEnvironmentLog from '../src/models/HatcheryEnvironmentLog.js';
import HatcheryCandlingAudit from '../src/models/HatcheryCandlingAudit.js';
import HatcheryHatcherTransfer from '../src/models/HatcheryHatcherTransfer.js';
import HatcheryPullout from '../src/models/HatcheryPullout.js';
import HatcheryVaccinationPacking from '../src/models/HatcheryVaccinationPacking.js';
import HatcheryDocDispatch from '../src/models/HatcheryDocDispatch.js';

import * as masterService from '../src/services/hatcheryMasterService.js';
import * as inwardService from '../src/services/hatcheryEggInwardService.js';
import * as gradingFumigationService from '../src/services/hatcheryGradingFumigationService.js';
import * as incubationService from '../src/services/hatcheryIncubationService.js';

const TEST_MARKER = '[TEST/DUMMY DATA]';
const MARKER_REGEX = /\[TEST\/DUMMY DATA\]/i;
const TARGET_COMPANY_NAME = 'MP Agro & Poultry Feeds Pvt. Ltd.';

async function resolveContext() {
  await ensureDefaultRoles();
  const company =
    (await Company.findOne({ name: TARGET_COMPANY_NAME, status: 'active' }).lean()) ||
    (await Company.findOne({ status: 'active' }).sort({ createdAt: 1 }).lean());

  if (!company) {
    throw new Error('No active company found.');
  }

  const branches = await Branch.find({ company: company._id, status: 'active' }).lean();
  const anuppur = branches.find((b) => /anuppur/i.test(b.name) || /^ANU/i.test(b.code));
  const jamani = branches.find((b) => /jamani/i.test(b.name) || /^JAM/i.test(b.code));

  if (!anuppur || !jamani) {
    throw new Error('Expected existing Anuppur and Jamani branches under target company.');
  }

  const [vendor, customer, transporter] = await Promise.all([
    Vendor.findOne({
      companyId: company._id,
      status: 'Active',
      partyRole: { $in: ['Supplier', 'Both'] },
      $or: [{ branchId: null }, { branchId: anuppur._id }, { branchId: jamani._id }],
    })
      .sort({ branchId: 1 })
      .lean(),
    Customer.findOne({
      companyId: company._id,
      status: 'Active',
      $or: [{ branchId: null }, { branchId: anuppur._id }, { branchId: jamani._id }],
    })
      .sort({ branchId: 1 })
      .lean(),
    Transporter.findOne({
      companyId: company._id,
      status: 'Active',
      $or: [{ branchId: null }, { branchId: anuppur._id }, { branchId: jamani._id }],
    })
      .sort({ branchId: 1 })
      .lean(),
  ]);

  if (!vendor) {
    throw new Error('No active Supplier Vendor found in target company.');
  }

  return { company, anuppur, jamani, vendor, customer, transporter };
}

async function cleanupTestDummyData(companyId) {
  const dummyBatches = await HatcheryIncubationBatch.find({
    company: companyId,
    $or: [{ batchName: MARKER_REGEX }, { remarks: MARKER_REGEX }],
  })
    .select('_id operationalBatch costCentre')
    .lean();

  const dummyBatchIds = dummyBatches.map((b) => b._id);
  const opBatchIds = dummyBatches.map((b) => b.operationalBatch).filter(Boolean);
  const costCentreIds = dummyBatches.map((b) => b.costCentre).filter(Boolean);

  const deletedCounts = {};

  deletedCounts.docDispatches = (
    await HatcheryDocDispatch.deleteMany({
      company: companyId,
      $or: [{ remarks: MARKER_REGEX }, { batch: { $in: dummyBatchIds } }],
    })
  ).deletedCount;

  deletedCounts.vaccinationPackings = (
    await HatcheryVaccinationPacking.deleteMany({
      company: companyId,
      $or: [{ remarks: MARKER_REGEX }, { batch: { $in: dummyBatchIds } }],
    })
  ).deletedCount;

  deletedCounts.pullouts = (
    await HatcheryPullout.deleteMany({
      company: companyId,
      $or: [{ remarks: MARKER_REGEX }, { batch: { $in: dummyBatchIds } }],
    })
  ).deletedCount;

  deletedCounts.hatcherTransfers = (
    await HatcheryHatcherTransfer.deleteMany({
      company: companyId,
      $or: [{ remarks: MARKER_REGEX }, { batch: { $in: dummyBatchIds } }],
    })
  ).deletedCount;

  deletedCounts.candlingAudits = (
    await HatcheryCandlingAudit.deleteMany({
      company: companyId,
      $or: [{ remarks: MARKER_REGEX }, { batch: { $in: dummyBatchIds } }],
    })
  ).deletedCount;

  deletedCounts.environmentLogs = (
    await HatcheryEnvironmentLog.deleteMany({
      company: companyId,
      $or: [{ remarks: MARKER_REGEX }, { batch: { $in: dummyBatchIds } }],
    })
  ).deletedCount;

  deletedCounts.setterLoadings = (
    await HatcherySetterLoading.deleteMany({
      company: companyId,
      $or: [{ remarks: MARKER_REGEX }, { batch: { $in: dummyBatchIds } }],
    })
  ).deletedCount;

  deletedCounts.batches = (
    await HatcheryIncubationBatch.deleteMany({
      _id: { $in: dummyBatchIds },
    })
  ).deletedCount;

  if (opBatchIds.length > 0) {
    deletedCounts.operationalBatches = (
      await OperationalBatch.deleteMany({ company: companyId, _id: { $in: opBatchIds } })
    ).deletedCount;
  }
  if (costCentreIds.length > 0) {
    deletedCounts.costCentres = (
      await CostCentre.deleteMany({ company: companyId, _id: { $in: costCentreIds } })
    ).deletedCount;
  }

  deletedCounts.fumigations = (
    await HatcheryFumigation.deleteMany({ company: companyId, remarks: MARKER_REGEX })
  ).deletedCount;

  deletedCounts.eggGradings = (
    await HatcheryEggGrading.deleteMany({ company: companyId, remarks: MARKER_REGEX })
  ).deletedCount;

  deletedCounts.eggInwards = (
    await HatcheryEggInward.deleteMany({ company: companyId, remarks: MARKER_REGEX })
  ).deletedCount;

  deletedCounts.tempInventoryMasters = (
    await HatcheryTestInventoryMaster.deleteMany({
      company: companyId,
      $or: [{ name: MARKER_REGEX }, { description: MARKER_REGEX }],
    })
  ).deletedCount;

  deletedCounts.incubationSettings = (
    await HatcheryIncubationSetting.deleteMany({
      company: companyId,
      $or: [{ settingName: MARKER_REGEX }, { remarks: MARKER_REGEX }],
    })
  ).deletedCount;

  deletedCounts.machines = (
    await HatcheryMachine.deleteMany({
      company: companyId,
      $or: [{ machineName: MARKER_REGEX }, { notes: MARKER_REGEX }],
    })
  ).deletedCount;

  deletedCounts.configs = (
    await HatcheryConfig.deleteMany({
      company: companyId,
      unitName: MARKER_REGEX,
    })
  ).deletedCount;

  return deletedCounts;
}

async function seedBranchMasters(companyId, branchDoc, cfgPrefix) {
  const existingConfig = await HatcheryConfig.findOne({
    company: companyId,
    branch: branchDoc._id,
  }).lean();
  if (!existingConfig) {
    await masterService.upsertHatcheryConfig(
      companyId,
      branchDoc,
      {
        unitCode: `${cfgPrefix}-HAT`,
        unitName: `${branchDoc.name} ${TEST_MARKER}`,
        defaultSetterDays: 18,
        defaultHatcherDays: 3,
        defaultIncubationDays: 21,
        defaultTrayCapacityEggs: 150,
        defaultDocBoxCapacity: 100,
        allowExternalEggInward: true,
        autoGenerateBatchCode: true,
      },
      null
    );
  }

  const setter1 = await masterService.createMachine(
    companyId,
    branchDoc,
    {
      machineName: `${cfgPrefix} Setter S1 ${TEST_MARKER}`,
      machineType: 'Setter',
      manufacturer: 'Petersime',
      modelNumber: 'BioStreamer-24S',
      installationDate: '2026-01-10',
      eggCapacity: 10000,
      trayCapacity: 100,
      eggsPerTray: 100,
      notes: `${TEST_MARKER} Dummy Setter S1 for E2E verification`,
      status: 'active',
    },
    null
  );

  const setter2 = await masterService.createMachine(
    companyId,
    branchDoc,
    {
      machineName: `${cfgPrefix} Setter S2 ${TEST_MARKER}`,
      machineType: 'Setter',
      manufacturer: 'Chick Master',
      modelNumber: 'CM-10K',
      installationDate: '2026-01-12',
      eggCapacity: 10000,
      trayCapacity: 100,
      eggsPerTray: 100,
      notes: `${TEST_MARKER} Dummy Setter S2 for E2E verification`,
      status: 'active',
    },
    null
  );

  const hatcher1 = await masterService.createMachine(
    companyId,
    branchDoc,
    {
      machineName: `${cfgPrefix} Hatcher H1 ${TEST_MARKER}`,
      machineType: 'Hatcher',
      manufacturer: 'Petersime',
      modelNumber: 'BioStreamer-8H',
      installationDate: '2026-01-10',
      eggCapacity: 8000,
      trayCapacity: 80,
      eggsPerTray: 100,
      notes: `${TEST_MARKER} Dummy Hatcher H1 for E2E verification`,
      status: 'active',
    },
    null
  );

  const hatcher2 = await masterService.createMachine(
    companyId,
    branchDoc,
    {
      machineName: `${cfgPrefix} Hatcher H2 ${TEST_MARKER}`,
      machineType: 'Hatcher',
      manufacturer: 'Chick Master',
      modelNumber: 'CM-8H',
      installationDate: '2026-01-12',
      eggCapacity: 8000,
      trayCapacity: 80,
      eggsPerTray: 100,
      notes: `${TEST_MARKER} Dummy Hatcher H2 for E2E verification`,
      status: 'active',
    },
    null
  );

  const setting = await masterService.createIncubationSetting(
    companyId,
    branchDoc,
    {
      settingName: `${cfgPrefix} Cobb-500 Profile ${TEST_MARKER}`,
      tempUnit: 'C',
      setterTemperature: 37.5,
      setterTemperatureMin: 37.2,
      setterTemperatureMax: 37.8,
      setterHumidityPct: 55,
      setterHumidityMinPct: 50,
      setterHumidityMaxPct: 60,
      hatcherTemperature: 37.0,
      hatcherTemperatureMin: 36.8,
      hatcherTemperatureMax: 37.3,
      hatcherHumidityPct: 70,
      hatcherHumidityMinPct: 65,
      hatcherHumidityMaxPct: 75,
      turningIntervalMinutes: 60,
      expectedCandlingDay: 7,
      expectedTransferDay: 18,
      expectedHatchDay: 21,
      ventilationCo2MaxPpm: 3000,
      isDefault: false,
      remarks: `${TEST_MARKER} Standard broiler incubation profile`,
      status: 'active',
    },
    null
  );

  const fumigant = await masterService.createTestInventoryMaster(
    companyId,
    branchDoc,
    {
      optionType: 'fumigant_item',
      name: `Formalin 40% + KMnO4 ${TEST_MARKER}`,
      defaultUnit: 'mL',
      description: `${TEST_MARKER} Dummy fumigation chemical`,
      status: 'active',
    },
    null
  );

  const vaccine = await masterService.createTestInventoryMaster(
    companyId,
    branchDoc,
    {
      optionType: 'vaccine_item',
      name: `Marek's HVT + Rispens ${TEST_MARKER}`,
      defaultUnit: 'doses',
      description: `${TEST_MARKER} Dummy hatchery DOC vaccine`,
      status: 'active',
    },
    null
  );

  const packingBox = await masterService.createTestInventoryMaster(
    companyId,
    branchDoc,
    {
      optionType: 'packing_box_item',
      name: `100-Chick Corrugated Box ${TEST_MARKER}`,
      defaultUnit: 'boxes',
      description: `${TEST_MARKER} Dummy chick packing box`,
      status: 'active',
    },
    null
  );

  return {
    setter1,
    setter2,
    hatcher1,
    hatcher2,
    setting,
    fumigant,
    vaccine,
    packingBox,
  };
}

async function seedFullBatchScenario(companyId, branchDoc, masters, refs, spec) {
  // 1. Egg Inward (Draft -> Submit -> Approve) — Employee intentionally null (optional rule)
  const inward = await inwardService.createEggInward(
    companyId,
    branchDoc,
    {
      inwardDate: spec.inwardDate,
      sourceType: 'external_supplier',
      supplierVendor: refs.vendor._id,
      vehicleNumber: spec.vehicleNumber,
      driverName: `Test Driver ${TEST_MARKER}`,
      driverContact: '9800000001',
      eggsReceived: spec.eggsReceived,
      transitBrokenEggs: spec.transitBrokenEggs,
      otherRejectedEggs: spec.otherRejectedEggs,
      qualityObservations: `${TEST_MARKER} ${spec.inwardQualityNote || 'Clean hatching eggs'}`,
      remarks: `${TEST_MARKER} ${spec.label} egg inward`,
    },
    null
  );
  await inwardService.submitEggInward(companyId, inward._id, null);
  const approvedInward = await inwardService.approveEggInward(companyId, inward._id, null);

  // 2. Grading (Approved) & Fumigation Log
  const grading = await gradingFumigationService.createEggGrading(
    companyId,
    branchDoc,
    {
      gradingDate: spec.inwardDate,
      eggInward: approvedInward._id,
      totalEggsProcessed: approvedInward.acceptedEggs,
      settableEggs: spec.settableEggs,
      crackedEggs: spec.crackedEggs,
      dirtyEggs: spec.dirtyEggs,
      misshapenEggs: spec.misshapenEggs,
      otherRejectedEggs: spec.gradingOtherRejected,
      finalize: true,
      remarks: `${TEST_MARKER} ${spec.label} grading`,
    },
    null
  );

  await gradingFumigationService.createFumigation(
    companyId,
    branchDoc,
    {
      fumigationDate: spec.inwardDate,
      eggInward: approvedInward._id,
      eggGrading: grading._id,
      chemicalItem: masters.fumigant._id,
      quantity: spec.fumigantQty,
      unit: masters.fumigant.defaultUnit || 'mL',
      startTime: '08:00',
      endTime: '08:30',
      remarks: `${TEST_MARKER} ${spec.label} egg room fumigation`,
    },
    null
  );

  // 3. Incubation Batch & Setter Loading
  const batch = await incubationService.createIncubationBatch(
    companyId,
    branchDoc,
    {
      batchName: `${spec.label} ${TEST_MARKER}`,
      settingDate: spec.settingDate,
      settingTime: '08:30',
      setterMachine: spec.setterMachine._id,
      incubationSetting: masters.setting._id,
      sources: [{ eggGrading: grading._id, eggsAllocated: spec.settableEggs }],
      remarks: `${TEST_MARKER} ${spec.label} central incubation batch`,
    },
    null
  );

  await incubationService.createSetterLoading(
    companyId,
    branchDoc,
    {
      batch: batch._id,
      setterMachine: spec.setterMachine._id,
      loadingDate: spec.settingDate,
      loadingTime: '09:30',
      trolleyCode: spec.trolleyCode,
      traysLoaded: Math.ceil(spec.settableEggs / 100),
      eggsLoaded: spec.settableEggs,
      remarks: `${TEST_MARKER} ${spec.label} setter loaded`,
    },
    null
  );

  // 4. Environment Monitoring Logs (include deviation alert check when flagged)
  await incubationService.createEnvironmentLog(
    companyId,
    branchDoc,
    {
      batch: batch._id,
      machine: spec.setterMachine._id,
      logDate: spec.envLogDate,
      logTime: '08:00',
      dryBulbTemp: 37.5,
      wetBulbTemp: 29.0,
      humidityPct: 55,
      turningStatus: 'Auto',
      turningFrequencyCount: 24,
      airflowObservation: 'Normal damper opening',
      co2Ppm: 2200,
      remarks: `${TEST_MARKER} ${spec.label} routine setter monitoring`,
    },
    null
  );
  if (spec.includeDeviationLog) {
    await incubationService.createEnvironmentLog(
      companyId,
      branchDoc,
      {
        batch: batch._id,
        machine: spec.setterMachine._id,
        logDate: spec.envDeviationDate,
        logTime: '16:00',
        dryBulbTemp: 38.2,
        wetBulbTemp: 29.6,
        humidityPct: 53,
        turningStatus: 'Auto',
        turningFrequencyCount: 24,
        airflowObservation: 'Damper adjusted after minor high-temp spike',
        co2Ppm: 2600,
        remarks: `${TEST_MARKER} ${spec.label} deviation check log`,
      },
      null
    );
  }

  // 5. Candling Audit
  await incubationService.createCandlingAudit(
    companyId,
    branchDoc,
    {
      batch: batch._id,
      candlingDate: spec.candlingDate,
      eggsInspected: spec.settableEggs,
      fertileEggs: spec.fertileEggs,
      infertileClearEggs: spec.infertileClearEggs,
      earlyDeadEggs: spec.earlyDeadEggs,
      rottenExplodedEggs: spec.rottenExplodedEggs,
      remarks: `${TEST_MARKER} ${spec.label} Day-7/18 candling audit`,
    },
    null
  );

  if (spec.stopAtStage === 'candling') {
    return { batch: await incubationService.getIncubationBatchById(companyId, batch._id) };
  }

  // 6. Transition Ready for Transfer -> Hatcher Transfer (In Hatcher)
  await incubationService.transitionBatchLifecycle(
    companyId,
    batch._id,
    'Ready for Transfer',
    null,
    `${TEST_MARKER} Approved for hatcher transfer`
  );

  await incubationService.createHatcherTransfer(
    companyId,
    branchDoc,
    {
      batch: batch._id,
      sourceSetterMachine: spec.setterMachine._id,
      targetHatcherMachine: spec.hatcherMachine._id,
      transferDate: spec.transferDate,
      transferTime: '10:00',
      eggsTransferred: spec.fertileEggs,
      basketsUsed: Math.ceil(spec.fertileEggs / 100),
      markInHatcher: true,
      remarks: `${TEST_MARKER} ${spec.label} transferred to hatcher`,
    },
    null
  );

  if (spec.stopAtStage === 'in_hatcher') {
    return { batch: await incubationService.getIncubationBatchById(companyId, batch._id) };
  }

  // 7. Chick Pullout & Grading
  await incubationService.createPullout(
    companyId,
    branchDoc,
    {
      batch: batch._id,
      pulloutDate: spec.pulloutDate,
      pulloutTime: '09:30',
      totalChicksHathed: spec.totalChicksHatched,
      gradeASaleableDOCs: spec.gradeASaleableDOCs,
      weakChicks: spec.weakChicks,
      deformedChicks: spec.deformedChicks,
      unhatchedEggs: spec.unhatchedEggs,
      rottenOrOtherWaste: spec.rottenOrOtherWaste,
      remarks: `${TEST_MARKER} ${spec.label} chick pullout`,
    },
    null
  );

  // 8. Vaccination & Packing
  await incubationService.createVaccinationPacking(
    companyId,
    branchDoc,
    {
      batch: batch._id,
      vaccinationDate: spec.pulloutDate,
      vaccinationTime: '11:30',
      vaccineItem: masters.vaccine._id,
      vaccineQty: spec.vaccineQty,
      vaccineUnit: masters.vaccine.defaultUnit || 'doses',
      vaccinationDetails: `${TEST_MARKER} Subcutaneous Marek's spray + SC`,
      packingBoxItem: masters.packingBox._id,
      chicksVaccinated: spec.chicksVaccinated,
      boxesPacked: spec.boxesPacked,
      chicksPerBox: spec.chicksPerBox,
      extraBufferChicks: spec.extraBufferChicks,
      packingDetails: `${TEST_MARKER} Bay-1 packed DOC cartons`,
      remarks: `${TEST_MARKER} ${spec.label} vaccination & packing`,
    },
    null
  );

  // 9. DOC Dispatches (supports single or multiple partial dispatches)
  for (const dispSpec of spec.dispatches || []) {
    await incubationService.createDocDispatch(
      companyId,
      branchDoc,
      {
        batch: batch._id,
        dispatchDate: dispSpec.dispatchDate,
        dispatchTime: dispSpec.dispatchTime,
        dispatchType: dispSpec.dispatchType,
        customer: dispSpec.useCustomer && refs.customer ? refs.customer._id : null,
        transporter: dispSpec.useTransporter && refs.transporter ? refs.transporter._id : null,
        receiverName: `${dispSpec.receiverName} ${TEST_MARKER}`,
        receiverContact: dispSpec.receiverContact,
        destinationLocation: dispSpec.destinationLocation,
        dispatchQuantity: dispSpec.dispatchQuantity,
        boxesDispatched: dispSpec.boxesDispatched,
        vehicleNumber: dispSpec.vehicleNumber,
        driverName: `Dummy Driver ${TEST_MARKER}`,
        driverContact: '9800000099',
        deliveryChallanNumber: dispSpec.challanNumber,
        dispatchStatus: dispSpec.dispatchStatus,
        remarks: `${TEST_MARKER} ${spec.label} DOC dispatch`,
      },
      null
    );
  }

  return { batch: await incubationService.getIncubationBatchById(companyId, batch._id) };
}

async function run() {
  const isCleanup = process.argv.includes('--cleanup');
  await connectDB();

  try {
    const ctx = await resolveContext();
    const companyId = ctx.company._id;

    // Always clean any prior [TEST/DUMMY DATA] first so re-running stays clean and idempotent
    const cleaned = await cleanupTestDummyData(companyId);

    if (isCleanup) {
      console.log(
        JSON.stringify(
          {
            mode: 'cleanup',
            company: ctx.company.name,
            deletedCounts: cleaned,
          },
          null,
          2
        )
      );
      return;
    }

    const [anuMasters, jamMasters] = await Promise.all([
      seedBranchMasters(companyId, ctx.anuppur, 'ANU'),
      seedBranchMasters(companyId, ctx.jamani, 'JAM'),
    ]);

    const refs = {
      vendor: ctx.vendor,
      customer: ctx.customer,
      transporter: ctx.transporter,
    };

    // --- ANUPPUR BATCHES ---
    const anuBatch1 = await seedFullBatchScenario(companyId, ctx.anuppur, anuMasters, refs, {
      label: 'Anuppur Batch 1 (Partial Dispatch)',
      inwardDate: '2026-11-27',
      vehicleNumber: 'MP18T1001',
      eggsReceived: 5000,
      transitBrokenEggs: 120,
      otherRejectedEggs: 80,
      settableEggs: 4500,
      crackedEggs: 150,
      dirtyEggs: 80,
      misshapenEggs: 50,
      gradingOtherRejected: 20,
      fumigantQty: 250,
      settingDate: '2026-11-28',
      setterMachine: anuMasters.setter1,
      hatcherMachine: anuMasters.hatcher1,
      trolleyCode: 'TRL-A1',
      envLogDate: '2026-11-29',
      includeDeviationLog: true,
      envDeviationDate: '2026-12-01',
      candlingDate: '2026-12-05',
      fertileEggs: 4050,
      infertileClearEggs: 280,
      earlyDeadEggs: 110,
      rottenExplodedEggs: 60,
      transferDate: '2026-12-16',
      pulloutDate: '2026-12-19',
      totalChicksHatched: 3645,
      gradeASaleableDOCs: 3510,
      weakChicks: 90,
      deformedChicks: 45,
      unhatchedEggs: 290,
      rottenOrOtherWaste: 115,
      vaccineQty: 4,
      chicksVaccinated: 3480,
      boxesPacked: 34,
      chicksPerBox: 100,
      extraBufferChicks: 80,
      dispatches: [
        {
          dispatchDate: '2026-12-19',
          dispatchTime: '14:30',
          dispatchType: 'village_cooperative_indent',
          receiverName: 'Pushprajgarh Cooperative Society',
          receiverContact: '9826011101',
          destinationLocation: 'Pushprajgarh, Anuppur (MP)',
          dispatchQuantity: 2000,
          boxesDispatched: 20,
          vehicleNumber: 'MP18A1101',
          challanNumber: 'DC-TEST-A1',
          dispatchStatus: 'dispatched',
        },
        {
          dispatchDate: '2026-12-20',
          dispatchTime: '10:00',
          dispatchType: 'direct_commercial_sale',
          useCustomer: true,
          useTransporter: true,
          receiverName: ctx.customer?.customerName || 'Commercial Poultry Buyer',
          receiverContact: ctx.customer?.mobile || '9826011102',
          destinationLocation: 'Shahdol Road, Anuppur',
          dispatchQuantity: 800,
          boxesDispatched: 8,
          vehicleNumber: 'MP18A1102',
          challanNumber: 'DC-TEST-A2',
          dispatchStatus: 'delivered',
        },
      ],
    });

    const anuBatch2 = await seedFullBatchScenario(companyId, ctx.anuppur, anuMasters, refs, {
      label: 'Anuppur Batch 2 (Fully Dispatched)',
      inwardDate: '2026-11-30',
      vehicleNumber: 'MP18T1002',
      eggsReceived: 3200,
      transitBrokenEggs: 60,
      otherRejectedEggs: 40,
      settableEggs: 3000,
      crackedEggs: 50,
      dirtyEggs: 30,
      misshapenEggs: 20,
      gradingOtherRejected: 0,
      fumigantQty: 180,
      settingDate: '2026-12-01',
      setterMachine: anuMasters.setter2,
      hatcherMachine: anuMasters.hatcher2,
      trolleyCode: 'TRL-A2',
      envLogDate: '2026-12-02',
      includeDeviationLog: false,
      candlingDate: '2026-12-08',
      fertileEggs: 2700,
      infertileClearEggs: 200,
      earlyDeadEggs: 70,
      rottenExplodedEggs: 30,
      transferDate: '2026-12-19',
      pulloutDate: '2026-12-22',
      totalChicksHatched: 2460,
      gradeASaleableDOCs: 2380,
      weakChicks: 50,
      deformedChicks: 30,
      unhatchedEggs: 180,
      rottenOrOtherWaste: 60,
      vaccineQty: 3,
      chicksVaccinated: 2350,
      boxesPacked: 23,
      chicksPerBox: 100,
      extraBufferChicks: 50,
      dispatches: [
        {
          dispatchDate: '2026-12-22',
          dispatchTime: '15:00',
          dispatchType: 'direct_commercial_sale',
          useCustomer: true,
          receiverName: ctx.customer?.customerName || 'Shree Broilers',
          receiverContact: '9826011103',
          destinationLocation: 'Kotma, Anuppur (MP)',
          dispatchQuantity: 2350,
          boxesDispatched: 24,
          vehicleNumber: 'MP18A1103',
          challanNumber: 'DC-TEST-A3',
          dispatchStatus: 'delivered',
        },
      ],
    });

    const anuBatch3 = await seedFullBatchScenario(companyId, ctx.anuppur, anuMasters, refs, {
      label: 'Anuppur Batch 3 (In Hatcher)',
      inwardDate: '2026-12-04',
      vehicleNumber: 'MP18T1003',
      eggsReceived: 2500,
      transitBrokenEggs: 50,
      otherRejectedEggs: 0,
      settableEggs: 2350,
      crackedEggs: 60,
      dirtyEggs: 25,
      misshapenEggs: 15,
      gradingOtherRejected: 0,
      fumigantQty: 150,
      settingDate: '2026-12-05',
      setterMachine: anuMasters.setter1,
      hatcherMachine: anuMasters.hatcher1,
      trolleyCode: 'TRL-A3',
      envLogDate: '2026-12-06',
      includeDeviationLog: false,
      candlingDate: '2026-12-12',
      fertileEggs: 2120,
      infertileClearEggs: 150,
      earlyDeadEggs: 60,
      rottenExplodedEggs: 20,
      transferDate: '2026-12-23',
      stopAtStage: 'in_hatcher',
    });

    // --- JAMANI BATCHES ---
    const jamBatch1 = await seedFullBatchScenario(companyId, ctx.jamani, jamMasters, refs, {
      label: 'Jamani Batch 1 (Partial Dispatch)',
      inwardDate: '2026-11-29',
      vehicleNumber: 'MP18T2001',
      eggsReceived: 4000,
      transitBrokenEggs: 100,
      otherRejectedEggs: 50,
      settableEggs: 3600,
      crackedEggs: 150,
      dirtyEggs: 60,
      misshapenEggs: 40,
      gradingOtherRejected: 0,
      fumigantQty: 180,
      settingDate: '2026-11-30',
      setterMachine: jamMasters.setter1,
      hatcherMachine: jamMasters.hatcher1,
      trolleyCode: 'TRL-J1',
      envLogDate: '2026-12-01',
      includeDeviationLog: true,
      envDeviationDate: '2026-12-03',
      candlingDate: '2026-12-07',
      fertileEggs: 3240,
      infertileClearEggs: 200,
      earlyDeadEggs: 110,
      rottenExplodedEggs: 50,
      transferDate: '2026-12-18',
      pulloutDate: '2026-12-21',
      totalChicksHatched: 2880,
      gradeASaleableDOCs: 2760,
      weakChicks: 80,
      deformedChicks: 40,
      unhatchedEggs: 260,
      rottenOrOtherWaste: 100,
      vaccineQty: 3,
      chicksVaccinated: 2700,
      boxesPacked: 27,
      chicksPerBox: 100,
      extraBufferChicks: 0,
      dispatches: [
        {
          dispatchDate: '2026-12-21',
          dispatchTime: '13:30',
          dispatchType: 'village_cooperative_indent',
          receiverName: 'Jamani Mahila Murgi Samiti',
          receiverContact: '9826022201',
          destinationLocation: 'Jamani Block Cluster (MP)',
          dispatchQuantity: 1700,
          boxesDispatched: 17,
          vehicleNumber: 'MP18J2101',
          challanNumber: 'DC-TEST-J1',
          dispatchStatus: 'in_transit',
        },
      ],
    });

    const jamBatch2 = await seedFullBatchScenario(companyId, ctx.jamani, jamMasters, refs, {
      label: 'Jamani Batch 2 (Candling Completed)',
      inwardDate: '2026-12-13',
      vehicleNumber: 'MP18T2002',
      eggsReceived: 1800,
      transitBrokenEggs: 40,
      otherRejectedEggs: 0,
      settableEggs: 1700,
      crackedEggs: 40,
      dirtyEggs: 20,
      misshapenEggs: 0,
      gradingOtherRejected: 0,
      fumigantQty: 110,
      settingDate: '2026-12-14',
      setterMachine: jamMasters.setter2,
      hatcherMachine: jamMasters.hatcher2,
      trolleyCode: 'TRL-J2',
      envLogDate: '2026-12-15',
      includeDeviationLog: false,
      candlingDate: '2026-12-21',
      fertileEggs: 1530,
      infertileClearEggs: 110,
      earlyDeadEggs: 40,
      rottenExplodedEggs: 20,
      stopAtStage: 'candling',
    });

    console.log(
      JSON.stringify(
        {
          mode: 'seed',
          marker: TEST_MARKER,
          priorTestRecordsCleaned: cleaned,
          company: { _id: companyId, name: ctx.company.name },
          branches: {
            anuppur: { _id: ctx.anuppur._id, name: ctx.anuppur.name, code: ctx.anuppur.code },
            jamani: { _id: ctx.jamani._id, name: ctx.jamani.name, code: ctx.jamani.code },
          },
          seededBatches: {
            anuppur: [
              { batchNumber: anuBatch1.batch.batchNumber, status: anuBatch1.batch.lifecycleStatus, totalEggsSet: anuBatch1.batch.totalEggsSet, dispatched: anuBatch1.batch.totalDocsDispatched },
              { batchNumber: anuBatch2.batch.batchNumber, status: anuBatch2.batch.lifecycleStatus, totalEggsSet: anuBatch2.batch.totalEggsSet, dispatched: anuBatch2.batch.totalDocsDispatched },
              { batchNumber: anuBatch3.batch.batchNumber, status: anuBatch3.batch.lifecycleStatus, totalEggsSet: anuBatch3.batch.totalEggsSet, dispatched: anuBatch3.batch.totalDocsDispatched },
            ],
            jamani: [
              { batchNumber: jamBatch1.batch.batchNumber, status: jamBatch1.batch.lifecycleStatus, totalEggsSet: jamBatch1.batch.totalEggsSet, dispatched: jamBatch1.batch.totalDocsDispatched },
              { batchNumber: jamBatch2.batch.batchNumber, status: jamBatch2.batch.lifecycleStatus, totalEggsSet: jamBatch2.batch.totalEggsSet, dispatched: jamBatch2.batch.totalDocsDispatched },
            ],
          },
        },
        null,
        2
      )
    );
  } finally {
    await disconnectDB();
  }
}

run().catch((err) => {
  console.error('[Hatchery Dummy Seed Error]', err);
  process.exit(1);
});
