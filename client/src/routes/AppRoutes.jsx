import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import AppLayout from '../components/layout/AppLayout.jsx';
import LoginPage from '../pages/LoginPage.jsx';
import SetupAdminPage from '../pages/SetupAdminPage.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import CompaniesPage from '../pages/CompaniesPage.jsx';
import GroupsPage from '../pages/GroupsPage.jsx';
import BranchesPage from '../pages/BranchesPage.jsx';
import UsersPage from '../pages/UsersPage.jsx';
import RolesPage from '../pages/RolesPage.jsx';
import AccountingGroupsPage from '../pages/accounting/AccountingGroupsPage.jsx';
import AccountsMasterPage from '../pages/accounting/AccountsMasterPage.jsx';
import AccountBranchMappingPage from '../pages/accounting/AccountBranchMappingPage.jsx';
import TdsConfigurationPage from '../pages/accounting/TdsConfigurationPage.jsx';
import ServiceChargesOthersPage from '../pages/accounting/ServiceChargesOthersPage.jsx';
import LedgersPage from '../pages/accounting/LedgersPage.jsx';
import VoucherTypesPage from '../pages/accounting/VoucherTypesPage.jsx';
import CostCategoriesPage from '../pages/accounting/CostCategoriesPage.jsx';
import CostCentresPage from '../pages/accounting/CostCentresPage.jsx';
import ChartOfAccountsPage from '../pages/accounting/ChartOfAccountsPage.jsx';
import VouchersPage from '../pages/accounting/VouchersPage.jsx';
import DayBookPage from '../pages/reports/DayBookPage.jsx';
import LedgerReportPage from '../pages/reports/LedgerReportPage.jsx';
import TrialBalancePage from '../pages/reports/TrialBalancePage.jsx';
import ProfitLossPage from '../pages/reports/ProfitLossPage.jsx';
import BalanceSheetPage from '../pages/reports/BalanceSheetPage.jsx';
import { LoadingState } from '../components/common/Feedback.jsx';

function ProtectedRoute({ children, permission }) {
  const { isAuthenticated, loading, isSuperAdmin, hasPermission } = useAuth();

  if (loading) {
    return <LoadingState message="Verifying authentication session..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (permission && !isSuperAdmin) {
    const hasAccess = Array.isArray(permission)
      ? permission.some((p) => hasPermission(p))
      : hasPermission(permission);
    if (!hasAccess) {
      return <Navigate to="/" replace />;
    }
  }

  return children;
}

export default function AppRoutes() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <LoadingState message="Initializing FIDS ERP..." />;
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route path="/setup" element={<SetupAdminPage />} />

      {/* Protected ERP Application Shell */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        {/* Master Records - Group Master & Accounts Master */}
        <Route
          path="master-records/groups"
          element={
            <ProtectedRoute permission="accounting_groups.read">
              <AccountingGroupsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-records/accounts"
          element={
            <ProtectedRoute permission="ledgers.read">
              <AccountsMasterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-records/account-branch-mapping"
          element={
            <ProtectedRoute permission={['branches.manage', 'branches.read', 'ledgers.read']}>
              <AccountBranchMappingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-records/tds-configuration"
          element={
            <ProtectedRoute permission="companies.read">
              <TdsConfigurationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-records/service-charges-others"
          element={
            <ProtectedRoute permission="companies.read">
              <ServiceChargesOthersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-records"
          element={<Navigate to="/master-records/groups" replace />}
        />
        <Route
          path="accounting/chart-of-accounts"
          element={
            <ProtectedRoute permission="accounting_groups.read">
              <ChartOfAccountsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/groups"
          element={
            <ProtectedRoute permission="accounting_groups.read">
              <AccountingGroupsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/ledgers"
          element={
            <ProtectedRoute permission="ledgers.read">
              <LedgersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/cost-categories"
          element={
            <ProtectedRoute permission="cost_categories.read">
              <CostCategoriesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="cost-categories"
          element={<Navigate to="/accounting/cost-categories" replace />}
        />
        <Route
          path="accounting/cost-centres"
          element={
            <ProtectedRoute permission="cost_centres.read">
              <CostCentresPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="cost-centres"
          element={<Navigate to="/accounting/cost-centres" replace />}
        />
        <Route
          path="accounting/voucher-types"
          element={
            <ProtectedRoute permission="voucher_types.read">
              <VoucherTypesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="vouchers"
          element={
            <ProtectedRoute permission="vouchers.read">
              <VouchersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/daybook"
          element={
            <ProtectedRoute permission={['reports.read', 'vouchers.read']}>
              <DayBookPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/daybook"
          element={<Navigate to="/reports/daybook" replace />}
        />
        <Route
          path="reports/ledger"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read']}>
              <LedgerReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/ledger"
          element={<Navigate to="/reports/ledger" replace />}
        />
        <Route
          path="reports/balance-sheet"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read']}>
              <BalanceSheetPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/balance-sheet"
          element={<Navigate to="/reports/balance-sheet" replace />}
        />
        <Route
          path="reports/profit-loss"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read']}>
              <ProfitLossPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/profit-loss"
          element={<Navigate to="/reports/profit-loss" replace />}
        />
        <Route
          path="reports/trial-balance"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read']}>
              <TrialBalancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/trial-balance"
          element={<Navigate to="/reports/trial-balance" replace />}
        />
        <Route
          path="companies"
          element={
            <ProtectedRoute permission="companies.read">
              <CompaniesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="groups"
          element={
            <ProtectedRoute permission="groups.manage">
              <GroupsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="branches"
          element={
            <ProtectedRoute permission="branches.manage">
              <BranchesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="users"
          element={
            <ProtectedRoute permission="users.read">
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="roles"
          element={
            <ProtectedRoute permission="roles.read">
              <RolesPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
