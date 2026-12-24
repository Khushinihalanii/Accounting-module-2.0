import mongoose from 'mongoose';

const { Schema } = mongoose;

export const DOC_DISPATCH_TYPES = ['village_cooperative_indent', 'direct_commercial_sale'];
export const DOC_DISPATCH_RECORD_STATUSES = ['dispatched', 'in_transit', 'delivered'];

const hatcheryDocDispatchSchema = new Schema(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    branch: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch reference is required'],
      index: true,
    },
    dispatchNumber: {
      type: String,
      required: [true, 'Dispatch number is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Dispatch number cannot exceed 40 characters'],
    },
    batch: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryIncubationBatch',
      required: [true, 'Incubation batch reference is required'],
      index: true,
    },
    vaccinationPacking: {
      type: Schema.Types.ObjectId,
      ref: 'HatcheryVaccinationPacking',
      required: [true, 'Vaccination & packing reference is required'],
      index: true,
    },
    dispatchDate: {
      type: Date,
      required: [true, 'Dispatch date is required'],
      index: true,
    },
    dispatchDateKey: {
      type: String,
      required: [true, 'Dispatch date key is required'],
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Dispatch date key must be YYYY-MM-DD'],
    },
    dispatchTime: {
      type: String,
      required: [true, 'Dispatch time is required'],
      trim: true,
      match: [/^\d{2}:\d{2}$/, 'Dispatch time must be in HH:mm format'],
    },
    dispatchType: {
      type: String,
      enum: {
        values: DOC_DISPATCH_TYPES,
        message: 'Dispatch type must be village_cooperative_indent or direct_commercial_sale.',
      },
      required: [true, 'Dispatch type is required'],
      index: true,
    },
    // Reused ERP Master Links (Customer / Vendor Buyer / FPO / Village)
    customer: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      default: null,
      index: true,
    },
    vendor: {
      type: Schema.Types.ObjectId,
      ref: 'Vendor',
      default: null,
      index: true,
    },
    fpo: {
      type: Schema.Types.ObjectId,
      ref: 'Fpo',
      default: null,
      index: true,
    },
    village: {
      type: Schema.Types.ObjectId,
      ref: 'VillageMaster',
      default: null,
      index: true,
    },
    receiverName: {
      type: String,
      required: [true, 'Customer / cooperative / receiver name is required'],
      trim: true,
      maxlength: [200, 'Receiver name cannot exceed 200 characters'],
    },
    receiverContact: {
      type: String,
      trim: true,
      maxlength: [60, 'Receiver contact cannot exceed 60 characters'],
      default: '',
    },
    destinationLocation: {
      type: String,
      trim: true,
      maxlength: [250, 'Destination location cannot exceed 250 characters'],
      default: '',
    },
    // Quantities & Reconciliation
    availablePackedBeforeDispatch: {
      type: Number,
      required: true,
      min: [1, 'Available packed quantity before dispatch must be positive'],
    },
    dispatchQuantity: {
      type: Number,
      required: [true, 'Dispatch quantity is required'],
      min: [1, 'Dispatch quantity must be at least 1'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1,
        message: 'Dispatch quantity must be a positive whole integer.',
      },
    },
    remainingPackedAfterDispatch: {
      type: Number,
      required: true,
      min: [0, 'Remaining packed quantity cannot be negative'],
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0,
        message: 'Remaining packed quantity must be a non-negative integer.',
      },
    },
    boxesDispatched: {
      type: Number,
      default: null,
      min: [0, 'Boxes dispatched cannot be negative'],
    },
    // Logistics & Transport (reuses ERP Transporter master when selected)
    transporter: {
      type: Schema.Types.ObjectId,
      ref: 'Transporter',
      default: null,
      index: true,
    },
    transporterNameSnapshot: {
      type: String,
      trim: true,
      maxlength: [150, 'Transporter name cannot exceed 150 characters'],
      default: '',
    },
    vehicleNumber: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [40, 'Vehicle number cannot exceed 40 characters'],
      default: '',
    },
    driverName: {
      type: String,
      trim: true,
      maxlength: [100, 'Driver name cannot exceed 100 characters'],
      default: '',
    },
    driverContact: {
      type: String,
      trim: true,
      maxlength: [40, 'Driver contact cannot exceed 40 characters'],
      default: '',
    },
    deliveryChallanNumber: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [80, 'Delivery challan number cannot exceed 80 characters'],
      default: '',
    },
    // Optional Employee attribution
    dispatchedByEmployee: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
      index: true,
    },
    dispatchStatus: {
      type: String,
      enum: {
        values: DOC_DISPATCH_RECORD_STATUSES,
        message: 'Dispatch status must be dispatched, in_transit, or delivered.',
      },
      default: 'dispatched',
      index: true,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
      default: '',
    },
    clientRequestId: {
      type: String,
      trim: true,
      maxlength: [80, 'Client request ID cannot exceed 80 characters'],
      default: undefined,
    },
    // Downstream ERP integration hooks (explicitly pending until Inventory/GST/E-Way/Accounting are wired)
    inventorySyncStatus: {
      type: String,
      enum: ['not_applicable', 'pending_integration'],
      default: 'pending_integration',
    },
    gstInvoiceStatus: {
      type: String,
      enum: ['not_applicable', 'pending_integration'],
      default: 'pending_integration',
    },
    ewayBillStatus: {
      type: String,
      enum: ['not_applicable', 'pending_integration'],
      default: 'pending_integration',
    },
    accountingSyncStatus: {
      type: String,
      enum: ['not_applicable', 'pending_integration'],
      default: 'pending_integration',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'hatchery_doc_dispatches',
  }
);

hatcheryDocDispatchSchema.index({ company: 1, dispatchNumber: 1 }, { unique: true });
hatcheryDocDispatchSchema.index({ company: 1, batch: 1, dispatchDateKey: -1 });
hatcheryDocDispatchSchema.index({ company: 1, branch: 1, dispatchDateKey: -1 });
hatcheryDocDispatchSchema.index(
  { company: 1, batch: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string', $gt: '' } },
  }
);

const HatcheryDocDispatch = mongoose.model('HatcheryDocDispatch', hatcheryDocDispatchSchema);

export default HatcheryDocDispatch;
