import mongoose from 'mongoose';
import { NO_ALLOCATION, STORED_BILL_ALLOCATION_VALUES } from '../config/billAllocation.js';

const costCentreAllocationSchema = new mongoose.Schema(
  {
    costCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCategory',
      required: [true, 'Cost category reference is required'],
    },
    costCentre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      required: [true, 'Cost centre reference is required'],
    },
    amount: {
      type: Number,
      required: [true, 'Allocation amount is required'],
      min: [0.01, 'Allocation amount must be greater than zero'],
    },
    percentage: {
      type: Number,
      default: 0,
      min: [0, 'Percentage cannot be negative'],
      max: [100, 'Percentage cannot exceed 100%'],
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Allocation narration cannot exceed 1000 characters'],
    },
  },
  { _id: true }
);

const voucherEntrySchema = new mongoose.Schema(
  {
    ledger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Ledger reference is required for each voucher entry row'],
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountingGroup',
      default: null,
    },
    type: {
      type: String,
      enum: {
        values: ['Dr', 'Cr'],
        message: 'Entry type must be either Dr (Debit) or Cr (Credit)',
      },
      required: [true, 'Entry type (Dr/Cr) is required'],
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0, 'Amount cannot be negative'],
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Row narration cannot exceed 1000 characters'],
    },
    costCentreAllocations: {
      type: [costCentreAllocationSchema],
      default: [],
    },
    hsnCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'HSN/SAC code cannot exceed 20 characters'],
    },
    gstRate: {
      type: Number,
      default: 0,
      min: [0, 'GST rate cannot be negative'],
    },
    taxAmount: {
      type: Number,
      default: 0,
      min: [0, 'Tax amount cannot be negative'],
    },
    isRcm: {
      type: Boolean,
      default: false,
    },
    rcmAmount: {
      type: Number,
      default: 0,
      min: [0, 'RCM amount cannot be negative'],
    },
    isInterstate: {
      type: Boolean,
      default: null,
    },
    gstSupplyType: {
      type: String,
      enum: ['auto', 'intra', 'inter'],
      default: 'auto',
    },
  },
  { _id: true }
);

const voucherInventoryItemSchema = new mongoose.Schema(
  {
    stockItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockItem',
      required: [true, 'Stock Item reference is required'],
    },
    itemCode: {
      type: String,
      trim: true,
      default: '',
    },
    itemName: {
      type: String,
      trim: true,
      default: '',
    },
    itemCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ItemCategory',
      default: null,
    },
    warehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: [true, 'Warehouse reference is required'],
    },
    quantity: {
      type: Number,
      required: [true, 'Item quantity is required'],
      min: [0.0001, 'Quantity must be greater than zero'],
    },
    uom: {
      type: String,
      trim: true,
      default: 'PCS',
    },
    rate: {
      type: Number,
      required: [true, 'Rate is required'],
      min: [0, 'Rate cannot be negative'],
    },
    discount: {
      type: Number,
      default: 0,
      min: [0, 'Discount cannot be negative'],
    },
    discountType: {
      type: String,
      enum: ['percent', 'amount'],
      default: 'percent',
    },
    taxableAmount: {
      type: Number,
      default: 0,
    },
    gstRate: {
      type: Number,
      default: 0,
      min: [0, 'GST rate cannot be negative'],
    },
    gstAmount: {
      type: Number,
      default: 0,
    },
    cgstAmount: {
      type: Number,
      default: 0,
    },
    sgstAmount: {
      type: Number,
      default: 0,
    },
    igstAmount: {
      type: Number,
      default: 0,
    },
    totalAmount: {
      type: Number,
      default: 0,
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Row narration cannot exceed 1000 characters'],
    },
  },
  { _id: true }
);

const editHistoryEntrySchema = new mongoose.Schema(
  {
    editedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    editedAt: {
      type: Date,
      default: Date.now,
    },
    voucherNumber: {
      type: String,
      trim: true,
    },
    date: {
      type: Date,
    },
    totalDebit: {
      type: Number,
      default: 0,
    },
    totalCredit: {
      type: Number,
      default: 0,
    },
    narration: {
      type: String,
      default: '',
    },
    changeSummary: {
      type: String,
      default: '',
    },
    previousSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    updatedSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: true }
);

