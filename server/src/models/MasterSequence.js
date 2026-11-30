import mongoose from 'mongoose';

const masterSequenceSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    entityType: {
      type: String,
      required: [true, 'Entity type is required'],
      enum: [
        'Vendor',
        'Customer',
        'Employee',
        'Contractor',
        'Transporter',
        'Agent',
        'EmployeeFinancialProfile',
        'PaymentTerm',
        'Location',
        'Department',
        'GstConfiguration',
      ],
      index: true,
    },
    prefix: {
      type: String,
      default: 'VND',
      trim: true,
      uppercase: true,
      maxlength: [10, 'Prefix cannot exceed 10 characters'],
    },
    currentSequence: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Sequence number cannot be negative'],
    },
  },
  {
    timestamps: true,
  }
);

// Compound Unique Index: One sequence counter per entity type per company
masterSequenceSchema.index(
  { companyId: 1, entityType: 1 },
  { unique: true }
);

const MasterSequence = mongoose.model('MasterSequence', masterSequenceSchema);
export default MasterSequence;
