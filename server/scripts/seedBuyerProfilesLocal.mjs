import mongoose from 'mongoose';
import Customer from '../src/models/Customer.js';
import Fpo from '../src/models/Fpo.js';
import Ledger from '../src/models/Ledger.js';
import ItemCategory from '../src/models/ItemCategory.js';
import StockItem from '../src/models/StockItem.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import Company from '../src/models/Company.js';
import MasterSequence from '../src/models/MasterSequence.js';

const LOCAL_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp';

const parsed = new URL(LOCAL_URI.replace('mongodb://', 'http://'));
if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
  throw new Error(`ABORT: Refusing to seed non-local host "${parsed.hostname}".`);
}

await mongoose.connect(LOCAL_URI);
console.log('[Seed] Connected strictly to LOCAL MongoDB:', LOCAL_URI);

const company = await Company.findOne({}).lean();
if (!company) {
  console.error('[Seed] No company found in local DB. Aborting.');
  await mongoose.disconnect();
  process.exit(1);
}
const cId = company._id;

// Ensure minimal local DEMO masters exist without deleting or duplicating anything
let ledger = await Ledger.findOne({ company: cId, isActive: { $ne: false } }).lean();
if (!ledger) {
  console.error('[Seed] No Ledger found for local company. Aborting.');
  await mongoose.disconnect();
  process.exit(1);
}

const fpos = await Fpo.find({ status: 'active' }).sort({ fpoCode: 1 }).limit(3).lean();
if (fpos.length === 0) {
  console.error('[Seed] No active FPOs found in local DB. Aborting.');
  await mongoose.disconnect();
  process.exit(1);
}

let demoCat = await ItemCategory.findOne({ company: cId, code: 'DEMO-POULTRY' });
if (!demoCat) {
  demoCat = await ItemCategory.create({
    company: cId,
    name: 'DEMO Poultry Produce',
    code: 'DEMO-POULTRY',
    description: 'Local demo stock category for Buyer Profile testing',
    status: 'active',
  });
}

let demoItem = await StockItem.findOne({ company: cId, code: 'DEMO-BR-01' });
if (!demoItem) {
  demoItem = await StockItem.create({
    company: cId,
    name: 'DEMO Broiler Live Bird',
    code: 'DEMO-BR-01',
    category: demoCat._id,
    status: 'active',
  });
}

let demoTds = await TdsConfiguration.findOne({ company: cId, tdsNature: '194Q', status: 'active' }).lean();
if (!demoTds) {
  demoTds = await TdsConfiguration.create({
    company: cId,
    documentNumber: 'DEMO-TDS-194Q',
    ruleName: 'DEMO Purchase TDS 194Q',
    tdsAccount: ledger._id,
    tdsPayableLedger: ledger._id,
    tdsNature: '194Q',
    tdsPercentage: 0.1,
    effectiveFrom: new Date('2025-04-01'),
    thresholdAmount: 5000000,
    status: 'active',
  });
}

