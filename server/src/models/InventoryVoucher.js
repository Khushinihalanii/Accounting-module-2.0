import mongoose from 'mongoose';

const inventoryVoucherItemSchema = new mongoose.Schema(
  {
    stockItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockItem',
      required: [true, 'Stock item is required'],
    },
    itemCode: { type: String, trim: true, default: '' },
    itemName: { type: String, trim: true, default: '' },
    itemCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ItemCategory',
      default: null,
    },
    warehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: [true, 'Warehouse / Godown is required'],
    },
    sourceWarehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
    },
    destinationWarehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
    },
    systemQuantity: { type: Number, default: 0 },
    countedQuantity: { type: Number, default: 0 },
    varianceQuantity: { type: Number, default: 0 },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
    },
    uom: { type: String, trim: true, default: 'PCS' },
    rate: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    discountType: {
      type: String,
      enum: ['percent', 'amount'],
      default: 'percent',
    },
    taxableAmount: { type: Number, default: 0 },
    gstRate: { type: Number, default: 0, min: 0 },
    gstAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0 },
    narration: { type: String, trim: true, default: '', maxlength: [1000, 'Item narration cannot exceed 1000 characters'] },
  },
  { _id: true }
);

const inventoryVoucherSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company is required'],
      index: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    voucherNumber: {
      type: String,
      required: [true, 'Voucher number is required'],
      trim: true,
      index: true,
    },
    numericalNumber: {
      type: Number,
      default: 0,
      index: true,
    },
    voucherType: {
      type: String,
      enum: [
        'Stock Receipt',
        'Stock Issue',
        'Stock Transfer',
        'Stock Adjustment',
        'Physical Stock Verification',
        'Stock Reconciliation',
      ],
      required: [true, 'Voucher type is required'],
      index: true,
    },
    date: {
      type: Date,
      required: [true, 'Voucher date is required'],
      default: Date.now,
      index: true,
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: '',
    },
    referenceDate: {
      type: Date,
      default: null,
    },
    party: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    sourceWarehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
    },
    destinationWarehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
    },
    items: {
      type: [inventoryVoucherItemSchema],
      validate: {
        validator: function (v) {
          if (this.status === 'posted') {
            return Array.isArray(v) && v.length > 0;
          }
          return true;
        },
        message: 'A posted inventory voucher must contain at least one stock item row.',
      },
    },
    subtotal: {
      type: Number,
      default: 0,
    },
    taxTotal: {
      type: Number,
      default: 0,
    },
    grandTotal: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['draft', 'posted', 'cancelled'],
      default: 'posted',
      index: true,
    },
    linkingStatus: {
      type: String,
      enum: ['unlinked', 'linked', 'partially_linked', 'reversed', 'exempt'],
      default: 'unlinked',
      index: true,
    },
    linkedAccountingVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
      index: true,
    },
    linkType: {
      type: String,
      enum: ['NONE', 'AUTO', 'MANUAL'],
      default: 'NONE',
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Narration cannot exceed 1000 characters'],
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
    postedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

inventoryVoucherSchema.index({ company: 1, voucherType: 1, voucherNumber: 1 }, { unique: true });
inventoryVoucherSchema.index({ company: 1, date: -1 });
inventoryVoucherSchema.index({ company: 1, linkingStatus: 1 });

const InventoryVoucher = mongoose.model('InventoryVoucher', inventoryVoucherSchema);
export default InventoryVoucher;
