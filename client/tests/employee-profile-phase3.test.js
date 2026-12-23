import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_ROOT = path.resolve(__dirname, '..');

describe('Employee Profile – Phase 3 Frontend Verification', () => {
  test('Sidebar and AppRoutes enforce dedicated employees.read permission', () => {
    const sidebarSource = fs.readFileSync(path.join(CLIENT_ROOT, 'src/components/layout/Sidebar.jsx'), 'utf8');
    const routesSource = fs.readFileSync(path.join(CLIENT_ROOT, 'src/routes/AppRoutes.jsx'), 'utf8');

    assert.ok(sidebarSource.includes("path: '/master-management/employees', icon: UserCheck, permission: 'employees.read'"));
    assert.ok(sidebarSource.includes("path: '/master-management/employee-financial-profile', icon: CreditCard, permission: 'employees.read'"));
    assert.ok(routesSource.includes('path="master-management/employees"'));
    assert.ok(routesSource.includes('<ProtectedRoute permission="employees.read">'));
  });

  test('EmployeeFormModal, FamilyDetailsModal, and DisplayModal render all 9 sections via Vite SSR', async () => {
    const prevStorage = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    };

    const vite = await createServer({
      root: CLIENT_ROOT,
      server: { middlewareMode: true },
      appType: 'custom',
    });

    try {
      const [
        { AuthProvider },
        { CompanyProvider },
        { BranchProvider },
        { NotificationProvider },
        { default: EmployeeFormModal },
        { default: EmployeeFamilyDetailsModal },
        { default: EmployeeDisplayModal },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/CompanyContext.jsx'),
        vite.ssrLoadModule('/src/context/BranchContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/masters/EmployeeFormModal.jsx'),
        vite.ssrLoadModule('/src/pages/masters/EmployeeFamilyDetailsModal.jsx'),
        vite.ssrLoadModule('/src/pages/masters/EmployeeDisplayModal.jsx'),
      ]);

      const formHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            CompanyProvider,
            null,
            React.createElement(
              BranchProvider,
              null,
              React.createElement(
                NotificationProvider,
                null,
                React.createElement(EmployeeFormModal, {
                  isOpen: true,
                  onClose: () => {},
                  companyId: '507f1f77bcf86cd799439011',
                })
              )
            )
          )
        )
      );

      const expectedSections = [
        'Basic &amp; Employment',
        'ID &amp; Address',
        'Personal &amp; Family',
        'Bank &amp; Nominee',
        'Insurance &amp; TDS',
        '1. Basic Employee Details',
        '2. Employment Details',
        'Account Type',
        'Employee Sub Type',
        'Accounting Code',
        'Employee ID',
        'Number of Years Worked',
        'Next',
      ];
      for (const s of expectedSections) {
        assert.ok(formHtml.includes(s), `Missing expected text in EmployeeFormModal: ${s}`);
      }

      const familyHtml = renderToString(
        React.createElement(EmployeeFamilyDetailsModal, {
          isOpen: true,
          onClose: () => {},
          initialValue: { child1Name: 'Aarav', motherName: 'Geeta' },
          onSave: () => {},
        })
      );
      assert.ok(familyHtml.includes('Child 1 Name'));
      assert.ok(familyHtml.includes('Child 2 Name'));
      assert.ok(familyHtml.includes('Mother&#x27;s Name'));
      assert.ok(familyHtml.includes('Father&#x27;s Name'));
      assert.ok(familyHtml.includes('Family Contact Number'));

      const displayHtml = renderToString(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/master-management/employees'] },
          React.createElement(EmployeeDisplayModal, {
            isOpen: true,
            onClose: () => {},
            employee: {
              _id: 'emp1',
              employeeCode: 'EMP-001',
              accountingCode: 'ACC-EMP-0001',
              fullName: 'Ramesh Verma',
              pan: 'ABCPV1234D',
              aadhaarNumber: '234567890123',
              yearsWorked: 4.12,
              nomineeDetails: { name: 'Anita Verma', relationship: 'Spouse', aadhaarNumber: '345678901234' },
              tdsApplicable: true,
              tdsSection: '192',
              billAllocationMethod: 'Agst Ref',
            },
          })
        )
      );
      assert.ok(displayHtml.includes('ACC-EMP-0001'));
      assert.ok(displayHtml.includes('Reveal Sensitive IDs'));
      assert.ok(displayHtml.includes('4.12 yrs'));
    } finally {
      await vite.close();
      globalThis.localStorage = prevStorage;
    }
  });
});
