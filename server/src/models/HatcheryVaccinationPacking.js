import mongoose from 'mongoose';

const { Schema } = mongoose;

const hatcheryVaccinationPackingSchema = new Schema(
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
    recordNumber: {
      type: String,
      required: [true, 'Vaccination & Packing record number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Record number cannot exceed 40 characters'],
    },
    batch: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationBatch',
      required: [true, 'Incubation batch reference is required'],
      index: true,
    },
    pullout: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryPullout',
      required: [true, 'Chick pullout reference is required'],
      index: true,
    },
    vaccinationDate: {
      type: Date,
      required: [true, 'Vaccination date is required'],
      index: true,
    },
    vaccinationDateKey: {
      type: String,
      required: [true, 'Vaccination date key is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Vaccination date key must be YYYY-MM-DD'],
    },
    vaccinationTime: {
      type: String,
      required: [true, 'Vaccination time is required'],
      trim: true,
      match: [/^\d{2}:\d{2}$/, 'Vaccination time must be in HH:mm format'],
    },
    vaccineItem: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryTestInventoryMaster',
      default: null,
      index: true,
    },
    vaccineNameSnapshot: {
      type: String,
      trim: true,
      maxlength: [160, 'Vaccine name cannot exceed 160 characters'],
      default: '',
    },
    vaccineQty: {
      type: Number,
      default: 0,
      min: [0, 'Vaccine quantity cannot be negative'],
    },
    vaccineUnit: {
      type: String,
      trim: true,
      maxlength: [30, 'Vaccine unit cannot exceed 30 characters'],
      default: '',
    },
    vaccinationDetails: {
      type: String,
      trim: true,
      maxlength: [500, 'Vaccination details cannot exceed 500 characters'],
      default: '',
    },
    packingBoxItem: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryTestInventoryMaster',
      default: null,
    },
    packingBoxNameSnapshot: {
      type: String,
      trim: true,
      maxlength: [160, 'Packing box name cannot exceed 160 characters'],
      default: '',
    },
    totalSaleableChicksAvailable: {
      type: Number,
      required: true,
      min: [0, 'Available saleable chicks cannot be negative'],
    },
    chicksVaccinated: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Chicks vaccinated cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Chicks vaccinated must be a non-negative integer.',
      },
    },
    boxesPacked: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Boxes packed cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Boxes packed must be a non-negative integer.',
      },
    },
    chicksPerBox: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Chicks per box cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Chicks per box must be a non-negative integer.',
      },
    },
    extraBufferChicks: {
      type: Number,
      default: 0,
      min: [0, 'Extra/buffer chicks cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Extra/buffer chicks must be a non-negative integer.',
      },
    },
    totalChicksPacked: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Total chicks packed cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Total chicks packed must be a non-negative integer.',
      },
    },
    packingDetails: {
      type: String,
      trim: true,
      maxlength: [500, 'Packing details cannot exceed 500 characters'],
      default: '',
    },
    performedByEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    // Future integration hook: Inventory/Godown module is not yet active for live deductions.
    inventorySyncStatus: {
      type: String,
      enum: ['not_applicable', 'pending_integration'],
      default: 'not_applicable',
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
    collection: 'hatchery_vaccination_packings',
  }
);

hatcheryVaccinationPackingSchema.index({ company: 1, recordNumber: 1 }, { unique: true });
hatcheryVaccinationPackingSchema.index({ company: 1, batch: 1 }, { unique: true });
hatcheryVaccinationPackingSchema.index({ company: 1, branch: 1, vaccinationDateKey: -1 });

const HatcheryVaccinationPacking = mongoose.model(
  'HatcheryVaccinationPacking',
  hatcheryVaccinationPackingSchema
);

export default HatcheryVaccinationPacking;
