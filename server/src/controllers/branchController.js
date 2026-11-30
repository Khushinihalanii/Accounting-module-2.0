import Branch from '../models/Branch.js';
import BranchGroup from '../models/BranchGroup.js';
import Company from '../models/Company.js';
import Voucher from '../models/Voucher.js';
import Transaction from '../models/Transaction.js';
import { GST_STATE_MAP, normalizeIndianState } from '../utils/gstUtils.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
  saveWithCodeRetry,
  deriveBranchPrefix,
} from '../services/codeGeneratorService.js';

const VALID_GST_TYPES = ['Regular', 'Composition', 'Consumer', 'Unregistered', 'SEZ'];
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

/**
 * Validates and normalizes statutory & GST details for a branch.
 */
export function validateBranchStatutoryDetails({
  gstRegistrationType,
  gstin,
  stateCode,
  pan,
  gstRegistrationDate,
  state,
}) {
  let normalizedType = gstRegistrationType ? gstRegistrationType.trim() : undefined;
  if (normalizedType && !VALID_GST_TYPES.includes(normalizedType)) {
    return {
      error: `Invalid GST registration type '${normalizedType}'. Allowed types are: ${VALID_GST_TYPES.join(', ')}.`,
    };
  }

  let cleanGstin = gstin !== undefined ? (gstin || '').trim().toUpperCase() : undefined;
  let cleanPan = pan !== undefined ? (pan || '').trim().toUpperCase() : undefined;
  let cleanStateCode = stateCode !== undefined ? (stateCode || '').trim() : undefined;
  let parsedDate = undefined;

  if (gstRegistrationDate !== undefined) {
    if (gstRegistrationDate === null || gstRegistrationDate === '') {
      parsedDate = null;
    } else {
      const d = new Date(gstRegistrationDate);
      if (isNaN(d.getTime())) {
        return { error: 'Invalid GST registration date.' };
      }
      parsedDate = d;
    }
  }

  // 1. If GSTIN is provided
  if (cleanGstin) {
    if (!GSTIN_REGEX.test(cleanGstin)) {
      return {
        error: `Invalid GSTIN format: '${cleanGstin}'. Expected 15-character format: 2 digits (state code) + 10 alphanumeric (PAN) + 1 entity code + 'Z' + 1 checksum (e.g. 23AAAAA0000A1Z5).`,
      };
    }

    const gstinState = cleanGstin.slice(0, 2);
    const gstinPan = cleanGstin.slice(2, 12);

    // Validate state code exists in GST_STATE_MAP
    const stateInMap = GST_STATE_MAP.find((s) => s.code === gstinState);
    if (!stateInMap) {
      return { error: `Invalid state code '${gstinState}' derived from GSTIN.` };
    }

    // Check consistency with stateCode if supplied
    if (cleanStateCode && cleanStateCode !== gstinState) {
      return {
        error: `GSTIN state code (${gstinState}) does not match the provided state code (${cleanStateCode}).`,
      };
    }
    cleanStateCode = gstinState;

    // Check consistency with state name if provided
    if (state) {
      const normalizedState = normalizeIndianState(state);
      if (normalizedState.code && normalizedState.code !== gstinState) {
        return {
          error: `GSTIN state code (${gstinState}) does not match branch state '${state}' (code ${normalizedState.code}).`,
        };
      }
    }

    // Check consistency with PAN if supplied
    if (cleanPan && cleanPan !== gstinPan) {
      return {
        error: `GSTIN PAN (${gstinPan}) does not match the provided PAN (${cleanPan}).`,
      };
    }
    cleanPan = gstinPan;

    // If type was unset or Unregistered, default to Regular
    if (!normalizedType || normalizedType === 'Unregistered') {
      normalizedType = 'Regular';
    }
  } else if (cleanGstin === '') {
    // Explicitly empty GSTIN
    if (!normalizedType) {
      normalizedType = 'Unregistered';
    }
  }

  // 2. Validate standalone PAN if provided without GSTIN
  if (cleanPan) {
    if (!PAN_REGEX.test(cleanPan)) {
      return {
        error: `Invalid PAN format: '${cleanPan}'. Expected 10-character alphanumeric PAN (e.g. ABCDE1234F).`,
      };
    }
  }

  // 3. Validate standalone stateCode if provided without GSTIN
  if (cleanStateCode) {
    const stateInMap = GST_STATE_MAP.find((s) => s.code === cleanStateCode);
    if (!stateInMap) {
      return { error: `Invalid state code '${cleanStateCode}'.` };
    }
    if (state) {
      const normalizedState = normalizeIndianState(state);
      if (normalizedState.code && normalizedState.code !== cleanStateCode) {
        return {
          error: `State code (${cleanStateCode}) does not match branch state '${state}' (code ${normalizedState.code}).`,
        };
      }
    }
  } else if (state && cleanStateCode === undefined) {
    // If state is provided and stateCode wasn't explicitly provided, infer it
    const normalizedState = normalizeIndianState(state);
    if (normalizedState.code) {
      cleanStateCode = normalizedState.code;
    }
  }

  return {
    data: {
      gstRegistrationType: normalizedType,
      gstin: cleanGstin,
      stateCode: cleanStateCode,
      pan: cleanPan,
      gstRegistrationDate: parsedDate,
    },
  };
}

