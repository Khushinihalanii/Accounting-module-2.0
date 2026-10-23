# FIDS Accounting ERP — Phase 2: Ledger Management Module

## 1. Overview & Objective

The **Ledger Management Module** is the core operational master in the FIDS Accounting ERP. Every financial transaction, journal entry, payment, receipt, invoice, and balance sheet rollup is grounded in **General Ledgers**.

Following the official **Tally.ERP 9** functional architecture, this module establishes:
- Standard ledger master records linked to Phase 1 **Accounting Groups**.
- Automatic creation and permanent protection of Tally's **2 Predefined System Ledgers** (`Cash` and `Profit & Loss A/c`).
- Multi-tier classification with smart **Dr / Cr defaults** based on group natures.
- Comprehensive contact, mailing, banking, statutory (PAN & GSTIN), and bill-wise controls.
- Auditable opening balance tracking with real-time **Opening Trial Balance Discrepancy** calculations.

---

## 2. Official Tally.ERP 9 Documentation References

Reference: [Tally.ERP 9 Official Documentation — Creating a Ledger](https://help.tallysolutions.com/article/Tally.ERP9/)

In Tally.ERP 9:
- **Predefined Ledgers**:
  Every newly created company automatically receives two system accounts:
  1. **`Cash`** under group `Cash-in-Hand` (Nature: `Assets`, normal balance: `Dr`).
  2. **`Profit & Loss A/c`** under primary group `Capital Account` (Nature: `Liabilities`, normal balance: `Cr`).
  - *Protection*: These ledgers cannot be deleted or renamed, safeguarding chart of accounts consistency.
- **Normal Balance & Nature**:
  - `Assets` and `Expenses` ledgers typically carry **Debit (Dr)** balances.
  - `Liabilities` and `Income` ledgers typically carry **Credit (Cr)** balances.
- **Bill-wise Accounting**:
  - Primarily enabled for `Sundry Debtors` and `Sundry Creditors` to track invoice-by-invoice receivables, payables, and bill references (New Ref, Agst Ref, Advance, On Account).
- **Opening Balances**:
  - Entered as of the company's `booksBeginningFrom` date.
  - Debit opening balances must equal Credit opening balances for a balanced trial balance. Any mismatch is explicitly surfaced as **Difference in Opening Balances**.

---

## 3. Database Schema

Model: [`server/src/models/Ledger.js`](file:///c:/Users/dell/OneDrive/Desktop/Accounting%202.0/Accounting-module-2.0/server/src/models/Ledger.js)

```javascript
const ledgerSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    alias: { type: String, trim: true, default: '' },
    code: { type: String, trim: true, default: '' },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountingGroup',
      required: true,
      index: true,
    },
    openingBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    openingBalanceType: {
      type: String,
      enum: ['Dr', 'Cr'],
      default: 'Dr',
    },
    isSystem: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    description: { type: String, trim: true, default: '' },

    // Mailing & Address Details
    mailingDetails: {
      name: { type: String, trim: true, default: '' },
      address: { type: String, trim: true, default: '' },
      country: { type: String, trim: true, default: 'India' },
      state: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      pincode: { type: String, trim: true, default: '' },
    },

    // Statutory / Tax Details
    taxDetails: {
      panNumber: { type: String, trim: true, uppercase: true, default: '' },
      gstin: { type: String, trim: true, uppercase: true, default: '' },
      gstRegistrationType: {
        type: String,
        enum: ['Regular', 'Composition', 'Consumer', 'Unregistered', 'Unknown'],
        default: 'Unregistered',
      },
    },

    // Banking Details
    bankingDetails: {
      accountNumber: { type: String, trim: true, default: '' },
      ifscCode: { type: String, trim: true, uppercase: true, default: '' },
      bankName: { type: String, trim: true, default: '' },
      branchName: { type: String, trim: true, default: '' },
    },

    // Tally Specific Controls
    maintainBalancesBillByBill: { type: Boolean, default: false },
    defaultCreditPeriod: { type: Number, default: 0, min: 0 },
    costCentresApplicable: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Enforce unique ledger names per company (case-insensitive)
ledgerSchema.index(
  { company: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);
```

---

## 4. API Endpoints

All endpoints are scoped under `/api/companies/:companyId/ledgers` and protected with JWT authentication and RBAC permissions (`ledgers.read`, `ledgers.create`, `ledgers.update`, `ledgers.delete`).

| Method | Endpoint | Description | Access / Permission |
|---|---|---|---|
| `GET` | `/` | List all ledgers for company (search, group filter, nature filter) | `ledgers.read` |
| `GET` | `/:id` | Get single ledger details with populated group lineage | `ledgers.read` |
| `GET` | `/stats` | Get KPI metrics: total ledgers, Dr sum, Cr sum, net difference | `ledgers.read` |
| `POST` | `/` | Create a single ledger | `ledgers.create` |
| `POST` | `/bulk` | Fast batch creation of multiple ledgers | `ledgers.create` |
| `PATCH`| `/:id` | Alter / update existing ledger | `ledgers.update` |
| `DELETE`| `/:id` | Safe delete custom ledger (prevents system / referenced deletion) | `ledgers.delete` |

---

## 5. Accounting Rules & Opening Balance Conventions

1. **Sign Convention**:
   - For accounting engine rollups:
     $$\text{Opening Debit (Dr)} = +\text{Amount}$$
     $$\text{Opening Credit (Cr)} = -\text{Amount}$$
   - The Net Trial Balance opening discrepancy is:
     $$\Delta_{\text{TB}} = \sum \text{Dr} - \sum \text{Cr}$$
   - When $\Delta_{\text{TB}} = 0$, the system displays a green **Balanced** status badge.
   - When $\Delta_{\text{TB}} \neq 0$, the system displays an amber **Discrepancy: ₹ X Dr/Cr** indicator rather than silently inventing fictitious balancing entries.
2. **Smart Nature Defaults**:
   - Selecting a group under `Assets` or `Expenses` defaults the ledger's balance nature to **`Dr`**.
   - Selecting a group under `Liabilities` or `Income` defaults the ledger's balance nature to **`Cr`**.
   - Accountants can explicitly override Dr/Cr whenever operational circumstances require (e.g., Bank Overdrafts or customer credit balances).
3. **Bill-Wise Auto-Enabling**:
   - Assigning a ledger to `Sundry Debtors`, `Sundry Creditors`, or any sub-ledger group automatically enables `maintainBalancesBillByBill: true`.
4. **Protection of System Ledgers**:
   - `Cash` and `Profit & Loss A/c` have `isSystem: true`.
   - Cannot be deleted (`403 Forbidden` / `SYSTEM_LEDGER_PROTECTED`).
   - Core name cannot be renamed (`403 Forbidden` / `CANNOT_RENAME_SYSTEM_LEDGER`).
5. **Cross-Company Isolation**:
   - Selecting an accounting group that belongs to a different company is rejected with `400 Bad Request` (`GROUP_NOT_FOUND_FOR_COMPANY`).

---

## 6. Frontend UI / UX Features

Under **Sidebar → Accounting Masters → Ledgers** (`/accounting/ledgers`):

1. **KPI Stats Cards**:
   - **Total Ledgers**: Total count, with Breakdown of Predefined vs Custom.
   - **Total Opening Debit (Dr)**: Formatted INR sum of all debit balances.
   - **Total Opening Credit (Cr)**: Formatted INR sum of all credit balances.
   - **Opening Trial Balance**: Green "Balanced" badge if Dr equals Cr, or amber alert showing exact Dr/Cr difference.
2. **Search & Multi-Filter Toolbar**:
   - Search across ledger name, alias, code, PAN, and GSTIN.
   - Nature filter: `Assets`, `Liabilities`, `Income`, `Expenses`.
   - Type filter: `All`, `Tally Predefined`, `User Custom`.
   - Status filter: `All`, `Active`, `Inactive`.
3. **Interactive Modals**:
   - **Create / Alter Ledger Modal**:
     - Searchable Accounting Group dropdown with nature and parent indicators.
     - Opening balance amount and Dr/Cr toggle.
     - Tabbed sections for **Mailing & Contact** (with 36 Indian states & dynamic city selector), **Statutory / GST** (PAN, GSTIN, Registration type), **Banking Details**, and **Accounting Controls** (Bill-wise, Credit period, Cost centres).
     - Safeguards system ledgers against renaming.
   - **Display Ledger Modal**:
     - Read-only inspection card showing all ledger metadata, full group lineage, and formatted balances.
   - **Multiple Ledgers Modal**:
     - Rapid spreadsheet-like grid for creating multiple ledgers simultaneously with common or individual group assignment.

---

## 7. Test Results & Verification

All automated tests executed via Node.js native test runner:

```bash
npm run test
```

### Verified Test Suite (40/40 Tests Passed)

- [x] **Predefined Ledgers Auto-Initialization**: `Cash` and `Profit & Loss A/c` are seeded automatically with correct groups (`Cash-in-Hand` and `Capital Account`).
- [x] **Custom Ledger Creation**: Successfully created customer under `Sundry Debtors` with Dr balance, PAN, GSTIN, and bill-wise tracking.
- [x] **Duplicate Name Rejection**: Compounded case-insensitive index rejects duplicate names within the same company.
- [x] **Cross-Company Validation**: Attempting to assign an accounting group from another company is rejected.
- [x] **System Ledger Protection**: `Cash` and `Profit & Loss A/c` cannot be deleted or renamed.
- [x] **Ledger Alteration**: Opening balance, alias, and contact details update and persist in MongoDB.
- [x] **Safe Deletion**: Custom ledgers without transaction dependencies delete cleanly.
- [x] **Multi-Company Data Isolation**: Company B cannot see or alter Company A's custom ledgers.
- [x] **Full Regression**: All Phase 1 Accounting Groups (8 tests), Authentication (13 tests), Health (4 tests), and Indian Locations (7 tests) pass.

### Interactive Browser Verification

- Logged into FIDS Accounting ERP.
- Navigated to `/accounting/ledgers`.
- Verified `Cash` (Dr) and `Profit & Loss A/c` (Cr) initialized.
- Created custom customer ledger **Reliance Retail Ltd** under `Sundry Debtors` with ₹75,000.00 Dr, GSTIN `27AAACR1234F1Z5`, PAN `AAACR1234F`, and State `Maharashtra` / City `Mumbai`.
- Verified immediate table update, KPI calculation, and Display Modal inspection.

---

## 8. Deferred Advanced Features (Future Phases)

- **Voucher Entry Linkage (Phase 3)**: Posting vouchers against ledgers and enforcing non-deletion of active transacted ledgers.
- **Detailed GST HSN/SAC Tax Rates (Phase 4)**: Assigning multi-rate GST slabs (5%, 12%, 18%, 28%) and reverse charge applicability directly on item/service ledgers.
- **Bank Reconciliation Statements (BRS)**: Automated BRS rules for bank ledgers.
