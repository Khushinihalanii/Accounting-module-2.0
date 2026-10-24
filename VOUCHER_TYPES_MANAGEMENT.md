# FIDS Accounting ERP — Phase 3: Voucher Types Management Module

## 1. Overview & Objective

The **Voucher Types Management Module** implements complete, company-specific voucher type master controls in FIDS Accounting ERP, following the official **Tally.ERP 9** documentation.

In Tally.ERP 9, all operational accounting and inventory transactions are classified under distinct **Voucher Types** derived from fundamental **Voucher Categories**. This module establishes:
- Standard predefined voucher types initialized per company with full system protection.
- Custom voucher type creation derived from standard categories (e.g. *GST Tax Invoice*, *Export Sales*, *Petty Cash Payment*, *NEFT Bank Transfer*).
- Advanced voucher numbering rules: **Automatic**, **Automatic (Manual Override)**, **Manual** (with duplicate prevention), and **None**.
- Prefix, suffix, zero-padding width, starting number, and restart periodicity (Yearly, Monthly, Weekly, Daily, Never).
- Concurrency-safe allocation preparation for Phase 4 (no premature voucher numbers reserved or gaps generated).
- Complete role-based security (`voucher_types.read`, `voucher_types.create`, `voucher_types.update`, `voucher_types.delete`).

---

## 2. Official Tally.ERP 9 Documentation References

