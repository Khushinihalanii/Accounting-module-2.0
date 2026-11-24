import mongoose from 'mongoose';

const stockMovementSchema = new mongoose.Schema(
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
    voucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null,
      index: true,
    },
    inventoryVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryVoucher',
      default: null,
      index: true,
    },
    voucherType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VoucherType',
      default: null,
    },
    voucherNumber: {
      type: String,
      trim: true,
      default: '',
    },
    date: {
      type: Date,
      required: [true, 'Movement date is required'],
      index: true,
    },
    stockItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockItem',
      required: [true, 'Stock Item reference is required'],
      index: true,
    },
    warehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: [true, 'Warehouse reference is required'],
      index: true,
    },
    movementType: {
      type: String,
      enum: {
        values: ['in', 'out'],
        message: 'Movement type must be "in" (inward) or "out" (outward)',
      },
      required: [true, 'Movement type is required'],
      index: true,
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [0.0001, 'Quantity must be greater than zero'],
    },
    rate: {
      type: Number,
      default: 0,
      min: [0, 'Rate cannot be negative'],
    },
    amount: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['draft', 'posted', 'cancelled'],
      default: 'posted',
      index: true,
    },
    narration: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

stockMovementSchema.index({ company: 1, stockItem: 1, date: -1 });
stockMovementSchema.index({ company: 1, warehouse: 1, date: -1 });
stockMovementSchema.index({ company: 1, voucher: 1 });
stockMovementSchema.index({ company: 1, inventoryVoucher: 1 });

const StockMovement = mongoose.model('StockMovement', stockMovementSchema);
export default StockMovement;
