import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      enum: [
        'ROLE_CREATED',
        'ROLE_UPDATED',
        'ROLE_DUPLICATED',
        'ROLE_STATUS_CHANGED',
        'ROLE_DELETED',
        'ROLE_USERS_ASSIGNED',
        'ROLE_USERS_REMOVED',
        'COST_CATEGORY_CREATED',
        'COST_CATEGORY_UPDATED',
        'COST_CATEGORY_DELETED',
        'COST_CENTRE_CREATED',
        'COST_CENTRE_UPDATED',
        'COST_CENTRE_DELETED',
        'VOUCHER_CREATED',
        'VOUCHER_UPDATED',
        'VOUCHER_CANCELLED',
        'VOUCHER_DELETED',
        'USER_CREATED',
        'USER_UPDATED',
        'USER_STATUS_CHANGED',
        'USER_PASSWORD_RESET',
        'SYSTEM_SETTINGS_UPDATED',
        'COMPANY_MODULE_POLICY_UPDATED',
        'COMPANY_UPDATED',
        'COMPANY_STATUS_CHANGED',
      ],
    },
    targetType: {
      type: String,
      default: 'General',
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    targetName: {
      type: String,
      default: '',
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
auditLogSchema.index({ performedBy: 1, createdAt: -1 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;
