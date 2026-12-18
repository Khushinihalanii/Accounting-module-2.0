import mongoose from 'mongoose';

const { Schema } = mongoose;

export const VACCINATION_STATUSES = ['draft', 'pending_approval', 'approved'];
export const SCHEDULED_AGE_UNITS = ['Days', 'Weeks'];
export const DEFAULT_VACCINATION_DOSE_UNITS = [
  'Doses',
  'mL',
  'Liters',
  'Drops',
  'Grams',
  'Kg',
  'Vials',
  'Tablets',
  'Sachets',
];

/**
 * Breeder Vaccination / Medicine Log
 * Records operational flock vaccination and medication administrations permanently in MongoDB.
 * Collection name `breeder_vaccination_logs` aligns with BreederMasterService referential delete guards.
 *
 * Canonical Business Fields:
 *   `vacc_log_id` (`vaccLogId`, unique per company, e.g. VAC-0001)
 *   `flock_batch_id` (`flock`, required FK -> BreederFlock)
 *   `medicine_item_id` (`medicineItem`, required FK -> StockItem)
 *   `stock_batch_lot_id` (`stockBatchLotId`, optional nullable reference; FEFO integration pending)
 *   `scheduled_age` (`scheduledAge`, optional planned bird age)
 *   `scheduled_date` (`scheduledDate`, optional planned date)
 *   `administered_date` (`administeredDate`, required actual administration date)
 *   `dose_quantity` (`doseQuantity`, > 0)
 *   `unit` (`unit`, validated against medicine item UOM or approved units)
 *   `remarks` (`remarks`)
 *
 * Inventory FEFO stock allocation, lot deduction, and stock balance updates are strictly excluded.
 */
const breederVaccinationLogSchema = new Schema(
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
    vaccLogId: {
      type: String,
      required: [true, 'Vaccination log ID is required'],
      trim: true,
      uppercase: true,
    },
    flock: {
      type: Schema.Types.ObjectId,
      ref: 'BreederFlock',
      required: [true, 'Flock / Batch reference is required'],
      index: true,
    },
    shed: {
      type: Schema.Types.ObjectId,
      ref: 'BreederShed',
      default: null,
      index: true,
    },
    medicineItem: {
      type: Schema.Types.ObjectId,
      ref: 'StockItem',
      required: [true, 'Medicine / Vaccine Item reference is required'],
      index: true,
    },
    medicineItemSource: {
      type: String,
      enum: ['inventory', 'test_master'],
      default: 'inventory',
    },
    isTestRecord: {
      type: Boolean,
      default: false,
      index: true,
    },
    stockBatchLotId: {
      type: String,
      trim: true,
      maxlength: [64, 'Stock batch / lot reference cannot exceed 64 characters'],
      default: null,
    },
    scheduledAge: {
      type: Number,
      min: [0, 'Scheduled age cannot be negative'],
      default: null,
    },
    scheduledAgeUnit: {
      type: String,
      enum: {
        values: SCHEDULED_AGE_UNITS,
        message: 'Scheduled age unit must be Days or Weeks.',
      },
      default: 'Days',
    },
    scheduledDate: {
      type: Date,
      default: null,
      index: true,
    },
    scheduledDateKey: {
      type: String,
      trim: true,
      default: null,
    },
    administeredDate: {
      type: Date,
      required: [true, 'Administered date is required'],
      index: true,
    },
    administeredDateKey: {
      type: String,
      required: [true, 'Administered date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Administered date key must be in YYYY-MM-DD format'],
      index: true,
    },
    doseQuantity: {
      type: Number,
      required: [true, 'Dose quantity is required'],
      min: [0.0001, 'Dose quantity must be greater than zero'],
    },
    unit: {
      type: String,
      required: [true, 'Dose unit is required'],
      trim: true,
      maxlength: [30, 'Dose unit cannot exceed 30 characters'],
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
        values: VACCINATION_STATUSES,
        message: 'Status must be draft, pending_approval, or approved.',
      },
      default: 'draft',
      index: true,
    },
    // Reserved integration hook fields for future Inventory FEFO lot issue connection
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
    collection: 'breeder_vaccination_logs',
  }
);

breederVaccinationLogSchema.index(
  { company: 1, vaccLogId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      vaccLogId: { $type: 'string' },
    },
  }
);
breederVaccinationLogSchema.index({ company: 1, administeredDateKey: -1, status: 1 });
breederVaccinationLogSchema.index({ company: 1, flock: 1, administeredDateKey: -1 });
breederVaccinationLogSchema.index({ company: 1, medicineItem: 1, administeredDateKey: -1 });

const BreederVaccinationLog = mongoose.model('BreederVaccinationLog', breederVaccinationLogSchema);

export default BreederVaccinationLog;
