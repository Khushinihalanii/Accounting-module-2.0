import mongoose from 'mongoose';
import { ROOF_TYPES, FLOOR_TYPES, EB_PHASES, WATER_SOURCES } from './BroilerMemberShed.js';

export const MAINTENANCE_TYPES = ['Square Feet Increase'];

const shedEntrySchema = new mongoose.Schema(
  {
    shedId: { type: mongoose.Schema.Types.ObjectId, ref: 'BroilerMemberShed', default: null },
    shedCode: { type: String, trim: true, default: '' },
    shedName: { type: String, trim: true, required: true, maxlength: 150 },
    roofType: { type: String, enum: [...ROOF_TYPES, ''], default: '' },
    floorType: { type: String, enum: [...FLOOR_TYPES, ''], default: '' },
    ebPhase: { type: String, enum: [...EB_PHASES, ''], default: '' },
    waterSource: { type: String, enum: [...WATER_SOURCES, ''], default: '' },
    phValue: { type: Number, min: [0, 'pH must be between 0 and 14'], max: [14, 'pH must be between 0 and 14'], default: null },
    waterTanks: { type: Number, min: [0, 'Water tanks cannot be negative'], default: 0 },
    shedType: { type: String, enum: ['Deep Litter', 'Semi-Closed', 'EC', 'Other'], default: 'Deep Litter' },
    lengthFt: { type: Number, required: true, min: [0.01, 'Length must be positive'] },
    breadthFt: { type: Number, required: true, min: [0.01, 'Breadth must be positive'] },
    shedAreaSqFt: { type: Number, required: true, min: [0.01, 'Shed area must be positive'] },
  },
  { _id: false }
);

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

const broilerShedMaintenanceSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'BroilerMember', required: true, index: true },
    memberCodeSnapshot: { type: String, trim: true, default: '' },
    memberNameSnapshot: { type: String, trim: true, default: '' },

    documentNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    documentDate: { type: Date, required: true, default: Date.now, index: true },
    approvedByEmployeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    maintenanceType: { type: String, enum: MAINTENANCE_TYPES, required: true, default: 'Square Feet Increase' },
    farmStatusSnapshot: { type: String, trim: true, default: 'Active' },

    // Server-derived capacity totals (never trust frontend-submitted totals)
    existingFarmCapacity: { type: Number, default: 0, min: 0 },
    capacityChange: { type: Number, default: 0, min: 0 },
    revisedFarmCapacity: { type: Number, default: 0, min: 0 },
    totalShedCapacity: { type: Number, default: 0, min: 0 },

    shedEntries: { type: [shedEntrySchema], default: [] },

    status: {
      type: String,
      enum: ['Draft', 'Submitted', 'Pending Approval', 'Approved', 'Rejected', 'Disabled'],
      default: 'Draft',
      index: true,
    },
    remarks: { type: String, trim: true, default: '', maxlength: 500 },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    submittedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: '', maxlength: 500 },
    history: { type: [historyEntrySchema], default: [] },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'broiler_shed_maintenances', timestamps: true }
);

broilerShedMaintenanceSchema.index({ companyId: 1, documentNumber: 1 }, { unique: true });
broilerShedMaintenanceSchema.index({ companyId: 1, memberId: 1, status: 1 });

export const BroilerShedMaintenance = mongoose.model('BroilerShedMaintenance', broilerShedMaintenanceSchema);
export default BroilerShedMaintenance;
