import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Branch-scoped Hatchery Configuration.
 * Isolated strictly per (company, branch) so Anuppur Hatchery and Jamani
 * maintain independent configurations without any global singleton.
 */
const hatcheryConfigSchema = new Schema(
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
      required: [true, 'Branch reference is required'],
      index: true,
    },
    unitCode: {
      type: String,
      required: [true, 'Hatchery unit code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Unit code cannot exceed 30 characters'],
    },
    unitName: {
      type: String,
      required: [true, 'Hatchery unit name is required'],
      trim: true,
      maxlength: [150, 'Unit name cannot exceed 150 characters'],
    },
    costCategory: {
      type: Schema.Types.ObjectId,
      ref: 'CostCategory',
      default: null,
    },
    defaultIncubationDays: {
      type: Number,
      min: [1, 'Default incubation days must be at least 1'],
      max: [60, 'Default incubation days cannot exceed 60'],
      default: 21,
    },
    defaultSetterDays: {
      type: Number,
      min: [1, 'Default setter days must be at least 1'],
      max: [50, 'Default setter days cannot exceed 50'],
      default: 18,
    },
    defaultHatcherDays: {
      type: Number,
      min: [1, 'Default hatcher days must be at least 1'],
      max: [20, 'Default hatcher days cannot exceed 20'],
      default: 3,
    },
    defaultTrayCapacityEggs: {
      type: Number,
      min: [1, 'Default tray capacity must be at least 1 egg'],
      default: 150,
    },
    defaultDocBoxCapacity: {
      type: Number,
      min: [1, 'Default DOC box capacity must be at least 1 chick'],
      default: 100,
    },
    defaultTempUnit: {
      type: String,
      enum: ['C', 'F'],
      default: 'C',
    },
    biosecurityLevel: {
      type: String,
      enum: ['Standard', 'High', 'Strict'],
      default: 'High',
    },
    allowExternalEggInward: {
      type: Boolean,
      default: true,
    },
    warehouses: {
      eggColdRoom: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
      vaccineStore: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
      packingStore: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
      docHoldingRoom: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
    },
    defaultLedgers: {
      eggInwardClearing: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      hatcheryWip: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      vaccineExpense: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      packingExpense: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      docInventory: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      docSales: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      cullRejectionLoss: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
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
    collection: 'hatchery_configs',
  }
);

// One configuration record per Company + Branch
hatcheryConfigSchema.index({ company: 1, branch: 1 }, { unique: true });
hatcheryConfigSchema.index({ company: 1, unitCode: 1 }, { unique: true });

const HatcheryConfig = mongoose.model('HatcheryConfig', hatcheryConfigSchema);
export default HatcheryConfig;
