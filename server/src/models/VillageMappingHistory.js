import mongoose from 'mongoose';

const villageMappingHistorySchema = new mongoose.Schema(
  {
    village_ref: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Village',
      required: true,
      index: true,
    },
    village_id: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    fpo_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Fpo',
      required: true,
      index: true,
    },
    branch_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: true,
      index: true,
    },
    company_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    action: {
      type: String,
      enum: ['ASSIGNED', 'REASSIGNED', 'ACTIVATED', 'DEACTIVATED'],
      required: true,
    },
    effective_from: {
      type: Date,
      required: true,
      default: Date.now,
    },
    effective_to: {
      type: Date,
      default: null,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    performed_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    collection: 'village_mapping_history',
    timestamps: { createdAt: true, updatedAt: true },
  }
);

villageMappingHistorySchema.index({ village_ref: 1, createdAt: -1 });
villageMappingHistorySchema.index({ fpo_id: 1, branch_id: 1, createdAt: -1 });

export default mongoose.model('VillageMappingHistory', villageMappingHistorySchema);
