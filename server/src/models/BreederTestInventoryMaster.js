import mongoose from 'mongoose';

const { Schema } = mongoose;

export const TEST_INVENTORY_OPTION_TYPES = ['feed_item', 'godown', 'medicine_item'];

/**
 * Isolated Temporary Testing Collection for Breeder Feed Items, Godowns, and Medicine Items.
 *
 * Keeps temporary TEST master records completely separate from production `StockItem`
 * and `Warehouse` collections while generating genuine MongoDB ObjectIds (`_id`)
 * scoped per company.
 */
const breederTestInventoryMasterSchema = new Schema(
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
    optionType: {
      type: String,
      enum: {
        values: TEST_INVENTORY_OPTION_TYPES,
        message: 'Option type must be feed_item, godown, or medicine_item.',
      },
      required: true,
      index: true,
    },
    code: {
      type: String,
      required: [true, 'Test master code is required'],
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: [true, 'Test master name is required'],
      trim: true,
    },
    defaultUnit: {
      type: String,
      trim: true,
      default: '',
    },
    isTestMaster: {
      type: Boolean,
      default: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'breeder_test_inventory_masters',
  }
);

breederTestInventoryMasterSchema.index(
  { company: 1, optionType: 1, code: 1 },
  { unique: true }
);

const BreederTestInventoryMaster = mongoose.model(
  'BreederTestInventoryMaster',
  breederTestInventoryMasterSchema
);

export default BreederTestInventoryMaster;
