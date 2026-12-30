import mongoose from 'mongoose';

const historyEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    fromStatus: { type: String, default: '' },
    toStatus: { type: String, default: '' },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    timestamp: { type: Date, default: Date.now },
    note: { type: String, trim: true, default: '', maxlength: 500 },
  },
  { _id: false }
);

const broilerMemberTransferSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    documentNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    documentDate: { type: Date, required: true, default: Date.now, index: true },

    memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'BroilerMember', required: true, index: true },
    memberCodeSnapshot: { type: String, trim: true, default: '' },
    memberNameSnapshot: { type: String, trim: true, default: '' },

    fromBranchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    toBranchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    fromFpoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fpo', default: null },
    toFpoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fpo', default: null },
    fromVillageId: { type: mongoose.Schema.Types.ObjectId, ref: 'VillageMaster', default: null },
    toVillageId: { type: mongoose.Schema.Types.ObjectId, ref: 'VillageMaster', default: null },

    fromLine: { type: String, trim: true, default: '', maxlength: 100 },
    toLine: { type: String, trim: true, default: '', maxlength: 100 },

    previousSupervisorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    newSupervisorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },

    farmStatusSnapshot: { type: String, trim: true, default: 'Active' },
    farmCapacitySnapshot: { type: Number, default: 0 },
    numberOfShedsSnapshot: { type: Number, default: 0 },

    // Source-backed snapshots (honestly marked unavailable until Phase 2 / Phase 5 modules exist)
    activeBatchId: { type: mongoose.Schema.Types.ObjectId, default: null },
    lastBatchPerformanceSnapshot: {
      available: { type: Boolean, default: false },
      sourceBatchRef: { type: String, default: '' },
      calculatedAt: { type: Date, default: null },
      message: { type: String, default: 'No completed batch performance available.' },
      metrics: { type: mongoose.Schema.Types.Mixed, default: null },
    },
    ledgerBalanceSnapshot: {
      available: { type: Boolean, default: false },
      sourceLedgerRef: { type: String, default: '' },
      calculatedAt: { type: Date, default: null },
      message: { type: String, default: 'Member sub-ledger balance unavailable (Phase 5 pending).' },
      amount: { type: Number, default: null },
      balanceType: { type: String, enum: ['Dr', 'Cr', ''], default: '' },
    },

    transferReason: { type: String, required: [true, 'Transfer reason is required'], trim: true, maxlength: 500 },

    transferStatus: {
      type: String,
      enum: ['Draft', 'Submitted', 'Pending Approval', 'Approved', 'Executed', 'Rejected', 'Cancelled'],
      default: 'Draft',
      index: true,
    },
    approvalStatus: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Not Applicable'],
      default: 'Not Applicable',
      index: true,
    },

    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    submittedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: '', maxlength: 500 },
    executedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    executedAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, default: '', maxlength: 500 },

    history: { type: [historyEntrySchema], default: [] },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'broiler_member_transfers', timestamps: true }
);

broilerMemberTransferSchema.index({ companyId: 1, documentNumber: 1 }, { unique: true });
broilerMemberTransferSchema.index({ companyId: 1, memberId: 1, transferStatus: 1 });
broilerMemberTransferSchema.index({ companyId: 1, fromBranchId: 1, toBranchId: 1, documentDate: -1 });

export const BroilerMemberTransfer = mongoose.model('BroilerMemberTransfer', broilerMemberTransferSchema);
export default BroilerMemberTransfer;
