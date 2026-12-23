import mongoose from 'mongoose';
import Vendor from '../src/models/Vendor.js';
import Company from '../src/models/Company.js';
import Ledger from '../src/models/Ledger.js';
import ItemCategory from '../src/models/ItemCategory.js';
import StockItem from '../src/models/StockItem.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import MasterSequence from '../src/models/MasterSequence.js';

const LOCAL_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp';
const parsed = new URL(LOCAL_URI.replace('mongodb://', 'http://'));
if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
  throw new Error(`ABORT: Refusing to seed non-local host "${parsed.hostname}".`);
}

await mongoose.connect(LOCAL_URI);
const company = await Company.findOne({}).lean();
const ledger = await Ledger.findOne({ company: company._id, isActive: { $ne: false } }).lean();
const cat = await ItemCategory.findOne({ company: company._id, status: 'active' }).lean();
const item = await StockItem.findOne({ company: company._id, category: cat?._id, status: 'active' }).lean();
const tds = await TdsConfiguration.findOne({ company: company._id, tdsNature: '194Q', status: 'active' }).lean();

if (!company || !ledger || !cat || !item) {
  console.error('[Seed] Required local company/ledger/category/item missing. Aborting.');
  await mongoose.disconnect();
  process.exit(1);
}

const seedSuppliers = [
  {
    vendorCode: 'PTY-DEMO-01', accountingCode: 'ACC-SUP-0001', vendorName: 'DEMO Bhopal Feed Mills',
    supplierCategory: 'Feed Supplier', pan: 'DMOSP1001A', gstRegistrationType: 'Regular', gstin: '23DMOSP1001A1Z5',
    msmeRegistered: true, msmeStatus: 'Small', msmeUdyamNumber: 'UDYAM-MP-01-0000101',
    address: '14 Industrial Area, Bhopal', district: 'Bhopal', pinCode: '462023', contactPerson: 'Rakesh Gupta',
    mobile: '9880000001', email: 'demo.sup1@example.local', tdsApplicable: Boolean(tds), tdsSection: tds ? '194Q' : '', billAllocationMethod: 'Agst Ref',
  },
  {
    vendorCode: 'PTY-DEMO-02', accountingCode: 'ACC-SUP-0002', vendorName: 'DEMO Sagar Vet Pharma',
    supplierCategory: 'Medicine & Vaccine Supplier', pan: 'DMOSP1002B', gstRegistrationType: 'Regular', gstin: '23DMOSP1002B1Z3',
    msmeRegistered: true, msmeStatus: 'Micro', msmeUdyamNumber: 'UDYAM-MP-02-0000102',
    address: '7 Civil Lines, Sagar', district: 'Sagar', pinCode: '470001', contactPerson: 'Dr. Neha Jain',
    mobile: '9880000002', email: 'demo.sup2@example.local', tdsApplicable: false, tdsSection: '', billAllocationMethod: 'New Ref',
  },
  {
    vendorCode: 'PTY-DEMO-03', accountingCode: 'ACC-SUP-0003', vendorName: 'DEMO Indore Chicks Hatchery',
    supplierCategory: 'Chicks / Birds Supplier', pan: 'DMOSP1003C', gstRegistrationType: 'Unregistered', gstin: '',
    msmeRegistered: false, msmeStatus: 'Not Applicable', msmeUdyamNumber: '',
    address: '32 Rau Bypass, Indore', district: 'Indore', pinCode: '453331', contactPerson: 'Karan Patel',
    mobile: '9880000003', email: 'demo.sup3@example.local', tdsApplicable: false, tdsSection: '', billAllocationMethod: 'Advance',
  },
  {
    vendorCode: 'PTY-DEMO-04', accountingCode: 'ACC-SUP-0004', vendorName: 'DEMO Jabalpur Poultry Equipment',
    supplierCategory: 'Equipment Supplier', pan: 'DMOSP1004D', gstRegistrationType: 'Composition', gstin: '23DMOSP1004D1Z9',
    msmeRegistered: true, msmeStatus: 'Medium', msmeUdyamNumber: 'UDYAM-MP-04-0000104',
    address: '91 Adhartal, Jabalpur', district: 'Jabalpur', pinCode: '482004', contactPerson: 'Alok Mishra',
    mobile: '9880000004', email: 'demo.sup4@example.local', tdsApplicable: Boolean(tds), tdsSection: tds ? '194Q' : '', billAllocationMethod: 'Agst Ref',
  },
  {
    vendorCode: 'PTY-DEMO-05', accountingCode: 'ACC-SUP-0005', vendorName: 'DEMO Betul Packaging Works',
    supplierCategory: 'Packaging Supplier', pan: 'DMOSP1005E', gstRegistrationType: 'Regular', gstin: '23DMOSP1005E1Z1',
    msmeRegistered: false, msmeStatus: 'Not Applicable', msmeUdyamNumber: '',
    address: '5 MIDC Road, Betul', district: 'Betul', pinCode: '460001', contactPerson: 'Sonal Verma',
    mobile: '9880000005', email: 'demo.sup5@example.local', tdsApplicable: false, tdsSection: '', billAllocationMethod: 'On Account',
  },
  {
    vendorCode: 'PTY-DEMO-06', accountingCode: 'ACC-SUP-0006', vendorName: 'DEMO Rewa Cold Logistics',
    supplierCategory: 'Transport / Logistics', pan: 'DMOSP1006F', gstRegistrationType: 'Unregistered', gstin: '',
    msmeRegistered: false, msmeStatus: 'Not Applicable', msmeUdyamNumber: '',
    address: '19 Transport Nagar, Rewa', district: 'Rewa', pinCode: '486001', contactPerson: 'Harsh Tiwari',
    mobile: '9880000006', email: 'demo.sup6@example.local', tdsApplicable: false, tdsSection: '', billAllocationMethod: 'New Ref',
  },
];

let inserted = 0;
let skipped = 0;
for (const s of seedSuppliers) {
  const exists = await Vendor.findOne({ companyId: company._id, accountingCode: s.accountingCode });
  if (exists) { skipped++; continue; }
  await Vendor.create({
    companyId: company._id,
    accountType: 'Supplier',
    partyRole: 'Supplier',
    country: 'India',
    state: 'Madhya Pradesh',
    city: s.district,
    accountHolderName: s.vendorName,
    accountNumber: `8800002200${inserted + 1}`,
    ifscCode: 'SBIN0001234',
    bankName: 'State Bank of India',
    bankBranch: `${s.district} Main`,
    msmeType: s.msmeRegistered ? s.msmeStatus : 'Not Applicable',
    mappedLedgerIds: [ledger._id],
    linkedLedgerId: ledger._id,
    mappedStockCategoryIds: [cat._id],
    mappedStockItemIds: [item._id],
    status: 'Active',
    ...s,
  });
  inserted++;
}

await MasterSequence.findOneAndUpdate(
  { companyId: company._id, entityType: 'SupplierAccounting', branchId: null },
  { $setOnInsert: { prefix: 'ACC-SUP' }, $max: { currentSequence: 6 } },
  { upsert: true }
);

console.log(JSON.stringify({ inserted, skipped, totalSuppliers: await Vendor.countDocuments({ companyId: company._id }) }));
await mongoose.disconnect();
