import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import AppLayout from '../components/layout/AppLayout.jsx';
import LoginPage from '../pages/LoginPage.jsx';
import ForcePasswordChangeScreen from '../components/auth/ForcePasswordChangeScreen.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import CompaniesPage from '../pages/CompaniesPage.jsx';
import GroupsPage from '../pages/GroupsPage.jsx';
import BranchesPage from '../pages/BranchesPage.jsx';
import UsersPage from '../pages/UsersPage.jsx';
import RolesPage from '../pages/RolesPage.jsx';
import SystemSettingsPage from '../pages/SystemSettingsPage.jsx';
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
import BudgetsPage from '../pages/accounting/BudgetsPage.jsx';
import VouchersPage from '../pages/accounting/VouchersPage.jsx';
import InventoryVouchersPage from '../pages/inventory/InventoryVouchersPage.jsx';
import VoucherLinkRegisterPage from '../pages/vouchers/VoucherLinkRegisterPage.jsx';
import AccountsReceivablePage from '../pages/transactions/AccountsReceivablePage.jsx';
import CashReceiptPage from '../pages/transactions/CashReceiptPage.jsx';
import BankReceiptPage from '../pages/transactions/BankReceiptPage.jsx';
import CreditNotePage from '../pages/transactions/CreditNotePage.jsx';
import AccountsPayablePage from '../pages/transactions/AccountsPayablePage.jsx';
import CashPaymentPage from '../pages/transactions/CashPaymentPage.jsx';
import BankPaymentPage from '../pages/transactions/BankPaymentPage.jsx';
import DebitNotePage from '../pages/transactions/DebitNotePage.jsx';
import DayBookPage from '../pages/reports/DayBookPage.jsx';
import LedgerReportPage from '../pages/reports/LedgerReportPage.jsx';
import TrialBalancePage from '../pages/reports/TrialBalancePage.jsx';
import ProfitLossPage from '../pages/reports/ProfitLossPage.jsx';
import BalanceSheetPage from '../pages/reports/BalanceSheetPage.jsx';
import BudgetVsActualPage from '../pages/reports/BudgetVsActualPage.jsx';
import InterestParametersPage from '../pages/accounting/InterestParametersPage.jsx';
import InterestCalculationPage from '../pages/reports/InterestCalculationPage.jsx';
import OutstandingReportPage from '../pages/reports/OutstandingReportPage.jsx';
import AgeingReportPage from '../pages/reports/AgeingReportPage.jsx';
import BankingPage from '../pages/accounting/BankingPage.jsx';
import BankReconciliationReportPage from '../pages/reports/BankReconciliationReportPage.jsx';
import BankBookPage from '../pages/reports/BankBookPage.jsx';
import CashBookPage from '../pages/reports/CashBookPage.jsx';
import CashFlowPage from '../pages/reports/CashFlowPage.jsx';
import GstReportsPage from '../pages/reports/GstReportsPage.jsx';
import MasterManagementOverviewPage from '../pages/masters/MasterManagementOverviewPage.jsx';
import VendorsPage from '../pages/masters/VendorsPage.jsx';
import CustomersPage from '../pages/masters/CustomersPage.jsx';
import ContractorsPage from '../pages/masters/ContractorsPage.jsx';
import TransportersPage from '../pages/masters/TransportersPage.jsx';
import AgentsPage from '../pages/masters/AgentsPage.jsx';
import EmployeesPage from '../pages/masters/EmployeesPage.jsx';
import EmployeeFinancialProfilesPage from '../pages/masters/EmployeeFinancialProfilesPage.jsx';
import PaymentTermsPage from '../pages/masters/PaymentTermsPage.jsx';
import LocationsPage from '../pages/masters/LocationsPage.jsx';
import DepartmentsPage from '../pages/masters/DepartmentsPage.jsx';
import GstConfigurationsPage from '../pages/masters/GstConfigurationsPage.jsx';
import OperationalBatchesPage from '../pages/masters/OperationalBatchesPage.jsx';
import InventoryMastersPage from '../pages/inventory/InventoryMastersPage.jsx';
import GoodsReceiptListPage from '../pages/inventory/goodsReceipts/GoodsReceiptListPage.jsx';
import GoodsReceiptFormPage from '../pages/inventory/goodsReceipts/GoodsReceiptFormPage.jsx';
import GoodsReceiptDetailPage from '../pages/inventory/goodsReceipts/GoodsReceiptDetailPage.jsx';
import BreederEntryPage from '../pages/breeder/BreederEntryPage.jsx';
import BreederBreedsPage from '../pages/breeder/BreederBreedsPage.jsx';
import BreederShedsPage from '../pages/breeder/BreederShedsPage.jsx';
import BreederFlocksPage from '../pages/breeder/BreederFlocksPage.jsx';
import BreederBreedCurvesPage from '../pages/breeder/BreederBreedCurvesPage.jsx';
import BreederDailyPerformancePage from '../pages/breeder/BreederDailyPerformancePage.jsx';
import BreederFeedDetailPage from '../pages/breeder/BreederFeedDetailPage.jsx';
import BreederEggGradingPage from '../pages/breeder/BreederEggGradingPage.jsx';
import BreederVaccinationPage from '../pages/breeder/BreederVaccinationPage.jsx';
import BreederDispatchPage from '../pages/breeder/BreederDispatchPage.jsx';
import BreederReportsPage from '../pages/breeder/BreederReportsPage.jsx';
import FpoMasterPage from '../pages/fpo/FpoMasterPage.jsx';
import FpoBranchMappingPage from '../pages/fpo/FpoBranchMappingPage.jsx';
import VillageMasterPage from '../pages/fpo/VillageMasterPage.jsx';
import MasterRecordVillagePage from '../pages/masters/VillageMasterPage.jsx';
import ServiceProvidersPage from '../pages/masters/ServiceProvidersPage.jsx';
import SundryDebtorsPage from '../pages/masters/SundryDebtorsPage.jsx';
import SundryCreditorsPage from '../pages/masters/SundryCreditorsPage.jsx';
import BroilerDashboardPage from '../pages/broiler/BroilerDashboardPage.jsx';
import BroilerMemberPage from '../pages/broiler/BroilerMemberPage.jsx';
import BroilerShgPage from '../pages/broiler/BroilerShgPage.jsx';
import BroilerMemberShedPage from '../pages/broiler/BroilerMemberShedPage.jsx';
import BroilerSupervisorMappingPage from '../pages/broiler/BroilerSupervisorMappingPage.jsx';
import BroilerAgreementPage from '../pages/broiler/BroilerAgreementPage.jsx';
import BroilerMemberTransferPage from '../pages/broiler/BroilerMemberTransferPage.jsx';
import BroilerShedMaintenancePage from '../pages/broiler/BroilerShedMaintenancePage.jsx';
import HatcheryFoundationPage from '../pages/hatchery/HatcheryFoundationPage.jsx';
import HatcheryConfigPage from '../pages/hatchery/HatcheryConfigPage.jsx';
import HatcheryMachinesPage from '../pages/hatchery/HatcheryMachinesPage.jsx';
import HatcheryIncubationSettingsPage from '../pages/hatchery/HatcheryIncubationSettingsPage.jsx';
import HatcheryTestInventoryPage from '../pages/hatchery/HatcheryTestInventoryPage.jsx';
import HatcheryOperationsPage from '../pages/hatchery/HatcheryOperationsPage.jsx';
import HatcheryReportsPage from '../pages/hatchery/HatcheryReportsPage.jsx';
import {
  HATCHERY_READ_PERMISSIONS,
  HATCHERY_OPERATIONS_READ_PERMISSIONS,
} from '../api/hatchery.js';
import ManualBillAllocationPage from '../pages/accounting/ManualBillAllocationPage.jsx';
import CostCentreReportsPage from '../pages/reports/CostCentreReportsPage.jsx';
import ServiceOrderRecordsPage from '../pages/accounting/ServiceOrderRecordsPage.jsx';
import UnauthorizedPage from '../pages/UnauthorizedPage.jsx';
import {
  Truck,
  Users as UsersIcon,
  Briefcase,
  Contact,
  UserCheck,
  CreditCard as CreditCardIcon,
  Building,
  MapPin,
  Clock as ClockIcon,
  BadgePercent as BadgePercentIcon,
  FolderTree as FolderTreeIcon,
  Landmark as LandmarkIcon,
  FileSpreadsheet as FileSpreadsheetIcon,
  ArrowUpRight as ArrowUpRightIcon,
  ArrowDownLeft as ArrowDownLeftIcon,
  CalendarDays as CalendarDaysIcon,
  Wallet as WalletIcon,
  Target as TargetIcon,
  GitBranch as GitBranchIcon,
  Calculator as CalculatorIcon,
  Percent as PercentIcon,
} from 'lucide-react';
import { LoadingState } from '../components/common/Feedback.jsx';