const billAllocationItemSchema = new mongoose.Schema(
  {
    billVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
    },
    billReference: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Bill reference cannot exceed 100 characters'],
    },
    billDate: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    originalAmount: {
      type: Number,
      default: 0,
      min: [0, 'Original amount cannot be negative'],
    },
    previousOutstanding: {
      type: Number,
      default: 0,
      min: [0, 'Previous outstanding cannot be negative'],
    },
    allocatedAmount: {
      type: Number,
      default: 0,
      min: [0, 'Allocated amount cannot be negative'],
    },
    remainingOutstanding: {
      type: Number,
      default: 0,
      min: [0, 'Remaining outstanding cannot be negative'],
    },
    allocationBatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ManualBillAllocation',
      default: null,
    },
    partyReferenceNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Party reference number cannot exceed 100 characters'],
    },
    partyReferenceDate: {
      type: Date,
      default: null,
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Allocation narration cannot exceed 500 characters'],
    },
    isOpening: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true }
);

const advanceAdjustmentItemSchema = new mongoose.Schema(
  {
    advanceVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
    },
    advanceVoucherNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Advance voucher number cannot exceed 50 characters'],
    },
    adjustedAmount: {
      type: Number,
      default: 0,
      min: [0, 'Adjusted amount cannot be negative'],
    },
    adjustedDate: {
      type: Date,
      default: Date.now,
    },
    tdsDeductedOnAdvance: {
      type: Number,
      default: 0,
      min: [0, 'TDS deducted on advance cannot be negative'],
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '',
    },
    tdsRate: {
      type: Number,
      default: 0,
      min: 0,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Notes cannot exceed 500 characters'],
    },
  },
  { _id: true }
);

