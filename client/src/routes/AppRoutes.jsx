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
import MasterPlaceholderPage from '../pages/masters/MasterPlaceholderPage.jsx';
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

        {/* Master Management — Centralized Business Entity Directory (Phase 1) */}
        <Route
          path="master-management"
          element={
            <ProtectedRoute permission={['ledgers.read', 'companies.read']}>
              <MasterManagementOverviewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/vendors"
          element={
            <ProtectedRoute permission={['ledgers.read', 'companies.read']}>
              <MasterPlaceholderPage
                title="Vendor / Supplier Master"
                category="Party Masters"
                entityName="Vendor"
                icon={Truck}
                description="Procurement suppliers, trade creditors, TDS deduction rules, and payment credentials."
                codePrefix="VND-"
                defaultControlLedger="Sundry Creditors"
                plannedFields={[
                  'Vendor Legal Name & Trade Name',
                  'Vendor Code (Auto-sequenced VND-0001)',
                  'GSTIN & Registration Type (Regular / Composition / Unregistered)',
                  'PAN & MSME Udyam Registration No.',
                  'Registered Office & Dispatch Addresses',
                  'TDS Section Mapping (194C, 194J, 194Q)',
                  'Bank Account No., IFSC & Remittance Mode',
                  'Credit Days & Credit Limit Constraints',
                ]}
                relatedLinks={[
                  { label: 'Accounts Master', path: '/master-records/accounts', icon: FolderTreeIcon },
                  { label: 'Accounts Payable', path: '/transaction/accounts-payable', icon: ArrowUpRightIcon },
                  { label: 'TDS Configuration', path: '/master-records/tds-configuration', icon: FileSpreadsheetIcon },
                  { label: 'Payable Ageing', path: '/reports/payable-ageing', icon: ClockIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/customers"
          element={
            <ProtectedRoute permission={['ledgers.read', 'companies.read']}>
              <MasterPlaceholderPage
                title="Customer / Buyer Master"
                category="Party Masters"
                entityName="Customer"
                icon={UsersIcon}
                description="Client buyers, trade debtors, credit limits, and sales billing accounts."
                codePrefix="CUST-"
                defaultControlLedger="Sundry Debtors"
                plannedFields={[
                  'Customer Legal Name & Billing Name',
                  'Customer Code (Auto-sequenced CUST-0001)',
                  'GSTIN & Place of Supply (POS)',
                  'PAN & Credit Rating / Assessment',
                  'Billing Address & Multiple Delivery Sites',
                  'Credit Period (Days) & Authorized Credit Limit',
                  'Interest Calculation Rule Assignment',
                  'Primary Account Manager & Contact Details',
                ]}
                relatedLinks={[
                  { label: 'Accounts Master', path: '/master-records/accounts', icon: FolderTreeIcon },
                  { label: 'Accounts Receivable', path: '/transaction/accounts-receivable', icon: ArrowDownLeftIcon },
                  { label: 'Receivable Ageing', path: '/reports/receivable-ageing', icon: ClockIcon },
                  { label: 'Credit Limits & Outstanding', path: '/accounting/outstanding', icon: CreditCardIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/contractors"
          element={
            <ProtectedRoute permission={['ledgers.read', 'companies.read']}>
              <MasterPlaceholderPage
                title="Contractor Master"
                category="Party Masters"
                entityName="Contractor"
                icon={Briefcase}
                description="Labour contractors, work contract partners, and Section 194C TDS compliance."
                codePrefix="CON-"
                defaultControlLedger="Sundry Creditors (Contractors)"
                plannedFields={[
                  'Contractor Firm Name & Proprietor/Director',
                  'Contractor Code (CON-0001)',
                  'PAN & TDS 194C Applicability (1% Indiv / 2% Co)',
                  'GSTIN & SAC Service Accounting Code',
                  'Labour License No. & PF/ESIC Registration',
                  'Work Order Reference & Payment Schedule',
                  'Bank Account & NEFT/RTGS Credentials',
                ]}
                relatedLinks={[
                  { label: 'Accounts Master', path: '/master-records/accounts', icon: FolderTreeIcon },
                  { label: 'Cash / Bank Payment', path: '/transaction/accounts-payable/bank-payment', icon: LandmarkIcon },
                  { label: 'TDS Configuration', path: '/master-records/tds-configuration', icon: FileSpreadsheetIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/transporters"
          element={
            <ProtectedRoute permission={['ledgers.read', 'companies.read']}>
              <MasterPlaceholderPage
                title="Transporter Master"
                category="Party Masters"
                entityName="Transporter"
                icon={Truck}
                description="Logistics providers, freight carriers, vehicle fleets, and E-Way Bill transporter IDs."
                codePrefix="TRN-"
                defaultControlLedger="Freight & Carriage / Sundry Creditors"
                plannedFields={[
                  'Transporter Business Name',
                  'Transporter ID (TRANSIN / GSTIN for E-Way Bills)',
                  'PAN & Declaration for Non-Deduction of TDS (194C)',
                  'Fleet Classification (Goods Carriages)',
                  'Freight Rate Matrix per Ton/Km',
                  'Primary Booking Hub & Operating Regions',
                  'Contact Helpline & Tracking Integration',
                ]}
                relatedLinks={[
                  { label: 'Accounts Master', path: '/master-records/accounts', icon: FolderTreeIcon },
                  { label: 'Bank Payment', path: '/transaction/accounts-payable/bank-payment', icon: LandmarkIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/agents"
          element={
            <ProtectedRoute permission={['ledgers.read', 'companies.read']}>
              <MasterPlaceholderPage
                title="Agent / Broker Master"
                category="Party Masters"
                entityName="Agent"
                icon={Contact}
                description="Commercial brokers, sales commission agents, and TDS Section 194H rules."
                codePrefix="AGT-"
                defaultControlLedger="Commission Payable / Brokerage"
                plannedFields={[
                  'Agent / Broker Full Name & Agency',
                  'Agent Code (AGT-0001)',
                  'PAN & TDS Section 194H Deductions (5%)',
                  'GSTIN (if commission exceeds threshold)',
                  'Commission Slab (%) or Fixed Fee Schedule',
                  'Territory / Sales Zone Assignment',
                  'Settlement Bank Account Details',
                ]}
                relatedLinks={[
                  { label: 'Accounts Master', path: '/master-records/accounts', icon: FolderTreeIcon },
                  { label: 'Accounts Receivable', path: '/transaction/accounts-receivable', icon: ArrowDownLeftIcon },
                  { label: 'TDS Configuration', path: '/master-records/tds-configuration', icon: FileSpreadsheetIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/employees"
          element={
            <ProtectedRoute permission={['ledgers.read', 'companies.read']}>
              <MasterPlaceholderPage
                title="Employee Master"
                category="Employee & Workforce"
                entityName="Employee"
                icon={UserCheck}
                description="Staff personnel directory, employee codes, department postings, and workforce profiles."
                codePrefix="EMP-"
                defaultControlLedger="Salary Payable / Staff Imprest"
                plannedFields={[
                  'Employee Full Name & Official Email',
                  'Employee Code (Auto-sequenced EMP-0001)',
                  'Department & Designation Mapping',
                  'PAN, Aadhaar & UAN / PF Account No.',
                  'Date of Joining & Employment Status',
                  'Bank Account No. & IFSC for Direct Salary Credit',
                  'Imprest / Travel Advance Sub-Ledger Account',
                ]}
                relatedLinks={[
                  { label: 'Accounts Master', path: '/master-records/accounts', icon: FolderTreeIcon },
                  { label: 'Day Book', path: '/reports/daybook', icon: CalendarDaysIcon },
                  { label: 'Cash Payment', path: '/transaction/accounts-payable/cash-payment', icon: WalletIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/employee-financial-profile"
          element={
            <ProtectedRoute permission={['ledgers.read', 'companies.read']}>
              <MasterPlaceholderPage
                title="Employee Financial Profile"
                category="Employee & Workforce"
                entityName="Financial Profile"
                icon={CreditCardIcon}
                description="Salary structures, staff advances, loan recovery ledgers, and reimbursement claims."
                codePrefix="EFP-"
                defaultControlLedger="Staff Advances / Employee Recoveries"
                plannedFields={[
                  'Employee Salary Structure & CTC Breakup',
                  'Staff Loan & Advance Ledger Linking',
                  'Monthly Recovery / EMI Schedules',
                  'TDS on Salary (Section 192) Tax Regime (Old/New)',
                  'Reimbursement Limits (Medical, Travel, Daily Allowance)',
                  'Expense Claim Approver Hierarchy',
                ]}
                relatedLinks={[
                  { label: 'Employee Master', path: '/master-management/employees', icon: UserCheck },
                  { label: 'Accounts Master', path: '/master-records/accounts', icon: FolderTreeIcon },
                  { label: 'Bank Payment', path: '/transaction/accounts-payable/bank-payment', icon: LandmarkIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/departments"
          element={
            <ProtectedRoute permission={['companies.read']}>
              <MasterPlaceholderPage
                title="Department Master"
                category="Organizational Masters"
                entityName="Department"
                icon={Building}
                description="Operational departments, divisional hierarchies, and expense centers."
                codePrefix="DEPT-"
                defaultControlLedger="Cost Centre Allocation"
                plannedFields={[
                  'Department Name & Short Code (DEPT-0001)',
                  'Parent Department / Division Hierarchy',
                  'Department Head (HOD) Assignment',
                  'Associated Cost Centre / Cost Category',
                  'Operating Budget Allocation Link',
                  'Status (Active / Suspended)',
                ]}
                relatedLinks={[
                  { label: 'Cost Centres & Categories', path: '/accounting/cost-centres', icon: TargetIcon },
                  { label: 'Budget Management', path: '/accounting/budgets', icon: CalculatorIcon },
                  { label: 'Branch Management', path: '/branches', icon: GitBranchIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/locations"
          element={
            <ProtectedRoute permission={['companies.read']}>
              <MasterPlaceholderPage
                title="Location Master"
                category="Organizational Masters"
                entityName="Location"
                icon={MapPin}
                description="Physical sites, operating plants, warehouses, dispatch hubs, and jurisdictions."
                codePrefix="LOC-"
                defaultControlLedger="Branch / Location Costing"
                plannedFields={[
                  'Location Name & Location Code (LOC-0001)',
                  'Location Type (Factory, Warehouse, Office, Depot)',
                  'Full Postal Address, State & PIN Code',
                  'Associated Corporate Branch Link',
                  'State Code & GST Jurisdiction',
                  'Site Contact Person & Emergency Number',
                ]}
                relatedLinks={[
                  { label: 'Branch Management', path: '/branches', icon: GitBranchIcon },
                  { label: 'Cost Centres', path: '/accounting/cost-centres', icon: TargetIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/payment-terms"
          element={
            <ProtectedRoute permission={['companies.read']}>
              <MasterPlaceholderPage
                title="Payment Terms"
                category="Financial & Supporting Masters"
                entityName="Payment Term"
                icon={ClockIcon}
                description="Commercial credit days, due date calculation baselines, and early discount policies."
                codePrefix="TERM-"
                defaultControlLedger="Credit Period Configuration"
                plannedFields={[
                  'Terms Name (e.g. Net 30, Net 45, 2/10 Net 30)',
                  'Credit Period Days from Invoice / Bill Date',
                  'Cash Discount (%) & Eligibility Window (Days)',
                  'Grace Period (Days) before Overdue Trigger',
                  'Overdue Interest Charge Linking',
                  'Default Applicability (Debtors / Creditors / General)',
                ]}
                relatedLinks={[
                  { label: 'Interest Calculation', path: '/accounting/interest-parameters', icon: PercentIcon },
                  { label: 'Credit Limits & Outstanding', path: '/accounting/outstanding', icon: CreditCardIcon },
                  { label: 'Ageing Reports', path: '/reports/receivable-ageing', icon: ClockIcon },
                ]}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="master-management/gst-tax-configuration"
          element={
            <ProtectedRoute permission={['companies.read']}>
              <MasterPlaceholderPage
                title="GST / Tax Configuration"
                category="Financial & Supporting Masters"
                entityName="Tax Configuration"
                icon={BadgePercentIcon}
                description="GST rate classifications, HSN/SAC codes, reverse charge (RCM), and statutory tax ledgers."
                codePrefix="GST-"
                defaultControlLedger="Duties & Taxes (CGST, SGST, IGST)"
                plannedFields={[
                  'Tax Rate Classification (0%, 5%, 12%, 18%, 28%)',
                  'HSN / SAC Code Directory & Description',
                  'CGST, SGST, IGST Output Ledgers',
                  'CGST, SGST, IGST Input Tax Credit (ITC) Ledgers',
                  'Reverse Charge Mechanism (RCM) Default Applicability',
                  'E-Invoicing & E-Way Bill Category Rules',
                ]}
                relatedLinks={[
                  { label: 'GST Reports', path: '/reports/gst', icon: BadgePercentIcon },
                  { label: 'TDS Configuration', path: '/master-records/tds-configuration', icon: FileSpreadsheetIcon },
                  { label: 'Accounts Master', path: '/master-records/accounts', icon: FolderTreeIcon },
                ]}
              />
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
            <ProtectedRoute permission={['reports.read', 'budgets.read', 'ledgers.read']}>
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
            <ProtectedRoute permission={['reports.read', 'interest_calculation.read', 'ledgers.read']}>
              <InterestCalculationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports/interest-calculation"
          element={
            <ProtectedRoute permission={['reports.read', 'interest_calculation.read', 'ledgers.read']}>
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
            <ProtectedRoute permission={['banking.read', 'ledgers.read', 'vouchers.read', 'reports.read']}>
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
            <ProtectedRoute permission={['banking.read', 'reports.read', 'ledgers.read']}>
              <BankReconciliationReportPage />
            </ProtectedRoute>
          }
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