function ProtectedRoute({
  children,
  permission,
  superAdminOnly = false,
  allowSuperAdmin = false,
  loginPath = '/login',
}) {
  const {
    user,
    isAuthenticated,
    loading,
    isSuperAdmin,
    isBreederSupervisor,
    activeRoleContext,
    hasPermission,
  } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingState message="Verifying authentication session..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to={loginPath} replace state={{ from: location }} />;
  }

  if (user?.status && user.status !== 'active') {
    return <UnauthorizedPage reason="Your user account is inactive or disabled." />;
  }

  if (user?.mustChangePassword) {
    return <ForcePasswordChangeScreen />;
  }

  if (superAdminOnly && !isSuperAdmin) {
    return (
      <UnauthorizedPage reason="This screen is restricted to Platform Super Admin accounts." />
    );
  }

  const isBreederRoute = location.pathname.startsWith('/breeder');
  const isSupervisorContext = !isSuperAdmin && activeRoleContext === 'supervisor';

  if (isSupervisorContext && !isBreederRoute && location.pathname !== '/') {
    return (
      <UnauthorizedPage
        reason="Your active Supervisor role context grants access only to the Breeder Module. Accounting and administrative modules are restricted."
        requiredPermission={permission || null}
      />
    );
  }

  if (isSupervisorContext && isBreederRoute && !isBreederSupervisor) {
    return (
      <UnauthorizedPage reason="Access denied. Breeder Supervisor access requires an active Supervisor role." />
    );
  }

  if (permission) {
    if (isSuperAdmin && !allowSuperAdmin && !superAdminOnly) {
      return (
        <UnauthorizedPage reason="Super Admin accounts manage companies, groups, users, roles, and system settings, and cannot access operational or accounting modules." />
      );
    }
    const hasAccess = Array.isArray(permission)
      ? permission.some((p) => hasPermission(p))
      : hasPermission(permission);
    if (!hasAccess) {
      return (
        <UnauthorizedPage
          reason="Your assigned role does not grant access to this module."
          requiredPermission={permission}
        />
      );
    }
  }

  return children;
}

