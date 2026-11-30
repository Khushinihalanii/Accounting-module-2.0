import mongoose from 'mongoose';

const employeeSchema = new mongoose.Schema(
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
    division: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Division',
      default: null,
      index: true,
    },
    code: {
      type: String,
      required: [true, 'Employee code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Employee code cannot exceed 30 characters'],
    },
    fullName: {
      type: String,
      required: [true, 'Employee full name is required'],
      trim: true,
      maxlength: [150, 'Employee name cannot exceed 150 characters'],
    },
    designation: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Designation cannot exceed 100 characters'],
    },
    department: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Department cannot exceed 100 characters'],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: [120, 'Email cannot exceed 120 characters'],
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'Mobile number cannot exceed 20 characters'],
    },
    joiningDate: {
      type: Date,
      default: null,
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [10, 'PAN cannot exceed 10 characters'],
    },
    linkedLedger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Remarks cannot exceed 500 characters'],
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

// Unique Employee Code per company (case-insensitive)
employeeSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

employeeSchema.index({ company: 1, branch: 1, status: 1 });
employeeSchema.index({ company: 1, fullName: 1 });

const Employee = mongoose.model('Employee', employeeSchema);
export default Employee;
