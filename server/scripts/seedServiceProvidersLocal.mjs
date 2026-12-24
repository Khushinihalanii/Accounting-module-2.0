import mongoose from 'mongoose';
import ServiceProviderProfile from '../src/models/ServiceProviderProfile.js';
import Company from '../src/models/Company.js';
import { VillageMaster } from '../src/models/VillageMaster.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import MasterSequence from '../src/models/MasterSequence.js';

const LOCAL_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp';
const parsed = new URL(LOCAL_URI.replace('mongodb://', 'http://'));
if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
  throw new Error(`ABORT: Refusing to seed non-local host "${parsed.hostname}".`);
}

await mongoose.connect(LOCAL_URI);
const company = await Company.findOne({}).lean();
const villages = await VillageMaster.find({ status: 'active' }).sort({ villageCode: 1 }).limit(5).lean();
const tds = await TdsConfiguration.findOne({ company: company?._id, tdsNature: '194Q', status: 'active' }).lean();

if (!company || villages.length < 5) {
  console.error('[Seed] Required local company or 5 active Village Master records missing. Aborting.');
  await mongoose.disconnect();
  process.exit(1);
}

const seedData = [
  { accountCode: 'ACC-SPO-0001', spoCode: 'SPO-DEMO-01', sub: 'Individual Service Provider', name: 'DEMO Kavita Yadav', father: 'Ramesh Yadav', husband: 'Mohan Yadav', mob: '9870000001', pan: 'DMOKY1001A', aadhaar: '800000000001', tds: Boolean(tds) },
  { accountCode: 'ACC-SPO-0002', spoCode: 'SPO-DEMO-02', sub: 'Cluster Coordinator', name: 'DEMO Sunita Patel', father: 'Harish Patel', husband: 'Dinesh Patel', mob: '9870000002', pan: 'DMOSP1002B', aadhaar: '800000000002', tds: false },
  { accountCode: 'ACC-SPO-0003', spoCode: 'SPO-DEMO-03', sub: 'Field Supervisor', name: 'DEMO Rekha Verma', father: 'Suresh Verma', husband: 'Anil Verma', mob: '9870000003', pan: 'DMORV1003C', aadhaar: '800000000003', tds: Boolean(tds) },
  { accountCode: 'ACC-SPO-0004', spoCode: 'SPO-DEMO-04', sub: 'Community Resource Person', name: 'DEMO Pooja Tiwari', father: 'Ramlal Tiwari', husband: 'Deepak Tiwari', mob: '9870000004', pan: 'DMOPT1004D', aadhaar: '800000000004', tds: false },
  { accountCode: 'ACC-SPO-0005', spoCode: 'SPO-DEMO-05', sub: 'Individual Service Provider', name: 'DEMO Geeta Dubey', father: 'Kailash Dubey', husband: 'Sanjay Dubey', mob: '9870000005', pan: 'DMOGD1005E', aadhaar: '800000000005', tds: false },
];

let inserted = 0;
let skipped = 0;
for (let i = 0; i < seedData.length; i++) {
  const s = seedData[i];
  const v = villages[i];
  const exists = await ServiceProviderProfile.findOne({ companyId: company._id, accountCode: s.accountCode });
  if (exists) { skipped++; continue; }

  await ServiceProviderProfile.create({
    companyId: company._id,
    accountType: 'Service Provider',
    accountSubType: s.sub,
    accountCode: s.accountCode,
    accountName: s.name,
    serviceProviderName: s.name,
    fatherName: s.father,
    husbandName: s.husband,
    dateOfBirth: new Date(`199${i}-05-12`),
    dateOfJoining: new Date(`2024-0${i + 1}-01`),
    spoCode: s.spoCode,
    fpoId: v.fpoId,
    fpoName: v.fpoName,
    villageId: v._id,
    villageCode: v.villageCode,
    villageName: v.villageName,
    address: `Main Road, ${v.villageName}`,
    country: 'India',
    state: v.stateName,
    district: v.district,
    pinCode: v.pinCode,
    mobile: s.mob,
    officialEmail: `demo.spo${i + 1}@example.local`,
    personalEmail: `demo.spo${i + 1}.p@example.local`,
    pan: s.pan,
    aadhaarNumber: s.aadhaar,
    bankName: 'State Bank of India',
    bankAccountNumber: `7700003300${i + 1}`,
    bankIfscCode: 'SBIN0001234',
    bankBranch: `${v.district} Main`,
    nomineeDetails: {
      name: s.husband,
      relationship: 'Spouse',
      aadhaarNumber: `81000000000${i + 1}`,
      mobile: s.mob,
    },
    membersAssigned: Number(v.noOfMember || 0),
    totalPlacementCapacity: Number(v.totalProductionSpaceSqFt || 0),
    tdsApplicable: s.tds,
    tdsSection: s.tds ? '194Q' : '',
    billAllocationMethod: s.tds ? 'Agst Ref' : 'New Ref',
    status: 'Active',
  });
  inserted++;
}

await MasterSequence.findOneAndUpdate(
  { companyId: company._id, entityType: 'ServiceProviderAccounting', branchId: null },
  { $setOnInsert: { prefix: 'ACC-SPO' }, $max: { currentSequence: 5 } },
  { upsert: true }
);

console.log(JSON.stringify({ inserted, skipped, total: await ServiceProviderProfile.countDocuments({ companyId: company._id }) }));
await mongoose.disconnect();