const demoProfiles = [
  {
    customerCode: 'CUST-DEMO-01',
    accountingCode: 'ACC-BUY-0001',
    customerName: 'DEMO Bhopal Independent Trader',
    accountSubType: 'Regular',
    isMainBuyer: false,
    mappingType: 'Independent',
    mappedFpoIds: [],
    pan: 'DMOBP1001A',
    aadhaarNumber: '900000000001',
    contactPerson: 'Vikram Sahu',
    mobile: '9890000001',
    email: 'demo.buyer1@example.local',
    address: '12 Mandi Road, Bhopal',
    district: 'Bhopal',
    pinCode: '462001',
    creditLimitProvided: false,
    creditLimit: 0,
    creditLimitApprovalStatus: 'Not Required',
    agreementSigned: false,
    securityChequeCollected: false,
    tdsApplicable: false,
    tcsApplicable: false,
    billAllocationMethod: 'New Ref',
  },
  {
    customerCode: 'CUST-DEMO-02',
    accountingCode: 'ACC-BUY-0002',
    customerName: 'DEMO Narmada FPO Buyer',
    accountSubType: 'Wholesale',
    isMainBuyer: false,
    mappingType: 'FPO',
    mappedFpoIds: [fpos[0]._id],
    pan: 'DMOBP1002B',
    contactPerson: 'Manish Patel',
    mobile: '9890000002',
    email: 'demo.buyer2@example.local',
    address: '45 FPO Complex, Sagar',
    district: 'Sagar',
    pinCode: '470226',
    creditLimitProvided: false,
    creditLimit: 0,
    creditLimitApprovalStatus: 'Not Required',
    agreementSigned: false,
    securityChequeCollected: false,
    tdsApplicable: true,
    tdsSection: '194Q',
    tcsApplicable: false,
    billAllocationMethod: 'Agst Ref',
  },
  {
    customerCode: 'CUST-DEMO-03',
    accountingCode: 'ACC-BUY-0003',
    customerName: 'DEMO Malwa Trader & FPO Buyer',
    accountSubType: 'Distributor',
    isMainBuyer: false,
    mappingType: 'Both',
    mappedFpoIds: fpos.slice(0, 2).map((f) => f._id),
    pan: 'DMOBP1003C',
    contactPerson: 'Ritesh Jain',
    mobile: '9890000003',
    email: 'demo.buyer3@example.local',
    address: '88 AB Road, Indore',
    district: 'Indore',
    pinCode: '452001',
    creditLimitProvided: true,
    creditLimit: 300000,
    creditLimitSection: 'Regional Trade Credit',
    creditLimitApprovalStatus: 'Approved',
    agreementSigned: false,
    securityChequeCollected: false,
    tdsApplicable: false,
    tcsApplicable: false,
    billAllocationMethod: 'Agst Ref',
  },
  {
    customerCode: 'CUST-DEMO-04',
    accountingCode: 'ACC-BUY-0004',
    customerName: 'DEMO Central Main Buyer Pvt Ltd',
    accountSubType: 'Main Buyer',
    isMainBuyer: true,
    mappingType: 'Both',
    mappedFpoIds: [fpos[0]._id],
    pan: 'DMOBP1004D',
    gstin: '23DMOBP1004D1Z5',
    contactPerson: 'Anil Sharma',
    mobile: '9890000004',
    email: 'demo.buyer4@example.local',
    address: '101 Commercial Hub, Bhopal',
    district: 'Bhopal',
    pinCode: '462011',
    creditLimitProvided: true,
    creditLimit: 1000000,
    creditLimitSection: 'Enterprise Main Limit',
    creditLimitApprovalStatus: 'Approved',
    agreementSigned: true,
    agreementDate: new Date('2026-01-01'),
    agreementPeriodMonths: 24,
    securityChequeCollected: false,
    tdsApplicable: true,
    tdsSection: '194Q',
    tcsApplicable: false,
    billAllocationMethod: 'Agst Ref',
  },
  {
    customerCode: 'CUST-DEMO-05',
    accountingCode: 'ACC-BUY-0005',
    customerName: 'DEMO Sub-Buyer Counter Kolar',
    accountSubType: 'Sub-Buyer',
    isMainBuyer: false,
    linkMainBuyerCode: 'CUST-DEMO-04',
    mappingType: 'Trader',
    mappedFpoIds: [],
    pan: 'DMOBP1005E',
    contactPerson: 'Pooja Verma',
    mobile: '9890000005',
    email: 'demo.buyer5@example.local',
    address: '22 Kolar Road, Bhopal',
    district: 'Bhopal',
    pinCode: '462042',
    creditLimitProvided: false,
    creditLimit: 0,
    creditLimitApprovalStatus: 'Not Required',
    agreementSigned: false,
    securityChequeCollected: false,
    tdsApplicable: false,
    tcsApplicable: false,
    billAllocationMethod: 'On Account',
  },
  {
    customerCode: 'CUST-DEMO-06',
    accountingCode: 'ACC-BUY-0006',
    customerName: 'DEMO Satpura Pending Credit Buyer',
    accountSubType: 'Retail',
    isMainBuyer: false,
    mappingType: 'Trader',
    mappedFpoIds: [],
    pan: 'DMOBP1006F',
    contactPerson: 'Deepak Dubey',
    mobile: '9890000006',
    email: 'demo.buyer6@example.local',
    address: '9 Station Road, Betul',
    district: 'Betul',
    pinCode: '460001',
    creditLimitProvided: true,
    creditLimit: 250000,
    creditLimitSection: 'New Buyer Credit Request',
    creditLimitApprovalStatus: 'Pending',
    agreementSigned: false,
    securityChequeCollected: false,
    tdsApplicable: false,
    tcsApplicable: false,
    billAllocationMethod: 'Advance',
  },
  {
    customerCode: 'CUST-DEMO-07',
    accountingCode: 'ACC-BUY-0007',
    customerName: 'DEMO Vindhya Agreement & Cheque Buyer',
    accountSubType: 'Corporate',
    isMainBuyer: false,
    mappingType: 'Both',
    mappedFpoIds: [fpos[0]._id],
    pan: 'DMOBP1007G',
    gstin: '23DMOBP1007G1Z2',
    contactPerson: 'Sunita Tiwari',
    mobile: '9890000007',
    email: 'demo.buyer7@example.local',
    address: '55 Civil Lines, Rewa',
    district: 'Rewa',
    pinCode: '486001',
    creditLimitProvided: true,
    creditLimit: 750000,
    creditLimitSection: 'Secured Agreement Limit',
    creditLimitApprovalStatus: 'Pending',
    avgDailyListingKg: 2400,
    avgDailyTurnover: 320000,
    agreementSigned: true,
    agreementDate: new Date('2026-02-15'),
    agreementPeriodMonths: 12,
    securityChequeCollected: true,
    securityCheques: [
      {
        chequeNumber: 'DEMO-CHQ-701',
        bankName: 'State Bank of India',
        branch: 'Rewa Main',
        chequeDate: new Date('2026-02-15'),
        amount: 250000,
        status: 'Held',
      },
      {
        chequeNumber: 'DEMO-CHQ-702',
        bankName: 'HDFC Bank',
        branch: 'Rewa City',
        chequeDate: new Date('2026-02-16'),
        amount: 250000,
        status: 'Held',
      },
    ],
    tdsApplicable: true,
    tdsSection: '194Q',
    tcsApplicable: false,
    billAllocationMethod: 'Agst Ref',
  },
];

