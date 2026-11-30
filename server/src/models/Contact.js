import mongoose from 'mongoose';

const contactAddressSchema = new mongoose.Schema(
  {
    street: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    stateCode: { type: String, trim: true, default: '' },
    pincode: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const contactSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    contactCode: {
      type: String,
      required: [true, 'Contact code is required'],
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: [true, 'Contact name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    designation: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Designation cannot exceed 100 characters'],
    },
    department: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Department cannot exceed 100 characters'],
    },
    linkedParty: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
      index: true,
    },
    linkedPartyName: {
      type: String,
      trim: true,
      default: '',
    },
    linkedPartyType: {
      type: String,
      enum: ['Customer', 'Vendor', 'Contractor', 'Transporter', 'Agent', 'Internal', 'Other'],
      default: 'Other',
      index: true,
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator: function (v) {
          return !v || /^[0-9]{10,12}$/.test(v);
        },
        message: 'Mobile number must be 10 to 12 digits',
      },
    },
    alternateMobile: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      validate: {
        validator: function (v) {
          return !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        },
        message: 'Invalid email address',
      },
    },
    address: {
      type: contactAddressSchema,
      default: () => ({}),
    },
    isPrimary: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Notes cannot exceed 1000 characters'],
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
    timestamps: true,
  }
);

// Compound index for unique contact code per company
contactSchema.index({ company: 1, contactCode: 1 }, { unique: true });
contactSchema.index({ company: 1, linkedParty: 1, isPrimary: 1 });
contactSchema.index({ company: 1, name: 1, mobile: 1 });

const Contact = mongoose.models.Contact || mongoose.model('Contact', contactSchema);

export default Contact;
