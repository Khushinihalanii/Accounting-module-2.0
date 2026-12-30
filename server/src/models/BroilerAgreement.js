import mongoose from 'mongoose';

const broilerAgreementSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'BroilerMember', required: true, index: true },
    agreementNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    startDate: { type: Date, required: true },
    expiryDate: { type: Date, required: true },
    documentUrl: { type: String, trim: true, default: '', maxlength: 500 },
    renewalStatus: { type: String, enum: ['Active', 'Due', 'Renewed', 'Expired'], default: 'Active', index: true },
    approvalStatus: { type: String, enum: ['Draft', 'Pending', 'Approved', 'Rejected'], default: 'Draft', index: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    remarks: { type: String, trim: true, default: '', maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'broiler_agreements', timestamps: true }
);

broilerAgreementSchema.index({ companyId: 1, agreementNumber: 1 }, { unique: true });
broilerAgreementSchema.index({ companyId: 1, memberId: 1, approvalStatus: 1 });

export const BroilerAgreement = mongoose.model('BroilerAgreement', broilerAgreementSchema);
export default BroilerAgreement;
