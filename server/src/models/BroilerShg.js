import mongoose from 'mongoose';

const broilerShgSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    fpoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fpo', required: true, index: true },
    villageId: { type: mongoose.Schema.Types.ObjectId, ref: 'VillageMaster', required: true, index: true },
    shgCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    shgName: { type: String, required: true, trim: true, maxlength: 150 },
    leaderName: { type: String, trim: true, default: '', maxlength: 150 },
    formationDate: { type: Date, default: null },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'broiler_shgs', timestamps: true }
);

broilerShgSchema.index({ companyId: 1, shgCode: 1 }, { unique: true });
broilerShgSchema.index({ companyId: 1, fpoId: 1, villageId: 1, shgName: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const BroilerShg = mongoose.model('BroilerShg', broilerShgSchema);
export default BroilerShg;
