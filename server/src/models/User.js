import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'User name is required'],
      trim: true,
      maxlength: [100, 'User name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
      select: false, // Don't return password hash by default
    },
    status: {
      type: String,
      enum: ['active', 'disabled'],
      default: 'active',
    },
    employeeCode: {
      type: String,
      trim: true,
      maxlength: [40, 'Employee code cannot exceed 40 characters'],
      default: '',
    },
    department: {
      type: String,
      trim: true,
      maxlength: [100, 'Department cannot exceed 100 characters'],
      default: '',
    },
    dataAccessScope: {
      type: String,
      enum: ['role_default', 'own_records', 'assigned_records', 'own_branch', 'selected_branches', 'all_branches'],
      default: 'role_default',
    },
    roles: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Role',
      },
    ],
    // Explicit companies this user has access to. If user is Super Admin, they have full access.
    assignedCompanies: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Company',
      },
    ],
    // Explicit branches this user has access to.
    assignedBranches: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Branch',
      },
    ],
    // Default branch when logging into a company
    defaultBranch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    // When true, allows accessing all branches of assigned companies (Consolidated view)
    allBranchesAccess: {
      type: Boolean,
      default: false,
    },
    permissionOverrides: [
      {
        type: String,
      },
    ],
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
userSchema.index({ status: 1 });
userSchema.index({ assignedCompanies: 1 });
userSchema.index({ assignedBranches: 1 });

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('passwordHash')) return next();
  // Prevent double-hashing if already a valid bcrypt hash
  if (
    typeof this.passwordHash === 'string' &&
    (this.passwordHash.startsWith('$2a$') || this.passwordHash.startsWith('$2b$')) &&
    this.passwordHash.length === 60
  ) {
    return next();
  }
  try {
    const salt = await bcrypt.genSalt(10);
    this.passwordHash = await bcrypt.hash(this.passwordHash, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Compare candidate password
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.passwordHash || !candidatePassword) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

// Clean output
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  },
});

const User = mongoose.model('User', userSchema);
export default User;
