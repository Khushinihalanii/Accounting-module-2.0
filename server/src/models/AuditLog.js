import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      enum: [
        'LOGIN_SUCCESS',
        'LOGIN_FAILED',
        'LOGOUT',
        'SETUP_SUPER_ADMIN',
        'PASSWORD_CHANGE_FAILED',
        'UNAUTHORIZED_ACCESS',
        'FORBIDDEN_ACCESS',
        'ROLE_CREATED',
        'ROLE_UPDATED',
        'ROLE_EDITED',
        'ROLE_DUPLICATED',
        'ROLE_CLONED',
        'ROLE_STATUS_CHANGED',
        'ROLE_ACTIVATED',
        'ROLE_DEACTIVATED',
        'ROLE_DELETED',
        'PERMISSION_GRANTED',
        'PERMISSION_REVOKED',
        'ROLE_USERS_ASSIGNED',
        'ROLE_USERS_REMOVED',
        'USER_ROLE_ASSIGNED',
        'USER_ROLE_REMOVED',
        'BRANCH_ACCESS_CHANGED',
        'COMPANY_CEILING_CHANGED',
        'COST_CATEGORY_CREATED',
        'COST_CATEGORY_UPDATED',
        'COST_CATEGORY_DELETED',
        'COST_CENTRE_CREATED',
        'COST_CENTRE_UPDATED',
        'COST_CENTRE_DELETED',
        'VOUCHER_CREATED',
        'VOUCHER_UPDATED',
        'VOUCHER_POSTED',
        'VOUCHER_CANCELLED',
        'VOUCHER_CORRECTED',
        'VOUCHER_DELETED',
        'TDS_ADVANCE_CREATED',
        'TDS_ADVANCE_POSTED',
        'ADVANCE_LINKED_TO_BILL',
        'BILL_ALLOCATION_CREATED',
        'BILL_ALLOCATION_REVERTED',
        'BILL_HOLD_UPDATED',
        'USER_CREATED',
        'USER_UPDATED',
        'USER_STATUS_CHANGED',
        'USER_PASSWORD_RESET',
        'SYSTEM_SETTINGS_UPDATED',
        'COMPANY_MODULE_POLICY_UPDATED',
        'COMPANY_CREATED',
        'COMPANY_UPDATED',
        'COMPANY_STATUS_CHANGED',
        'COMPANY_PERMANENTLY_DELETED',
        'COMPANY_DELETED',
        'COMPANY_ADMIN_PROVISIONED',
        'COMPANY_ADMIN_PENDING_EMAIL',
        'BRANCH_DELETED',
        'FPO_CREATED',
        'FPO_UPDATED',
        'FPO_ACTIVATED',
        'FPO_DEACTIVATED',
        'FPO_DELETED',
        'FPO_BRANCH_MAPPED',
        'FPO_BRANCH_MAPPING_UPDATED',
        'FPO_BRANCH_MAPPING_DISABLED',
        'FPO_PRIMARY_BRANCH_CHANGED',
        'VILLAGE_CREATED',
        'VILLAGE_UPDATED',
        'VILLAGE_MAPPING_CHANGED',
        'VILLAGE_ACTIVATED',
        'VILLAGE_DEACTIVATED',
        'VILLAGE_DELETED',
        'SERVICE_PROVIDER_DELETED',
        'SUNDRY_DEBTOR_DELETED',
        'SUNDRY_CREDITOR_DELETED',
        'VILLAGE_BULK_IMPORTED',
        'LEDGER_DELETED',
        'PARTY_LEDGER_CREATED',
        'PARTY_LEDGER_LINKED',
        'ACCOUNTING_GROUP_DELETED',
        'VOUCHER_TYPE_DELETED',
        'RECEIVABLE_INVOICE_DELETED',
        'VENDOR_BILL_DELETED',
        'RBAC_ARCHITECTURE_MIGRATED',
        'BREEDER_UNIT_UPDATED',
        'BREEDER_BREED_CREATED',
        'BREEDER_BREED_UPDATED',
        'BREEDER_BREED_DELETED',
        'BREEDER_SHED_CREATED',
        'BREEDER_SHED_UPDATED',
        'BREEDER_SHED_DEACTIVATED',
        'BREEDER_SHED_DELETED',
        'BREEDER_CURVE_CREATED',
        'BREEDER_CURVE_UPDATED',
        'BREEDER_FLOCK_CREATED',
        'BREEDER_FLOCK_UPDATED',
        'BREEDER_FLOCK_STAGE_TRANSITIONED',
        'BREEDER_FLOCK_CLOSED',
        'BREEDER_FLOCK_DELETED',
        'BREEDER_DAILY_LOG_CREATED',
        'BREEDER_DAILY_LOG_UPDATED',
        'BREEDER_DAILY_LOG_SUBMITTED',
        'BREEDER_DAILY_LOG_APPROVED',
        'BREEDER_DAILY_LOG_DELETED',
        'BREEDER_FEED_DETAIL_CREATED',
        'BREEDER_FEED_DETAIL_UPDATED',
        'BREEDER_FEED_DETAIL_SUBMITTED',
        'BREEDER_FEED_DETAIL_APPROVED',
        'BREEDER_FEED_DETAIL_DELETED',
        'BREEDER_EGG_GRADING_CREATED',
        'BREEDER_EGG_GRADING_UPDATED',
        'BREEDER_EGG_GRADING_SUBMITTED',
        'BREEDER_EGG_GRADING_APPROVED',
        'BREEDER_EGG_GRADING_DELETED',
        'BREEDER_VACCINATION_CREATED',
        'BREEDER_VACCINATION_UPDATED',
        'BREEDER_VACCINATION_SUBMITTED',
        'BREEDER_VACCINATION_APPROVED',
        'BREEDER_VACCINATION_DELETED',
        'BREEDER_DISPATCH_CREATED',
        'BREEDER_DISPATCH_UPDATED',
        'BREEDER_DISPATCH_SUBMITTED',
        'BREEDER_DISPATCH_APPROVED',
        'BREEDER_DISPATCH_DELETED',
        'HATCHERY_CONFIG_CREATED',
        'HATCHERY_CONFIG_UPDATED',
        'HATCHERY_MACHINE_CREATED',
        'HATCHERY_MACHINE_UPDATED',
        'HATCHERY_MACHINE_STATUS_CHANGED',
        'HATCHERY_MACHINE_DELETED',
        'HATCHERY_SETTING_CREATED',
        'HATCHERY_SETTING_UPDATED',
        'HATCHERY_SETTING_STATUS_CHANGED',
        'HATCHERY_SETTING_DELETED',
        'HATCHERY_TEST_INVENTORY_CREATED',
        'HATCHERY_TEST_INVENTORY_UPDATED',
        'HATCHERY_TEST_INVENTORY_STATUS_CHANGED',
        'HATCHERY_TEST_INVENTORY_DELETED',
        'HATCHERY_EGG_INWARD_CREATED',
        'HATCHERY_EGG_INWARD_UPDATED',
        'HATCHERY_EGG_INWARD_SUBMITTED',
        'HATCHERY_EGG_INWARD_APPROVED',
        'HATCHERY_EGG_INWARD_REJECTED',
        'HATCHERY_EGG_INWARD_DELETED',
        'HATCHERY_EGG_GRADING_CREATED',
        'HATCHERY_EGG_GRADING_UPDATED',
        'HATCHERY_EGG_GRADING_APPROVED',
        'HATCHERY_EGG_GRADING_DELETED',
        'HATCHERY_FUMIGATION_CREATED',
        'HATCHERY_FUMIGATION_UPDATED',
        'HATCHERY_FUMIGATION_DELETED',
        'HATCHERY_BATCH_CREATED',
        'HATCHERY_BATCH_UPDATED',
        'HATCHERY_BATCH_STATUS_CHANGED',
        'HATCHERY_BATCH_DELETED',
        'HATCHERY_SETTER_LOADING_CREATED',
        'HATCHERY_ENV_LOG_CREATED',
        'HATCHERY_CANDLING_CREATED',
        'HATCHERY_TRANSFER_CREATED',
        'HATCHERY_PULLOUT_CREATED',
        'HATCHERY_PULLOUT_CORRECTED',
        'HATCHERY_VACCINATION_PACKING_CREATED',
        'HATCHERY_VACCINATION_PACKING_CORRECTED',
        'HATCHERY_DOC_DISPATCH_CREATED',
        'HATCHERY_DOC_DISPATCH_UPDATED',
        'GRN_CREATED',
        'GRN_UPDATED',
        'GRN_SUBMITTED',
        'GRN_APPROVED',
        'GRN_REJECTED',
        'GRN_CANCELLED',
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
    oldValues: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    newValues: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: [500, 'Audit reason cannot exceed 500 characters'],
      default: '',
    },
    ipAddress: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: '',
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

// Protect audit records from unauthorized mutation or individual deletion
const rejectAuditModification = function (next) {
  next(new Error('Audit records are immutable and cannot be modified or deleted.'));
};

auditLogSchema.pre('save', function (next) {
  if (!this.isNew) {
    return next(new Error('Audit records are immutable and cannot be modified.'));
  }
  next();
});

auditLogSchema.pre('updateOne', rejectAuditModification);
auditLogSchema.pre('updateMany', rejectAuditModification);
auditLogSchema.pre('replaceOne', rejectAuditModification);
auditLogSchema.pre('findOneAndUpdate', rejectAuditModification);
auditLogSchema.pre('findOneAndReplace', rejectAuditModification);
auditLogSchema.pre('deleteOne', { query: true, document: true }, rejectAuditModification);
auditLogSchema.pre('deleteMany', function (next) {
  if (process.env.NODE_ENV === 'test') {
    return next();
  }
  return rejectAuditModification(next);
});
auditLogSchema.pre('findOneAndDelete', rejectAuditModification);

auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
auditLogSchema.index({ company: 1, createdAt: -1 });
auditLogSchema.index({ performedBy: 1, createdAt: -1 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;
