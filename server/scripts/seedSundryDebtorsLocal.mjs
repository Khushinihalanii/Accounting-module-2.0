import mongoose from 'mongoose';
import Company from '../src/models/Company.js';
import Ledger from '../src/models/Ledger.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import SundryDebtorProfile from '../src/models/SundryDebtorProfile.js';
import MasterSequence from '../src/models/MasterSequence.js';

const LOCAL_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp';

const DEMO_ROWS = [
  {
    accountCode: 'ACC-SDR-0001',
    accountName: 'DEMO Bhopal Agro Traders',
    fatherName: 'Ramesh Sharma',
    pan: 'SDRA11111A',
    aadhaarNumber: '910000000001',
    gstin: '23SDRA11111A1Z5',
    address: 'Plot 12, Mandideep Industrial Area',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Bhopal',
    pinCode: '462046',
    contactPerson: 'Anil Sharma',
    mobile: '9826011101',
    email: 'bhopal.agro@demo.local',
    bankAccountName: 'DEMO Bhopal Agro Traders',
    bankAccountNumber: '110022330001',
    bankIfscCode: 'SBIN0001234',
    bankBranch: 'SBI - Bhopal Main Branch',
    tdsApplicable: true,
    billAllocationMethod: 'New Ref',
  },
  {
    accountCode: 'ACC-SDR-0002',
    accountName: 'DEMO Sehore Poultry Mart',
    fatherName: 'Suresh Verma',
    pan: 'SDRB22222B',
    aadhaarNumber: '910000000002',
    gstin: '23SDRB22222B1Z4',
    address: 'Near Mandi Gate, Sehore',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Sehore',
    pinCode: '466001',
    contactPerson: 'Vikas Verma',
    mobile: '9826011102',
    email: 'sehore.mart@demo.local',
    bankAccountName: 'DEMO Sehore Poultry Mart',
    bankAccountNumber: '110022330002',
    bankIfscCode: 'HDFC0000456',
    bankBranch: 'HDFC - Sehore Branch',
    tdsApplicable: false,
    billAllocationMethod: 'Agst Ref',
  },
  {
    accountCode: 'ACC-SDR-0003',
    accountName: 'DEMO Indore Fresh Feeds',
    fatherName: 'Mahesh Gupta',
    pan: 'SDRC33333C',
    aadhaarNumber: '910000000003',
    gstin: '23SDRC33333C1Z3',
    address: 'AB Road, Dewas Naka, Indore',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Indore',
    pinCode: '452010',
    contactPerson: 'Rohit Gupta',
    mobile: '9826011103',
    email: 'indore.fresh@demo.local',
    bankAccountName: 'DEMO Indore Fresh Feeds',
    bankAccountNumber: '110022330003',
    bankIfscCode: 'ICIC0000789',
    bankBranch: 'ICICI - Indore Main',
    tdsApplicable: true,
    billAllocationMethod: 'Advance',
  },
  {
    accountCode: 'ACC-SDR-0004',
    accountName: 'DEMO Vidisha Egg Distributors',
    fatherName: 'Dinesh Patel',
    pan: 'SDRD44444D',
    aadhaarNumber: '910000000004',
    gstin: '23SDRD44444D1Z2',
    address: 'Station Road, Vidisha',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Vidisha',
    pinCode: '464001',
    contactPerson: 'Karan Patel',
    mobile: '9826011104',
    email: 'vidisha.eggs@demo.local',
    bankAccountName: 'DEMO Vidisha Egg Distributors',
    bankAccountNumber: '110022330004',
    bankIfscCode: 'PUNB0123400',
    bankBranch: 'PNB - Vidisha',
    tdsApplicable: false,
    billAllocationMethod: 'On Account',
  },
  {
    accountCode: 'ACC-SDR-0005',
    accountName: 'DEMO Jabalpur Kisan Mart',
    fatherName: 'Rajesh Tiwari',
    pan: 'SDRE55555E',
    aadhaarNumber: '910000000005',
    gstin: '23SDRE55555E1Z1',
    address: 'Krishi Upaj Mandi, Jabalpur',
    country: 'India',
    state: 'Madhya Pradesh',
    district: 'Jabalpur',
    pinCode: '482002',
    contactPerson: 'Deepak Tiwari',
    mobile: '9826011105',
    email: 'jabalpur.kisan@demo.local',
    bankAccountName: 'DEMO Jabalpur Kisan Mart',
    bankAccountNumber: '110022330005',
    bankIfscCode: 'SBIN0004321',
    bankBranch: 'SBI - Jabalpur Civil Lines',
    tdsApplicable: false,
    billAllocationMethod: 'New Ref',
  },
];

async function run() {
  if (!LOCAL_URI.includes('127.0.0.1')) {
    throw new Error('Refusing to seed non-local MongoDB.');
  }
  await mongoose.connect(LOCAL_URI);
  const company = await Company.findOne().sort({ createdAt: 1 }).lean();
  if (!company) throw new Error('No company found in local DB.');

  const ledger = await Ledger.findOne({ company: company._id, isActive: true }).sort({ createdAt: 1 }).lean();
  if (!ledger) throw new Error('No active ledger found in local DB.');

  const tds = await TdsConfiguration.findOne({ company: company._id, status: 'active' }).lean();

  let inserted = 0;
  let skipped = 0;
  for (const row of DEMO_ROWS) {
    const exists = await SundryDebtorProfile.findOne({ companyId: company._id, accountCode: row.accountCode }).lean();
    if (exists) {
      skipped += 1;
      continue;
    }
    await SundryDebtorProfile.create({
      companyId: company._id,
      accountType: 'Sundry Debtor',
      ...row,
      generalLedgerId: ledger._id,
      tdsApplicable: row.tdsApplicable && Boolean(tds),
      tdsConfigurationId: row.tdsApplicable && tds ? tds._id : null,
      tdsSection: row.tdsApplicable && tds ? (tds.tdsNature || tds.ruleName || '') : '',
      status: 'Active',
    });
    inserted += 1;
  }

  await MasterSequence.findOneAndUpdate(
    { companyId: company._id, branchId: null, entityType: 'SundryDebtorAccounting' },
    { $max: { nextSeq: DEMO_ROWS.length } },
    { upsert: true }
  );

  console.log(JSON.stringify({ inserted, skipped, total: DEMO_ROWS.length }));
  await mongoose.disconnect();
}

run().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
