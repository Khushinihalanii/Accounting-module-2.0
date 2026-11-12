import mongoose from 'mongoose';

const periodBreakdownSchema = new mongoose.Schema(
  {
    periodIndex: {
      type: Number,
      required: true,
    },
    periodLabel: {
      type: String,
      required: true,
      trim: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: [0, 'Period amount cannot be negative'],
      default: 0,
    },
  },
  { _id: true }
);

const budgetAllocationSchema = new mongoose.Schema(
  {
    allocationType: {
      type: String,
      enum: {
        values: ['group', 'ledger', 'cost_category', 'cost_centre'],
        message: '{VALUE} is not a valid allocation type',
      },
      required: [true, 'Allocation type is required'],
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountingGroup',
      default: null,
    },
    ledger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ledger',
      default: null,
    },
    costCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCategory',
      default: null,
    },
    costCentre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CostCentre',
      default: null,
    },
    amount: {
      type: Number,
      required: [true, 'Budget allocation amount is required'],
      min: [0, 'Allocation amount cannot be negative'],
      default: 0,
    },
    periodBreakdown: {
      type: [periodBreakdownSchema],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [300, 'Notes cannot exceed 300 characters'],
      default: '',
    },
  },
  { _id: true }
);

const budgetSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Budget name is required'],
      trim: true,
      maxlength: [120, 'Budget name cannot exceed 120 characters'],
    },
    code: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [30, 'Budget code cannot exceed 30 characters'],
      default: '',
    },
    financialYear: {
      type: String,
      required: [true, 'Financial year is required'],
      trim: true,
      maxlength: [30, 'Financial year cannot exceed 30 characters'],
      index: true,
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
      index: true,
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
      index: true,
      validate: {
        validator: function (val) {
          if (!this.startDate || !val) return true;
          return new Date(val) >= new Date(this.startDate);
        },
        message: 'End date must be greater than or equal to start date.',
      },
    },
    budgetPeriod: {
      type: String,
      enum: {
        values: ['Monthly', 'Quarterly', 'Half-Yearly', 'Annually', 'Custom'],
        message: '{VALUE} is not a valid budget period',
      },
      default: 'Annually',
      required: [true, 'Budget period is required'],
    },
    budgetType: {
      type: String,
      enum: {
        values: ['Primary', 'Secondary'],
        message: '{VALUE} is not a valid budget type',
      },
      default: 'Primary',
      required: [true, 'Budget type is required'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    allocations: {
      type: [budgetAllocationSchema],
      default: [],
      validate: {
        validator: function (items) {
          if (!Array.isArray(items)) return true;
          // Validate no duplicate allocation entity of the same type within this budget
          const seen = new Set();
          for (const item of items) {
            let targetId = null;
            if (item.allocationType === 'group') targetId = item.group?.toString();
            else if (item.allocationType === 'ledger') targetId = item.ledger?.toString();
            else if (item.allocationType === 'cost_category') targetId = item.costCategory?.toString();
            else if (item.allocationType === 'cost_centre') targetId = item.costCentre?.toString();

            if (!targetId) {
              return false; // target is required for the chosen allocation type
            }
            const key = `${item.allocationType}:${targetId}`;
            if (seen.has(key)) {
              return false; // duplicate found
            }
            seen.add(key);
          }
          return true;
        },
        message: 'Each allocation row must have a valid target entity and cannot duplicate another row.',
      },
    },
    totalBudgetAmount: {
      type: Number,
      default: 0,
      min: [0, 'Total budget amount cannot be negative'],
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

// Pre-save hook: compute totalBudgetAmount
budgetSchema.pre('save', function (next) {
  if (Array.isArray(this.allocations)) {
    this.totalBudgetAmount = this.allocations.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    this.totalBudgetAmount = Math.round(this.totalBudgetAmount * 100) / 100;
  }
  next();
});

// Indexes
budgetSchema.index(
  { company: 1, name: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  }
);

budgetSchema.index(
  { company: 1, code: 1 },
  {
    unique: true,
    sparse: true,
    partialFilterExpression: { code: { $gt: '' } },
    collation: { locale: 'en', strength: 2 },
  }
);

budgetSchema.index({ company: 1, status: 1, financialYear: 1 });
budgetSchema.index({ company: 1, startDate: 1, endDate: 1 });

const Budget = mongoose.model('Budget', budgetSchema);
export default Budget;

