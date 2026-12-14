import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Global singleton configuration for the MPWPCL Breeder Unit.
 * Enforces the business rule that only ONE Breeder Unit exists across the ERP,
 * mapped to a primary Branch, CostCategory, four role-specific Warehouses,
 * and default Financial Accounting ledgers.
 */
const breederUnitConfigSchema = new Schema(
  {
    singletonKey: {
      type: String,
      enum: ['GLOBAL_BREEDER_UNIT'],
      default: 'GLOBAL_BREEDER_UNIT',
      required: true,
      immutable: true,
      unique: true,
    },
    unitCode: {
      type: String,
      required: [true, 'Unit code is required'],
      trim: true,
      uppercase: true,
      default: 'BRU-001',
    },
    unitName: {
      type: String,
      required: [true, 'Unit name is required'],
      trim: true,
      default: 'MPWPCL Central Breeder Unit',
    },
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
    },
    costCategory: {
      type: Schema.Types.ObjectId,
      ref: 'CostCategory',
      default: null,
    },
    warehouses: {
      rawMaterial: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
      finishedFeed: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
      medicalStore: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
      eggStorage: { type: Schema.Types.ObjectId, ref: 'Warehouse', default: null },
    },
    defaultLedgers: {
      feedExpense: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      mortalityWriteoff: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      flockWipAsset: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      eggInventory: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      hatchingEggSales: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      commercialEggSales: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      cullBirdSales: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      grnClearing: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
    },
    biosecurityLevel: {
      type: String,
      enum: ['Standard', 'High', 'Strict'],
      default: 'High',
    },
    defaultCurrency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'INR',
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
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
    collection: 'breeder_unit_configs',
  }
);

breederUnitConfigSchema.pre('save', async function enforceSingletonUnit() {
  if (!this.isNew) return;
  const existingCount = await this.constructor.countDocuments();
  if (existingCount > 0) {
    const err = new Error('Only one global Breeder Unit configuration is allowed in the ERP.');
    err.statusCode = 409;
    err.code = 'SINGLETON_BREEDER_UNIT_EXISTS';
    throw err;
  }
});

const BreederUnitConfig = mongoose.model('BreederUnitConfig', breederUnitConfigSchema);

export default BreederUnitConfig;