let inserted = 0;
let skipped = 0;
let mainBuyerDoc = null;

for (const p of demoProfiles) {
  const existing = await Customer.findOne({ companyId: cId, accountingCode: p.accountingCode });
  if (existing) {
    skipped++;
    if (p.customerCode === 'CUST-DEMO-04') mainBuyerDoc = existing;
    continue;
  }

  const { linkMainBuyerCode, ...rest } = p;
  const created = await Customer.create({
    companyId: cId,
    accountType: 'Buyer',
    country: 'India',
    state: 'Madhya Pradesh',
    city: rest.district,
    accountHolderName: rest.customerName,
    accountNumber: `9900001100${inserted + 1}`,
    ifscCode: 'SBIN0001234',
    bankName: 'State Bank of India',
    bankBranch: `${rest.district} Main`,
    mappedLedgerIds: [ledger._id],
    linkedLedgerId: ledger._id,
    mappedStockCategoryIds: [demoCat._id],
    mappedStockItemIds: [demoItem._id],
    mainBuyerId: linkMainBuyerCode && mainBuyerDoc ? mainBuyerDoc._id : null,
    status: 'Active',
    ...rest,
  });
  if (p.customerCode === 'CUST-DEMO-04') mainBuyerDoc = created;
  inserted++;
}

// Keep Accounting Code counter synced above DEMO codes
await MasterSequence.findOneAndUpdate(
  { companyId: cId, entityType: 'CustomerAccounting', branchId: null },
  { $setOnInsert: { prefix: 'ACC-BUY' }, $max: { currentSequence: 7 } },
  { upsert: true }
);

console.log(JSON.stringify({ inserted, skipped, totalBuyersInCompany: await Customer.countDocuments({ companyId: cId }) }));
await mongoose.disconnect();
