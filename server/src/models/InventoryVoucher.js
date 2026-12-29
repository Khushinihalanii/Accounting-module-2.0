import mongoose from 'mongoose';

/** Goods received from a supplier. Has its own approval workflow in goodsReceiptService.js. */
export const GOODS_RECEIPT_TYPE = 'Goods Receipt Note';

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
      // A Goods Receipt Note gets its godown before it is submitted; until then its rows may have none
      required: [
        function () {
          const voucher = this.ownerDocument?.();
          return voucher?.voucherType !== GOODS_RECEIPT_TYPE || voucher.status === 'posted';
        },
        'Warehouse / Godown is required',
      ],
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
    // Goods Receipt Note rows only; `quantity` above holds the accepted quantity
    hsnCode: { type: String, trim: true },
    orderedQuantity: { type: Number, min: 0 },
    receivedQuantity: { type: Number, min: 0 },
    rejectedQuantity: { type: Number, min: 0 },
    rejectionReason: { type: String, trim: true, maxlength: [300, 'Rejection reason cannot exceed 300 characters'] },
    lotNumber: { type: String, trim: true, default: '' },
    manufactureDate: { type: Date, default: null },
    expiryDate: { type: Date, default: null },
    isByProduct: { type: Boolean, default: false },
    lotAllocations: {
      type: [
        {
          _id: false,
          lotId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockBatchLot', required: true },
          lotNumber: { type: String, trim: true, default: '' },
          quantity: { type: Number, required: true, min: 0 },
          unitCost: { type: Number, required: true, min: 0 },
        },
      ],
      default: undefined,
    },
  },
  { _id: true }
);

const userRef = { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null };

/** Supplier, transport and approval details of a Goods Receipt Note. Names are kept as they were at the time. */
const goodsReceiptSchema = new mongoose.Schema(
  {
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
    supplierCode: { type: String, trim: true, default: '' },
    supplierName: { type: String, trim: true, default: '' },
    supplierGstin: { type: String, trim: true, default: '' },
    supplierAddress: { type: String, trim: true, default: '' },
    supplierInvoiceNumber: { type: String, trim: true, default: '' },
    supplierInvoiceDate: { type: Date, default: null },
    challanNumber: { type: String, trim: true, default: '' },
    challanDate: { type: Date, default: null },
    transporter: { type: mongoose.Schema.Types.ObjectId, ref: 'Transporter', default: null },
    transporterName: { type: String, trim: true, default: '' },
    vehicleNumber: { type: String, trim: true, uppercase: true, default: '' },
    lrNumber: { type: String, trim: true, default: '' },
    submittedBy: userRef,
    submittedAt: { type: Date, default: null },
    approvedBy: userRef,
    approvedAt: { type: Date, default: null },
    rejectedBy: userRef,
    rejectedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: '' },
    cancelledBy: userRef,
    history: [
      {
        _id: false,
        action: {
          type: String,
          enum: ['created', 'edited', 'submitted', 'approved', 'rejected', 'cancelled'],
          required: true,
        },
        by: userRef,
        at: { type: Date, default: Date.now },
        reason: { type: String, trim: true, default: '' },
      },
    ],
  },
  { _id: false }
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
        GOODS_RECEIPT_TYPE,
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
    sourceRefId: {
      type: String,
      trim: true,
      default: null,
    },
    sourceModule: {
      type: String,
      trim: true,
      default: '',
    },
    sourceDocId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    operationalBatch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OperationalBatch',
      default: null,
    },
    costCentre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    bomId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    additionalWipCost: {
      type: Number,
      default: 0,
      min: 0,
    },
    processLossQty: {
      type: Number,
      default: 0,
      min: 0,
    },
    yieldPercentage: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalInputCost: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalProductionCost: {
      type: Number,
      default: 0,
      min: 0,
    },
    inputAllocations: {
      type: [
        {
          _id: false,
          stockItem: { type: mongoose.Schema.Types.ObjectId, ref: 'StockItem', required: true },
          lotId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockBatchLot', required: true },
          lotNumber: { type: String, trim: true, default: '' },
          quantity: { type: Number, required: true, min: 0 },
          unitCost: { type: Number, required: true, min: 0 },
        },
      ],
      default: undefined,
    },
    outputLots: {
      type: [
        {
          _id: false,
          stockItem: { type: mongoose.Schema.Types.ObjectId, ref: 'StockItem', required: true },
          lotId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockBatchLot', required: true },
          lotNumber: { type: String, trim: true, default: '' },
          quantity: { type: Number, required: true, min: 0 },
          unitCost: { type: Number, required: true, min: 0 },
          isByProduct: { type: Boolean, default: false },
          manufactureDate: { type: Date, default: null },
          expiryDate: { type: Date, default: null },
        },
      ],
      default: undefined,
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
      // pending_approval and rejected are used by Goods Receipt Notes only
      enum: ['draft', 'pending_approval', 'rejected', 'posted', 'cancelled'],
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
    goodsReceipt: {
      type: goodsReceiptSchema,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

inventoryVoucherSchema.index({ company: 1, voucherType: 1, voucherNumber: 1 }, { unique: true });
inventoryVoucherSchema.index({ company: 1, date: -1 });
inventoryVoucherSchema.index({ company: 1, linkingStatus: 1 });
inventoryVoucherSchema.index(
  { company: 1, sourceRefId: 1 },
  {
    unique: true,
    partialFilterExpression: { sourceRefId: { $type: 'string', $gt: '' } },
  }
);

const InventoryVoucher = mongoose.model('InventoryVoucher', inventoryVoucherSchema);
export default InventoryVoucher;
