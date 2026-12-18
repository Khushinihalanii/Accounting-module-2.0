import mongoose from 'mongoose';

const { Schema } = mongoose;

export const BREEDER_SHED_TYPES = ['Deep Litter', 'Cage'];
export const BREEDER_SHED_STATUSES = ['active', 'inactive', 'vacant'];

/**
 * Breeder-Shed Master
 * Represents physical poultry sheds/houses under the Global Breeder Unit.
 *
 * Primary Key: `_id` (exposed canonically via `shed_id`)
 * Foreign Key: `branch` (exposed canonically via `branch_id`, referencing existing `Branch` Master)
 * Business Fields: `shed_id`, `branch_id`, `shed_code`, `shed_name`, `shed_type`, `max_bird_capacity`, `status`
 */
const breederShedSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch ID is required'],
      index: true,
    },
    shedCode: {
      type: String,
      required: [true, 'Shed code is required'],
      trim: true,
      uppercase: true,
    },
    shedName: {
      type: String,
      required: [true, 'Shed name is required'],
      trim: true,
    },
    shedType: {
      type: String,
      enum: {
        values: BREEDER_SHED_TYPES,
        message: 'Shed type must be Deep Litter or Cage.',
      },
      required: [true, 'Shed type is required'],
      default: 'Deep Litter',
    },
    capacityBirds: {
      type: Number,
      required: [true, 'Maximum bird capacity is required'],
      min: [1, 'Maximum bird capacity must be a positive number'],
    },
    // Internal ERP accounting linkage (Cost Centre auto-provisioned for shed cost allocation)
    costCentre: {
      type: Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: BREEDER_SHED_STATUSES,
        message: 'Status must be Active, Inactive, or Vacant.',
      },
      required: [true, 'Status is required'],
      default: 'active',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'breeder_sheds',
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

breederShedSchema.virtual('shed_id').get(function getShedId() {
  return this._id ? this._id.toString() : undefined;
});

breederShedSchema.virtual('branch_id').get(function getBranchId() {
  if (!this.branch) return null;
  return this.branch._id ? this.branch._id.toString() : this.branch.toString();
});

breederShedSchema.virtual('shed_code').get(function getShedCode() {
  return this.shedCode;
});

breederShedSchema.virtual('shed_name').get(function getShedName() {
  return this.shedName;
});

breederShedSchema.virtual('shed_type').get(function getShedType() {
  return this.shedType;
});

breederShedSchema.virtual('max_bird_capacity').get(function getMaxBirdCapacity() {
  return this.capacityBirds;
});

breederShedSchema.index({ company: 1, shedCode: 1 }, { unique: true });
breederShedSchema.index({ company: 1, branch: 1, status: 1 });
breederShedSchema.index({ company: 1, shedType: 1, status: 1 });

const BreederShed = mongoose.model('BreederShed', breederShedSchema);

export default BreederShed;
