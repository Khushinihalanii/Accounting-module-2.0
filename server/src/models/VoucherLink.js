import mongoose from 'mongoose';

const itemMatchSchema = new mongoose.Schema(
  {
    stockItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockItem',
      required: true,
    },
    itemName: String,
    accountingQty: { type: Number, default: 0 },
    inventoryQty: { type: Number, default: 0 },
    accountingAmount: { type: Number, default: 0 },
    inventoryAmount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['exact_match', 'partial_match', 'variance'],
      default: 'exact_match',
    },
  },
  { _id: false }
);

const voucherLinkSchema = new mongoose.Schema(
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
    accountingVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      required: [true, 'Accounting Voucher is required'],
      index: true,
    },
    inventoryVoucher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryVoucher',
      required: [true, 'Inventory Voucher is required'],
      index: true,
    },
    linkType: {
      type: String,
      enum: ['AUTO', 'MANUAL'],
      required: [true, 'Link type (AUTO/MANUAL) is required'],
      index: true,
    },
    status: {
      type: String,
      enum: ['linked', 'partially_linked', 'unlinked', 'reversed'],
      default: 'linked',
      index: true,
    },
    itemMatchSummary: [itemMatchSchema],
    unlinkReason: {
      type: String,
      trim: true,
      default: null,
    },
    linkedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    linkedAt: {
      type: Date,
      default: Date.now,
    },
    unlinkedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    unlinkedAt: {
      type: Date,
      default: null,
    },
    auditHistory: [
      {
        action: { type: String, required: true },
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        timestamp: { type: Date, default: Date.now },
        notes: String,
      },
    ],
  },
  {
    timestamps: true,
  }
);

voucherLinkSchema.index({ company: 1, accountingVoucher: 1, inventoryVoucher: 1 }, { unique: true });
voucherLinkSchema.index({ company: 1, status: 1 });
voucherLinkSchema.index({ company: 1, createdAt: -1 });

const VoucherLink = mongoose.model('VoucherLink', voucherLinkSchema);
export default VoucherLink;
