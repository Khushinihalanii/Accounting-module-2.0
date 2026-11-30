import mongoose from 'mongoose';

const departmentSchema = new mongoose.Schema(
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
    departmentCode: {
      type: String,
      required: [true, 'Department code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Department code cannot exceed 30 characters'],
    },
    departmentName: {
      type: String,
      required: [true, 'Department name is required'],
      trim: true,
      maxlength: [120, 'Department name cannot exceed 120 characters'],
    },
    departmentHead: {
      type: String,
      trim: true,
      default: '',
      maxlength: [120, 'Department head cannot exceed 120 characters'],
    },
    parentDepartmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },
    costCentreId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', 'Suspended'],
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

departmentSchema.index({ companyId: 1, departmentCode: 1 }, { unique: true });
departmentSchema.index({ companyId: 1, departmentName: 1 });
departmentSchema.index({ companyId: 1, status: 1 });

const Department = mongoose.model('Department', departmentSchema);
export default Department;