export default function AppRoutes() {
  const { isAuthenticated, loading, pendingRoleSelection, defaultLandingPath, activeRoleContext } = useAuth();

  if (loading) {
    return <LoadingState message="Initializing FIDS ERP..." />;
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          isAuthenticated && !pendingRoleSelection ? (
            <Navigate to={defaultLandingPath} replace />
          ) : (
            <LoginPage />
          )
        }
      />
      <Route
        path="/breeder/login"
        element={<Navigate to="/login" replace state={{ from: { pathname: '/breeder' } }} />}
      />

      {/* Unified ERP Application Shell (Accounting + Breeder Integrated) */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route
          index
          element={
            activeRoleContext === 'supervisor' ? (
              <Navigate to="/breeder" replace />
            ) : (
              <DashboardPage />
            )
          }
        />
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
            <ProtectedRoute permission={['tds_configuration.read', 'ledgers.read']}>
              <TdsConfigurationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-records/service-charges-others"
          element={
            <ProtectedRoute permission={['service_charges_others.read', 'ledgers.read']}>
              <ServiceChargesOthersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-records"
          element={<Navigate to="/master-records/groups" replace />}
        />

        {/* Master Management — Centralized Business Entity Directory (Phase 1) */}
        <Route
          path="master-management"
          element={
            <ProtectedRoute permission="ledgers.read">
              <MasterManagementOverviewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/vendors"
          element={
            <ProtectedRoute permission="suppliers.read">
              <VendorsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/customers"
          element={
            <ProtectedRoute permission="buyers.read">
              <CustomersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/contractors"
          element={
            <ProtectedRoute permission="ledgers.read">
              <ContractorsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/transporters"
          element={
            <ProtectedRoute permission="ledgers.read">
              <TransportersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/agents"
          element={
            <ProtectedRoute permission="ledgers.read">
              <AgentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/employees"
          element={
            <ProtectedRoute permission="employees.read">
              <EmployeesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/batches"
          element={
            <ProtectedRoute permission={['ledgers.read', 'vouchers.read']}>
              <OperationalBatchesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/employee-financial-profile"
          element={
            <ProtectedRoute permission="employees.read">
              <EmployeeFinancialProfilesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/departments"
          element={
            <ProtectedRoute permission="ledgers.read">
              <DepartmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/locations"
          element={
            <ProtectedRoute permission="ledgers.read">
              <LocationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/payment-terms"
          element={
            <ProtectedRoute permission="ledgers.read">
              <PaymentTermsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/gst-tax-configuration"
          element={
            <ProtectedRoute permission={['gst_configuration.read', 'ledgers.read']}>
              <GstConfigurationsPage />
            </ProtectedRoute>
          }
        />
        {/* Seamless Navigation Redirects linking to existing functional modules */}
        <Route path="master-management/branches" element={<Navigate to="/branches" replace />} />
        <Route path="master-management/cost-centres" element={<Navigate to="/accounting/cost-centres" replace />} />
        <Route path="master-management/banks" element={<Navigate to="/accounting/banking?tab=accounts" replace />} />
        <Route path="master-management/tds-configuration" element={<Navigate to="/master-records/tds-configuration" replace />} />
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
          path="accounting/budgets"
          element={
            <ProtectedRoute permission={['budgets.read', 'accounting_groups.read']}>
              <BudgetsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="budgets"
          element={<Navigate to="/accounting/budgets" replace />}
        />
        <Route
          path="accounting/interest-parameters"
          element={
            <ProtectedRoute permission={['interest_calculation.read', 'ledgers.read']}>
              <InterestParametersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="interest-parameters"
          element={<Navigate to="/accounting/interest-parameters" replace />}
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
          element={<Navigate to="/vouchers/accounting" replace />}
        />
        <Route
          path="vouchers/accounting"
          element={
            <ProtectedRoute permission="vouchers.read">
              <VouchersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="inventory/masters/:master?"
          element={
            <ProtectedRoute permission={['inventory_management.read', 'vouchers.read', 'ledgers.read']}>
              <InventoryMastersPage />
            </ProtectedRoute>
          }
        />
        <Route path="inventory/godowns" element={<Navigate to="/inventory/masters/godowns" replace />} />
        <Route
          path="inventory/goods-receipts"
          element={
            <ProtectedRoute permission="purchasing.read">
              <GoodsReceiptListPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="inventory/goods-receipts/new"
          element={
            <ProtectedRoute permission="purchasing.create">
              <GoodsReceiptFormPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="inventory/goods-receipts/:id"
          element={
            <ProtectedRoute permission="purchasing.read">
              <GoodsReceiptDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="inventory/goods-receipts/:id/edit"
          element={
            <ProtectedRoute permission="purchasing.update">
              <GoodsReceiptFormPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="vouchers/inventory"
          element={
            <ProtectedRoute permission="vouchers.read">
              <InventoryVouchersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="vouchers/link-register"
          element={
            <ProtectedRoute permission="vouchers.read">
              <VoucherLinkRegisterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/manual-bill-allocation"
          element={
            <ProtectedRoute permission={['vouchers.read', 'ledgers.read']}>
              <ManualBillAllocationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transaction/accounts-receivable/manual-bill-allocation"
          element={
            <ProtectedRoute permission={['vouchers.read', 'ledgers.read']}>
              <ManualBillAllocationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transaction/accounts-payable/manual-bill-allocation"
          element={
            <ProtectedRoute permission={['vouchers.read', 'ledgers.read']}>
              <ManualBillAllocationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="manual-bill-allocation"
          element={<Navigate to="/accounting/manual-bill-allocation" replace />}
        />
        <Route
          path="accounting/service-order-records"
          element={
            <ProtectedRoute permission={['vouchers.read', 'ledgers.read']}>
              <ServiceOrderRecordsPage />
            </ProtectedRoute>
          }
        />
        {/* Transaction Submodules - Accounts Receivable (Cash Receipt & Bank Receipt) */}
        <Route
          path="transaction/accounts-receivable/cash-receipt"
          element={
            <ProtectedRoute permission={['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read']}>
              <CashReceiptPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions/accounts-receivable/cash-receipt"
          element={<Navigate to="/transaction/accounts-receivable/cash-receipt" replace />}
        />
        <Route
          path="transaction/accounts-receivable/bank-receipt"
          element={
            <ProtectedRoute permission={['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read']}>
              <BankReceiptPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions/accounts-receivable/bank-receipt"
          element={<Navigate to="/transaction/accounts-receivable/bank-receipt" replace />}
        />
        <Route
          path="transaction/accounts-receivable/credit-note"
          element={
            <ProtectedRoute permission={['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read']}>
              <CreditNotePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions/accounts-receivable/credit-note"
          element={<Navigate to="/transaction/accounts-receivable/credit-note" replace />}
        />
        <Route
          path="transaction/accounts-receivable"
          element={
            <ProtectedRoute permission={['transactions.read', 'ledgers.read', 'vouchers.read']}>
              <AccountsReceivablePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions/accounts-receivable"
          element={<Navigate to="/transaction/accounts-receivable" replace />}
        />

        {/* Transaction Submodules - Accounts Payable (Cash Payment) */}
        <Route
          path="transaction/accounts-payable/cash-payment"
          element={
            <ProtectedRoute permission={['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read']}>
              <CashPaymentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions/accounts-payable/cash-payment"
          element={<Navigate to="/transaction/accounts-payable/cash-payment" replace />}
        />
        <Route
          path="transaction/accounts-payable/bank-payment"
          element={
            <ProtectedRoute permission={['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read']}>
              <BankPaymentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions/accounts-payable/bank-payment"
          element={<Navigate to="/transaction/accounts-payable/bank-payment" replace />}
        />
        <Route
          path="transaction/accounts-payable/debit-note"
          element={
            <ProtectedRoute permission={['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read']}>
              <DebitNotePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions/accounts-payable/debit-note"
          element={<Navigate to="/transaction/accounts-payable/debit-note" replace />}
        />
        <Route
          path="transaction/accounts-payable"
          element={
            <ProtectedRoute permission={['transactions.read', 'ledgers.read', 'vouchers.read']}>
              <AccountsPayablePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="transactions/accounts-payable"
          element={<Navigate to="/transaction/accounts-payable" replace />}
        />
        <Route
          path="transaction"
          element={<Navigate to="/transaction/accounts-receivable" replace />}
        />
        <Route
          path="transactions"
          element={<Navigate to="/transaction/accounts-receivable" replace />}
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
          path="reports/budget-vs-actual"
          element={
            <ProtectedRoute permission={['reports.read', 'budgets.read']}>
              <BudgetVsActualPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/budget-vs-actual"
          element={<Navigate to="/reports/budget-vs-actual" replace />}
        />
        <Route
          path="reports/outstanding"
          element={
            <ProtectedRoute permission={['reports.read', 'credit_limits.read', 'ledgers.read']}>
              <OutstandingReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/receivables-outstanding"
          element={
            <ProtectedRoute permission={['reports.read', 'credit_limits.read', 'ledgers.read']}>
              <OutstandingReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/payables-outstanding"
          element={
            <ProtectedRoute permission={['reports.read', 'credit_limits.read', 'ledgers.read']}>
              <OutstandingReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/credit-limits"
          element={
            <ProtectedRoute permission={['reports.read', 'credit_limits.read', 'ledgers.read']}>
              <OutstandingReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/outstanding-ageing"
          element={
            <ProtectedRoute permission={['reports.read', 'credit_limits.read', 'ledgers.read']}>
              <OutstandingReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/outstanding"
          element={
            <ProtectedRoute permission={['reports.read', 'credit_limits.read', 'ledgers.read']}>
              <OutstandingReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/credit-limits"
          element={
            <ProtectedRoute permission={['reports.read', 'credit_limits.read', 'ledgers.read']}>
              <OutstandingReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/outstanding"
          element={<Navigate to="/accounting/outstanding" replace />}
        />
        <Route
          path="accounting/reports/receivables-outstanding"
          element={<Navigate to="/accounting/outstanding?tab=receivables" replace />}
        />
        <Route
          path="accounting/reports/payables-outstanding"
          element={<Navigate to="/accounting/outstanding?tab=payables" replace />}
        />
        <Route
          path="accounting/reports/credit-limits"
          element={<Navigate to="/accounting/outstanding?tab=credit-limits" replace />}
        />
        <Route
          path="reports/receivable-ageing"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read', 'vouchers.read']}>
              <AgeingReportPage defaultType="receivable" />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/payable-ageing"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read', 'vouchers.read']}>
              <AgeingReportPage defaultType="payable" />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/ageing"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read', 'vouchers.read']}>
              <AgeingReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/receivable-ageing"
          element={<Navigate to="/reports/receivable-ageing" replace />}
        />
        <Route
          path="accounting/reports/payable-ageing"
          element={<Navigate to="/reports/payable-ageing" replace />}
        />
        <Route
          path="accounting/interest-calculation"
          element={
            <ProtectedRoute permission={['reports.read', 'interest_calculation.read', 'interest_calculation.calculate']}>
              <InterestCalculationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/interest-calculation"
          element={
            <ProtectedRoute permission={['reports.read', 'interest_calculation.read', 'interest_calculation.calculate']}>
              <InterestCalculationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/interest-calculation"
          element={<Navigate to="/reports/interest-calculation" replace />}
        />
        <Route
          path="accounting/banking"
          element={
            <ProtectedRoute permission={['banking.read', 'reports.read']}>
              <BankingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/bank-accounts"
          element={<Navigate to="/accounting/banking?tab=accounts" replace />}
        />
        <Route
          path="accounting/bank-reconciliation"
          element={<Navigate to="/accounting/banking?tab=reconciliation" replace />}
        />
        <Route
          path="reports/bank-reconciliation"
          element={
            <ProtectedRoute permission={['banking.read', 'reports.read']}>
              <BankReconciliationReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/cost-centres"
          element={
            <ProtectedRoute permission={['cost_centres.read', 'reports.read', 'ledgers.read']}>
              <CostCentreReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/cost-centres"
          element={<Navigate to="/reports/cost-centres" replace />}
        />
        <Route
          path="reports/cost-centre-allocations"
          element={<Navigate to="/reports/cost-centres" replace />}
        />
        <Route
          path="reports/bank-book"
          element={
            <ProtectedRoute permission={['banking.read', 'reports.read', 'ledgers.read']}>
              <BankBookPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/bank-book"
          element={<Navigate to="/reports/bank-book" replace />}
        />
        <Route
          path="reports/cash-book"
          element={
            <ProtectedRoute permission={['banking.read', 'reports.read', 'ledgers.read']}>
              <CashBookPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/cash-book"
          element={<Navigate to="/reports/cash-book" replace />}
        />
        <Route
          path="reports/cash-flow"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read', 'vouchers.read']}>
              <CashFlowPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="accounting/reports/cash-flow"
          element={<Navigate to="/reports/cash-flow" replace />}
        />
        <Route
          path="reports/gst"
          element={
            <ProtectedRoute permission={['reports.read', 'ledgers.read', 'vouchers.read']}>
              <GstReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/gst-reports"
          element={<Navigate to="/reports/gst" replace />}
        />
        <Route
          path="accounting/reports/gst"
          element={<Navigate to="/reports/gst" replace />}
        />
        <Route
          path="companies"
          element={
            <ProtectedRoute permission={['companies.read', 'companies.create']} allowSuperAdmin>
              <CompaniesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="groups"
          element={
            <ProtectedRoute permission="groups.manage" allowSuperAdmin>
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
            <ProtectedRoute permission="users.read" allowSuperAdmin>
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="roles"
          element={
            <ProtectedRoute permission="roles.read" allowSuperAdmin>
              <RolesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/service-providers"
          element={
            <ProtectedRoute permission="service_providers.read">
              <ServiceProvidersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/sundry-debtors"
          element={
            <ProtectedRoute permission="sundry_debtors.read">
              <SundryDebtorsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/sundry-creditors"
          element={
            <ProtectedRoute permission="sundry_creditors.read">
              <SundryCreditorsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="commercial-broiler/dashboard"
          element={
            <ProtectedRoute permission="broiler_masters.read">
              <BroilerDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="commercial-broiler/masters/members"
          element={
            <ProtectedRoute permission="broiler_masters.read">
              <BroilerMemberPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="commercial-broiler/masters/shg"
          element={
            <ProtectedRoute permission="broiler_masters.read">
              <BroilerShgPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="commercial-broiler/masters/sheds"
          element={
            <ProtectedRoute permission="broiler_masters.read">
              <BroilerMemberShedPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="commercial-broiler/masters/member-shed-maintenance"
          element={
            <ProtectedRoute permission="broiler_shed_maintenance.read">
              <BroilerShedMaintenancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="commercial-broiler/masters/supervisor-mapping"
          element={
            <ProtectedRoute permission="broiler_masters.read">
              <BroilerSupervisorMappingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="commercial-broiler/masters/agreements"
          element={
            <ProtectedRoute permission="broiler_masters.read">
              <BroilerAgreementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="commercial-broiler/masters/member-transfer"
          element={
            <ProtectedRoute permission="broiler_member_transfers.read">
              <BroilerMemberTransferPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-records/villages"
          element={
            <ProtectedRoute permission="village_master.read">
              <MasterRecordVillagePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="fpo-management"
          element={<Navigate to="/fpo-management/fpo-master" replace />}
        />
        <Route
          path="fpo-management/fpo-master"
          element={
            <ProtectedRoute permission="fpo.read">
              <FpoMasterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="fpo-management/branch-mapping"
          element={
            <ProtectedRoute permission="fpo_branch_mapping.read">
              <FpoBranchMappingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="fpo-management/villages"
          element={
            <ProtectedRoute permission="village.read">
              <VillageMasterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="system-settings"
          element={
            <ProtectedRoute superAdminOnly>
              <SystemSettingsPage />
            </ProtectedRoute>
          }
        />
        {/* Integrated Breeder Module Routes (/breeder/*) inside unified ERP Shell */}
        <Route
          path="breeder"
          element={
            <ProtectedRoute
              permission={[
                'breeder_masters.read',
                'breeder_sheds.read',
                'breeder_flocks.read',
                'breeder_production.read',
                'breeder_egg_grading.read',
                'breeder_vaccination.read',
                'breeder_dispatch.read',
                'breeder_reports.read',
              ]}
            >
              <BreederEntryPage />
            </ProtectedRoute>
          }
        />
        <Route path="breeder/unit-setup" element={<Navigate to="/breeder" replace />} />
        <Route
          path="breeder/breeds"
          element={
            <ProtectedRoute permission="breeder_masters.read">
              <BreederBreedsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/sheds"
          element={
            <ProtectedRoute permission="breeder_sheds.read">
              <BreederShedsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/flocks"
          element={
            <ProtectedRoute permission="breeder_flocks.read">
              <BreederFlocksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/breed-standard-curves"
          element={
            <ProtectedRoute permission="breeder_masters.read">
              <BreederBreedCurvesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/daily-performance"
          element={
            <ProtectedRoute permission="breeder_production.read">
              <BreederDailyPerformancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/feed-details"
          element={
            <ProtectedRoute permission="breeder_production.read">
              <BreederFeedDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/egg-grading"
          element={
            <ProtectedRoute permission="breeder_egg_grading.read">
              <BreederEggGradingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/vaccination"
          element={
            <ProtectedRoute permission="breeder_vaccination.read">
              <BreederVaccinationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/dispatch"
          element={
            <ProtectedRoute permission="breeder_dispatch.read">
              <BreederDispatchPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="breeder/reports"
          element={
            <ProtectedRoute permission="breeder_reports.read">
              <BreederReportsPage />
            </ProtectedRoute>
          }
        />
        {/* Integrated Hatchery Module Routes (/hatchery/*) */}
        <Route
          path="hatchery"
          element={
            <ProtectedRoute permission={HATCHERY_READ_PERMISSIONS}>
              <HatcheryFoundationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="hatchery/config"
          element={
            <ProtectedRoute permission="hatchery_masters.read">
              <HatcheryConfigPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="hatchery/machines"
          element={
            <ProtectedRoute permission="hatchery_masters.read">
              <HatcheryMachinesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="hatchery/incubation-settings"
          element={
            <ProtectedRoute permission="hatchery_masters.read">
              <HatcheryIncubationSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="hatchery/test-inventory"
          element={
            <ProtectedRoute permission="hatchery_masters.read">
              <HatcheryTestInventoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="hatchery/operations"
          element={
            <ProtectedRoute permission={HATCHERY_OPERATIONS_READ_PERMISSIONS}>
              <HatcheryOperationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="hatchery/batches/:id"
          element={
            <ProtectedRoute permission={HATCHERY_OPERATIONS_READ_PERMISSIONS}>
              <HatcheryOperationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="hatchery/reports"
          element={
            <ProtectedRoute permission="hatchery_reports.read">
              <HatcheryReportsPage />
            </ProtectedRoute>
          }
        />
        <Route path="hatchery/egg-inward" element={<Navigate to="/hatchery/operations" replace />} />
        <Route path="hatchery/egg-grading" element={<Navigate to="/hatchery/operations" replace />} />
        <Route path="hatchery/fumigation" element={<Navigate to="/hatchery/operations" replace />} />
        <Route path="hatchery/batches" element={<Navigate to="/hatchery/operations" replace />} />
        <Route path="hatchery/setter-loading" element={<Navigate to="/hatchery/operations" replace />} />
        <Route path="hatchery/environment-logs" element={<Navigate to="/hatchery/operations" replace />} />
        <Route path="hatchery/candling" element={<Navigate to="/hatchery/operations" replace />} />
        <Route path="hatchery/hatcher-transfer" element={<Navigate to="/hatchery/operations" replace />} />
      </Route>

      <Route path="*" element={<Navigate to={defaultLandingPath} replace />} />
    </Routes>
  );
}
