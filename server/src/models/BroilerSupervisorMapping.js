import mongoose from 'mongoose';

const broilerSupervisorMappingSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    fpoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fpo', required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    villageIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'VillageMaster' }],
    memberIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'BroilerMember' }],
    routeName: { type: String, trim: true, default: '', maxlength: 150 },
    effectiveFrom: { type: Date, required: true, default: Date.now },
    effectiveTo: { type: Date, default: null },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'broiler_supervisor_mappings', timestamps: true }
);

broilerSupervisorMappingSchema.index({ companyId: 1, employeeId: 1, fpoId: 1, status: 1 });

export const BroilerSupervisorMapping = mongoose.model('BroilerSupervisorMapping', broilerSupervisorMappingSchema);
export default BroilerSupervisorMapping;
