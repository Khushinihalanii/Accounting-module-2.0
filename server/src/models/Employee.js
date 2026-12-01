import mongoose from 'mongoose';

const employeeSchema = new mongoose.Schema(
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
    employeeCode: {
      type: String,
      required: [true, 'Employee Code is required'],
      trim: true,
      uppercase: true,
      index: true,
    },
    fullName: {
      type: String,
      required: [true, 'Employee Full Name is required'],
      trim: true,
    },
    officialEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
    },
    photoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Non-Binary', 'Prefer not to say', 'Other', ''],
      default: '',
    },
    dateOfBirth: {
      type: Date,
      default: null,
    },
    department: {
      type: String,
      trim: true,
      default: 'General',
      index: true,
    },
    designation: {
      type: String,
      trim: true,
      default: 'Staff',
    },
    reportingManagerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
    },
    joiningDate: {
      type: Date,
      default: Date.now,
    },
    employmentType: {
      type: String,
      enum: ['Full-time', 'Part-time', 'Contract', 'Intern'],
      default: 'Full-time',
    },
    employmentStatus: {
      type: String,
      enum: ['Active', 'Probation', 'Suspended', 'Resigned', 'Terminated'],
      default: 'Active',
      index: true,
    },
    workLocation: {
      type: String,
      enum: ['Office', 'Remote', 'Hybrid', 'Site / Field'],
      default: 'Office',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    pincode: {
      type: String,
      trim: true,
      default: '',
    },
    emergencyContactName: {
      type: String,
      trim: true,
      default: '',
    },
    emergencyContactNumber: {
      type: String,
      trim: true,
      default: '',
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    uan: {
      type: String,
      trim: true,
      default: '',
    },
    pfNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    salaryPayableLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    costCentreId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    financialProfileStatus: {
      type: String,
      enum: ['Pending', 'Configured', 'Not Applicable'],
      default: 'Pending',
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

// Compound Unique Index: One Employee Code per company
employeeSchema.index({ companyId: 1, employeeCode: 1 }, { unique: true });

// Text Search Index on relevant fields
employeeSchema.index({
  fullName: 'text',
  employeeCode: 'text',
  officialEmail: 'text',
  mobile: 'text',
  department: 'text',
  designation: 'text',
});

// Alias virtual `code` for compatibility with unit-wise code helpers
employeeSchema.virtual('code').get(function () {
  return this.employeeCode || '';
});

// Helper virtual for masked sensitive identifiers
employeeSchema.virtual('maskedPan').get(function () {
  if (!this.pan || this.pan.length !== 10) return this.pan || '';
  return `${this.pan.slice(0, 2)}••••••${this.pan.slice(8)}`;
});

employeeSchema.virtual('maskedUan').get(function () {
  if (!this.uan || this.uan.length < 6) return this.uan || '';
  return `••••••••${this.uan.slice(-4)}`;
});

employeeSchema.virtual('maskedPfNumber').get(function () {
  if (!this.pfNumber || this.pfNumber.length < 5) return this.pfNumber || '';
  return `••••••${this.pfNumber.slice(-4)}`;
});

employeeSchema.set('toJSON', { virtuals: true });
employeeSchema.set('toObject', { virtuals: true });

const Employee = mongoose.model('Employee', employeeSchema);
export default Employee;
