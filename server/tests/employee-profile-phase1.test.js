import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Employee from '../src/models/Employee.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
} from '../src/services/codeGeneratorService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_emp_phase1_test';

describe('Employee Profile – Phase 1 Database & Schema Verification', () => {
  const companyA = new mongoose.Types.ObjectId();
  const companyB = new mongoose.Types.ObjectId();

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await Employee.deleteMany({ companyId: { $in: [companyA, companyB] } });
    await Employee.syncIndexes();
  });

  after(async () => {
    await Employee.deleteMany({ companyId: { $in: [companyA, companyB] } });
    await mongoose.connection.db.collection('mastersequences').deleteMany({
      companyId: { $in: [companyA, companyB] },
    });
    await mongoose.disconnect();
  });

  test('Legacy minimal Employee documents remain valid & multiple empty fields do not collide', async () => {
    const e1 = await Employee.create({
      companyId: companyA,
      employeeCode: 'EMP-001',
      fullName: 'Legacy One',
    });
    const e2 = await Employee.create({
      companyId: companyA,
      employeeCode: 'EMP-002',
      fullName: 'Legacy Two',
    });

    assert.equal(e1.accountType, 'Employee');
    assert.equal(e1.employeeSubType, 'Employee');
    assert.equal(e1.country, 'India');
    assert.equal(e1.accountingCode, '');
    assert.equal(e2.aadhaarNumber, '');
    assert.equal(e1.tdsApplicable, false);
    assert.ok(e1.familyDetails && typeof e1.familyDetails === 'object');
    assert.ok(e1.nomineeDetails && typeof e1.nomineeDetails === 'object');
  });

  test('Accounting Code generator creates ACC-EMP-0001 company-wise while keeping unit-scoped employeeCode config', async () => {
    assert.equal(MASTER_CODE_CONFIG.Employee.unitScoped, true);
    assert.equal(MASTER_CODE_CONFIG.Employee.entityPrefix, 'EMP');
    assert.equal(MASTER_CODE_CONFIG.EmployeeAccounting.unitScoped, false);
    assert.equal(MASTER_CODE_CONFIG.EmployeeAccounting.entityPrefix, 'ACC-EMP');
    assert.equal(MASTER_CODE_CONFIG.EmployeeAccounting.padLength, 4);

    const preview1 = await previewNextCode({
      companyId: companyB,
      branchId: null,
      ...MASTER_CODE_CONFIG.EmployeeAccounting,
      model: Employee,
    });
    assert.equal(preview1.code, 'ACC-EMP-0001');

    const alloc1 = await allocateNextCode({
      companyId: companyB,
      branchId: null,
      ...MASTER_CODE_CONFIG.EmployeeAccounting,
      model: Employee,
    });
    assert.equal(alloc1.code, 'ACC-EMP-0001');

    const alloc2 = await allocateNextCode({
      companyId: companyB,
      branchId: null,
      ...MASTER_CODE_CONFIG.EmployeeAccounting,
      model: Employee,
    });
    assert.equal(alloc2.code, 'ACC-EMP-0002');
  });

  test('Partial unique indexes block duplicate non-empty accountingCode, pan, aadhaarNumber, uan, officialEmail, mobile', async () => {
    await Employee.create({
      companyId: companyB,
      employeeCode: 'EMP-001',
      accountingCode: 'ACC-EMP-0001',
      fullName: 'Full Profile Emp',
      fatherOrSpouseName: 'Parent Name',
      dateOfBirth: new Date('1992-05-10'),
      joiningDate: new Date('2021-01-01'),
      dateOfAppointment: new Date('2021-01-01'),
      pan: 'ABCDE1234F',
      aadhaarNumber: '123456789012',
      uan: '100200300400',
      pfNumber: 'MPBPL1234567',
      esicNumber: '31001234560001001',
      dinNumber: '01234567',
      permanentAddress: 'Line 1 Perm',
      communicationAddress: 'Line 1 Comm',
      country: 'India',
      state: 'Madhya Pradesh',
      district: 'Bhopal',
      pincode: '462001',
      mobile: '9876543210',
      officialEmail: 'emp.full@fids.local',
      personalEmail: 'emp.personal@gmail.com',
      maritalStatus: 'Married',
      marriageAnniversary: new Date('2020-02-14'),
      familyDetails: {
        child1Name: 'Child One',
        child2Name: 'Child Two',
        motherName: 'Mother Name',
        fatherName: 'Father Name',
        familyContactNumber: '9876543211',
      },
      bankAccountName: 'Full Profile Emp',
      bankAccountNumber: '12345678901234',
      bankIfscCode: 'SBIN0001234',
      bankBranch: 'Bhopal Main',
      nomineeDetails: {
        name: 'Spouse Name',
        relationship: 'Spouse',
        aadhaarNumber: '987654321098',
        bankAccountName: 'Spouse Name',
        bankAccountNumber: '998877665544',
        bankIfscCode: 'HDFC0001234',
        bankBranch: 'MP Nagar',
      },
      personalAccidentalPolicy: 'PA-2026-01',
      familyMedicalInsurancePolicy: 'MED-2026-01',
      tdsApplicable: true,
      tdsSection: '192',
      billAllocationMethod: 'Agst Ref',
    });

    const dupChecks = [
      { field: 'accountingCode', value: 'ACC-EMP-0001', code: 'EMP-010' },
      { field: 'pan', value: 'ABCDE1234F', code: 'EMP-011' },
      { field: 'aadhaarNumber', value: '123456789012', code: 'EMP-012' },
      { field: 'uan', value: '100200300400', code: 'EMP-013' },
      { field: 'officialEmail', value: 'emp.full@fids.local', code: 'EMP-014' },
      { field: 'mobile', value: '9876543210', code: 'EMP-015' },
    ];

    for (const chk of dupChecks) {
      await assert.rejects(
        Employee.create({
          companyId: companyB,
          employeeCode: chk.code,
          fullName: `Dup ${chk.field}`,
          [chk.field]: chk.value,
        }),
        (err) => err?.code === 11000,
        `Expected duplicate key error for ${chk.field}`
      );
    }
  });

  test('Virtuals calculate yearsWorked (including leave & rejoin) and mask sensitive fields', () => {
    const doc = new Employee({
      companyId: companyB,
      employeeCode: 'EMP-099',
      fullName: 'Tenure Check',
      joiningDate: new Date('2020-01-01'),
      dateOfLeaving: new Date('2022-01-01'),
      pan: 'ABCDE1234F',
      aadhaarNumber: '123456789012',
      esicNumber: '31001234560001001',
      bankAccountNumber: '12345678901234',
      bankIfscCode: 'SBIN0001234',
      nomineeDetails: {
        aadhaarNumber: '987654321098',
        bankAccountNumber: '998877665544',
      },
    });

    assert.ok(doc.yearsWorked >= 1.99 && doc.yearsWorked <= 2.01, `Unexpected yearsWorked: ${doc.yearsWorked}`);
    assert.equal(doc.maskedPan, 'AB••••••4F');
    assert.equal(doc.maskedAadhaar, '••••••••9012');
    assert.equal(doc.maskedEsicNumber, '••••••••1001');
    assert.equal(doc.maskedBankAccountNumber, '•••• •••• 1234');
    assert.equal(doc.maskedBankIfscCode, 'SBIN••••234');
    assert.equal(doc.maskedNomineeAadhaar, '••••••••1098');
    assert.equal(doc.maskedNomineeBankAccountNumber, '•••• •••• 5544');

    // Re-joined after leaving adds both periods
    doc.dateOfRejoining = new Date('2025-01-01');
    assert.ok(doc.yearsWorked >= 2.5, `Expected combined tenure >= 2.5, got ${doc.yearsWorked}`);
  });
});
