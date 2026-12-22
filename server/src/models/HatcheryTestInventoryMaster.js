import mongoose from 'mongoose';

const { Schema } = mongoose;

export const HATCHERY_TEST_INVENTORY_TYPES = [
  'vaccine_item',
  'fumigant_item',
  'packing_box_item',
  'godown',
];

/**
 * Isolated Temporary Dropdown Masters for Hatchery Operations.
 *
 * Keeps temporary Hatchery dropdown records completely separate from production
 * `StockItem` and `Warehouse` collections while generating genuine MongoDB ObjectIds
 * scoped per company and branch. Does NOT store stock balances or inventory vouchers.
 */
const hatcheryTestInventoryMasterSchema = new Schema(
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
    optionType: {
      type: String,
      enum: {
        values: HATCHERY_TEST_INVENTORY_TYPES,
        message: 'Option type must be vaccine_item, fumigant_item, packing_box_item, or godown.',
      },
      required: [true, 'Option type is required'],
      index: true,
    },
    code: {
      type: String,
      required: [true, 'Master code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Code cannot exceed 30 characters'],
    },
    name: {
      type: String,
      required: [true, 'Master name is required'],
      trim: true,
      maxlength: [150, 'Name cannot exceed 150 characters'],
    },
    defaultUnit: {
      type: String,
      trim: true,
      maxlength: [30, 'Default unit cannot exceed 30 characters'],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    isTestMaster: {
      type: Boolean,
      default: true,
      immutable: true,
    },
    // Reserved optional mapping references for future Inventory/Godown module connection
    futureStockItemRef: {
      type: Schema.Types.ObjectId,
      ref: 'StockItem',
      default: null,
    },
    futureWarehouseRef: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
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
    collection: 'hatchery_test_inventory_masters',
  }
);

hatcheryTestInventoryMasterSchema.index(
  { company: 1, code: 1 },
  { unique: true }
);
hatcheryTestInventoryMasterSchema.index(
  { company: 1, branch: 1, optionType: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);
hatcheryTestInventoryMasterSchema.index({ company: 1, branch: 1, optionType: 1, status: 1 });

const HatcheryTestInventoryMaster = mongoose.model(
  'HatcheryTestInventoryMaster',
  hatcheryTestInventoryMasterSchema
);
export default HatcheryTestInventoryMaster;
