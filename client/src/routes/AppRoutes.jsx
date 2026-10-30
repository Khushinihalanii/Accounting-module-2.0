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
import LedgersPage from '../pages/accounting/LedgersPage.jsx';
import VoucherTypesPage from '../pages/accounting/VoucherTypesPage.jsx';
import CostCategoriesPage from '../pages/accounting/CostCategoriesPage.jsx';
import CostCentresPage from '../pages/accounting/CostCentresPage.jsx';
import ChartOfAccountsPage from '../pages/accounting/ChartOfAccountsPage.jsx';
import VouchersPage from '../pages/accounting/VouchersPage.jsx';
import { LoadingState } from '../components/common/Feedback.jsx';

function ProtectedRoute({ children, permission }) {
  const { isAuthenticated, loading, isSuperAdmin, hasPermission } = useAuth();

  if (loading) {
    return <LoadingState message="Verifying authentication session..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (permission && !isSuperAdmin && !hasPermission(permission)) {
    return <Navigate to="/" replace />;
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
