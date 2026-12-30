import mongoose from 'mongoose';

export const ROOF_TYPES = ['Asbestos', 'GI Sheet', 'Thatched', 'RCC', 'Tile', 'Other'];
export const FLOOR_TYPES = ['Concrete', 'Mud', 'Brick', 'Slatted', 'Other'];
export const EB_PHASES = ['Single Phase', 'Three Phase', 'Solar', 'None'];
export const WATER_SOURCES = ['Borewell', 'Open Well', 'Canal', 'Tap / Municipal', 'River', 'Other'];

const broilerMemberShedSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    fpoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fpo', required: true, index: true },
    villageId: { type: mongoose.Schema.Types.ObjectId, ref: 'VillageMaster', required: true, index: true },
    memberId: { type: mongoose.Schema.Types.ObjectId, ref: 'BroilerMember', required: true, index: true },

    shedCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    shedName: { type: String, required: true, trim: true, maxlength: 150 },
    shedType: { type: String, enum: ['Deep Litter', 'Semi-Closed', 'EC', 'Other'], default: 'Deep Litter' },

    // Featz Soft Shed Info extensions (backward-compatible defaults)
    roofType: { type: String, enum: [...ROOF_TYPES, ''], default: '' },
    floorType: { type: String, enum: [...FLOOR_TYPES, ''], default: '' },
    ebPhase: { type: String, enum: [...EB_PHASES, ''], default: '' },
    waterSource: { type: String, enum: [...WATER_SOURCES, ''], default: '' },
    phValue: { type: Number, min: [0, 'pH value must be between 0 and 14'], max: [14, 'pH value must be between 0 and 14'], default: null },
    waterTanks: { type: Number, min: [0, 'Number of water tanks cannot be negative'], default: 0 },
    lengthFt: { type: Number, min: [0.01, 'Length must be a positive number'], default: null },
    widthFt: { type: Number, min: [0.01, 'Width must be a positive number'], default: null },

    shedAreaSqFt: { type: Number, required: true, min: [1, 'Shed capacity (Sq.Ft.) must be positive'] },
    maxBirdCapacity: { type: Number, required: true, min: [1, 'Maximum bird capacity must be positive'] },
    ownershipType: { type: String, enum: ['Owned', 'Leased', 'Family'], default: 'Owned' },
    costCentreId: { type: mongoose.Schema.Types.ObjectId, ref: 'CostCentre', default: null },

    status: { type: String, enum: ['Active', 'Inactive', 'Vacant', 'Under Maintenance'], default: 'Active', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'broiler_member_sheds', timestamps: true }
);

// Auto-calculate Shed Capacity (Sq.Ft.) = Length × Width whenever both dimensions are supplied
broilerMemberShedSchema.pre('validate', function autoCalcCapacity(next) {
  if (typeof this.lengthFt === 'number' && this.lengthFt > 0 && typeof this.widthFt === 'number' && this.widthFt > 0) {
    this.shedAreaSqFt = Math.round(this.lengthFt * this.widthFt * 100) / 100;
  }
  next();
});

broilerMemberShedSchema.index({ companyId: 1, shedCode: 1 }, { unique: true });
broilerMemberShedSchema.index({ companyId: 1, memberId: 1, status: 1 });

export const BroilerMemberShed = mongoose.model('BroilerMemberShed', broilerMemberShedSchema);
export default BroilerMemberShed;
