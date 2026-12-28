import mongoose from 'mongoose';
import { BILL_ALLOCATION, STORED_BILL_ALLOCATION_VALUES } from '../config/billAllocation.js';

const billLineItemSchema = new mongoose.Schema(
  {
    description: {
      type: String,
      required: [true, 'Item or service description is required'],
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
    },
    hsnSacCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'HSN/SAC code cannot exceed 20 characters'],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.0001, 'Quantity must be greater than zero'],
    },
    unit: {
      type: String,
      trim: true,
      default: 'NOS',
      maxlength: [20, 'Unit cannot exceed 20 characters'],
    },
    rate: {
      type: Number,
      required: [true, 'Rate is required'],
      min: [0, 'Rate cannot be negative'],
    },
    discountPercent: {
      type: Number,
      default: 0,
      min: [0, 'Discount percentage cannot be negative'],
      max: [100, 'Discount percentage cannot exceed 100%'],
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: [0, 'Discount amount cannot be negative'],
    },
    taxableAmount: {
      type: Number,
      default: 0,
      min: [0, 'Taxable amount cannot be negative'],
    },
    gstConfiguration: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GstConfiguration',
      default: null,
    },
    gstRate: {
      type: Number,
      default: 0,
      min: [0, 'GST rate cannot be negative'],
      max: [100, 'GST rate cannot exceed 100%'],
    },
    cgstRate: { type: Number, default: 0, min: 0 },
    cgstAmount: { type: Number, default: 0, min: 0 },
    sgstRate: { type: Number, default: 0, min: 0 },
    sgstAmount: { type: Number, default: 0, min: 0 },
    igstRate: { type: Number, default: 0, min: 0 },
    igstAmount: { type: Number, default: 0, min: 0 },
    gstAmount: { type: Number, default: 0, min: 0 },
    totalAmount: {
      type: Number,
      default: 0,
      min: [0, 'Total amount cannot be negative'],
    },
    purchaseLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
  },
  { _id: true }
);

const attachmentSchema = new mongoose.Schema(
  {
    fileName: { type: String, trim: true, default: '' },
    mimeType: { type: String, trim: true, default: '' },
    size: { type: Number, default: 0 },
    dataUrl: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const vendorBillSchema = new mongoose.Schema(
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
    billNumber: {
      type: String,
      required: [true, 'Bill number is required'],
      trim: true,
      uppercase: true,
      maxlength: [50, 'Bill number cannot exceed 50 characters'],
    },
    numericalNumber: {
      type: Number,
      default: 0,
    },
    vendorInvoiceNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'Vendor invoice number cannot exceed 60 characters'],
    },
    billDate: {
      type: Date,
      required: [true, 'Bill date is required'],
      index: true,
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required'],
      index: true,
    },
    billingType: {
      type: String,
      enum: [...STORED_BILL_ALLOCATION_VALUES],
      default: BILL_ALLOCATION.AGAINST_BILL,
    },
    vendorLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Vendor / Creditor ledger is required'],
      index: true,
    },
    vendorMaster: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      default: null,
    },
    vendorName: {
      type: String,
      trim: true,
      default: '',
    },
    vendorGstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    vendorPan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    vendorState: {
      type: String,
      trim: true,
      default: '',
    },
    vendorStateCode: {
      type: String,
      trim: true,
      default: '',
    },
    purchaseLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Purchase / Expense ledger is required'],
    },
    placeOfSupplyState: {
      type: String,
      trim: true,
      default: '',
    },
    placeOfSupplyCode: {
      type: String,
      trim: true,
      default: '',
    },
    supplyType: {
      type: String,
      enum: ['Intrastate', 'Interstate'],
      default: 'Intrastate',
    },
    gstConfiguration: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GstConfiguration',
      default: null,
    },
    isGstExempt: {
      type: Boolean,
      default: false,
    },
    isRcm: {
      type: Boolean,
      default: false,
    },
    items: {
      type: [billLineItemSchema],
      validate: {
        validator: (val) => Array.isArray(val) && val.length >= 1,
        message: 'At least one bill line item is required.',
      },
    },
    subtotal: { type: Number, default: 0, min: 0 },
    discountTotal: { type: Number, default: 0, min: 0 },
    discountLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    taxableTotal: { type: Number, default: 0, min: 0 },
    cgstTotal: { type: Number, default: 0, min: 0 },
    sgstTotal: { type: Number, default: 0, min: 0 },
    igstTotal: { type: Number, default: 0, min: 0 },
    gstTotal: { type: Number, default: 0, min: 0 },
    otherCharges: { type: Number, default: 0, min: 0 },
    otherChargesLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    otherChargesDescription: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Other charges description cannot exceed 150 characters'],
    },
    roundOff: { type: Number, default: 0 },
    totalAmount: {
      type: Number,
      required: true,
      min: [0, 'Total bill amount cannot be negative'],
    },
    // TDS Fields (from TdsConfiguration & tdsCalculationEngine)
    tdsApplicable: {
      type: Boolean,
      default: false,
    },
    tdsConfiguration: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TdsConfiguration',
      default: null,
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
      max: 100,
    },
    tdsBaseAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tdsAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tdsPayableLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    tdsCalculationDetails: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    // TDS typed by hand; null means "use the calculated amount"
    tdsAmountOverride: { type: Number, default: null, min: 0 },
    tdsRateOverride: { type: Number, default: null, min: 0, max: 100 },
    // TDS already deducted on the vendor's advances and therefore not deducted again here
    tdsAdvanceCredit: { type: Number, default: 0, min: 0 },
    tdsAdvanceCredits: {
      type: [
        {
          _id: false,
          advanceVoucher: { type: mongoose.Schema.Types.ObjectId, ref: 'Voucher' },
          voucherNumber: { type: String, default: '' },
          amount: { type: Number, default: 0, min: 0 },
        },
      ],
      default: [],
    },
    netPayableAmount: {
      type: Number,
      required: true,
      min: [0, 'Net payable amount cannot be negative'],
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Narration cannot exceed 1000 characters'],
    },
    attachment: {
      type: attachmentSchema,
      default: null,
    },
    status: {
      type: String,
      enum: ['draft', 'posted', 'cancelled'],
      default: 'posted',
      index: true,
    },
    voucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
      index: true,
    },
    voucherNumber: {
      type: String,
      trim: true,
      default: '',
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: '',
    },
    postedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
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
  },
  {
    timestamps: true,
  }
);

vendorBillSchema.index(
  { company: 1, billNumber: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);

vendorBillSchema.index(
  { company: 1, vendorLedger: 1, vendorInvoiceNumber: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
    partialFilterExpression: {
      vendorInvoiceNumber: { $gt: '' },
      status: { $ne: 'cancelled' },
    },
  }
);

vendorBillSchema.index(
  { company: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $gt: '' } },
  }
);

vendorBillSchema.index({ company: 1, status: 1, billDate: -1 });
vendorBillSchema.index({ company: 1, branch: 1, status: 1, billDate: -1 });
vendorBillSchema.index({ company: 1, vendorLedger: 1, status: 1 });

const VendorBill = mongoose.model('VendorBill', vendorBillSchema);
export default VendorBill;
