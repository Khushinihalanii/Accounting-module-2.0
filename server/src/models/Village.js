import mongoose from 'mongoose';

const PIN_CODE_REGEX = /^[1-9][0-9]{5}$/;
const LGD_CODE_REGEX = /^[A-Z0-9-]{2,30}$/i;

function normalizeGeoPart(value = '') {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const villageSchema = new mongoose.Schema(
  {
    village_id: {
      type: String,
      required: [true, 'Village ID is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Village ID cannot exceed 30 characters'],
    },
    village_code: {
      type: String,
      required: [true, 'Village Code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Village Code cannot exceed 30 characters'],
    },
    lgd_village_code: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      validate: {
        validator: (v) => !v || LGD_CODE_REGEX.test(v),
        message: 'LGD Village Code must be 2 to 30 alphanumeric/hyphen characters.',
      },
    },
    village_name: {
      type: String,
      required: [true, 'Village Name is required'],
      trim: true,
      maxlength: [120, 'Village Name cannot exceed 120 characters'],
    },
    normalized_village_name: {
      type: String,
      trim: true,
      lowercase: true,
    },
    state: {
      type: String,
      required: [true, 'State is required'],
      trim: true,
      maxlength: [80, 'State cannot exceed 80 characters'],
    },
    state_normalized: {
      type: String,
      trim: true,
      lowercase: true,
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      trim: true,
      maxlength: [80, 'District cannot exceed 80 characters'],
    },
    district_normalized: {
      type: String,
      trim: true,
      lowercase: true,
    },
    tehsil: {
      type: String,
      required: [true, 'Tehsil is required'],
      trim: true,
      maxlength: [80, 'Tehsil cannot exceed 80 characters'],
    },
    tehsil_normalized: {
      type: String,
      trim: true,
      lowercase: true,
    },
    pincode: {
      type: String,
      required: [true, 'PIN Code is required'],
      trim: true,
      validate: {
        validator: (v) => PIN_CODE_REGEX.test(v || ''),
        message: 'PIN Code must be a valid 6-digit Indian PIN code.',
      },
    },
    fpo_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Fpo',
      required: [true, 'FPO reference (fpo_id) is required'],
    },
    branch_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch reference (branch_id) is required'],
    },
    company_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference (company_id) is required'],
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      required: true,
      default: 'active',
    },
    created_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updated_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    collection: 'villages',
    timestamps: true,
  }
);

// Unique immutable internal Village identifiers
villageSchema.index({ village_id: 1 }, { name: 'uniq_village_id', unique: true });
villageSchema.index({ village_code: 1 }, { name: 'uniq_village_code', unique: true });

// Approved duplicate policy: unique per FPO + State + District + Tehsil + Normalized Village Name
villageSchema.index(
  {
    fpo_id: 1,
    state_normalized: 1,
    district_normalized: 1,
    tehsil_normalized: 1,
    normalized_village_name: 1,
  },
  {
    name: 'uniq_village_geo_fpo',
    unique: true,
  }
);

// Operational & lookup indexes
villageSchema.index({ fpo_id: 1, branch_id: 1, status: 1 });
villageSchema.index({ company_id: 1, status: 1 });
villageSchema.index({ state_normalized: 1, district_normalized: 1, tehsil_normalized: 1 });
villageSchema.index({ pincode: 1 });

villageSchema.pre('validate', function normalizeVillageFields(next) {
  if (typeof this.village_id === 'string') {
    this.village_id = this.village_id.trim().toUpperCase();
  }
  if (typeof this.village_code === 'string') {
    this.village_code = this.village_code.trim().toUpperCase();
  }
  if (typeof this.lgd_village_code === 'string') {
    this.lgd_village_code = this.lgd_village_code.trim().toUpperCase();
  }
  if (typeof this.village_name === 'string') {
    this.village_name = this.village_name.trim().replace(/\s+/g, ' ');
    this.normalized_village_name = normalizeGeoPart(this.village_name);
  }
  if (typeof this.state === 'string') {
    this.state = this.state.trim().replace(/\s+/g, ' ');
    this.state_normalized = normalizeGeoPart(this.state);
  }
  if (typeof this.district === 'string') {
    this.district = this.district.trim().replace(/\s+/g, ' ');
    this.district_normalized = normalizeGeoPart(this.district);
  }
  if (typeof this.tehsil === 'string') {
    this.tehsil = this.tehsil.trim().replace(/\s+/g, ' ');
    this.tehsil_normalized = normalizeGeoPart(this.tehsil);
  }
  if (typeof this.pincode === 'string') {
    this.pincode = this.pincode.trim();
  }
  next();
});

export default mongoose.model('Village', villageSchema);
