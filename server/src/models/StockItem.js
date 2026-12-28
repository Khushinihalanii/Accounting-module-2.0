import mongoose from 'mongoose';

const stockItemSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Stock Item name is required'],
      trim: true,
      maxlength: [150, 'Stock Item name cannot exceed 150 characters'],
    },
    code: {
      type: String,
      required: [true, 'Stock Item code (SKU) is required'],
      trim: true,
      uppercase: true,
      maxlength: [50, 'Item code cannot exceed 50 characters'],
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ItemCategory',
      default: null,
      index: true,
    },
    partNo: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'Part No. cannot exceed 60 characters'],
    },
    specification: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Item Specification cannot exceed 500 characters'],
    },
    // Allowed values: config/stockItemOptions.js
    itemType: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'Item Type cannot exceed 60 characters'],
    },
    itemClass: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'Class cannot exceed 60 characters'],
    },
    itemGroup: {
      type: String,
      trim: true,
      default: '',
      maxlength: [60, 'Item Group cannot exceed 60 characters'],
    },
    parentItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockItem',
      default: null,
    },
    // UOM Stock: every stock quantity of the item is kept in this unit
    uom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'UnitOfMeasurement',
      default: null,
    },
    uomLargest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'UnitOfMeasurement',
      default: null,
    },
    uomSmallest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'UnitOfMeasurement',
      default: null,
    },
    uomPurchase: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'UnitOfMeasurement',
      default: null,
    },
    // Smallest units in one largest unit
    uomRelation: {
      type: Number,
      default: null,
    },
    // Items saved before these fields existed count as inventory, purchase and sales items
    isInventoryItem: { type: Boolean, default: true },
    isPurchaseItem: { type: Boolean, default: true },
    isSalesItem: { type: Boolean, default: true },
    expiryRequired: { type: Boolean, default: false },
    lotRequired: { type: Boolean, default: false },
    nature: { type: Boolean, default: false },
    visualInspection: { type: Boolean, default: false },
    qualityInspection: { type: Boolean, default: false },
    weighment: { type: Boolean, default: false },
    cashPurchase: { type: Boolean, default: false },
    hsnCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: [20, 'HSN code cannot exceed 20 characters'],
    },
    gstRate: {
      type: Number,
      default: 18,
      min: [0, 'GST rate cannot be negative'],
      max: [100, 'GST rate cannot exceed 100%'],
    },
    defaultWarehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
    },
    purchaseAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    salesAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    standardPurchaseRate: {
      type: Number,
      default: 0,
      min: [0, 'Purchase rate cannot be negative'],
    },
    standardSellingRate: {
      type: Number,
      default: 0,
      min: [0, 'Selling rate cannot be negative'],
    },
    costingMethod: {
      type: String,
      enum: ['FIFO', 'Weighted Average', 'Standard Cost'],
      default: 'FIFO',
    },
    openingStock: {
      type: Number,
      default: 0,
      min: [0, 'Opening stock cannot be negative'],
    },
    openingRate: {
      type: Number,
      default: 0,
      min: [0, 'Opening rate cannot be negative'],
    },
    openingValue: {
      type: Number,
      default: 0,
    },
    currentStock: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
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

stockItemSchema.pre('save', function (next) {
  if (this.isModified('openingStock') || this.isModified('openingRate')) {
    this.openingValue = Math.round((Number(this.openingStock || 0) * Number(this.openingRate || 0)) * 100) / 100;
  }
  next();
});

stockItemSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

stockItemSchema.index({ company: 1, name: 1 });
stockItemSchema.index({ company: 1, status: 1 });

const StockItem = mongoose.model('StockItem', stockItemSchema);
export default StockItem;