const paymentHoldHistorySchema = new mongoose.Schema(
  {
    held: {
      type: Boolean,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Hold reason cannot exceed 500 characters'],
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { _id: true }
);

const voucherSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    voucherType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VoucherType',
      required: [true, 'Voucher type reference is required'],
      index: true,
    },
    voucherNumber: {
      type: String,
      required: [true, 'Voucher number is required'],
      trim: true,
      maxlength: [50, 'Voucher number cannot exceed 50 characters'],
    },
    numericalNumber: {
      type: Number,
      default: 0,
    },
    date: {
      type: Date,
      required: [true, 'Voucher date is required'],
      default: Date.now,
      index: true,
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Reference number cannot exceed 50 characters'],
    },
    referenceDate: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
      index: true,
    },
    referenceType: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Reference type cannot exceed 100 characters'],
    },
    docValue: {
      type: Number,
      default: 0,
      min: [0, 'Document value cannot be negative'],
    },
    instrumentNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Instrument number cannot exceed 50 characters'],
    },
    instrumentDate: {
      type: Date,
      default: null,
    },
    payFavour: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Pay Favour cannot exceed 150 characters'],
    },
    bankAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    creditNoteNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Credit Note number cannot exceed 50 characters'],
    },
    debitNoteNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Debit Note number cannot exceed 50 characters'],
    },
    taxAmount: {
      type: Number,
      default: 0,
      min: [0, 'Tax amount cannot be negative'],
    },
    rcmAmount: {
      type: Number,
      default: 0,
      min: [0, 'RCM amount cannot be negative'],
    },
    isInterstate: {
      type: Boolean,
      default: null,
    },
    gstSupplyType: {
      type: String,
      enum: ['auto', 'intra', 'inter'],
      default: 'auto',
    },
    status: {
      type: String,
      enum: ['draft', 'posted', 'cancelled'],
      default: 'posted',
      index: true,
    },
    party: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    allocationMethod: {
      type: String,
      enum: [...STORED_BILL_ALLOCATION_VALUES, NO_ALLOCATION],
      default: NO_ALLOCATION,
      index: true,
    },
    billAllocations: {
      type: [billAllocationItemSchema],
      default: [],
    },
    totalAllocated: {
      type: Number,
      default: 0,
      min: [0, 'Total allocated cannot be negative'],
    },
    unallocatedAmount: {
      type: Number,
      default: 0,
      min: [0, 'Unallocated amount cannot be negative'],
    },
    isAdvance: {
      type: Boolean,
      default: false,
      index: true,
    },
    advanceRemaining: {
      type: Number,
      default: 0,
      min: [0, 'Advance remaining cannot be negative'],
    },
    advanceAdjustments: {
      type: [advanceAdjustmentItemSchema],
      default: [],
    },
    // TDS on Advance Payment fields
    tdsDeductedOnAdvance: {
      type: Number,
      default: 0,
      min: [0, 'TDS deducted on advance cannot be negative'],
    },
    tdsSection: {
      type: String,
      trim: true,
      default: '',
    },
    tdsRate: {
      type: Number,
      default: 0,
      min: 0,
    },
    tdsCalculationMode: {
      type: String,
      enum: ['Normal', 'GrossUp', 'None'],
      default: 'None',
    },
    grossAdvanceAmount: {
      type: Number,
      default: 0,
    },
    netDisbursedAmount: {
      type: Number,
      default: 0,
    },
    tdsLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    tdsConfiguration: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TdsConfiguration',
      default: null,
    },
    tdsAct: {
      type: String,
      trim: true,
      default: '',
    },
    tdsFinancialYear: {
      type: String,
      trim: true,
      default: '',
    },
    tdsPartyType: {
      type: String,
      trim: true,
      default: '',
    },
    tdsVendorPan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    tdsPanAvailable: {
      type: Boolean,
      default: true,
    },
    tdsThresholdAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tdsPriorCumulativeAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tdsThresholdCrossed: {
      type: Boolean,
      default: false,
    },
    tdsCalculationDetails: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    isPaymentHold: {
      type: Boolean,
      default: false,
      index: true,
    },
    holdReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Hold reason cannot exceed 500 characters'],
    },
    holdDate: {
      type: Date,
      default: null,
    },
    heldBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    holdHistory: {
      type: [paymentHoldHistorySchema],
      default: [],
    },
    serviceOrderRecord: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ServiceOrderRecord',
      default: null,
      index: true,
    },
    sorNumber: {
      type: String,
      trim: true,
      default: '',
    },
    inventoryItems: {
      type: [voucherInventoryItemSchema],
      default: [],
    },
    inventorySubtotal: {
      type: Number,
      default: 0,
    },
    inventoryTaxTotal: {
      type: Number,
      default: 0,
    },
    inventoryGrandTotal: {
      type: Number,
      default: 0,
    },
    isIntegrated: {
      type: Boolean,
      default: false,
      index: true,
    },
    linkingStatus: {
      type: String,
      enum: ['unlinked', 'linked', 'partially_linked', 'reversed', 'exempt'],
      default: 'unlinked',
      index: true,
    },
    linkedInventoryVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryVoucher',
      default: null,
      index: true,
    },
    linkType: {
      type: String,
      enum: ['NONE', 'AUTO', 'MANUAL'],
      default: 'NONE',
    },
    entries: {
      type: [voucherEntrySchema],
      validate: {
        validator: function (val) {
          // Draft vouchers can be saved with at least 1 row; posted vouchers require at least 2 rows
          if (this.status === 'posted') {
            return Array.isArray(val) && val.length >= 2;
          }
          return Array.isArray(val) && val.length >= 1;
        },
        message: 'A posted voucher must contain at least 2 debit/credit ledger entry rows.',
      },
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Narration cannot exceed 1000 characters'],
    },
    totalDebit: {
      type: Number,
      default: 0,
      min: [0, 'Total debit cannot be negative'],
    },
    totalCredit: {
      type: Number,
      default: 0,
      min: [0, 'Total credit cannot be negative'],
    },
    difference: {
      type: Number,
      default: 0,
    },
    postedAt: {
      type: Date,
      default: null,
    },
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: '',
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Cancellation reason cannot exceed 500 characters'],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    editHistory: {
      type: [editHistoryEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes
voucherSchema.index({ company: 1, date: -1 });
voucherSchema.index({ company: 1, status: 1, date: -1 });
voucherSchema.index({ company: 1, voucherType: 1, date: -1 });
voucherSchema.index({ company: 1, branch: 1, date: -1 });
voucherSchema.index({ company: 1, branch: 1, status: 1, date: -1 });
voucherSchema.index({ company: 1, branch: 1, voucherType: 1, date: -1 });
voucherSchema.index({ company: 1, 'entries.ledger': 1 });
voucherSchema.index({ company: 1, 'entries.costCentreAllocations.costCentre': 1 });
voucherSchema.index({ company: 1, 'entries.costCentreAllocations.costCategory': 1 });

// Ensure unique voucher number within company, branch, and voucher type.
// Enables independent voucher numbering per branch while preserving legacy (branch: null) uniqueness.
voucherSchema.index(
  { company: 1, branch: 1, voucherType: 1, voucherNumber: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

voucherSchema.index(
  { company: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $gt: '' } },
  }
);

const Voucher = mongoose.model('Voucher', voucherSchema);
export default Voucher;

