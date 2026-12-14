import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Breeder Shed Master representing physical poultry houses/sheds under the single Breeder Unit.
 * Linked to a CostCentre so feed, medicine, and overhead vouchers allocate cleanly per shed.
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
      default: null,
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
      enum: ['Brooding', 'Growing', 'Laying', 'Isolation', 'Deep Litter', 'Cage'],
      default: 'Laying',
    },
    capacityBirds: {
      type: Number,
      required: [true, 'Bird capacity is required'],
      min: [1, 'Bird capacity must be at least 1'],
    },
    areaSqFt: {
      type: Number,
      min: 0,
      default: 0,
    },
    ventilationType: {
      type: String,
      enum: ['Open-Sided', 'Environment Controlled (EC)', 'Semi-EC', 'Tunnel'],
      default: 'Open-Sided',
    },
    costCentre: {
      type: Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    warehouseBinTag: {
      type: String,
      trim: true,
      default: '',
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'maintenance', 'inactive'],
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
  }
);

breederShedSchema.index({ company: 1, shedCode: 1 }, { unique: true });
breederShedSchema.index({ company: 1, branch: 1, status: 1 });

const BreederShed = mongoose.model('BreederShed', breederShedSchema);

export default BreederShed;