Reference: [Tally.ERP 9 Official Documentation — Creating a Voucher Type](https://help.tallysolutions.com/article/Tally.ERP9/)

In Tally.ERP 9:
- **Predefined Voucher Types**:
  Every newly registered company is seeded with standard voucher types:
  1. **Core Accounting Types (8)**:
     - `Contra` (F4): Funds transfers between cash and bank or between two bank accounts.
     - `Payment` (F5): Outflow of money for expenses, creditor settlements, asset acquisitions.
     - `Receipt` (F6): Inflow of money from debtor collections, revenue, capital.
     - `Journal` (F7): Non-cash adjustments, provisions, depreciation, opening corrections.
     - `Sales` (F8): Goods or services revenue invoicing.
     - `Purchase` (F9): Inward supplier billing and procurement.
     - `Credit Note` (Ctrl+F8): Sales returns and credit allowances issued to customers.
     - `Debit Note` (Ctrl+F9): Purchase returns and debit claims issued to suppliers.
  2. **Inventory & Non-Accounting Types (8)**:
     - `Receipt Note`: Inward goods receipt note (challan) before purchase invoice.
     - `Delivery Note`: Outward goods delivery note (challan) before sales invoice.
     - `Rejections In`: Customer material returns before credit note.
     - `Rejections Out`: Vendor material returns before debit note.
     - `Stock Journal`: Godown/warehouse transfers and consumption/manufacturing.
     - `Physical Stock`: Physical inventory counting and reconciliation.
     - `Memorandum`: Non-impacting provisional voucher.
     - `Reversing Journal`: Auto-reversing accrual journal.

- **System Protection**:
  Predefined types cannot be deleted or have their core name/category modified, protecting financial integrity.

- **Numbering Methods**:
  - `Automatic`: Sequential numbering assigned upon posting.
  - `Automatic (Manual Override)`: Sequential number pre-filled but editable by authorized users.
  - `Manual`: Entered by user on each transaction, with configurable duplicate checks.
  - `None`: No voucher numbering required.

---

## 3. Database Model

File: [`server/src/models/VoucherType.js`](file:///c:/Users/HP/OneDrive/Desktop/new%20accounting%20module/server/src/models/VoucherType.js)

```javascript
const voucherTypeSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    alias: { type: String, trim: true, default: '', maxlength: 50 },
    category: { type: String, required: true, enum: VOUCHER_CATEGORIES },
    nature: { type: String, enum: ['Accounting', 'Inventory', 'Non-Accounting'], default: 'Accounting' },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    description: { type: String, trim: true, default: '', maxlength: 500 },

    // Numbering Configuration
    numberingMethod: { type: String, enum: NUMBERING_METHODS, default: 'Automatic' },
    preventDuplicates: { type: Boolean, default: true },
    startingNumber: { type: Number, default: 1, min: 1 },
    widthOfNumericalPart: { type: Number, default: 0, min: 0, max: 10 },
    prefillWithZero: { type: Boolean, default: false },
    restartPeriodicity: { type: String, enum: RESTART_PERIODICITIES, default: 'Yearly' },
    prefix: { type: String, trim: true, default: '', maxlength: 20 },
    suffix: { type: String, trim: true, default: '', maxlength: 20 },

    // Behavior & Accounting Options
    allowZeroValuedTransactions: { type: Boolean, default: false },
    isOptionalByDefault: { type: Boolean, default: false },
    allowNarrationPerLedger: { type: Boolean, default: false },
    allowCommonNarration: { type: Boolean, default: true },
    printAfterSaving: { type: Boolean, default: false },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// Compound unique index on company + name (case-insensitive)
voucherTypeSchema.index({ company: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
```

---

## 4. API Endpoints

Mounted at `/api/companies/:companyId/voucher-types`:

| Method | Endpoint | Required Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | `voucher_types.read` | List & search voucher types (supports search, category, nature, isSystem, isActive, pagination). Auto-seeds if empty. |
| `GET` | `/stats` | `voucher_types.read` | Statistical breakdown (total, system, custom, active, category breakdown). |
| `GET` | `/:id` | `voucher_types.read` | Fetch detailed single voucher type record. |
| `POST` | `/` | `voucher_types.create` | Create a custom voucher type under a standard category. Validates duplicate names. |
| `POST` | `/initialize` | `voucher_types.create` | Idempotent trigger to initialize standard predefined voucher types. |
| `PATCH` | `/:id` | `voucher_types.update` | Alter voucher type. Protects system types from rename/category changes. |
| `DELETE` | `/:id` | `voucher_types.delete` | Delete eligible unused custom voucher type. Protects system types and types referenced in transactions. |

---

## 5. Frontend Architecture

- **Navigation**: `Accounting → Masters → Voucher Types` registered in `Sidebar.jsx` and `AppRoutes.jsx`.
- **List Page**: [`VoucherTypesPage.jsx`](file:///c:/Users/HP/OneDrive/Desktop/new%20accounting%20module/client/src/pages/accounting/VoucherTypesPage.jsx) featuring:
  - KPI summary metric cards (Total, Accounting, Inventory/Other, Active).
  - Search by name, alias, category, prefix, description.
  - Multi-criteria filters: Category, Accounting Nature, Origin (Predefined vs Custom), Status.
  - Formatted sample voucher number preview (e.g. `INV/26-27/0001/MUM`).
  - Action buttons (View, Alter, Delete).
- **Create & Alter Modal**: [`VoucherTypeFormModal.jsx`](file:///c:/Users/HP/OneDrive/Desktop/new%20accounting%20module/client/src/pages/accounting/VoucherTypeFormModal.jsx) with 3 organized tabs:
  - *General Identity*: Name, alias, category, description, active toggle.
  - *Numbering Configuration*: Method, starting number, width, zero padding, periodicity, prefix, suffix, duplicate check, and real-time live preview.
  - *Behavior & Controls*: Zero-valued transactions, optional by default, line-by-line narration, common narration, print after saving.
- **Display Modal**: [`VoucherTypeDisplayModal.jsx`](file:///c:/Users/HP/OneDrive/Desktop/new%20accounting%20module/client/src/pages/accounting/VoucherTypeDisplayModal.jsx) for read-only inspection.

---

## 6. Automated Test Results

Executed via `npm test` (`tests/voucher-types.test.js` + full regression suite):

```text
▶ Voucher Types Management Module (Tally.ERP 9 Phase 3)
  ✔ 1. Predefined Voucher Types Auto-Initialization: 16 standard Tally types seeded on first list
  ✔ 2. Idempotency: re-running initialization does not duplicate voucher types
  ✔ 3. Custom Voucher Type Creation: create "GST Tax Invoice" under category "Sales" with numbering rules
  ✔ 4. Validation: reject duplicate voucher type name in the same company (case-insensitive)
  ✔ 5. Multi-Company Isolation: Company B can independently create a voucher type with the same name
  ✔ 6. Numbering Configuration Validation: reject invalid starting number and width
  ✔ 7. Voucher Type Alteration: alter custom voucher type numbering and description
  ✔ 8. System Voucher Type Protection: cannot rename or change category of system types
  ✔ 9. Transaction Reference Protection: cannot delete voucher type referenced in transactions
  ✔ 10. Safe Deletion: delete unreferenced custom voucher type
  ✔ 11. Role Permission Enforcement: Viewer is read-only, Accountant cannot delete
✔ Voucher Types Management Module (Tally.ERP 9 Phase 3) passed

All 58 tests passed across 7 suites with 0 failures.
```

---

## 7. Roadmap to Phase 4

In **Phase 4: Accounting Voucher Entries**:
1. Implement transaction screens for **Payment**, **Receipt**, **Contra**, **Journal**, **Sales**, and **Purchase**.
2. Concurrency-safe voucher number allocation using the numbering rules defined in this module.
3. Two-fold ledger entry validation (Debits = Credits) with real-time balance updates.
