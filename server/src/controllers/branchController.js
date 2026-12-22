import mongoose from 'mongoose';
import Branch from '../models/Branch.js';
import BranchGroup from '../models/BranchGroup.js';
import Company from '../models/Company.js';
import Voucher from '../models/Voucher.js';
import Transaction from '../models/Transaction.js';
import AuditLog from '../models/AuditLog.js';
import { getClientIp } from '../utils/tenantScope.js';
import { GST_STATE_MAP, normalizeIndianState } from '../utils/gstUtils.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { getUserBranchAuthContext } from '../utils/branchAccess.js';
import { escapeRegex } from '../utils/regex.js';
import { sanitizeScalarFilter } from '../utils/dto.js';
import {
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
  saveWithCodeRetry,
  deriveBranchPrefix,
} from '../services/codeGeneratorService.js';
import {
  PIN_CODE_REGEX,
  MOBILE_REGEX,
  EMAIL_REGEX,
  validateLogoInput,
  resolveFpoCode,
  extractFpoProfileSnapshot,
  enrichBranchResponse,
} from '../utils/branchProfileUtils.js';

const FPO_POPULATE_FIELDS =
  'name fpoCode registeredUnder dateOfIncorporation cinNumber pan tanNumber gstRegistrationType gstin pfRegistrationCode esicRegistrationCode ptOrganizationNo ptEmployerNo address logo';

async function resolveFpoCompany(req, fallbackCompany, fpoId, fpoCode) {
  if (fpoId && String(fpoId).trim()) {
    const cleanId = String(fpoId).trim();
    if (!mongoose.Types.ObjectId.isValid(cleanId)) {
      return { error: 'Invalid FPO ID.', code: 'VALIDATION_ERROR', status: 400 };
    }
    if (fallbackCompany && fallbackCompany._id.toString() === cleanId) {
      return { fpoCompany: fallbackCompany };
    }
    const found = await Company.findById(cleanId);
    if (!found) {
      return { error: 'Selected FPO does not exist.', code: 'NOT_FOUND', status: 404 };
    }
    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
      if (!assigned.includes(found._id.toString())) {
        return { error: 'Access denied to selected FPO.', code: 'FORBIDDEN', status: 403 };
      }
    }
    return { fpoCompany: found };
  }

  if (fpoCode && String(fpoCode).trim()) {
    const cleanCode = String(fpoCode).trim().toUpperCase();
    if (fallbackCompany && resolveFpoCode(fallbackCompany) === cleanCode) {
      return { fpoCompany: fallbackCompany };
    }
    const found = await Company.findOne({ fpoCode: cleanCode });
    if (!found) {
      return { error: `FPO with code '${cleanCode}' does not exist.`, code: 'NOT_FOUND', status: 404 };
    }
    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
      if (!assigned.includes(found._id.toString())) {
        return { error: 'Access denied to selected FPO.', code: 'FORBIDDEN', status: 403 };
      }
    }
    return { fpoCompany: found };
  }

  return { fpoCompany: fallbackCompany };
}