export async function listBranches(req, res, next) {
  try {
    const companyId = req.params.companyId || req.query.companyId;

    if (!companyId) {
      return errorResponse(res, 'Company ID is required to list branches.', 'VALIDATION_ERROR', 400);
    }

    // Verify company exists
    const company = await Company.findById(companyId);
    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    // Authorization check
    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
      if (!assigned.includes(companyId.toString())) {
        return errorResponse(res, 'Access denied to branches of this company.', 'FORBIDDEN', 403);
      }
    }

    const canAccessAll = req.isSuperAdmin || (req.user?.allBranchesAccess === true) || (
      req.user?.allBranchesAccess !== false && (
        (req.userPermissions || []).includes('branches.manage') ||
        (req.userPermissions || []).includes('companies.manage')
      )
    );

    const { status, search } = req.query;
    const query = { company: companyId };
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } },
        { gstin: { $regex: search, $options: 'i' } },
      ];
    }

    // If non-admin user lacks all-branches access, restrict to explicitly assigned branches
    if (!canAccessAll) {
      const userAssignedBranchIds = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
      query._id = { $in: userAssignedBranchIds };
    }

    const branches = await Branch.find(query).sort({ isPrimary: -1, code: 1 }).lean();

    // Query active branch groups for this company to attach associated groups
    const branchGroups = await BranchGroup.find({ company: companyId, status: 'active' })
      .select('_id name code status branches')
      .lean();

    const branchToGroupsMap = new Map();
    for (const bg of branchGroups) {
      if (Array.isArray(bg.branches)) {
        for (const bId of bg.branches) {
          const key = bId.toString();
          if (!branchToGroupsMap.has(key)) {
            branchToGroupsMap.set(key, []);
          }
          branchToGroupsMap.get(key).push({
            _id: bg._id,
            name: bg.name,
            code: bg.code,
            status: bg.status,
          });
        }
      }
    }

    const branchesWithGroups = branches.map((b) => ({
      ...b,
      branchGroups: branchToGroupsMap.get(b._id.toString()) || [],
    }));

    return successResponse(res, {
      branches: branchesWithGroups,
      companyName: company.name,
      canAccessAll: Boolean(canAccessAll),
      allBranchesAccess: Boolean(canAccessAll),
      defaultBranch: req.user?.defaultBranch || null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getNextBranchCode(req, res, next) {
  try {
    const companyId = req.params.companyId || req.query.companyId;
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const company = await Company.findById(companyId).select('_id').lean();
    if (!company) {
      return errorResponse(res, 'Parent company not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
      if (!assigned.includes(companyId.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }
    }

    const entityPrefix = deriveBranchPrefix(req.query.name || '');
    const result = await previewNextCode({
      companyId,
      branchId: null,
      entityType: 'Branch',
      entityPrefix,
      padLength: 3,
      model: Branch,
      companyField: 'company',
      codeField: 'code',
    });

    return successResponse(res, { nextCode: result.code, prefix: entityPrefix });
  } catch (err) {
    next(err);
  }
}

export async function createBranch(req, res, next) {
  try {
    const companyId = req.params.companyId || req.body.company;

    if (!companyId) {
      return errorResponse(res, 'Parent company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const company = await Company.findById(companyId);
    if (!company) {
      return errorResponse(res, 'Parent company not found.', 'NOT_FOUND', 404);
    }

    // Authorization check
    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
      if (!assigned.includes(companyId.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }
    }

    const {
      name,
      code,
      autoGenerateCode,
      address,
      city,
      state,
      country,
      pinCode,
      phone,
      email,
      gstRegistrationType,
      gstin,
      stateCode,
      pan,
      gstRegistrationDate,
      isPrimary,
      isDefault,
    } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Branch name is required.', 'VALIDATION_ERROR', 400);
    }

    const statValidation = validateBranchStatutoryDetails({
      gstRegistrationType,
      gstin,
      stateCode,
      pan,
      gstRegistrationDate,
      state,
    });
    if (statValidation.error) {
      return errorResponse(res, statValidation.error, 'VALIDATION_ERROR', 400);
    }

    const buildBranchPayload = (assignedCode) => ({
      company: companyId,
      name: name.trim(),
      code: assignedCode,
      address: address || '',
      city: city || '',
      state: state || '',
      country: country || 'India',
      pinCode: pinCode || '',
      phone: phone || '',
      email: email ? email.trim().toLowerCase() : '',
      gstRegistrationType: statValidation.data.gstRegistrationType || 'Unregistered',
      gstin: statValidation.data.gstin || '',
      stateCode: statValidation.data.stateCode || '',
      pan: statValidation.data.pan || '',
      gstRegistrationDate: statValidation.data.gstRegistrationDate || null,
      status: 'active',
      isPrimary: !!isPrimary,
      isDefault: !!isDefault,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    const entityPrefix = deriveBranchPrefix(name);
    const shouldAutoGenerate = autoGenerateCode === true || !code || !String(code).trim();

    let branch;
    if (shouldAutoGenerate) {
      branch = await saveWithCodeRetry(
        async (assignedCode) => new Branch(buildBranchPayload(assignedCode)).save(),
        () =>
          allocateNextCode({
            companyId,
            branchId: null,
            entityType: 'Branch',
            entityPrefix,
            padLength: 3,
            model: Branch,
            companyField: 'company',
            codeField: 'code',
          })
      );
    } else {
      const normalizedCode = String(code).trim().toUpperCase();
      const existingCode = await Branch.findOne({
        company: companyId,
        code: normalizedCode,
      });
      if (existingCode) {
        return errorResponse(
          res,
          `A branch with code '${normalizedCode}' already exists for this company.`,
          'DUPLICATE_RECORD',
          409
        );
      }

      branch = new Branch(buildBranchPayload(normalizedCode));
      await branch.save();

      await syncSequenceFloor({
        companyId,
        branchId: null,
        entityType: 'Branch',
        entityPrefix,
        codeValue: normalizedCode,
      });
    }

    return successResponse(res, { branch }, 201);
  } catch (err) {
    next(err);
  }
}

export async function getBranch(req, res, next) {
  try {
    const { id } = req.params;
    const branch = await Branch.findById(id).populate('company', 'name mailingName');

    if (!branch) {
      return errorResponse(res, 'Branch not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((cid) => cid.toString());
      if (!assigned.includes(branch.company._id.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }

      const canAccessAll = (req.user?.allBranchesAccess === true) || (
        req.user?.allBranchesAccess !== false && (
          (req.userPermissions || []).includes('branches.manage') ||
          (req.userPermissions || []).includes('companies.manage')
        )
      );

      if (!canAccessAll) {
        const userAssigned = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
        if (!userAssigned.includes(branch._id.toString())) {
          return errorResponse(
            res,
            'Access denied. You do not have permission to access records for this branch.',
            'FORBIDDEN',
            403
          );
        }
      }
    }

    return successResponse(res, { branch });
  } catch (err) {
    next(err);
  }
}

export async function updateBranch(req, res, next) {
  try {
    const { id } = req.params;
    const branch = await Branch.findById(id);

    if (!branch) {
      return errorResponse(res, 'Branch not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((cid) => cid.toString());
      if (!assigned.includes(branch.company.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }

      const canAccessAll = (req.user?.allBranchesAccess === true) || (
        req.user?.allBranchesAccess !== false && (
          (req.userPermissions || []).includes('branches.manage') ||
          (req.userPermissions || []).includes('companies.manage')
        )
      );

      if (!canAccessAll) {
        const userAssigned = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
        if (!userAssigned.includes(branch._id.toString())) {
          return errorResponse(
            res,
            'Access denied. You do not have permission to manage this branch.',
            'FORBIDDEN',
            403
          );
        }
      }
    }

    const {
      name,
      code,
      address,
      city,
      state,
      country,
      pinCode,
      phone,
      email,
      gstRegistrationType,
      gstin,
      stateCode,
      pan,
      gstRegistrationDate,
      isPrimary,
      isDefault,
    } = req.body;

    assertCodeImmutable(branch.code, code, 'Branch');

    const effectiveState = state !== undefined ? state : branch.state;
    const statValidation = validateBranchStatutoryDetails({
      gstRegistrationType: gstRegistrationType !== undefined ? gstRegistrationType : branch.gstRegistrationType,
      gstin: gstin !== undefined ? gstin : branch.gstin,
      stateCode: stateCode !== undefined ? stateCode : branch.stateCode,
      pan: pan !== undefined ? pan : branch.pan,
      gstRegistrationDate: gstRegistrationDate !== undefined ? gstRegistrationDate : branch.gstRegistrationDate,
      state: effectiveState,
    });
    if (statValidation.error) {
      return errorResponse(res, statValidation.error, 'VALIDATION_ERROR', 400);
    }

    if (name) branch.name = name.trim();
    if (address !== undefined) branch.address = address;
    if (city !== undefined) branch.city = city;
    if (state !== undefined) branch.state = state;
    if (country !== undefined) branch.country = country;
    if (pinCode !== undefined) branch.pinCode = pinCode;
    if (phone !== undefined) branch.phone = phone;
    if (email !== undefined) branch.email = email ? email.trim().toLowerCase() : '';
    if (isPrimary !== undefined) branch.isPrimary = !!isPrimary;
    if (isDefault !== undefined) branch.isDefault = !!isDefault;

    if (gstRegistrationType !== undefined || statValidation.data.gstRegistrationType !== undefined) {
      branch.gstRegistrationType = statValidation.data.gstRegistrationType || 'Unregistered';
    }
    if (gstin !== undefined || statValidation.data.gstin !== undefined) {
      branch.gstin = statValidation.data.gstin || '';
    }
    if (stateCode !== undefined || statValidation.data.stateCode !== undefined) {
      branch.stateCode = statValidation.data.stateCode || '';
    }
    if (pan !== undefined || statValidation.data.pan !== undefined) {
      branch.pan = statValidation.data.pan || '';
    }
    if (gstRegistrationDate !== undefined) {
      branch.gstRegistrationDate = statValidation.data.gstRegistrationDate;
    }

    branch.updatedBy = req.user._id;
    await branch.save();

    return successResponse(res, { branch });
  } catch (err) {
    next(err);
  }
}

export async function updateBranchStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'inactive'].includes(status)) {
      return errorResponse(res, "Status must be 'active' or 'inactive'.", 'VALIDATION_ERROR', 400);
    }

    const branch = await Branch.findById(id);
    if (!branch) {
      return errorResponse(res, 'Branch not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((cid) => cid.toString());
      if (!assigned.includes(branch.company.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }

      const canAccessAll = (req.user?.allBranchesAccess === true) || (
        req.user?.allBranchesAccess !== false && (
          (req.userPermissions || []).includes('branches.manage') ||
          (req.userPermissions || []).includes('companies.manage')
        )
      );

      if (!canAccessAll) {
        const userAssigned = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
        if (!userAssigned.includes(branch._id.toString())) {
          return errorResponse(
            res,
            'Access denied. You do not have permission to manage this branch.',
            'FORBIDDEN',
            403
          );
        }
      }
    }

    branch.status = status;
    branch.updatedBy = req.user._id;
    await branch.save();

    return successResponse(res, {
      message: `Branch status updated to ${status}.`,
      branch: { id: branch._id, status: branch.status },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Permanently delete a branch with business safeguards and dependency checks:
 * 1. Protect explicitly designated primary branch (if isPrimary === true)
 * 2. Check relational dependencies (Vouchers, Transactions)
 * 3. If dependencies exist, support unlinking (?unlink=true) or suggest deactivation
 */
export async function deleteBranch(req, res, next) {
  try {
    const { id } = req.params;
    const { unlink } = req.query;
    const branch = await Branch.findById(id);

    if (!branch) {
      return errorResponse(res, 'Branch not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((cid) => cid.toString());
      if (!assigned.includes(branch.company.toString())) {
        return errorResponse(res, 'Access denied to branches of this company.', 'FORBIDDEN', 403);
      }

      const canAccessAll = (req.user?.allBranchesAccess === true) || (
        req.user?.allBranchesAccess !== false && (
          (req.userPermissions || []).includes('branches.manage') ||
          (req.userPermissions || []).includes('companies.manage')
        )
      );

      if (!canAccessAll) {
        const userAssigned = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
        if (!userAssigned.includes(branch._id.toString())) {
          return errorResponse(
            res,
            'Access denied. You do not have permission to delete this branch.',
            'FORBIDDEN',
            403
          );
        }
      }
    }

    // 1. Protection: Explicitly designated primary branch
    if (branch.isPrimary) {
      return errorResponse(
        res,
        `Cannot delete the designated primary branch '${branch.name}'. Please designate another branch as primary first.`,
        'PRIMARY_BRANCH_PROTECTED',
        400
      );
    }

    // 2. Dependency Check: Vouchers and Transactions
    const [voucherCount, transactionCount] = await Promise.all([
      Voucher.countDocuments({ branch: branch._id }),
      Transaction.countDocuments({ branch: branch._id }),
    ]);

    if (voucherCount > 0 || transactionCount > 0) {
      // If user explicitly requests to unlink records and delete
      if (unlink === 'true' || unlink === true) {
        await Promise.all([
          Voucher.updateMany({ branch: branch._id }, { $set: { branch: null } }),
          Transaction.updateMany({ branch: branch._id }, { $set: { branch: null } }),
        ]);

        await Branch.findByIdAndDelete(branch._id);

        return successResponse(res, {
          message: `Branch '${branch.name}' (${branch.code}) has been deleted and unlinked from ${voucherCount} voucher(s) and ${transactionCount} transaction record(s).`,
          branchId: branch._id,
        });
      }

      const reasons = [];
      if (voucherCount > 0) reasons.push(`${voucherCount} voucher(s)`);
      if (transactionCount > 0) reasons.push(`${transactionCount} transaction record(s)`);

      return errorResponse(
        res,
        `Cannot delete branch '${branch.name}'. It is actively referenced by ${reasons.join(' and ')}. You can deactivate it, or unlink records to proceed with deletion.`,
        'DEPENDENCY_EXISTS',
        400,
        {
          canDeactivate: true,
          canUnlink: true,
          voucherCount,
          transactionCount,
        }
      );
    }

    await Branch.findByIdAndDelete(branch._id);

    return successResponse(res, {
      message: `Branch '${branch.name}' (${branch.code}) has been successfully deleted.`,
      branchId: branch._id,
    });
  } catch (err) {
    next(err);
  }
}
