import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  aggregateUserAuthorization,
  validateAndFilterPermissionsForActor,
} from '../src/utils/tenantScope.js';
import { requirePermission } from '../src/middleware/auth.js';
import { createCompany } from '../src/controllers/companyController.js';
import { getCompanyAdminDefaultPermissions } from '../src/config/modulesRegistry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientSrcRoot = path.resolve(__dirname, '../../client/src');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('Unit Tests: Permission-Based Company Creation RBAC', () => {
  test('1. Accountant without companies.create does not receive companies.create', () => {
    const user = {
      roles: [
        {
          name: 'Accountant',
          key: 'c_123456_accountant',
          status: 'active',
          permissions: ['companies.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
          schemaVersion: 2,
        },
      ],
      permissionOverrides: [],
    };
    const ctx = aggregateUserAuthorization({ user });
    assert.equal(ctx.isSuperAdmin, false);
    assert.equal(ctx.effectivePermissions.includes('companies.create'), false);
    assert.equal(ctx.effectivePermissions.includes('companies.read'), true);
  });

  test('2. Accountant with explicit companies.create (via role or override) retains companies.create, and -companies.create revokes it', () => {
    const roleWithCreate = {
      roles: [
        {
          name: 'Accountant',
          key: 'c_123456_accountant',
          status: 'active',
          permissions: ['companies.read', 'companies.create', 'ledgers.read'],
          schemaVersion: 2,
        },
      ],
      permissionOverrides: [],
    };
    const ctxRole = aggregateUserAuthorization({ user: roleWithCreate });
    assert.equal(ctxRole.effectivePermissions.includes('companies.create'), true);
    assert.equal(ctxRole.effectivePermissions.includes('companies.update'), false);

    const overrideWithCreate = {
      roles: [
        {
          name: 'Accountant',
          key: 'c_123456_accountant',
          status: 'active',
          permissions: ['companies.read', 'ledgers.read'],
          schemaVersion: 2,
        },
      ],
      permissionOverrides: ['companies.create'],
    };
    const ctxOverride = aggregateUserAuthorization({ user: overrideWithCreate });
    assert.equal(ctxOverride.effectivePermissions.includes('companies.create'), true);

    const revokedOverride = {
      roles: [
        {
          name: 'Accountant',
          key: 'c_123456_accountant',
          status: 'active',
          permissions: ['companies.read', 'companies.create'],
          schemaVersion: 2,
        },
      ],
      permissionOverrides: ['-companies.create'],
    };
    const ctxRevoked = aggregateUserAuthorization({ user: revokedOverride });
    assert.equal(ctxRevoked.effectivePermissions.includes('companies.create'), false);
  });

  test('3. Admin / Company Admin default permissions & privilege escalation prevention remain intact', () => {
    const companyAdminPerms = getCompanyAdminDefaultPermissions();
    assert.equal(companyAdminPerms.includes('companies.create'), false);

    const superAdminCtx = aggregateUserAuthorization({
      user: {
        roles: [{ name: 'Super Admin', key: 'super_admin', status: 'active', permissions: [] }],
      },
    });
    assert.equal(superAdminCtx.isSuperAdmin, true);
    assert.equal(superAdminCtx.effectivePermissions.includes('companies.create'), true);

    const escalation = validateAndFilterPermissionsForActor({
      permissions: ['companies.create'],
      isSuperAdmin: false,
      userPermissions: companyAdminPerms,
    });
    assert.equal(escalation.valid, false);
    assert.equal(escalation.code, 'FORBIDDEN');
  });

  test('4. Backend middleware and controller return 403 Forbidden for direct API access without companies.create', async () => {
    const middleware = requirePermission('companies.create');
    const req = {
      user: { _id: 'u1', status: 'active' },
      userPermissions: ['companies.read', 'ledgers.read', 'vouchers.read'],
      revokedPermissions: new Set(),
      isSuperAdmin: false,
    };
    const res = createMockRes();
    let nextCalled = false;
    middleware(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');

    // Also verify createCompany controller defense-in-depth check
    const ctrlRes = createMockRes();
    await createCompany(
      { ...req, body: { name: 'Direct Bypass', financialYearFrom: '2026-04-01', booksBeginningFrom: '2026-04-01' } },
      ctrlRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(ctrlRes.statusCode, 403);
    assert.equal(ctrlRes.body.error.code, 'FORBIDDEN');
  });

  test('5. Frontend components gate only company creation by permission and keep Dashboard, Financial Accounting, and Reports visible', () => {
    const dashboardSrc = fs.readFileSync(path.join(clientSrcRoot, 'pages/DashboardPage.jsx'), 'utf8');
    const companiesSrc = fs.readFileSync(path.join(clientSrcRoot, 'pages/CompaniesPage.jsx'), 'utf8');
    const sidebarSrc = fs.readFileSync(path.join(clientSrcRoot, 'components/layout/Sidebar.jsx'), 'utf8');
    const routesSrc = fs.readFileSync(path.join(clientSrcRoot, 'routes/AppRoutes.jsx'), 'utf8');

    // Dashboard gates "Create First Company" & "New Company" behind canCreateCompany (hasPermission('companies.create'))
    assert.ok(dashboardSrc.includes("hasPermission('companies.create')"));
    assert.ok(dashboardSrc.includes('canCreateCompany ?'));
    assert.ok(
      dashboardSrc.includes(
        'No company is currently assigned to your account. Please contact your administrator for company access.'
      )
    );

    // CompaniesPage gates Create Company & Create First Company behind canCreateCompany (permission-based, not role-name)
    assert.ok(companiesSrc.includes("const canCreateCompany = hasPermission('companies.create')"));
    assert.ok(companiesSrc.includes('{canCreateCompany && ('));
    assert.ok(!companiesSrc.includes('{isSuperAdmin && (\n          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>'));

    // Sidebar does NOT use a blanket company-presence gate to hide Financial Accounting or Reports
    assert.equal(sidebarSrc.includes('hasCompanyContext'), false);
    assert.ok(sidebarSrc.includes('const visibleAccountingNav = filterNav(financialAccountingNavItems);'));
    assert.ok(sidebarSrc.includes('const visibleReportNav = filterNav(reportNavItems);'));

    // AppRoutes uses permission-based checks without blanket no-company blocking
    assert.equal(routesSrc.includes('allowCompanyCreatorWithoutCompany'), false);
    assert.ok(routesSrc.includes("permission={['companies.read', 'companies.create']}"));
  });
});