function validateBranchProfileInputs({
  isCreate,
  isProfileFlow,
  body,
  existingBranch = null,
}) {
  const hasKey = (k) => Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined;

  const rawOfficeAddress = hasKey('officeAddress')
    ? body.officeAddress
    : hasKey('address')
      ? body.address
      : isCreate
        ? ''
        : existingBranch?.officeAddress || existingBranch?.address || '';
  const officeAddress = String(rawOfficeAddress || '').trim();

  const rawCommAddress = hasKey('communicationAddress')
    ? body.communicationAddress
    : isCreate
      ? ''
      : existingBranch?.communicationAddress || '';
  const communicationAddress = String(rawCommAddress || '').trim();

  const rawCountry = hasKey('country')
    ? body.country
    : isCreate
      ? 'India'
      : existingBranch?.country || 'India';
  const country = String(rawCountry || '').trim();

  const rawState = hasKey('state')
    ? body.state
    : isCreate
      ? ''
      : existingBranch?.state || '';
  const state = String(rawState || '').trim();

  const rawDistrict = hasKey('district')
    ? body.district
    : hasKey('city')
      ? body.city
      : isCreate
        ? ''
        : existingBranch?.district || existingBranch?.city || '';
  const district = String(rawDistrict || '').trim();

  const rawPinCode = hasKey('pinCode')
    ? body.pinCode
    : isCreate
      ? ''
      : existingBranch?.pinCode || '';
  const pinCode = String(rawPinCode || '').trim();

  const rawMobile = hasKey('mobile')
    ? body.mobile
    : isCreate
      ? ''
      : existingBranch?.mobile || '';
  const mobile = String(rawMobile || '').trim();

  const rawPhone = hasKey('phone')
    ? body.phone
    : hasKey('mobile')
      ? mobile
      : isCreate
        ? mobile
        : existingBranch?.phone || existingBranch?.mobile || '';
  const phone = String(rawPhone || '').trim();

  const rawEmail = hasKey('email')
    ? body.email
    : isCreate
      ? ''
      : existingBranch?.email || '';
  const email = String(rawEmail || '').trim().toLowerCase();

  const rawPersonalEmail = hasKey('personalEmail')
    ? body.personalEmail
    : isCreate
      ? ''
      : existingBranch?.personalEmail || '';
  const personalEmail = String(rawPersonalEmail || '').trim().toLowerCase();

  // Format validations whenever explicitly provided (or in profile flow)
  if ((hasKey('pinCode') || isProfileFlow) && pinCode && !PIN_CODE_REGEX.test(pinCode)) {
    return { error: 'Pin Code must be exactly 6 numeric digits.' };
  }
  if ((hasKey('mobile') || isProfileFlow) && mobile && !MOBILE_REGEX.test(mobile)) {
    return { error: 'Mobile No. must be exactly 10 numeric digits.' };
  }
  if ((hasKey('email') || isProfileFlow) && email && !EMAIL_REGEX.test(email)) {
    return { error: 'Official Email ID must be a valid email address.' };
  }
  if (personalEmail && !EMAIL_REGEX.test(personalEmail)) {
    return { error: 'Personal Email ID must be a valid email address.' };
  }

  // Strict mandatory checks for the 25-field Branch Profile flow
  if (isProfileFlow) {
    if (!officeAddress) return { error: 'Office Address is mandatory.' };
    if (!communicationAddress) return { error: 'Communication Address is mandatory.' };
    if (!country) return { error: 'Country is mandatory.' };
    if (!state) return { error: 'State Name is mandatory.' };
    if (!district) return { error: 'District is mandatory.' };
    if (!pinCode || !PIN_CODE_REGEX.test(pinCode)) {
      return { error: 'Pin Code is mandatory and must be exactly 6 digits.' };
    }
    if (!mobile || !MOBILE_REGEX.test(mobile)) {
      return { error: 'Mobile No. is mandatory and must be exactly 10 digits.' };
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      return { error: 'Email ID (Official) is mandatory and must be a valid email address.' };
    }
  }

  let validatedLogo = existingBranch?.logo || '';
  let resolvedUseFpoLogo = existingBranch ? existingBranch.useFpoLogo !== false : true;

  if (hasKey('logo') || hasKey('useFpoLogo')) {
    const requestedUseFpo = hasKey('useFpoLogo') ? Boolean(body.useFpoLogo) : !String(body.logo || '').trim();
    if (requestedUseFpo) {
      validatedLogo = '';
      resolvedUseFpoLogo = true;
    } else {
      const logoCheck = validateLogoInput(body.logo);
      if (!logoCheck.valid) {
        return { error: logoCheck.message };
      }
      if (logoCheck.value) {
        validatedLogo = logoCheck.value;
        resolvedUseFpoLogo = false;
      } else {
        validatedLogo = '';
        resolvedUseFpoLogo = true;
      }
    }
  }

  return {
    data: {
      officeAddress,
      address: officeAddress,
      communicationAddress,
      country,
      state,
      district,
      city: district,
      pinCode,
      mobile,
      phone: phone || mobile,
      email,
      personalEmail,
      logo: validatedLogo,
      useFpoLogo: resolvedUseFpoLogo,
    },
  };
}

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

    const branchCtx = getUserBranchAuthContext(req);
    const canManageUserBranchAssignment =
      req.query.forAssignment === 'true' &&
      ((req.userPermissions || []).includes('users.create') ||
        (req.userPermissions || []).includes('users.update') ||
        (req.userPermissions || []).includes('roles.create') ||
        (req.userPermissions || []).includes('roles.update'));
    const canAccessAll = req.isSuperAdmin || branchCtx.canAccessAllBranches || canManageUserBranchAssignment;

    const { status, search } = req.query;
    const query = { company: companyId };
    const statusFilter = sanitizeScalarFilter(status);
    if (statusFilter) query.status = statusFilter;
    const safeSearch = escapeRegex(search);
    if (safeSearch) {
      query.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { code: { $regex: safeSearch, $options: 'i' } },
        { city: { $regex: safeSearch, $options: 'i' } },
        { district: { $regex: safeSearch, $options: 'i' } },
        { officeAddress: { $regex: safeSearch, $options: 'i' } },
        { fpoCode: { $regex: safeSearch, $options: 'i' } },
        { fpoName: { $regex: safeSearch, $options: 'i' } },
        { mobile: { $regex: safeSearch, $options: 'i' } },
        { gstin: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    // If non-admin user lacks all-branches access, restrict to explicitly assigned / role-scoped / default branches
    if (!canAccessAll) {
      query._id = { $in: branchCtx.allowedBranchIds };
    }

    const totalCompanyBranches = await Branch.countDocuments({ company: companyId });

    const branches = await Branch.find(query)
      .populate('fpoId', FPO_POPULATE_FIELDS)
      .sort({ isPrimary: -1, code: 1 })
      .lean();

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
      ...enrichBranchResponse(b, b.fpoId || company),
      branchGroups: branchToGroupsMap.get(b._id.toString()) || [],
    }));

    return successResponse(res, {
      branches: branchesWithGroups,
      companyName: company.name,
      canAccessAll: Boolean(canAccessAll),
      allBranchesAccess: Boolean(canAccessAll),
      defaultBranch: req.user?.defaultBranch || null,
      hasBranchesInCompany: totalCompanyBranches > 0,
      totalCompanyBranches,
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

    const requestedPrefix = String(req.query.prefix || req.query.codeFormat || '').trim().toUpperCase();
    const entityPrefix = requestedPrefix === 'BRN' ? 'BRN' : deriveBranchPrefix(req.query.name || '');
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
      codeFormat,
      strictProfileValidation,
      fpoId,
      fpoCode,
      hasSeparateGstin,
      address,
      officeAddress,
      communicationAddress,
      city,
      district,
      state,
      country,
      pinCode,
      phone,
      mobile,
      email,
      personalEmail,
      gstRegistrationType,
      gstin,
      stateCode,
      pan,
      gstRegistrationDate,
      logo,
      useFpoLogo,
      isPrimary,
      isDefault,
    } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Branch name is required.', 'VALIDATION_ERROR', 400);
    }

    const isProfileFlow =
      strictProfileValidation === true ||
      String(codeFormat || '').toUpperCase() === 'BRN' ||
      fpoId !== undefined ||
      fpoCode !== undefined ||
      officeAddress !== undefined ||
      communicationAddress !== undefined ||
      district !== undefined ||
      mobile !== undefined ||
      personalEmail !== undefined ||
      hasSeparateGstin !== undefined ||
      useFpoLogo !== undefined ||
      logo !== undefined;

    const useBrnFormat =
      String(codeFormat || '').toUpperCase() === 'BRN' || isProfileFlow;

    if (useBrnFormat && code && String(code).trim() && autoGenerateCode !== true) {
      return errorResponse(
        res,
        'Branch Code is auto-generated by the backend and cannot be manually specified.',
        'VALIDATION_ERROR',
        400
      );
    }

    const fpoResolution = await resolveFpoCompany(req, company, fpoId, fpoCode);
    if (fpoResolution.error) {
      return errorResponse(res, fpoResolution.error, fpoResolution.code, fpoResolution.status);
    }
    const fpoCompany = fpoResolution.fpoCompany;
    if (fpoCompany && fpoCompany._id.toString() !== company._id.toString()) {
      return errorResponse(
        res,
        'Cross-company FPO mismatch denied: FPO company must match the selected company route.',
        'FORBIDDEN',
        403
      );
    }
    const targetCompanyId = company._id;
    const fpoSnapshot = extractFpoProfileSnapshot(fpoCompany);

    const profileValidation = validateBranchProfileInputs({
      isCreate: true,
      isProfileFlow,
      body: req.body,
    });
    if (profileValidation.error) {
      return errorResponse(res, profileValidation.error, 'VALIDATION_ERROR', 400);
    }
    const normalizedProfile = profileValidation.data;

    const separateGstinFlag = Boolean(hasSeparateGstin);
    let statData = {};

    if (isProfileFlow && !separateGstinFlag) {
      // Inherit GSTIN & PAN from FPO Master when branch does not have a separate state-specific GSTIN
      const inheritedGstin = fpoSnapshot.gstin || '';
      const inheritedPan = fpoSnapshot.pan || (pan ? String(pan).trim().toUpperCase() : '');
      const inheritedGstType = fpoSnapshot.gstRegistrationType || (inheritedGstin ? 'Regular' : 'Unregistered');
      statData = {
        gstRegistrationType: inheritedGstType,
        gstin: inheritedGstin,
        stateCode: inheritedGstin ? inheritedGstin.slice(0, 2) : normalizeIndianState(normalizedProfile.state).code || '',
        pan: inheritedPan,
        gstRegistrationDate: null,
      };
    } else {
      if (isProfileFlow && separateGstinFlag && (!gstin || !String(gstin).trim())) {
        return errorResponse(
          res,
          'Separate state-specific GSTIN is required when separate GSTIN option is enabled.',
          'VALIDATION_ERROR',
          400
        );
      }
      const effectivePanForCheck =
        isProfileFlow && fpoSnapshot.pan ? fpoSnapshot.pan : pan;
      const statValidation = validateBranchStatutoryDetails({
        gstRegistrationType:
          gstRegistrationType || (separateGstinFlag && gstin ? 'Regular' : undefined),
        gstin,
        stateCode,
        pan: effectivePanForCheck,
        gstRegistrationDate,
        state: normalizedProfile.state || state,
      });
      if (statValidation.error) {
        return errorResponse(res, statValidation.error, 'VALIDATION_ERROR', 400);
      }
      statData = statValidation.data;
    }

    const buildBranchPayload = (assignedCode) => ({
      company: targetCompanyId,
      fpoId: fpoCompany._id,
      fpoCode: fpoSnapshot.fpoCode,
      fpoName: fpoSnapshot.fpoName,
      registeredUnder: fpoSnapshot.registeredUnder,
      dateOfIncorporation: fpoSnapshot.dateOfIncorporation,
      cinNumber: fpoSnapshot.cinNumber,
      tanNumber: fpoSnapshot.tanNumber,
      pfRegistrationCode: fpoSnapshot.pfRegistrationCode,
      esicRegistrationCode: fpoSnapshot.esicRegistrationCode,
      ptOrganizationNo: fpoSnapshot.ptOrganizationNo,
      ptEmployerNo: fpoSnapshot.ptEmployerNo,
      registeredAddress: fpoSnapshot.registeredAddress,
      hasSeparateGstin: separateGstinFlag,
      name: name.trim(),
      code: assignedCode,
      address: normalizedProfile.address,
      officeAddress: normalizedProfile.officeAddress,
      communicationAddress: normalizedProfile.communicationAddress,
      city: normalizedProfile.city,
      district: normalizedProfile.district,
      state: normalizedProfile.state,
      country: normalizedProfile.country || 'India',
      pinCode: normalizedProfile.pinCode,
      phone: normalizedProfile.phone,
      mobile: normalizedProfile.mobile,
      email: normalizedProfile.email,
      personalEmail: normalizedProfile.personalEmail,
      logo: normalizedProfile.logo,
      useFpoLogo: normalizedProfile.useFpoLogo,
      gstRegistrationType: statData.gstRegistrationType || 'Unregistered',
      gstin: statData.gstin || '',
      stateCode: statData.stateCode || '',
      pan: statData.pan || fpoSnapshot.pan || '',
      gstRegistrationDate: statData.gstRegistrationDate || null,
      status: 'active',
      isPrimary: !!isPrimary,
      isDefault: !!isDefault,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    const entityPrefix = useBrnFormat ? 'BRN' : deriveBranchPrefix(name);
    const shouldAutoGenerate =
      useBrnFormat || autoGenerateCode === true || !code || !String(code).trim();

    let branch;
    if (shouldAutoGenerate) {
      branch = await saveWithCodeRetry(
        async (assignedCode) => new Branch(buildBranchPayload(assignedCode)).save(),
        () =>
          allocateNextCode({
            companyId: targetCompanyId,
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
        company: targetCompanyId,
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
        companyId: targetCompanyId,
        branchId: null,
        entityType: 'Branch',
        entityPrefix,
        codeValue: normalizedCode,
      });
    }

    return successResponse(
      res,
      { branch: enrichBranchResponse(branch.toObject(), fpoCompany) },
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function getBranch(req, res, next) {
  try {
    const { id } = req.params;
    const branch = await Branch.findById(id)
      .populate('company', `name mailingName ${FPO_POPULATE_FIELDS}`)
      .populate('fpoId', FPO_POPULATE_FIELDS);

    if (!branch) {
      return errorResponse(res, 'Branch not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((cid) => cid.toString());
      if (!assigned.includes(branch.company._id.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }

      const branchCtx = getUserBranchAuthContext(req);
      if (!branchCtx.canAccessAllBranches && !branchCtx.allowedBranchIds.includes(branch._id.toString())) {
        return errorResponse(
          res,
          'Access denied. You do not have permission to access records for this branch.',
          'FORBIDDEN',
          403
        );
      }
    }

    const enriched = enrichBranchResponse(branch.toObject(), branch.fpoId || branch.company);
    return successResponse(res, { branch: enriched });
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

      const branchCtx = getUserBranchAuthContext(req);
      if (!branchCtx.canAccessAllBranches && !branchCtx.allowedBranchIds.includes(branch._id.toString())) {
        return errorResponse(
          res,
          'Access denied. You do not have permission to manage this branch.',
          'FORBIDDEN',
          403
        );
      }
    }

    const {
      name,
      code,
      strictProfileValidation,
      fpoId,
      fpoCode,
      reSyncFpo,
      hasSeparateGstin,
      address,
      officeAddress,
      communicationAddress,
      city,
      district,
      state,
      country,
      pinCode,
      phone,
      mobile,
      email,
      personalEmail,
      gstRegistrationType,
      gstin,
      stateCode,
      pan,
      gstRegistrationDate,
      logo,
      useFpoLogo,
      isPrimary,
      isDefault,
    } = req.body;

    assertCodeImmutable(branch.code, code, 'Branch');

    const parentCompany = await Company.findById(branch.company);
    const fpoResolution = await resolveFpoCompany(
      req,
      parentCompany,
      fpoId !== undefined ? fpoId : branch.fpoId || branch.company,
      fpoCode
    );
    if (fpoResolution.error) {
      return errorResponse(res, fpoResolution.error, fpoResolution.code, fpoResolution.status);
    }
    const fpoCompany = fpoResolution.fpoCompany;

    // Prevent moving branch across tenant companies via FPO mismatch
    if (fpoCompany && fpoCompany._id.toString() !== branch.company.toString()) {
      return errorResponse(
        res,
        'Cross-company FPO transfer denied: FPO company must match the branch company.',
        'FORBIDDEN',
        403
      );
    }

    const fpoSnapshot = extractFpoProfileSnapshot(fpoCompany);
    const isProfileBranch = Boolean(
      branch.communicationAddress && branch.district && branch.mobile
    );
    const isProfileFlow =
      strictProfileValidation === true ||
      isProfileBranch ||
      fpoId !== undefined ||
      fpoCode !== undefined ||
      officeAddress !== undefined ||
      communicationAddress !== undefined ||
      district !== undefined ||
      mobile !== undefined ||
      personalEmail !== undefined ||
      hasSeparateGstin !== undefined ||
      useFpoLogo !== undefined ||
      logo !== undefined;

    const profileValidation = validateBranchProfileInputs({
      isCreate: false,
      isProfileFlow,
      body: req.body,
      existingBranch: branch,
    });
    if (profileValidation.error) {
      return errorResponse(res, profileValidation.error, 'VALIDATION_ERROR', 400);
    }
    const normalizedProfile = profileValidation.data;

    const nextSeparateGstin =
      hasSeparateGstin !== undefined ? Boolean(hasSeparateGstin) : Boolean(branch.hasSeparateGstin);
    const effectiveState = normalizedProfile.state || branch.state;

    if (isProfileFlow && !nextSeparateGstin) {
      branch.hasSeparateGstin = false;
      branch.gstRegistrationType =
        fpoSnapshot?.gstRegistrationType || (fpoSnapshot?.gstin ? 'Regular' : 'Unregistered');
      branch.gstin = fpoSnapshot?.gstin || '';
      branch.stateCode = fpoSnapshot?.gstin
        ? fpoSnapshot.gstin.slice(0, 2)
        : normalizeIndianState(effectiveState).code || '';
      branch.pan = fpoSnapshot?.pan || branch.pan || '';
      branch.gstRegistrationDate = null;
    } else {
      const targetGstin = gstin !== undefined ? gstin : branch.gstin;
      if (isProfileFlow && nextSeparateGstin && (!targetGstin || !String(targetGstin).trim())) {
        return errorResponse(
          res,
          'Separate state-specific GSTIN is required when separate GSTIN option is enabled.',
          'VALIDATION_ERROR',
          400
        );
      }
      const effectivePan =
        isProfileFlow && fpoSnapshot?.pan ? fpoSnapshot.pan : pan !== undefined ? pan : branch.pan;
      const statValidation = validateBranchStatutoryDetails({
        gstRegistrationType:
          gstRegistrationType !== undefined
            ? gstRegistrationType
            : nextSeparateGstin && targetGstin
              ? 'Regular'
              : branch.gstRegistrationType,
        gstin: targetGstin,
        stateCode: stateCode !== undefined ? stateCode : branch.stateCode,
        pan: effectivePan,
        gstRegistrationDate:
          gstRegistrationDate !== undefined ? gstRegistrationDate : branch.gstRegistrationDate,
        state: effectiveState,
      });
      if (statValidation.error) {
        return errorResponse(res, statValidation.error, 'VALIDATION_ERROR', 400);
      }

      branch.hasSeparateGstin = nextSeparateGstin;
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
    }

    if (name !== undefined) {
      if (!String(name).trim()) {
        return errorResponse(res, 'Branch name cannot be empty.', 'VALIDATION_ERROR', 400);
      }
      branch.name = String(name).trim();
    }

    // Apply FPO-derived snapshot when FPO changed, branch lacks snapshot, or reSyncFpo is requested
    const fpoChanged = fpoCompany && (!branch.fpoId || fpoCompany._id.toString() !== branch.fpoId.toString());
    if (fpoSnapshot && (fpoChanged || reSyncFpo === true || !branch.fpoCode)) {
      branch.fpoId = fpoCompany._id;
      branch.fpoCode = fpoSnapshot.fpoCode;
      branch.fpoName = fpoSnapshot.fpoName;
      branch.registeredUnder = fpoSnapshot.registeredUnder;
      branch.dateOfIncorporation = fpoSnapshot.dateOfIncorporation;
      branch.cinNumber = fpoSnapshot.cinNumber;
      branch.tanNumber = fpoSnapshot.tanNumber;
      branch.pfRegistrationCode = fpoSnapshot.pfRegistrationCode;
      branch.esicRegistrationCode = fpoSnapshot.esicRegistrationCode;
      branch.ptOrganizationNo = fpoSnapshot.ptOrganizationNo;
      branch.ptEmployerNo = fpoSnapshot.ptEmployerNo;
      branch.registeredAddress = fpoSnapshot.registeredAddress;
      if (!branch.pan && fpoSnapshot.pan) {
        branch.pan = fpoSnapshot.pan;
      }
    }

    if (officeAddress !== undefined || address !== undefined) {
      branch.officeAddress = normalizedProfile.officeAddress;
      branch.address = normalizedProfile.address;
    }
    if (communicationAddress !== undefined) {
      branch.communicationAddress = normalizedProfile.communicationAddress;
    }
    if (district !== undefined || city !== undefined) {
      branch.district = normalizedProfile.district;
      branch.city = normalizedProfile.city;
    }
    if (state !== undefined) branch.state = normalizedProfile.state;
    if (country !== undefined) branch.country = normalizedProfile.country || 'India';
    if (pinCode !== undefined) branch.pinCode = normalizedProfile.pinCode;
    if (mobile !== undefined || phone !== undefined) {
      branch.mobile = normalizedProfile.mobile;
      branch.phone = normalizedProfile.phone;
    }
    if (email !== undefined) branch.email = normalizedProfile.email;
    if (personalEmail !== undefined) branch.personalEmail = normalizedProfile.personalEmail;
    if (logo !== undefined || useFpoLogo !== undefined) {
      branch.logo = normalizedProfile.logo;
      branch.useFpoLogo = normalizedProfile.useFpoLogo;
    }
    if (isPrimary !== undefined) branch.isPrimary = !!isPrimary;
    if (isDefault !== undefined) branch.isDefault = !!isDefault;

    branch.updatedBy = req.user._id;
    await branch.save();

    return successResponse(res, { branch: enrichBranchResponse(branch.toObject(), fpoCompany) });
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

      const branchCtx = getUserBranchAuthContext(req);
      if (!branchCtx.canAccessAllBranches && !branchCtx.allowedBranchIds.includes(branch._id.toString())) {
        return errorResponse(
          res,
          'Access denied. You do not have permission to manage this branch.',
          'FORBIDDEN',
          403
        );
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

      const branchCtx = getUserBranchAuthContext(req);
      if (!branchCtx.canAccessAllBranches && !branchCtx.allowedBranchIds.includes(branch._id.toString())) {
        return errorResponse(
          res,
          'Access denied. You do not have permission to delete this branch.',
          'FORBIDDEN',
          403
        );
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

        try {
          await AuditLog.create({
            company: branch.company,
            performedBy: req.user?._id || null,
            action: 'BRANCH_DELETED',
            targetType: 'Branch',
            targetId: branch._id,
            targetName: branch.name,
            ipAddress: getClientIp(req),
            details: { code: branch.code, unlinkedVouchers: voucherCount, unlinkedTransactions: transactionCount },
          });
        } catch (auditErr) {
          console.warn('Failed to record AuditLog on branch delete:', auditErr.message);
        }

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

    try {
      await AuditLog.create({
        company: branch.company,
        performedBy: req.user?._id || null,
        action: 'BRANCH_DELETED',
        targetType: 'Branch',
        targetId: branch._id,
        targetName: branch.name,
        ipAddress: getClientIp(req),
        details: { code: branch.code },
      });
    } catch (auditErr) {
      console.warn('Failed to record AuditLog on branch delete:', auditErr.message);
    }

    return successResponse(res, {
      message: `Branch '${branch.name}' (${branch.code}) has been successfully deleted.`,
      branchId: branch._id,
    });
  } catch (err) {
    next(err);
  }
}
