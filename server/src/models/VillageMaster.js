import mongoose from 'mongoose';

const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const GENERIC_PIN_REGEX = /^[A-Za-z0-9\-\s]{3,12}$/;

export function normalizeVillageText(value = '') {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const villageMasterSchema = new mongoose.Schema(
  {
    villageCode: {
      type: String,
      required: [true, 'Village Code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Village Code cannot exceed 30 characters'],
    },
    countryName: {
      type: String,
      required: [true, 'Country Name is required'],
      trim: true,
      default: 'India',
      maxlength: [80, 'Country Name cannot exceed 80 characters'],
    },
    normalizedCountry: {
      type: String,
      trim: true,
      lowercase: true,
    },
    stateName: {
      type: String,
      required: [true, 'State Name is required'],
      trim: true,
      maxlength: [100, 'State Name cannot exceed 100 characters'],
    },
    normalizedState: {
      type: String,
      trim: true,
      lowercase: true,
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      trim: true,
      maxlength: [100, 'District cannot exceed 100 characters'],
    },
    normalizedDistrict: {
      type: String,
      trim: true,
      lowercase: true,
    },
    tehsilName: {
      type: String,
      required: [true, 'Tehsil Name is required'],
      trim: true,
      maxlength: [100, 'Tehsil Name cannot exceed 100 characters'],
    },
    normalizedTehsil: {
      type: String,
      trim: true,
      lowercase: true,
    },
    blockName: {
      type: String,
      required: [true, 'Block Name is required'],
      trim: true,
      maxlength: [100, 'Block Name cannot exceed 100 characters'],
    },
    normalizedBlock: {
      type: String,
      trim: true,
      lowercase: true,
    },
    villageName: {
      type: String,
      required: [true, 'Village Name is required'],
      trim: true,
      maxlength: [150, 'Village Name cannot exceed 150 characters'],
    },
    normalizedVillageName: {
      type: String,
      trim: true,
      lowercase: true,
    },
    pinCode: {
      type: String,
      required: [true, 'Pin Code is required'],
      trim: true,
      validate: {
        validator(val) {
          const clean = String(val || '').trim();
          const isIndia = normalizeVillageText(this.countryName || 'India') === 'india';
          return isIndia ? INDIAN_PIN_REGEX.test(clean) : GENERIC_PIN_REGEX.test(clean);
        },
        message: 'Pin Code must be a valid 6-digit Indian PIN code (e.g., 466554).',
      },
    },
    fpoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Fpo',
      required: [true, 'FPO Code is required'],
    },
    fpoCode: {
      type: String,
      required: [true, 'FPO Code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'FPO Code cannot exceed 30 characters'],
    },
    fpoName: {
      type: String,
      required: [true, 'FPO Name is required'],
      trim: true,
      maxlength: [200, 'FPO Name cannot exceed 200 characters'],
    },
    // Entered by the user in the Village Master form
    spAssigned: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'SP Assigned cannot exceed 150 characters'],
    },
    noOfMember: {
      type: Number,
      default: 0,
      min: [0, 'No. Of Member cannot be negative'],
    },
    totalProductionSpaceSqFt: {
      type: Number,
      default: 0,
      min: [0, 'Total Production Space (Sq. Ft.) cannot be negative'],
    },
    totalPlacementCapacityBirds: {
      type: Number,
      default: 0,
      min: [0, 'Total Placement Capacity (Birds) cannot be negative'],
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      required: true,
      default: 'active',
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    collection: 'village_masters',
    timestamps: true,
  }
);

villageMasterSchema.index({ villageCode: 1 }, { name: 'uniq_vm_code', unique: true });
villageMasterSchema.index(
  {
    fpoId: 1,
    normalizedCountry: 1,
    normalizedState: 1,
    normalizedDistrict: 1,
    normalizedTehsil: 1,
    normalizedBlock: 1,
    normalizedVillageName: 1,
  },
  {
    name: 'uniq_vm_fpo_geo_village',
    unique: true,
  }
);
villageMasterSchema.index({ fpoCode: 1, status: 1 });
villageMasterSchema.index({ normalizedState: 1, normalizedDistrict: 1, status: 1 });
villageMasterSchema.index({ pinCode: 1 });

villageMasterSchema.pre('validate', function syncNormalizedVillageFields(next) {
  if (typeof this.villageCode === 'string') {
    this.villageCode = this.villageCode.trim().toUpperCase();
  }
  if (typeof this.fpoCode === 'string') {
    this.fpoCode = this.fpoCode.trim().toUpperCase();
  }
  this.normalizedCountry = normalizeVillageText(this.countryName || 'India');
  this.normalizedState = normalizeVillageText(this.stateName);
  this.normalizedDistrict = normalizeVillageText(this.district);
  this.normalizedTehsil = normalizeVillageText(this.tehsilName);
  this.normalizedBlock = normalizeVillageText(this.blockName);
  this.normalizedVillageName = normalizeVillageText(this.villageName);
  next();
});

const villageMasterCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { collection: 'village_master_counters', versionKey: false }
);

export const VillageMaster =
  mongoose.models.VillageMaster || mongoose.model('VillageMaster', villageMasterSchema);

export const VillageMasterCounter =
  mongoose.models.VillageMasterCounter ||
  mongoose.model('VillageMasterCounter', villageMasterCounterSchema);

export default VillageMaster;
