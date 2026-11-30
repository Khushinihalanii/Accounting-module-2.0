import mongoose from 'mongoose';

const locationSchema = new mongoose.Schema(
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
    locationCode: {
      type: String,
      required: [true, 'Location code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Location code cannot exceed 30 characters'],
    },
    locationName: {
      type: String,
      required: [true, 'Location name is required'],
      trim: true,
      maxlength: [120, 'Location name cannot exceed 120 characters'],
    },
    locationType: {
      type: String,
      enum: ['Warehouse', 'Factory', 'Branch Office', 'Head Office', 'Depot', 'Retail Store', 'Other'],
      default: 'Warehouse',
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    district: {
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
      match: [/^[1-9][0-9]{5}$|^$/, 'Please provide a valid 6-digit Indian PIN code'],
    },
    contactPerson: {
      type: String,
      trim: true,
      default: '',
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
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

locationSchema.index({ companyId: 1, locationCode: 1 }, { unique: true });
locationSchema.index({ companyId: 1, locationName: 1 });
locationSchema.index({ companyId: 1, status: 1 });

const Location = mongoose.model('Location', locationSchema);
export default Location;
