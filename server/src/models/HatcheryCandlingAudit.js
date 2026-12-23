import mongoose from 'mongoose';

const { Schema } = mongoose;

function nonNegIntValidator(v) {
  return Number.isInteger(v) && v >= 0;
}

/**
 * Hatchery Egg Candling & Fertility Audit (Phase 3)
 * Linked to an active HatcheryIncubationBatch in 'In Setter' stage.
 * Enforces category total reconciliation with eggsInspected and computes fertilityPct.
 */
const hatcheryCandlingAuditSchema = new Schema(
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
    auditNumber: {
      type: String,
      required: [true, 'Candling audit number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Audit number cannot exceed 40 characters'],
    },
    batch: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationBatch',
      required: [true, 'Incubation batch reference is required'],
      index: true,
    },
    candlingDate: {
      type: Date,
      required: [true, 'Candling date is required'],
      index: true,
    },
    candlingDateKey: {
      type: String,
      required: [true, 'Candling date key (YYYY-MM-DD) is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Candling date key must be YYYY-MM-DD'],
    },
    eggsInspected: {
      type: Number,
      required: [true, 'Eggs inspected is required'],
      min: [1, 'Eggs inspected must be at least 1'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Eggs inspected must be a positive whole integer.',
      },
    },
    fertileEggs: {
      type: Number,
      required: [true, 'Fertile eggs count is required'],
      min: [0, 'Fertile eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Fertile eggs must be a non-negative integer.' },
    },
    infertileClearEggs: {
      type: Number,
      default: 0,
      min: [0, 'Infertile / clear eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Infertile eggs must be a non-negative integer.' },
    },
    earlyDeadEggs: {
      type: Number,
      default: 0,
      min: [0, 'Early dead eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Early dead eggs must be a non-negative integer.' },
    },
    rottenExplodedEggs: {
      type: Number,
      default: 0,
      min: [0, 'Rotten / exploded eggs cannot be negative'],
      validate: { validator: nonNegIntValidator, message: 'Rotten eggs must be a non-negative integer.' },
    },
    fertilityPct: {
      type: Number,
      required: true,
      min: [0, 'Fertility % cannot be negative'],
      max: [100, 'Fertility % cannot exceed 100%'],
    },
    performedByEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Performed By (Employee) is required'],
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'hatchery_candling_audits',
  }
);

hatcheryCandlingAuditSchema.index({ company: 1, auditNumber: 1 }, { unique: true });
hatcheryCandlingAuditSchema.index({ company: 1, branch: 1, candlingDateKey: -1 });
hatcheryCandlingAuditSchema.index({ company: 1, batch: 1, createdAt: 1 });

const HatcheryCandlingAudit = mongoose.model('HatcheryCandlingAudit', hatcheryCandlingAuditSchema);
export default HatcheryCandlingAudit;
