# Implementation Plan: Integrated Accounting & Inventory Voucher Entry System

## 1. Objectives & Scope
Upgrade the existing FIDS Accounting ERP Voucher Entry system to integrate Inventory Details and Accounting Details on a single unified screen, connected by a shared Voucher ID, with automatic derivation of balanced double-entry accounting entries, stock movement tracking, warehouse allocation, and multi-tier validation.

---

## 2. Architecture & Data Model Additions

### 2.1 New Inventory Master Models
1. **`ItemCategory` (`itemcategories`)**:
   - `company`: ObjectId (Ref: Company, required, index)
   - `name`: String (required)
   - `code`: String (optional)
   - `parent`: ObjectId (Ref: ItemCategory, optional self-ref)
   - `status`: String ('active' | 'inactive')

2. **`UnitOfMeasurement` (`unitsofmeasurement`)**:
   - `company`: ObjectId (Ref: Company, required, index)
   - `name`: String (e.g. "Pieces", "Kilograms", "Boxes")
   - `symbol`: String (e.g. "PCS", "KGS", "BOX", "NOS")
   - `decimalPlaces`: Number (default: 0)
   - `status`: String ('active' | 'inactive')

3. **`Warehouse` (`warehouses`)**:
   - `company`: ObjectId (Ref: Company, required, index)
   - `branch`: ObjectId (Ref: Branch, optional, index)
   - `name`: String (e.g. "Main Godown", "Bhopal Central Warehouse")
   - `code`: String (e.g. "WH-001")
   - `address`: String
   - `isDefault`: Boolean (default: false)
   - `status`: String ('active' | 'inactive')

4. **`StockItem` (`stockitems`)**:
   - `company`: ObjectId (Ref: Company, required, index)
   - `name`: String (required)
   - `code`: String (SKU, required, unique per company)
   - `category`: ObjectId (Ref: ItemCategory)
   - `uom`: ObjectId (Ref: UnitOfMeasurement)
   - `hsnCode`: String (e.g. "6403", "8471")
   - `gstRate`: Number (default: 18)
   - `defaultWarehouse`: ObjectId (Ref: Warehouse)
   - `purchaseAccount`: ObjectId (Ref: Ledger)
   - `salesAccount`: ObjectId (Ref: Ledger)
   - `standardPurchaseRate`: Number (default: 0)
   - `standardSellingRate`: Number (default: 0)
   - `costingMethod`: Enum ('FIFO', 'Weighted Average', 'Standard Cost')
   - `openingStock`: Number (default: 0)
   - `openingRate`: Number (default: 0)
   - `openingValue`: Number (default: 0)
   - `currentStock`: Number (default: 0)
   - `status`: String ('active' | 'inactive')

5. **`StockMovement` (`stockmovements`)**:
   - `company`: ObjectId (Ref: Company, required, index)
   - `branch`: ObjectId (Ref: Branch, optional)
   - `voucher`: ObjectId (Ref: Voucher, required, index)
   - `voucherType`: ObjectId (Ref: VoucherType)
   - `voucherNumber`: String
   - `date`: Date (required, index)
   - `stockItem`: ObjectId (Ref: StockItem, required, index)
   - `warehouse`: ObjectId (Ref: Warehouse, required, index)
   - `movementType`: Enum ('in', 'out') ('in' for Purchase/Sales Return, 'out' for Sales/Purchase Return)
   - `quantity`: Number (required, positive)
   - `rate`: Number (required)
   - `amount`: Number (quantity * rate)
   - `status`: Enum ('draft', 'posted', 'cancelled')

---

### 2.2 Voucher Model Schema Enhancement (`Voucher.js`)
Add to `voucherSchema`:
- `party`: ObjectId (Ref: `Ledger`, e.g. Customer or Vendor)
- `inventoryItems`: Array of:
  - `stockItem`: ObjectId (Ref: `StockItem`, required)
  - `itemCode`: String
  - `itemName`: String
  - `itemCategory`: ObjectId (Ref: `ItemCategory`)
  - `warehouse`: ObjectId (Ref: `Warehouse`, required)
  - `quantity`: Number (required, min > 0)
  - `uom`: String
  - `rate`: Number (required, min >= 0)
  - `discount`: Number (default: 0)
  - `discountType`: Enum ('percent', 'amount')
  - `taxableAmount`: Number
  - `gstRate`: Number
  - `gstAmount`: Number
  - `cgstAmount`: Number
  - `sgstAmount`: Number
  - `igstAmount`: Number
  - `totalAmount`: Number
  - `narration`: String
