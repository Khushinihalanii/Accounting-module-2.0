# FIDS Accounting ERP — Accounting Groups Module (Phase 1)

## 1. Overview & Objective

The **Accounting Groups Module** is the foundational chart-of-accounts building block for the FIDS Accounting ERP system. Designed in accordance with official **Tally.ERP 9** accounting principles and rules, it establishes the master hierarchy that categorizes all future ledgers, vouchers, and financial statements (Balance Sheet, Profit & Loss A/c, and Trial Balance).

This module replaces archaic, keyboard-only interfaces with an ultra-modern, intuitive web interface while strictly adhering to classical double-entry accounting behavior, company-wise data isolation, and hierarchy integrity.

---

## 2. Tally.ERP 9 Functional Reference & Mappings

Reference: [Tally.ERP 9 Official Documentation — Account Groups](https://help.tallysolutions.com/article/Tally.ERP9/)

In Tally.ERP 9:
- There are **28 Predefined Groups** available upon company creation:
  - **15 Primary Groups**: Top-level accounts that report directly to the Balance Sheet or Profit & Loss Statement.
  - **13 Sub-Groups**: Predefined children mapped to primary parents for immediate operational classification.
- **Natures of Account**:
  - `Assets`
  - `Liabilities`
  - `Income`
  - `Expenses`
- **Gross Profit vs. Net Profit impact**:
  - `Purchase Accounts`, `Sales Accounts`, `Direct Expenses`, and `Direct Incomes` affect Gross Profit (`affectsGrossProfit: true`).
  - `Indirect Expenses` and `Indirect Incomes` affect Net Profit (`affectsGrossProfit: false`).
- **Sub-Ledger Behavior**: Groups like `Sundry Debtors` and `Sundry Creditors` act as sub-ledgers (`isSubLedger: true`).
- **System Group Protection**: Predefined groups cannot be deleted or have their critical parent / nature classification changed.

### The 28 Predefined Groups Matrix

| # | Group Name | Nature | Classification | Parent Group | Affects Gross Profit | Sub-Ledger |
|---|---|---|---|---|---|---|
| 1 | Capital Account | Liabilities | Primary | *None* | No | No |
| 2 | Loans (Liability) | Liabilities | Primary | *None* | No | No |
| 3 | Current Liabilities | Liabilities | Primary | *None* | No | No |
| 4 | Fixed Assets | Assets | Primary | *None* | No | No |
| 5 | Investments | Assets | Primary | *None* | No | No |
| 6 | Current Assets | Assets | Primary | *None* | No | No |
| 7 | Branch / Divisions | Liabilities | Primary | *None* | No | No |
| 8 | Misc. Expenses (ASSET) | Assets | Primary | *None* | No | No |
| 9 | Suspense A/c | Liabilities | Primary | *None* | No | No |
| 10 | Sales Accounts | Income | Primary | *None* | **Yes** | No |
| 11 | Purchase Accounts | Expenses | Primary | *None* | **Yes** | No |
| 12 | Direct Incomes | Income | Primary | *None* | **Yes** | No |
| 13 | Indirect Incomes | Income | Primary | *None* | No | No |
| 14 | Direct Expenses | Expenses | Primary | *None* | **Yes** | No |
| 15 | Indirect Expenses | Expenses | Primary | *None* | No | No |
| 16 | Reserves & Surplus | Liabilities | Subgroup | Capital Account | No | No |
| 17 | Bank OD A/c | Liabilities | Subgroup | Loans (Liability) | No | No |
| 18 | Secured Loans | Liabilities | Subgroup | Loans (Liability) | No | No |
| 19 | Unsecured Loans | Liabilities | Subgroup | Loans (Liability) | No | No |
| 20 | Duties & Taxes | Liabilities | Subgroup | Current Liabilities | No | No |
| 21 | Provisions | Liabilities | Subgroup | Current Liabilities | No | No |
| 22 | Sundry Creditors | Liabilities | Subgroup | Current Liabilities | No | **Yes** |
| 23 | Stock-in-Hand | Assets | Subgroup | Current Assets | **Yes** | No |
| 24 | Deposits (Asset) | Assets | Subgroup | Current Assets | No | No |
| 25 | Loans & Advances (Asset) | Assets | Subgroup | Current Assets | No | No |
| 26 | Sundry Debtors | Assets | Subgroup | Current Assets | No | **Yes** |
| 27 | Cash-in-Hand | Assets | Subgroup | Current Assets | No | No |
| 28 | Bank Accounts | Assets | Subgroup | Current Assets | No | No |

---

## 3. Database Schema

Model: `server/src/models/AccountingGroup.js`

```javascript
const accountingGroupSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    alias: {
      type: String,
      trim: true,
      default: ''
    },
    code: {
      type: String,
      trim: true,
      default: ''
    },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountingGroup',
      default: null,
      index: true
    },
    nature: {
      type: String,
      enum: ['Assets', 'Liabilities', 'Income', 'Expenses'],
      required: true
    },
    affectsGrossProfit: {
      type: Boolean,
      default: false
    },
    isSubLedger: {
      type: Boolean,
      default: false
    },
    isSystem: {
      type: Boolean,
      default: false
    },
    description: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

// Enforce unique group names per company (case-insensitive)
accountingGroupSchema.index(
  { company: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);
```

### Key Separation of Concerns
> [!IMPORTANT]
> The existing `Group` model in `server/src/models/Group.js` represents **Group Companies** (consolidation entities for holding / subsidiary reporting). It remains completely untouched. The new `AccountingGroup` model strictly handles **General Ledger Master Groups**.

---

## 4. API Endpoints

All endpoints are scoped under `/api/companies/:companyId/accounting-groups` and require authentication and company-level role permissions (`accounting_groups.read`, `accounting_groups.create`, `accounting_groups.update`, `accounting_groups.delete`).

| Method | Endpoint | Description | Query / Body Parameters |
|---|---|---|---|
| `GET` | `/` | List all flat groups for company | `search`, `nature`, `isSystem` |
| `GET` | `/tree` | Retrieve complete hierarchical group tree | *None* |
| `GET` | `/:id` | Display group details with populated parent | `id` (MongoDB ObjectId) |
| `POST` | `/` | Create a single accounting group | `{ name, alias, code, parent, nature, affectsGrossProfit, isSubLedger, description }` |
| `POST` | `/bulk` | Bulk create multiple accounting groups | `{ groups: [ { name, parent, nature, ... } ] }` |
| `PUT` | `/:id` | Alter / update an existing accounting group | Editable fields (restricted for system groups) |
| `DELETE`| `/:id` | Safe delete a custom accounting group | Rejects if system group or has children |

---

## 5. Business Logic & Validation Rules

1. **Auto-Initialization (Seeding)**:
   - When a new company is created via `POST /api/companies`, `seedCompanyPredefinedGroups(companyId)` runs automatically.
   - For existing companies, first access to the accounting groups endpoints detects and seeds the 28 predefined groups idempotently.
2. **Circular Hierarchy Prevention**:
   - `accountingGroupService.isDescendantOrSelf(companyId, potentialParentId, targetGroupId)` recursively walks the ancestor path.
   - If a user attempts to set a group's parent to itself or any of its own children/descendants, the request is rejected with `400 Bad Request` (`CIRCULAR_HIERARCHY`).
3. **Duplicate Name Enforcement**:
   - Compounded index `{ company: 1, name: 1 }` with collation strength 2 prevents case-insensitive duplicate names within the same company.
4. **Nature Inheritance**:
   - If a subgroup selects a parent, it automatically inherits the parent's `nature` and `affectsGrossProfit` unless explicitly overridden.
5. **System Group Protection**:
   - System groups have `isSystem: true`.
   - Cannot be deleted (`403 Forbidden` / `SYSTEM_GROUP_PROTECTED`).
   - Core identity fields (`name`, `isSystem`) cannot be modified.
6. **Safe Deletion**:
   - Groups cannot be deleted if any other group uses them as a `parent` (`400 Bad Request` / `HAS_CHILD_GROUPS`).
   - Groups cannot be deleted if linked to existing ledgers (prepared for Phase 2).

---

## 6. Frontend Features & UX Highlights

Under **Sidebar → Accounting Masters → Accounting Groups** (`/accounting/groups`):

1. **KPI Stats Cards**:
   - Total Groups, Primary Groups, Subgroups, Custom Groups.
2. **Dual View Experience**:
   - **Hierarchy Tree View**: Collapsible parent-child tree with color-coded Nature badges (`Assets` - Blue, `Liabilities` - Amber, `Income` - Emerald, `Expenses` - Rose), Gross Profit badges, Sub-Ledger tags, and inline Quick-Add Child buttons.
   - **Flat Table View**: High-density grid with sortable columns, code/alias display, and instant actions.
3. **Search & Filters**:
   - Real-time search across group names, codes, and aliases.
   - Nature filter (`Assets`, `Liabilities`, `Income`, `Expenses`).
   - Group type filter (`System Groups` vs `Custom Groups`).
4. **Interactive Modals**:
   - **Create Group Modal**: Searchable parent selector, smart nature suggestion, sub-ledger checkbox.
   - **Alter Group Modal**: Pre-fills existing values, disables protected fields for system groups, excludes self and descendants from parent dropdown to prevent circular selection.
   - **Display Group Modal**: Read-only Tally-style inspection sheet displaying lineage breadcrumb, system status, creation dates, and accounting behavior.
   - **Multiple Group Creation Modal**: Fast-entry spreadsheet-like modal allowing accountants to add multiple sub-groups in bulk under a common parent.

---

## 7. Test Results & Verification

Comprehensive automated test suite executed via Node.js native test runner (`server/tests/accounting-groups.test.js`):

```bash
npm run test
```

### Verified Test Cases (32/32 Passed)

- [x] Initializes all 28 Tally predefined accounting groups for a new company.
- [x] Returns the hierarchical tree with 15 primary roots and proper sub-groups.
- [x] Allows creating a custom group under a predefined parent.
- [x] Rejects duplicate group names within the same company.
- [x] Prevents circular parent-child relationships (e.g., Parent A -> Child B -> Child B becomes parent of A).
- [x] Blocks deletion of system-defined groups.
- [x] Blocks deletion of groups that currently have child groups.
- [x] Enforces company isolation (groups from Company A are inaccessible from Company B).

### End-to-End Browser Flow

- User logged into FIDS Accounting ERP.
- Switched active company to *XYZ Enterprises Ltd*.
- Navigated to `/accounting/groups`.
- Verified that all 28 predefined groups loaded in both Tree View and Table View.
- Filtered table by "Debtors" and inspected `Sundry Debtors` via Display Group modal.
- Created custom subgroup `North Zone Debtors` under `Sundry Debtors` with sub-ledger enabled.
- Confirmed MongoDB persistence and immediate update in tree hierarchy.

---

## 8. Known Limitations & Constraints

1. **No Ledgers Yet (Planned for Phase 2)**:
   - Deletion validation currently checks for child groups; ledger dependency checks will be activated in Phase 2 when `Ledger` model is introduced.
2. **Multi-Currency at Group Level**:
   - In accordance with Tally standard, currency rules are ledger-specific rather than group-specific.
3. **Collation Requirements**:
   - MongoDB instance must support ICU collations (standard in MongoDB 3.4+).

---

## 9. Next Steps: Phase 2 — Ledger Management

With the Accounting Groups foundation complete, Phase 2 will introduce:

1. **Ledger Master Model**:
   - Schema linking each Ledger to an `AccountingGroup`.
   - Fields for Opening Balance (Debit/Credit), Bill-by-Bill tracking, Mailing Address, Tax / GSTIN details, and Banking details.
2. **Auto-Created Ledgers**:
   - `Cash` (under `Cash-in-Hand`) and `Profit & Loss A/c` (Primary).
3. **Ledger Single & Multiple Creation**:
   - Fast data entry with keyboard shortcuts.
4. **Group-to-Ledger Rollups**:
   - Balance aggregation from Ledgers up through the Group hierarchy for Trial Balance reporting.
