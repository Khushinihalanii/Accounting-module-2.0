import mongoose from 'mongoose';

const { Schema } = mongoose;

export const FEED_DETAIL_STATUSES = ['draft', 'pending_approval', 'approved'];
export const FEED_QUANTITY_UNITS = ['Kg', 'Bags', 'Tons', 'Quintals', 'Grams'];
export const FEEDING_SHIFTS = ['Morning', 'Afternoon', 'Evening', 'Full Day', 'Other'];

/**
 * Breeder Shed Daily Feed Detail
 * Records operational feed consumption line entries linked to a Daily Shed Performance Log.
 * Multiple feed detail records may be linked to a single Daily Shed Performance Log.
 *
 * Inventory integration is intentionally decoupled: this model stores operational
 * `feedItem` (StockItem ObjectId) and `godown` (Warehouse ObjectId) references without
 * modifying stock balances or creating stock ledger entries.
 */
const breederShedFeedDetailSchema = new Schema(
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
    feedEntryNumber: {
      type: String,
      required: [true, 'Feed entry number is required'],
      trim: true,
      uppercase: true,
    },
    dailyLog: {
      type: Schema.Types.ObjectId,
      ref: 'BreederDailyLog',
      required: [true, 'Daily Shed Performance Log reference is required'],
      index: true,
    },
    logDate: {
      type: Date,
      required: [true, 'Feed date is required'],
      index: true,
    },
    logDateKey: {
      type: String,
      required: [true, 'Date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date key must be in YYYY-MM-DD format'],
      index: true,
    },
    shed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederShed',
      required: [true, 'Shed reference is required'],
      index: true,
    },
    flock: {
      type: Schema.Types.ObjectId,
      ref: 'BreederFlock',
      required: [true, 'Flock reference is required'],
      index: true,
    },
    feedItem: {
      type: Schema.Types.ObjectId,
      ref: 'StockItem',
      required: [true, 'Feed Item reference is required'],
      index: true,
    },
    feedItemSource: {
      type: String,
      enum: ['inventory', 'test_master'],
      default: 'inventory',
    },
    godown: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: [true, 'Godown / Warehouse reference is required'],
      index: true,
    },
    godownSource: {
      type: String,
      enum: ['inventory', 'test_master'],
      default: 'inventory',
    },
    isTestRecord: {
      type: Boolean,
      default: false,
      index: true,
    },
    quantity: {
      type: Number,
      required: [true, 'Feed quantity is required'],
      min: [0.001, 'Feed quantity must be greater than zero'],
    },
    unit: {
      type: String,
      enum: {
        values: FEED_QUANTITY_UNITS,
        message: 'Unit must be Kg, Bags, Tons, Quintals, or Grams.',
      },
      required: [true, 'Feed unit is required'],
      default: 'Kg',
    },
    feedingShift: {
      type: String,
      enum: {
        values: FEEDING_SHIFTS,
        message: 'Feeding shift must be Morning, Afternoon, Evening, Full Day, or Other.',
      },
      default: 'Full Day',
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: FEED_DETAIL_STATUSES,
        message: 'Status must be draft, pending_approval, or approved.',
      },
      default: 'draft',
      index: true,
    },
    // Reserved integration hook fields for future Inventory team connection
    inventorySyncStatus: {
      type: String,
      enum: ['pending_integration', 'synced', 'not_applicable'],
      default: 'pending_integration',
    },
    inventoryVoucherRef: {
      type: Schema.Types.ObjectId,
      ref: 'InventoryVoucher',
      default: null,
    },
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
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
    collection: 'breeder_shed_feed_details',
  }
);

breederShedFeedDetailSchema.index(
  { company: 1, feedEntryNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { feedEntryNumber: { $type: 'string' } },
  }
);
breederShedFeedDetailSchema.index({ company: 1, dailyLog: 1, status: 1 });
breederShedFeedDetailSchema.index({ company: 1, logDateKey: -1, status: 1 });
breederShedFeedDetailSchema.index({ company: 1, shed: 1, flock: 1, logDateKey: -1 });

const BreederShedFeedDetail = mongoose.model('BreederShedFeedDetail', breederShedFeedDetailSchema);

export default BreederShedFeedDetail;
