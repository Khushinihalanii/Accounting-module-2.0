import mongoose from 'mongoose';

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      maxlength: [150, 'Company name cannot exceed 150 characters'],
    },
    normalizedName: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    mailingName: {
      type: String,
      trim: true,
      maxlength: [150, 'Mailing name cannot exceed 150 characters'],
      default: function () {
        return this.name;
      },
    },
    address: {
      type: String,
      trim: true,
      maxlength: [500, 'Address cannot exceed 500 characters'],
      default: '',
    },
    country: {
      type: String,
      trim: true,
      default: 'India',
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    pinCode: {
      type: String,
      trim: true,
      default: '',
    },
    postOffice: {
      type: String,
      trim: true,
      default: '',
    },
    mobileCountryCode: {
      type: String,
      trim: true,
      default: '+91',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
    },
    fax: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    website: {
      type: String,
      trim: true,
      default: '',
    },
    whatsapp: {
      type: String,
      trim: true,
      default: '',
    },
    financialYearFrom: {
      type: Date,
      required: [true, 'Financial year start date is required'],
    },
    booksBeginningFrom: {
      type: Date,
      required: [true, 'Books beginning date is required'],
      validate: {
        validator: function (value) {
          if (!this.financialYearFrom || !value) return true;
          // Books beginning date must not precede financial year from
          return new Date(value) >= new Date(this.financialYearFrom);
        },
        message: 'Books beginning date cannot precede financial year start date.',
      },
    },
    currencyCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'INR',
    },
    currencySymbol: {
      type: String,
      trim: true,
      default: '₹',
    },
    currencyFormalName: {
      type: String,
      trim: true,
      default: 'Indian Rupee',
    },
    decimalPlaces: {
      type: Number,
      min: 0,
      max: 4,
      default: 2,
    },
    wordRepresentingAmountAfterDecimal: {
      type: String,
      trim: true,
      default: 'Paise',
    },
    decimalPlacesForAmountInWords: {
      type: Number,
      min: 0,
      max: 4,
      default: 2,
    },
    suffixSymbolToAmount: {
      type: Boolean,
      default: false,
    },
    addSpaceBetweenAmountAndSymbol: {
      type: Boolean,
      default: true,
    },
    showAmountInMillions: {
      type: Boolean,
      default: false,
    },
    legalName: {
      type: String,
      trim: true,
      default: '',
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    gstRegistrationType: {
      type: String,
      enum: ['Regular', 'Composition', 'Unregistered', 'SEZ', 'Other', ''],
      default: 'Unregistered',
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    // Extended FPO / Organization Profile Master fields (for Branch auto-fill & inheritance)
    fpoCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    registeredUnder: {
      type: String,
      trim: true,
      default: '',
    },
    dateOfIncorporation: {
      type: Date,
      default: null,
    },
    cinNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    tanNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    pfRegistrationCode: {
      type: String,
      trim: true,
      default: '',
    },
    esicRegistrationCode: {
      type: String,
      trim: true,
      default: '',
    },
    ptOrganizationNo: {
      type: String,
      trim: true,
      default: '',
    },
    ptEmployerNo: {
      type: String,
      trim: true,
      default: '',
    },
    logo: {
      type: String,
      default: '',
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
    adminSetupStatus: {
      type: String,
      enum: ['provisioned', 'pending_email'],
      default: 'pending_email',
    },
    adminSetupEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    // Multi-tenant module & permission ceiling configuration (configured exclusively by Super Admin).
    // null preserves backward compatibility (all standard non-restricted modules enabled).
    enabledModules: {
      type: [String],
      default: null,
    },
    permissionCeilings: {
      type: [String],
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
    // Soft delete: the document stays, but every query skips it unless it asks with { withDeleted: true }
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    // Name, email, GSTIN, PAN, group and status at deletion, so the company can be brought back
    deletedIdentity: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Normalize identifiers prior to validation & save so unique partial indexes stay consistent
companySchema.pre('validate', function (next) {
  if (typeof this.name === 'string') {
    const collapsed = this.name.trim().replace(/\s+/g, ' ');
    this.name = collapsed;
    this.normalizedName = collapsed.toLowerCase();
  }
  if (typeof this.email === 'string') {
    this.email = this.email.trim().toLowerCase();
  }
  if (typeof this.gstin === 'string') {
    this.gstin = this.gstin.replace(/\s+/g, '').toUpperCase();
  }
  if (typeof this.pan === 'string') {
    this.pan = this.pan.replace(/\s+/g, '').toUpperCase();
  }
  next();
});

companySchema.pre(
  ['find', 'findOne', 'findOneAndUpdate', 'countDocuments', 'distinct', 'updateOne', 'updateMany'],
  { query: true, document: false },
  function () {
    if (this.getOptions().withDeleted || this.getFilter().deletedAt !== undefined) return;
    this.where({ deletedAt: null });
  }
);

// Indexes (partial unique indexes safely ignore empty optional strings on legacy documents)
companySchema.index({ name: 1 });
companySchema.index(
  { normalizedName: 1 },
  { unique: true, partialFilterExpression: { normalizedName: { $type: 'string', $gt: '' } } }
);
companySchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string', $gt: '' } } }
);
companySchema.index(
  { gstin: 1 },
  { unique: true, partialFilterExpression: { gstin: { $type: 'string', $gt: '' } } }
);
companySchema.index(
  { pan: 1 },
  { unique: true, partialFilterExpression: { pan: { $type: 'string', $gt: '' } } }
);
companySchema.index({ status: 1 });
companySchema.index({ group: 1 });
companySchema.index({ createdBy: 1 });

const Company = mongoose.model('Company', companySchema);
export default Company;
