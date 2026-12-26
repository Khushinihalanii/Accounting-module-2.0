import mongoose from 'mongoose';

const sorCostCentreAllocationSchema = new mongoose.Schema(
  {
    costCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCategory',
      default: null,
    },
    costCentre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      required: [true, 'Cost centre reference is required'],
    },
    amount: {
      type: Number,
      required: true,
      min: [0, 'Allocation amount cannot be negative'],
    },
    percentage: {
      type: Number,
      default: 100,
      min: 0,
      max: 100,
    },
  },
  { _id: true }
);

const serviceOrderRecordSchema = new mongoose.Schema(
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
      required: [true, 'Branch reference is required'],
      index: true,
    },
    sorNumber: {
      type: String,
      required: [true, 'SOR Number is required'],
      trim: true,
      uppercase: true,
    },
    orderDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    completionDate: {
      type: Date,
      default: null,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Service Provider ledger is required'],
      index: true,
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
    vendorStateCode: {
      type: String,
      trim: true,
      default: '',
    },
    placeOfSupply: {
      type: String,
      trim: true,
      default: '',
    },
    serviceChargeItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ServiceChargeOther',
      default: null,
    },
    expenseLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      required: [true, 'Expense Head / Ledger is required'],
      index: true,
    },
    expenseLedgerName: {
      type: String,
      trim: true,
      default: '',
    },
    sacCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'SAC/HSN code cannot exceed 20 characters'],
    },
    description: {
      type: String,
      required: [true, 'Service description is required'],
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    quantity: {
      type: Number,
      default: 1,
      min: [0.01, 'Quantity must be positive'],
    },
    rate: {
      type: Number,
      default: 0,
      min: [0, 'Rate cannot be negative'],
    },
    taxableAmount: {
      type: Number,
      required: [true, 'Taxable amount is required'],
      min: [0, 'Taxable amount cannot be negative'],
    },
    isGstExempt: {
      type: Boolean,
      default: false,
    },
    exemptionReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Exemption reason cannot exceed 300 characters'],
    },
    isRcm: {
      type: Boolean,
      default: false,
    },
    gstRate: {
      type: Number,
      default: 18,
      min: 0,
      max: 100,
    },
    cgstRate: {
      type: Number,
      default: 0,
    },
    cgstAmount: {
      type: Number,
      default: 0,
    },
    sgstRate: {
      type: Number,
      default: 0,
    },
    sgstAmount: {
      type: Number,
      default: 0,
    },
    igstRate: {
      type: Number,
      default: 0,
    },
    igstAmount: {
      type: Number,
      default: 0,
    },
    totalGstAmount: {
      type: Number,
      default: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: [0, 'Total amount cannot be negative'],
    },
    tdsSection: {
      type: String,
      enum: [
        'None',
        '194C',
        '194C_INDIVIDUAL',
        '194C_OTHER',
        '194J',
        '194J_TECH',
        '194J_PROF',
        '194I',
        '194I_PLANT',
        '194I_LAND',
        '194H',
        '194Q',
        '195',
        'Other',
      ],
      default: 'None',
    },
    tdsRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    tdsAmount: {
      type: Number,
      default: 0,
    },
    netPayableAmount: {
      type: Number,
      required: true,
      min: [0, 'Net payable amount cannot be negative'],
    },
    costCentreAllocations: {
      type: [sorCostCentreAllocationSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['draft', 'pending_approval', 'approved', 'billed', 'cancelled'],
      default: 'draft',
      index: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    billedVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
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

serviceOrderRecordSchema.index({ company: 1, sorNumber: 1 }, { unique: true });
serviceOrderRecordSchema.index({ company: 1, status: 1 });
serviceOrderRecordSchema.index({ company: 1, vendor: 1 });

export default mongoose.models.ServiceOrderRecord ||
  mongoose.model('ServiceOrderRecord', serviceOrderRecordSchema);