- `inventorySubtotal`: Number (sum of taxable amounts)
- `inventoryTaxTotal`: Number (sum of tax amounts)
- `inventoryGrandTotal`: Number (sum of total amounts)
- `isIntegrated`: Boolean (default: false, true when inventory items are attached)

---

## 3. Business Logic & Automatic Integration (`inventoryVoucherService.js`)

### 3.1 Automatic Accounting Entry Generation:
1. **Purchase Voucher (`Purchase`)**:
   - Stock Movement: `in` (+ quantity to warehouse).
   - Generated Accounting Lines:
     - **Dr**: Purchase Account (mapped on item or company default "Purchases" ledger) for `taxableAmount`
     - **Dr**: Input GST (Input CGST/SGST for intra-state, Input IGST for inter-state) for `taxAmount`
     - **Cr**: Party / Supplier Account for `totalAmount`
2. **Sales Voucher (`Sales`)**:
   - Stock Movement: `out` (- quantity from warehouse). Validates that warehouse stock $\ge$ quantity.
   - Generated Accounting Lines:
     - **Dr**: Customer / Debtor Party Account for `totalAmount`
     - **Cr**: Sales Account (mapped on item or company default "Sales" ledger) for `taxableAmount`
     - **Cr**: Output GST (Output CGST/SGST for intra-state, Output IGST for inter-state) for `taxAmount`
3. **Purchase Return (`Debit Note`)**:
   - Stock Movement: `out` (- quantity from warehouse).
   - Reversal Accounting: Dr Party, Cr Purchase/Return, Cr Input GST Reversal.
4. **Sales Return (`Credit Note`)**:
   - Stock Movement: `in` (+ quantity to warehouse).
   - Reversal Accounting: Dr Sales Return, Dr Output GST Adjustment, Cr Customer Party.
5. **Payment, Receipt, Contra**:
   - Pure financial transactions; no automatic stock movement generated.
6. **Journal**:
   - Standard non-cash adjustment; if explicitly flagged with stock adjustment lines, records warehouse transfer or consumption.

---

## 4. Frontend Upgrade (`VoucherFormModal.jsx`)
- Upgrade modal width and layout:
  - **Voucher Header**: Voucher Type, Date, Number, Branch, Party Selector (`Party / Customer / Vendor`), Reference Invoice No, Reference Date.
  - **Section A: Inventory Details** (visible for Sales, Purchase, Credit Note, Debit Note, or toggled on):
    - Table with Stock Item selector (showing code, category, GST rate, available stock), Warehouse selector, Qty, UOM, Rate, Discount, Taxable Amount, GST %, GST Amt, Total.
    - Add Item / Delete Item.
    - Automatic reactive calculations as user edits quantity or rate.
    - **"Auto-Generate Accounting Entries"** button + automatic live sync into Section B.
  - **Section B: Accounting Details**:
    - Retains existing Dr/Cr entry grid with full ledger cascading select, amounts, and cost centre allocations.
    - Users can review and adjust lines while maintaining debit-credit equality (`difference == 0`).
  - **Posting Summary**: Displays Inventory Total, Accounting Total, Difference, and Check Budget.

---

## 5. Execution Steps
1. Create new models (`ItemCategory.js`, `UnitOfMeasurement.js`, `Warehouse.js`, `StockItem.js`, `StockMovement.js`).
2. Update `Voucher.js` schema with `party` and `inventoryItems`.
3. Create `inventoryService.js` for stock movements, validation, and auto-accounting entries generator.
4. Update `voucherService.js` to process inventory items atomically with vouchers.
5. Create controllers and routes for inventory masters (`/api/companies/:companyId/inventory/...`).
6. Seed default categories, UOMs, warehouses, and stock items for companies.
7. Update `VoucherFormModal.jsx` with Section A (Inventory Details) & Section B (Accounting Details).
8. Write comprehensive integration tests for Purchase, Sales, Returns, Payment, Contra, and Journal workflows.
9. Verify all existing tests pass and the Vite client builds cleanly.
