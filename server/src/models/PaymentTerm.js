import mongoose from 'mongoose';

const paymentTermSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    termCode: {
      type: String,
      required: [true, 'Payment term code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Term code cannot exceed 30 characters'],
    },
    termName: {
      type: String,
      required: [true, 'Payment term name is required'],
      trim: true,
      maxlength: [100, 'Term name cannot exceed 100 characters'],
    },
    creditPeriodDays: {
      type: Number,
      required: [true, 'Credit period days is required'],
      default: 30,
      min: [0, 'Credit period days cannot be negative'],
    },
    paymentDueDays: {
      type: Number,
      default: 30,
      min: [0, 'Payment due days cannot be negative'],
    },
    cashDiscountPercentage: {
      type: Number,
      default: 0,
      min: [0, 'Cash discount percentage cannot be negative'],
      max: [100, 'Cash discount percentage cannot exceed 100'],
    },
    discountEligibilityDays: {
      type: Number,
      default: 0,
      min: [0, 'Discount eligibility days cannot be negative'],
    },
    gracePeriodDays: {
      type: Number,
      default: 0,
      min: [0, 'Grace period days cannot be negative'],
    },
    overdueInterestPercentage: {
      type: Number,
      default: 0,
      min: [0, 'Overdue interest percentage cannot be negative'],
      max: [100, 'Overdue interest percentage cannot exceed 100'],
    },
    overdueInterestType: {
      type: String,
      enum: ['None', 'Simple', 'Compound'],
      default: 'None',
    },
    applicableFor: {
      type: String,
      enum: ['Both', 'Customer', 'Vendor'],
      default: 'Both',
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      default: 'Active',
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description cannot exceed 500 characters'],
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

paymentTermSchema.index({ companyId: 1, termCode: 1 }, { unique: true });
paymentTermSchema.index({ companyId: 1, termName: 1 });
paymentTermSchema.index({ companyId: 1, status: 1 });

const PaymentTerm = mongoose.model('PaymentTerm', paymentTermSchema);
export default PaymentTerm;
