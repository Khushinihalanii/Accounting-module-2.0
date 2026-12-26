import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import Transaction from '../models/Transaction.js';
import Group from '../models/Group.js';
import User from '../models/User.js';
import Role from '../models/Role.js';
import AuditLog from '../models/AuditLog.js';
import { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import { ensureCompanyAdminRole, provisionCompanyAdminForCompany } from '../services/bootstrapService.js';
import { seedCompanyPredefinedGroups } from '../services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../services/ledgerService.js';
import { getClientIp, isUserDocSuperAdmin } from '../utils/tenantScope.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  PAN_REGEX,
  TAN_REGEX,
  GSTIN_REGEX,
  parseOptionalDate,
  validateLogoInput,
  resolveFpoCode,
} from '../utils/branchProfileUtils.js';
import {
  normalizeCompanyName,
  buildCompanyNameMatchRegex,
  normalizeTaxIdentifier,
  validateCompanyName,
  validateCompanyAddress,
  validateCompanyLocation,
  validateStrictEmailFormat,
  validatePhoneAndMobile,
  validateOptionalWebsite,
} from '../services/companyValidationService.js';
import { listCurrencies, validateAndResolveCompanyCurrency } from '../services/currencyService.js';
import { CompanyDeletionError, checkCompanyDeletion, softDeleteCompany } from '../services/companyDeletionService.js';

export async function listCompanyCurrencies(req, res, next) {
  try {
    const includeInactive = String(req.query.includeInactive || '').toLowerCase() === 'true';
    const data = await listCurrencies({ includeInactive });
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

/**
 * Shared duplicate detector across Company Name, Email, GSTIN, and PAN.
 */
async function findDuplicateCompanyFields({ name, email, gstin, pan, excludeCompanyId = null } = {}) {
  const baseFilter =
    excludeCompanyId && mongoose.Types.ObjectId.isValid(excludeCompanyId)
      ? { _id: { $ne: excludeCompanyId } }
      : {};

  const duplicates = {};
  const checks = [];

  const normName = normalizeCompanyName(name);
  if (normName) {
    const nameRegex = buildCompanyNameMatchRegex(name);
    checks.push(
      Company.findOne({
        ...baseFilter,
        $or: [{ normalizedName: normName }, ...(nameRegex ? [{ name: nameRegex }] : [])],
      })
        .select('_id name')
        .lean()
        .then((hit) => {
          if (hit) duplicates.name = 'A company with this name already exists.';
        })
    );
  }

  const normEmail = String(email || '').trim().toLowerCase();
  if (normEmail) {
    checks.push(
      Company.findOne({ ...baseFilter, email: normEmail })
        .select('_id email')
        .lean()
        .then((hit) => {
          if (hit) duplicates.email = 'This email address is already registered with another company.';
        })
    );
  }

  const normGstin = normalizeTaxIdentifier(gstin);
  if (normGstin) {
    checks.push(
      Company.findOne({ ...baseFilter, gstin: normGstin })
        .select('_id gstin')
        .lean()
        .then((hit) => {
          if (hit) duplicates.gstin = 'This GSTIN is already associated with an existing company.';
        })
    );
  }

  const normPan = normalizeTaxIdentifier(pan);
  if (normPan) {
    checks.push(
      Company.findOne({ ...baseFilter, pan: normPan })
        .select('_id pan')
        .lean()
        .then((hit) => {
          if (hit) duplicates.pan = 'This PAN is already registered.';
        })
    );
  }

  await Promise.all(checks);
  return {
    hasDuplicates: Object.keys(duplicates).length > 0,
    duplicates,
  };
}

function mapCompanyDuplicateKeyError(err) {
  if (!err || err.code !== 11000) return null;
  const field = Object.keys(err.keyPattern || {})[0] || '';
  const msgStr = String(err.message || '').toLowerCase();
  if (field === 'normalizedName' || field === 'name' || msgStr.includes('normalizedname')) {
    return { code: 'DUPLICATE_COMPANY_NAME', message: 'A company with this name already exists.' };
  }
  if (field === 'email' || msgStr.includes('email')) {
    return { code: 'DUPLICATE_COMPANY_EMAIL', message: 'This email address is already registered with another company.' };
  }
  if (field === 'gstin' || msgStr.includes('gstin')) {
    return { code: 'DUPLICATE_COMPANY_GSTIN', message: 'This GSTIN is already associated with an existing company.' };
  }
  if (field === 'pan' || msgStr.includes('pan')) {
    return { code: 'DUPLICATE_COMPANY_PAN', message: 'This PAN is already registered.' };
  }
  return { code: 'DUPLICATE_RECORD', message: 'A duplicate company record already exists.' };
}

export async function checkCompanyDuplicates(req, res, next) {
  try {
    const { name, email, gstin, pan, excludeCompanyId } = req.body || {};
    const result = await findDuplicateCompanyFields({
      name,
      email,
      gstin,
      pan,
      excludeCompanyId,
    });
    return successResponse(res, result);
  } catch (err) {
    next(err);
  }
}

async function generateNextFpoCode() {
  // Codes of deleted companies are not handed out again
  const companies = await Company.find({ fpoCode: /^FPO-\d+$/i }).setOptions({ withDeleted: true }).select('fpoCode').lean();
  let maxSeq = 0;
  for (const c of companies) {
    const m = /^FPO-(\d+)$/i.exec(String(c.fpoCode || ''));
    if (m) {
      const seq = Number.parseInt(m[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `FPO-${String(maxSeq + 1).padStart(3, '0')}`;
}

export async function listCompanies(req, res, next) {
  try {
    const { search, status, page = 1, limit = 50 } = req.query;
    const query = {};

    // Data isolation: Non-super-admins only see companies assigned to them
    if (!req.isSuperAdmin) {
      const assigned = req.user.assignedCompanies || [];
      query._id = { $in: assigned };
    }

    if (typeof status === 'string' && ['active', 'inactive', 'archived'].includes(status)) {
      query.status = status;
    }

    if (typeof search === 'string' && search.trim()) {
      const safeSearch = search.trim().slice(0, 100).replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
      query.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { mailingName: { $regex: safeSearch, $options: 'i' } },
        { city: { $regex: safeSearch, $options: 'i' } },
        { state: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;
    const [companies, total] = await Promise.all([
      Company.find(query)
        .populate('group', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Company.countDocuments(query),
    ]);

    // Enhance each company safely: Super Admin gets admin provisioning info without financial transactions
    const enhancedCompanies = await Promise.all(
      companies.map(async (company) => {
        const compObj = company.toObject();
        compObj.fpoCode = resolveFpoCode(compObj);
        if (req.isSuperAdmin) {
          const compAdminRole = await Role.findOne({
            company: company._id,
            isSystem: true,
            $or: [{ code: 'COMP_ADMIN' }, { key: { $regex: /_company_admin$/i } }],
          })
            .select('_id')
            .lean();
          const adminCount = compAdminRole
            ? await User.countDocuments({
              assignedCompanies: company._id,
              roles: compAdminRole._id,
              status: 'active',
            })
            : 0;
          compObj.companyAdminCount = adminCount;
          compObj.branchCount = null;
          compObj.lastEntryDate = null;
        } else {
          const [branchCount, lastTx] = await Promise.all([
            Branch.countDocuments({ company: company._id, status: 'active' }),
            Transaction.findOne({ company: company._id, status: 'posted' })
              .sort({ date: -1 })
              .select('date'),
          ]);
          compObj.branchCount = branchCount;
          compObj.lastEntryDate = lastTx ? lastTx.date : null;
        }
        return compObj;
      })
    );

    return successResponse(res, {
      companies: enhancedCompanies,
      pagination: {
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        total,
        pages: Math.ceil(total / parseInt(limit, 10)),
      },
    });
  } catch (err) {
    next(err);
  }
}

const COMPANY_SELECTOR_FIELDS = [
  'name', 'mailingName', 'status', 'address', 'city', 'state', 'country', 'pinCode', 'gstin', 'gstRegistrationType',
  'financialYearFrom', 'booksBeginningFrom', 'currencyCode', 'currencySymbol', 'currencyFormalName', 'decimalPlaces',
  'wordRepresentingAmountAfterDecimal', 'decimalPlacesForAmountInWords', 'suffixSymbolToAmount',
  'addSpaceBetweenAmountAndSymbol', 'showAmountInMillions',
].join(' ');

/** Company selector of a user without company permissions: only the companies assigned to that user. */
export async function listOwnCompanies(req, res, next) {
  try {
    const companies = await Company.find({ _id: { $in: req.user.assignedCompanies || [] } })
      .select(COMPANY_SELECTOR_FIELDS)
      .sort({ createdAt: -1 })
      .lean();
    return successResponse(res, {
      companies,
      pagination: { page: 1, limit: companies.length, total: companies.length, pages: 1 },
    });
  } catch (err) {
    next(err);
  }
}

export async function createCompany(req, res, next) {
  try {
    const hasCreatePerm =
      req.isSuperAdmin ||
      (Array.isArray(req.userPermissions) &&
        req.userPermissions.includes('companies.create') &&
        !(req.revokedPermissions instanceof Set && req.revokedPermissions.has('companies.create')));

    if (!hasCreatePerm) {
      return errorResponse(
        res,
        'Forbidden. Required permission: companies.create.',
        'FORBIDDEN',
        403
      );
    }

    const {
      name,
      mailingName,
      address,
      country,
      state,
      city,
      pinCode,
      postOffice,
      mobileCountryCode,
      phone,
      mobile,
      fax,
      email,
      website,
      whatsapp,
      financialYearFrom,
      booksBeginningFrom,
      currencyCode = 'INR',
      currencySymbol,
      currencyFormalName,
      decimalPlaces,
      wordRepresentingAmountAfterDecimal,
      decimalPlacesForAmountInWords,
      suffixSymbolToAmount,
      addSpaceBetweenAmountAndSymbol,
      showAmountInMillions,
      group,
      legalName,
      pan,
      gstRegistrationType,
      gstin,
      fpoCode,
      registeredUnder,
      dateOfIncorporation,
      cinNumber,
      tanNumber,
      pfRegistrationCode,
      esicRegistrationCode,
      ptOrganizationNo,
      ptEmployerNo,
      logo,
    } = req.body || {};

    // 1. Strict Company Name & Duplicate Check
    const nameCheck = validateCompanyName(name);
    if (!nameCheck.valid) {
      return errorResponse(res, nameCheck.message, 'VALIDATION_ERROR', 400);
    }
    const cleanName = nameCheck.value;
    const cleanNormalizedName = nameCheck.normalized;
    const nameDup = await findDuplicateCompanyFields({ name: cleanName });
    if (nameDup.hasDuplicates) {
      return errorResponse(res, nameDup.duplicates.name, 'DUPLICATE_COMPANY_NAME', 409, { field: 'name' });
    }
    const cleanMailingName = mailingName && String(mailingName).trim() ? String(mailingName).trim().replace(/\s+/g, ' ') : cleanName;

    // 2. Mandatory Registered Address
    const addressCheck = validateCompanyAddress(address);
    if (!addressCheck.valid) {
      return errorResponse(res, addressCheck.message, 'VALIDATION_ERROR', 400);
    }

    // 3. Country, State, City & Independent PIN / Postal Code Validation
    const locationCheck = validateCompanyLocation({
      country,
      state,
      city,
      pinCode,
      postOffice,
    });
    if (!locationCheck.valid) {
      return errorResponse(res, locationCheck.message, locationCheck.code || 'VALIDATION_ERROR', 400);
    }
    const {
      country: cleanCountry,
      state: cleanState,
      city: cleanCity,
      pinCode: cleanPinCode,
      postOffice: cleanPostOffice,
    } = locationCheck.values;

    // 4. Phone & Mobile Number Validation
    const phoneCheck = validatePhoneAndMobile({
      country: cleanCountry,
      mobileCountryCode,
      mobile,
      phone,
      fax,
      whatsapp,
      requireMobile: true,
    });
    if (!phoneCheck.valid) {
      return errorResponse(res, phoneCheck.message, 'VALIDATION_ERROR', 400);
    }

    // 5. Website format validation
    const websiteCheck = validateOptionalWebsite(website);
    if (!websiteCheck.valid) {
      return errorResponse(res, websiteCheck.message, 'VALIDATION_ERROR', 400);
    }

    // 6. Strict Email Format & Duplicate Email Check
    const emailCheck = validateStrictEmailFormat(email);
    if (!emailCheck.valid) {
      return errorResponse(res, emailCheck.message, 'VALIDATION_ERROR', 400);
    }
    const normalizedEmail = emailCheck.normalized;
    const emailDup = await findDuplicateCompanyFields({ email: normalizedEmail });
    if (emailDup.hasDuplicates) {
      return errorResponse(
        res,
        emailDup.duplicates.email,
        'DUPLICATE_COMPANY_EMAIL',
        409,
        { field: 'email' }
      );
    }

    // 7. Financial Year & Books Beginning Dates
    if (!financialYearFrom || !booksBeginningFrom) {
      return errorResponse(
        res,
        'Both financial year start date and books beginning date are required.',
        'VALIDATION_ERROR',
        400
      );
    }

    const fyDate = new Date(financialYearFrom);
    const booksDate = new Date(booksBeginningFrom);

    if (isNaN(fyDate.getTime()) || isNaN(booksDate.getTime())) {
      return errorResponse(res, 'Invalid financial year or books beginning date format.', 'VALIDATION_ERROR', 400);
    }

    if (booksDate < fyDate) {
      return errorResponse(
        res,
        'Books beginning date cannot precede the financial year start date.',
        'VALIDATION_ERROR',
        400
      );
    }

    // 8. Currency Master Validation & Sync
    const currencyCheck = await validateAndResolveCompanyCurrency({
      currencyCode,
      currencySymbol,
      currencyFormalName,
      decimalPlaces,
      wordRepresentingAmountAfterDecimal,
    });
    if (!currencyCheck.valid) {
      return errorResponse(res, currencyCheck.message, currencyCheck.code, currencyCheck.status || 400);
    }
    const resolvedCurrency = currencyCheck.currency;

    // Statutory and Tax validations
    let cleanPan = normalizeTaxIdentifier(pan);
    const cleanGstType = (gstRegistrationType || 'Unregistered').trim();
    let cleanGstin = normalizeTaxIdentifier(gstin);
    const cleanLegalName = legalName !== undefined ? legalName.trim() : (mailingName || name).trim();

    if (cleanPan && !PAN_REGEX.test(cleanPan)) {
      return errorResponse(res, 'Invalid PAN format. Must be 10 alphanumeric characters (e.g. ABCDE1234F).', 'VALIDATION_ERROR', 400);
    }

    if (['Regular', 'Composition', 'SEZ'].includes(cleanGstType)) {
      if (!cleanGstin) {
        return errorResponse(res, `GSTIN is mandatory for GST Registration Type '${cleanGstType}'.`, 'VALIDATION_ERROR', 400);
      }
    } else if (cleanGstType === 'Unregistered') {
      cleanGstin = '';
    }

    if (cleanGstin) {
      if (!GSTIN_REGEX.test(cleanGstin)) {
        return errorResponse(res, 'Invalid GSTIN format. Must be 15 alphanumeric characters (e.g. 27ABCDE1234F1Z5).', 'VALIDATION_ERROR', 400);
      }
      const panFromGstin = cleanGstin.substring(2, 12);
      if (!cleanPan) {
        cleanPan = panFromGstin;
      } else if (cleanPan !== panFromGstin) {
        return errorResponse(res, `PAN (${cleanPan}) does not match the PAN in GSTIN (${panFromGstin}).`, 'VALIDATION_ERROR', 400);
      }
    }

    if (cleanGstin || cleanPan) {
      const taxDup = await findDuplicateCompanyFields({ gstin: cleanGstin, pan: cleanPan });
      if (taxDup.duplicates.gstin) {
        return errorResponse(res, taxDup.duplicates.gstin, 'DUPLICATE_COMPANY_GSTIN', 409, { field: 'gstin' });
      }
      if (taxDup.duplicates.pan) {
        return errorResponse(res, taxDup.duplicates.pan, 'DUPLICATE_COMPANY_PAN', 409, { field: 'pan' });
      }
    }

    const cleanTan = tanNumber ? String(tanNumber).trim().toUpperCase() : '';
    if (cleanTan && !TAN_REGEX.test(cleanTan)) {
      return errorResponse(res, 'Invalid TAN format. Must be 10 alphanumeric characters (e.g. ABCD12345E).', 'VALIDATION_ERROR', 400);
    }

    const parsedIncorp = parseOptionalDate(dateOfIncorporation);
    if (!parsedIncorp.valid) {
      return errorResponse(res, 'Invalid Date of Incorporation format.', 'VALIDATION_ERROR', 400);
    }

    const logoCheck = validateLogoInput(logo);
    if (!logoCheck.valid) {
      return errorResponse(res, logoCheck.message, 'VALIDATION_ERROR', 400);
    }

    const resolvedFpoCode = fpoCode && String(fpoCode).trim() ? String(fpoCode).trim().toUpperCase() : await generateNextFpoCode();

    // Validate group if assigned
    if (group) {
      const groupDoc = await Group.findById(group);
      if (!groupDoc) {
        return errorResponse(res, 'Specified Group Company does not exist.', 'VALIDATION_ERROR', 400);
      }
    }

    // Validate optional initial Company Admin payload BEFORE creating company
    const rawInitial = req.body.initialAdmin && typeof req.body.initialAdmin === 'object' ? req.body.initialAdmin : {};
    const initAdminName = (rawInitial.name ?? req.body.adminName ?? '').toString().trim();
    const initAdminEmail = (rawInitial.email ?? req.body.adminEmail ?? '').toString().trim().toLowerCase();
    const initAdminPassword = (rawInitial.password ?? req.body.adminPassword ?? '').toString();
    const initAdminUserId = (rawInitial.userId ?? req.body.adminUserId ?? '').toString().trim();

    const wantsNewInitialAdmin = Boolean(initAdminEmail || initAdminPassword || initAdminName);
    let existingAssignAdmin = null;

    if (!req.isSuperAdmin && (initAdminUserId || wantsNewInitialAdmin)) {
      return errorResponse(
        res,
        'Forbidden. Only Super Admin can provision initial Company Admin accounts.',
        'FORBIDDEN',
        403
      );
    }

    if (initAdminUserId) {
      if (!mongoose.Types.ObjectId.isValid(initAdminUserId)) {
        return errorResponse(res, 'Invalid initial Company Admin user ID.', 'VALIDATION_ERROR', 400);
      }
      existingAssignAdmin = await User.findById(initAdminUserId).populate('roles', 'key');
      if (!existingAssignAdmin) {
        return errorResponse(res, 'Selected initial Company Admin user does not exist.', 'NOT_FOUND', 404);
      }
      if (isUserDocSuperAdmin(existingAssignAdmin)) {
        return errorResponse(
          res,
          'A Super Admin account cannot be assigned as a Company Admin.',
          'FORBIDDEN',
          403
        );
      }
    } else if (wantsNewInitialAdmin) {
      if (!initAdminName) {
        return errorResponse(res, 'Initial Company Admin full name is required.', 'VALIDATION_ERROR', 400);
      }
      if (!initAdminEmail || !/^\S+@\S+\.\S+$/.test(initAdminEmail)) {
        return errorResponse(res, 'A valid email address is required for the initial Company Admin.', 'VALIDATION_ERROR', 400);
      }
      const settings = await getOrCreateGlobalSettings();
      const minPwdLen = settings?.security?.enforcePasswordMinLength || 8;
      if (!initAdminPassword || initAdminPassword.length < minPwdLen) {
        return errorResponse(
          res,
          `Initial Company Admin password must be at least ${minPwdLen} characters long.`,
          'VALIDATION_ERROR',
          400
        );
      }
      const duplicateUser = await User.findOne({ email: initAdminEmail });
      if (duplicateUser) {
        return errorResponse(
          res,
          `A user with email "${initAdminEmail}" already exists.`,
          'DUPLICATE_RECORD',
          409
        );
      }
    }

    const company = new Company({
      name: cleanName,
      normalizedName: cleanNormalizedName,
      mailingName: cleanMailingName,
      legalName: cleanLegalName || cleanMailingName,
      pan: cleanPan,
      gstRegistrationType: cleanGstType,
      gstin: cleanGstin,
      fpoCode: resolvedFpoCode,
      registeredUnder: registeredUnder ? String(registeredUnder).trim() : '',
      dateOfIncorporation: parsedIncorp.value,
      cinNumber: cinNumber ? String(cinNumber).trim().toUpperCase() : '',
      tanNumber: cleanTan,
      pfRegistrationCode: pfRegistrationCode ? String(pfRegistrationCode).trim() : '',
      esicRegistrationCode: esicRegistrationCode ? String(esicRegistrationCode).trim() : '',
      ptOrganizationNo: ptOrganizationNo ? String(ptOrganizationNo).trim() : '',
      ptEmployerNo: ptEmployerNo ? String(ptEmployerNo).trim() : '',
      logo: logoCheck.value,
      address: addressCheck.value,
      country: cleanCountry,
      state: cleanState,
      city: cleanCity,
      pinCode: cleanPinCode,
      postOffice: cleanPostOffice,
      mobileCountryCode: phoneCheck.values.mobileCountryCode,
      phone: phoneCheck.values.phone,
      mobile: phoneCheck.values.mobile,
      fax: phoneCheck.values.fax,
      email: normalizedEmail,
      website: websiteCheck.value,
      whatsapp: phoneCheck.values.whatsapp,
      financialYearFrom: fyDate,
      booksBeginningFrom: booksDate,
      currencyCode: resolvedCurrency.currencyCode,
      currencySymbol: resolvedCurrency.currencySymbol,
      currencyFormalName: resolvedCurrency.currencyFormalName,
      decimalPlaces: resolvedCurrency.decimalPlaces,
      wordRepresentingAmountAfterDecimal: resolvedCurrency.wordRepresentingAmountAfterDecimal,
      decimalPlacesForAmountInWords:
        decimalPlacesForAmountInWords !== undefined && decimalPlacesForAmountInWords !== ''
          ? Math.min(4, Math.max(0, Number.parseInt(decimalPlacesForAmountInWords, 10) || 2))
          : resolvedCurrency.decimalPlaces,
      suffixSymbolToAmount: Boolean(suffixSymbolToAmount),
      addSpaceBetweenAmountAndSymbol: addSpaceBetweenAmountAndSymbol !== undefined ? Boolean(addSpaceBetweenAmountAndSymbol) : true,
      showAmountInMillions: Boolean(showAmountInMillions),
      group: group || null,
      status: 'active',
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    try {
      await company.save();
    } catch (saveErr) {
      const dupErr = mapCompanyDuplicateKeyError(saveErr);
      if (dupErr) {
        return errorResponse(res, dupErr.message, dupErr.code, 409);
      }
      throw saveErr;
    }

    // Automatically initialize standard 28 Tally predefined accounting groups and default ledgers for this company
    try {
      await seedCompanyPredefinedGroups(company._id);
      await seedCompanyPredefinedLedgers(company._id);
    } catch (seedErr) {
      console.error('[CompanyController] Failed to seed accounting masters for company:', seedErr.message);
    }

    // Automatically provision the dedicated fixed Company Admin system role for this company
    const companyAdminRole = await ensureCompanyAdminRole(company._id, company.name, req.user._id);

    // Optionally create or assign the initial Company Admin user
    let initialAdminUser = null;
    let temporaryPassword = null;
    if (existingAssignAdmin) {
      const existingConflict = await User.findOne({
        _id: { $ne: existingAssignAdmin._id },
        assignedCompanies: company._id,
        roles: companyAdminRole._id,
        status: 'active',
      })
        .select('email')
        .lean();
      if (existingConflict) {
        return errorResponse(
          res,
          `Company already has an active Company Admin (${existingConflict.email}).`,
          'DUPLICATE_COMPANY_ADMIN',
          409
        );
      }
      existingAssignAdmin.roles = Array.from(
        new Set([...(existingAssignAdmin.roles || []).map((r) => (r._id || r).toString()), companyAdminRole._id.toString()])
      );
      existingAssignAdmin.assignedCompanies = Array.from(
        new Set([...(existingAssignAdmin.assignedCompanies || []).map((c) => c.toString()), company._id.toString()])
      );
      existingAssignAdmin.allBranchesAccess = true;
      existingAssignAdmin.dataAccessScope = 'all_branches';
      existingAssignAdmin.tokenVersion = Number(existingAssignAdmin.tokenVersion || 0) + 1;
      await existingAssignAdmin.save();
      company.adminSetupStatus = 'provisioned';
      company.adminSetupEmail = existingAssignAdmin.email;
      await company.save();
      initialAdminUser = await User.findById(existingAssignAdmin._id).populate('roles', 'name key code isSystem company');
    } else if (wantsNewInitialAdmin) {
      const createdAdmin = new User({
        name: initAdminName,
        email: initAdminEmail,
        passwordHash: initAdminPassword,
        roles: [companyAdminRole._id],
        assignedCompanies: [company._id],
        allBranchesAccess: true,
        dataAccessScope: 'all_branches',
        mustChangePassword: Boolean(rawInitial.mustChangePassword),
        status: 'active',
      });
      await createdAdmin.save();
      company.adminSetupStatus = 'provisioned';
      company.adminSetupEmail = createdAdmin.email;
      await company.save();
      initialAdminUser = await User.findById(createdAdmin._id).populate('roles', 'name key code isSystem company');
    } else {
      // Auto-provision from the company email if present, or mark pending_email without inventing emails
      const prov = await provisionCompanyAdminForCompany({
        company,
        requirePasswordChange: true,
        actorId: req.user._id,
        clientIp: getClientIp(req),
      });
      initialAdminUser = prov.user || null;
      temporaryPassword = prov.temporaryPassword || null;
      company.adminSetupStatus = prov.status === 'provisioned' ? 'provisioned' : 'pending_email';
      company.adminSetupEmail = initialAdminUser?.email || '';
    }

    await AuditLog.create({
      action: 'COMPANY_CREATED',
      targetType: 'Company',
      targetId: company._id,
      targetName: company.name,
      company: company._id,
      performedBy: req.user._id,
      details: {
        companyAdminRoleId: companyAdminRole._id,
        companyAdminRoleKey: companyAdminRole.key,
        initialAdminEmail: initialAdminUser?.email || null,
        adminSetupStatus: company.adminSetupStatus,
      },
      ipAddress: getClientIp(req),
    });

    // If a group was specified, automatically register this company into the group members list
    if (group) {
      await Group.findByIdAndUpdate(group, {
        $addToSet: { members: company._id },
      });
    }

    // Grant the creating non-SuperAdmin user access to the newly created company
    if (!req.isSuperAdmin) {
      await User.updateOne(
        { _id: req.user._id },
        { $addToSet: { assignedCompanies: company._id } }
      );
    }

    const populated = await Company.findById(company._id).populate('group', 'name');
    const compObj = populated.toObject();
    compObj.branchCount = req.isSuperAdmin ? null : 0;
    compObj.lastEntryDate = null;
    compObj.companyAdminCount = initialAdminUser ? 1 : 0;

    if (temporaryPassword) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
    }

    return successResponse(
      res,
      {
        company: compObj,
        companyAdminRole,
        initialAdminUser,
        ...(temporaryPassword ? { temporaryPassword } : {}),
      },
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function getCompany(req, res, next) {
  try {
    const { id } = req.params;
    const company = await Company.findById(id).populate('group', 'name');

    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    // Access authorization check
    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((cid) => cid.toString());
      if (!assigned.includes(company._id.toString())) {
        return errorResponse(res, 'Access denied to this company record.', 'FORBIDDEN', 403);
      }
    }

    const compObj = company.toObject();
    compObj.fpoCode = resolveFpoCode(compObj);
    if (req.isSuperAdmin) {
      compObj.branchCount = null;
      compObj.lastEntryDate = null;
    } else {
      const [branchCount, lastTx] = await Promise.all([
        Branch.countDocuments({ company: company._id, status: 'active' }),
        Transaction.findOne({ company: company._id, status: 'posted' })
          .sort({ date: -1 })
          .select('date'),
      ]);
      compObj.branchCount = branchCount;
      compObj.lastEntryDate = lastTx ? lastTx.date : null;
    }

    if (req.isSuperAdmin) {
      compObj.auditLogs = await AuditLog.find({
        action: { $in: ['COMPANY_UPDATED', 'COMPANY_STATUS_CHANGED'] },
        targetId: company._id,
      })
        .populate('performedBy', 'name email')
        .sort({ createdAt: -1 })
        .limit(15)
        .lean();
    }

    return successResponse(res, { company: compObj });
  } catch (err) {
    next(err);
  }
}

export async function updateCompany(req, res, next) {
  try {
    // Strictly Super Admin only — normal company editing is locked
    if (!req.isSuperAdmin) {
      return errorResponse(
        res,
        'Access denied. Company records cannot be edited after creation except via controlled Super Admin action.',
        'FORBIDDEN',
        403
      );
    }

    const { id } = req.params;
    const company = await Company.findById(id);

    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    // Snapshot previous values for audit log diff
    const trackedFields = [
      'name',
      'mailingName',
      'legalName',
      'fpoCode',
      'registeredUnder',
      'dateOfIncorporation',
      'cinNumber',
      'tanNumber',
      'pfRegistrationCode',
      'esicRegistrationCode',
      'ptOrganizationNo',
      'ptEmployerNo',
      'pan',
      'gstRegistrationType',
      'gstin',
      'address',
      'country',
      'state',
      'city',
      'pinCode',
      'postOffice',
      'mobileCountryCode',
      'phone',
      'mobile',
      'fax',
      'email',
      'website',
      'whatsapp',
      'financialYearFrom',
      'booksBeginningFrom',
      'currencyCode',
      'currencySymbol',
      'currencyFormalName',
      'decimalPlaces',
      'group',
    ];
    const previousSnapshot = {};
    for (const f of trackedFields) {
      const val = company[f];
      previousSnapshot[f] = val instanceof Date ? val.toISOString().split('T')[0] : val ? String(val) : '';
    }

    const {
      name,
      mailingName,
      address,
      country,
      state,
      city,
      pinCode,
      postOffice,
      mobileCountryCode,
      phone,
      mobile,
      fax,
      email,
      website,
      whatsapp,
      financialYearFrom,
      booksBeginningFrom,
      currencyCode,
      currencySymbol,
      currencyFormalName,
      decimalPlaces,
      wordRepresentingAmountAfterDecimal,
      decimalPlacesForAmountInWords,
      suffixSymbolToAmount,
      addSpaceBetweenAmountAndSymbol,
      showAmountInMillions,
      group,
      legalName,
      pan,
      gstRegistrationType,
      gstin,
      fpoCode,
      registeredUnder,
      dateOfIncorporation,
      cinNumber,
      tanNumber,
      pfRegistrationCode,
      esicRegistrationCode,
      ptOrganizationNo,
      ptEmployerNo,
      logo,
    } = req.body;

    if (name !== undefined) {
      const nameCheck = validateCompanyName(name);
      if (!nameCheck.valid) {
        return errorResponse(res, nameCheck.message, 'VALIDATION_ERROR', 400);
      }
      const nameDup = await findDuplicateCompanyFields({
        name: nameCheck.value,
        excludeCompanyId: company._id,
      });
      if (nameDup.hasDuplicates) {
        return errorResponse(res, nameDup.duplicates.name, 'DUPLICATE_COMPANY_NAME', 409, { field: 'name' });
      }
      company.name = nameCheck.value;
      company.normalizedName = nameCheck.normalized;
    }

    if (address !== undefined) {
      const addressCheck = validateCompanyAddress(address);
      if (!addressCheck.valid) {
        return errorResponse(res, addressCheck.message, 'VALIDATION_ERROR', 400);
      }
      company.address = addressCheck.value;
    }

    // Statutory and Tax validations
    let targetPan = pan !== undefined ? normalizeTaxIdentifier(pan) : (company.pan || '');
    const targetGstType = gstRegistrationType !== undefined ? gstRegistrationType.trim() : (company.gstRegistrationType || 'Unregistered');
    let targetGstin = gstin !== undefined ? normalizeTaxIdentifier(gstin) : (company.gstin || '');

    if (targetPan && !PAN_REGEX.test(targetPan)) {
      return errorResponse(res, 'Invalid PAN format. Must be 10 alphanumeric characters (e.g. ABCDE1234F).', 'VALIDATION_ERROR', 400);
    }

    if (['Regular', 'Composition', 'SEZ'].includes(targetGstType)) {
      if (!targetGstin) {
        return errorResponse(res, `GSTIN is mandatory for GST Registration Type '${targetGstType}'.`, 'VALIDATION_ERROR', 400);
      }
    } else if (targetGstType === 'Unregistered') {
      targetGstin = '';
    }

    if (targetGstin) {
      if (!GSTIN_REGEX.test(targetGstin)) {
        return errorResponse(res, 'Invalid GSTIN format. Must be 15 alphanumeric characters (e.g. 27ABCDE1234F1Z5).', 'VALIDATION_ERROR', 400);
      }
      const panFromGstin = targetGstin.substring(2, 12);
      if (!targetPan) {
        targetPan = panFromGstin;
      } else if (targetPan !== panFromGstin) {
        return errorResponse(res, `PAN (${targetPan}) does not match the PAN in GSTIN (${panFromGstin}).`, 'VALIDATION_ERROR', 400);
      }
    }

    if (targetGstin || targetPan) {
      const taxDup = await findDuplicateCompanyFields({
        gstin: targetGstin,
        pan: targetPan,
        excludeCompanyId: company._id,
      });
      if (taxDup.duplicates.gstin) {
        return errorResponse(res, taxDup.duplicates.gstin, 'DUPLICATE_COMPANY_GSTIN', 409, { field: 'gstin' });
      }
      if (taxDup.duplicates.pan) {
        return errorResponse(res, taxDup.duplicates.pan, 'DUPLICATE_COMPANY_PAN', 409, { field: 'pan' });
      }
    }

    if (legalName !== undefined) company.legalName = legalName.trim();
    if (pan !== undefined || targetPan) company.pan = targetPan;
    if (gstRegistrationType !== undefined) company.gstRegistrationType = targetGstType;
    if (gstin !== undefined || targetGstType === 'Unregistered') company.gstin = targetGstin;

    if (tanNumber !== undefined) {
      const cleanTan = String(tanNumber || '').trim().toUpperCase();
      if (cleanTan && !TAN_REGEX.test(cleanTan)) {
        return errorResponse(res, 'Invalid TAN format. Must be 10 alphanumeric characters (e.g. ABCD12345E).', 'VALIDATION_ERROR', 400);
      }
      company.tanNumber = cleanTan;
    }
    if (dateOfIncorporation !== undefined) {
      const parsedIncorp = parseOptionalDate(dateOfIncorporation);
      if (!parsedIncorp.valid) {
        return errorResponse(res, 'Invalid Date of Incorporation format.', 'VALIDATION_ERROR', 400);
      }
      company.dateOfIncorporation = parsedIncorp.value;
    }
    if (logo !== undefined) {
      const logoCheck = validateLogoInput(logo);
      if (!logoCheck.valid) {
        return errorResponse(res, logoCheck.message, 'VALIDATION_ERROR', 400);
      }
      company.logo = logoCheck.value;
    }
    if (fpoCode !== undefined) {
      const cleanFpoCode = String(fpoCode || '').trim().toUpperCase();
      company.fpoCode = cleanFpoCode || (await generateNextFpoCode());
    } else if (!company.fpoCode) {
      company.fpoCode = await generateNextFpoCode();
    }
    if (registeredUnder !== undefined) company.registeredUnder = String(registeredUnder || '').trim();
    if (cinNumber !== undefined) company.cinNumber = String(cinNumber || '').trim().toUpperCase();
    if (pfRegistrationCode !== undefined) company.pfRegistrationCode = String(pfRegistrationCode || '').trim();
    if (esicRegistrationCode !== undefined) company.esicRegistrationCode = String(esicRegistrationCode || '').trim();
    if (ptOrganizationNo !== undefined) company.ptOrganizationNo = String(ptOrganizationNo || '').trim();
    if (ptEmployerNo !== undefined) company.ptEmployerNo = String(ptEmployerNo || '').trim();

    if (mailingName !== undefined) company.mailingName = mailingName.trim() || company.name;

    // Validate Location / PIN Code independently if any location field is updated
    const targetCountry = country !== undefined ? String(country || 'India').trim() : (company.country || 'India');
    const locationChanged =
      country !== undefined ||
      state !== undefined ||
      city !== undefined ||
      pinCode !== undefined ||
      postOffice !== undefined;
    if (locationChanged) {
      const targetState = state !== undefined ? String(state).trim() : (company.state || '');
      const targetCity = city !== undefined ? String(city).trim() : (company.city || '');
      const targetPin = pinCode !== undefined ? String(pinCode).trim() : (company.pinCode || '');
      const targetPo = postOffice !== undefined ? String(postOffice).trim() : (company.postOffice || '');
      const locCheck = validateCompanyLocation({
        country: targetCountry,
        state: targetState,
        city: targetCity,
        pinCode: targetPin,
        postOffice: targetPo,
      });
      if (!locCheck.valid) {
        return errorResponse(res, locCheck.message, locCheck.code || 'VALIDATION_ERROR', 400);
      }
      company.country = locCheck.values.country;
      company.state = locCheck.values.state;
      company.city = locCheck.values.city;
      company.pinCode = locCheck.values.pinCode;
      company.postOffice = locCheck.values.postOffice;
    }

    // Validate Phones if updated
    if (
      mobile !== undefined ||
      phone !== undefined ||
      fax !== undefined ||
      whatsapp !== undefined ||
      mobileCountryCode !== undefined
    ) {
      const targetMobile = mobile !== undefined ? mobile : (company.mobile || '');
      const phoneCheck = validatePhoneAndMobile({
        country: company.country || 'India',
        mobileCountryCode: mobileCountryCode !== undefined ? mobileCountryCode : (company.mobileCountryCode || '+91'),
        mobile: targetMobile,
        phone: phone !== undefined ? phone : (company.phone || ''),
        fax: fax !== undefined ? fax : (company.fax || ''),
        whatsapp: whatsapp !== undefined ? whatsapp : (company.whatsapp || ''),
        requireMobile: false,
      });
      if (!phoneCheck.valid) {
        return errorResponse(res, phoneCheck.message, 'VALIDATION_ERROR', 400);
      }
      company.mobileCountryCode = phoneCheck.values.mobileCountryCode;
      company.mobile = phoneCheck.values.mobile;
      company.phone = phoneCheck.values.phone;
      company.fax = phoneCheck.values.fax;
      company.whatsapp = phoneCheck.values.whatsapp;
    }

    if (email !== undefined && String(email).trim() !== (company.email || '')) {
      const cleanEmail = String(email).trim();
      if (cleanEmail) {
        const emailCheck = validateStrictEmailFormat(cleanEmail);
        if (!emailCheck.valid) {
          return errorResponse(res, emailCheck.message, 'VALIDATION_ERROR', 400);
        }
        const emailDup = await findDuplicateCompanyFields({ email: emailCheck.normalized, excludeCompanyId: company._id });
        if (emailDup.hasDuplicates) {
          return errorResponse(res, emailDup.duplicates.email, 'DUPLICATE_COMPANY_EMAIL', 409, { field: 'email' });
        }
        company.email = emailCheck.normalized;
      } else if (!company.email) {
        company.email = '';
      } else {
        return errorResponse(res, 'Company email cannot be cleared.', 'VALIDATION_ERROR', 400);
      }
    }

    if (website !== undefined) {
      const websiteCheck = validateOptionalWebsite(website);
      if (!websiteCheck.valid) {
        return errorResponse(res, websiteCheck.message, 'VALIDATION_ERROR', 400);
      }
      company.website = websiteCheck.value;
    }

    if (financialYearFrom) {
      company.financialYearFrom = new Date(financialYearFrom);
    }
    if (booksBeginningFrom) {
      company.booksBeginningFrom = new Date(booksBeginningFrom);
    }

    // Validate FY vs Books beginning dates
    if (company.booksBeginningFrom < company.financialYearFrom) {
      return errorResponse(
        res,
        'Books beginning date cannot precede the financial year start date.',
        'VALIDATION_ERROR',
        400
      );
    }

    if (
      currencyCode !== undefined ||
      currencySymbol !== undefined ||
      currencyFormalName !== undefined ||
      decimalPlaces !== undefined ||
      wordRepresentingAmountAfterDecimal !== undefined
    ) {
      const currencyCheck = await validateAndResolveCompanyCurrency({
        currencyCode: currencyCode !== undefined ? currencyCode : company.currencyCode,
        currencySymbol: currencySymbol !== undefined ? currencySymbol : company.currencySymbol,
        currencyFormalName: currencyFormalName !== undefined ? currencyFormalName : company.currencyFormalName,
        decimalPlaces: decimalPlaces !== undefined ? decimalPlaces : company.decimalPlaces,
        wordRepresentingAmountAfterDecimal:
          wordRepresentingAmountAfterDecimal !== undefined
            ? wordRepresentingAmountAfterDecimal
            : company.wordRepresentingAmountAfterDecimal,
      });
      if (!currencyCheck.valid) {
        return errorResponse(res, currencyCheck.message, currencyCheck.code, currencyCheck.status || 400);
      }
      company.currencyCode = currencyCheck.currency.currencyCode;
      company.currencySymbol = currencyCheck.currency.currencySymbol;
      company.currencyFormalName = currencyCheck.currency.currencyFormalName;
      company.decimalPlaces = currencyCheck.currency.decimalPlaces;
      company.wordRepresentingAmountAfterDecimal = currencyCheck.currency.wordRepresentingAmountAfterDecimal;
    }
    if (decimalPlacesForAmountInWords !== undefined) {
      company.decimalPlacesForAmountInWords = Math.min(4, Math.max(0, Number.parseInt(decimalPlacesForAmountInWords, 10) || 2));
    }
    if (suffixSymbolToAmount !== undefined) company.suffixSymbolToAmount = Boolean(suffixSymbolToAmount);
    if (addSpaceBetweenAmountAndSymbol !== undefined) company.addSpaceBetweenAmountAndSymbol = Boolean(addSpaceBetweenAmountAndSymbol);
    if (showAmountInMillions !== undefined) company.showAmountInMillions = Boolean(showAmountInMillions);

    // Handle group membership change
    if (group !== undefined) {
      const oldGroupId = company.group ? company.group.toString() : null;
      const newGroupId = group ? group.toString() : null;

      if (oldGroupId !== newGroupId) {
        if (oldGroupId) {
          await Group.findByIdAndUpdate(oldGroupId, {
            $pull: { members: company._id },
          });
        }
        if (newGroupId) {
          const groupDoc = await Group.findById(newGroupId);
          if (!groupDoc) {
            return errorResponse(res, 'Specified Group Company does not exist.', 'VALIDATION_ERROR', 400);
          }
          await Group.findByIdAndUpdate(newGroupId, {
            $addToSet: { members: company._id },
          });
        }
        company.group = newGroupId || null;
      }
    }

    company.updatedBy = req.user._id;
    try {
      await company.save();
    } catch (saveErr) {
      const dupErr = mapCompanyDuplicateKeyError(saveErr);
      if (dupErr) {
        return errorResponse(res, dupErr.message, dupErr.code, 409);
      }
      throw saveErr;
    }

    // Compute changed fields & persist AuditLog
    const changes = [];
    for (const f of trackedFields) {
      const rawNew = company[f];
      const normalizedNew =
        rawNew instanceof Date ? rawNew.toISOString().split('T')[0] : rawNew ? String(rawNew) : '';
      if (previousSnapshot[f] !== normalizedNew) {
        changes.push({
          field: f,
          previousValue: previousSnapshot[f],
          newValue: normalizedNew,
        });
      }
    }

    await AuditLog.create({
      action: 'COMPANY_UPDATED',
      targetType: 'Company',
      targetId: company._id,
      targetName: company.name,
      company: company._id,
      performedBy: req.user._id,
      details: {
        changesCount: changes.length,
        changes,
        editedAt: new Date().toISOString(),
      },
    });

    const populated = await Company.findById(company._id).populate('group', 'name');
    const compObj = populated.toObject();
    compObj.fpoCode = resolveFpoCode(compObj);
    return successResponse(res, { company: compObj, changes });
  } catch (err) {
    next(err);
  }
}

export async function updateCompanyStatus(req, res, next) {
  try {
    if (!req.isSuperAdmin) {
      return errorResponse(
        res,
        'Access denied. Only Super Admin can archive or restore companies.',
        'FORBIDDEN',
        403
      );
    }

    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'archived'].includes(status)) {
      return errorResponse(res, "Status must be either 'active' or 'archived'.", 'VALIDATION_ERROR', 400);
    }

    const company = await Company.findById(id);
    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    const previousStatus = company.status;
    company.status = status;
    company.updatedBy = req.user._id;
    await company.save();

    await AuditLog.create({
      action: 'COMPANY_STATUS_CHANGED',
      targetType: 'Company',
      targetId: company._id,
      targetName: company.name,
      company: company._id,
      performedBy: req.user._id,
      details: { previousStatus, newStatus: status },
    });

    if (status === 'archived') {
      await User.updateMany(
        { assignedCompanies: company._id },
        { $inc: { tokenVersion: 1 } }
      );
    }

    return successResponse(res, {
      message: `Company status changed to ${status}.`,
      company: { id: company._id, status: company.status },
    });
  } catch (err) {
    next(err);
  }
}

function handleDeletionError(res, err, next) {
  if (err instanceof CompanyDeletionError) {
    return errorResponse(res, err.message, err.code, err.statusCode, err.details);
  }
  return next(err);
}

export async function getCompanyDeletionCheck(req, res, next) {
  try {
    return successResponse(res, await checkCompanyDeletion(req.params.id));
  } catch (err) {
    return handleDeletionError(res, err, next);
  }
}

export async function deleteCompany(req, res, next) {
  try {
    const result = await softDeleteCompany({
      companyId: req.params.id,
      actorId: req.user._id,
      ipAddress: getClientIp(req),
    });
    return successResponse(res, { message: `Company "${result.name}" was deleted.`, ...result });
  } catch (err) {
    return handleDeletionError(res, err, next);
  }
}

export async function provisionCompanyAdmin(req, res, next) {
  try {
    const { id } = req.params;
    const { email, name, password } = req.body || {};

    const company = await Company.findById(id);
    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }
    if (company.status !== 'active') {
      return errorResponse(res, 'Cannot provision Company Admin for an inactive/archived company.', 'VALIDATION_ERROR', 400);
    }

    const candidateEmail = (email || company.email || '').trim().toLowerCase();
    if (!candidateEmail || !/^\S+@\S+\.\S+$/.test(candidateEmail)) {
      return errorResponse(
        res,
        'A valid company or administrator email address is required to complete provisioning.',
        'VALIDATION_ERROR',
        400
      );
    }

    if (password !== undefined && password !== null && password !== '') {
      const settings = await getOrCreateGlobalSettings();
      const minPwdLen = settings?.security?.enforcePasswordMinLength || 8;
      if (String(password).length < minPwdLen) {
        return errorResponse(
          res,
          `Password must be at least ${minPwdLen} characters long.`,
          'VALIDATION_ERROR',
          400
        );
      }
    }

    const result = await provisionCompanyAdminForCompany({
      company,
      emailOverride: candidateEmail,
      nameOverride: name || `${company.name} Admin`,
      passwordOverride: password || null,
      requirePasswordChange: true,
      actorId: req.user._id,
      clientIp: getClientIp(req),
    });

    if (result.status === 'already_provisioned') {
      return errorResponse(
        res,
        `Company already has an active Company Admin (${result.user?.email}). Duplicate Company Admin accounts are prevented.`,
        'DUPLICATE_COMPANY_ADMIN',
        409
      );
    }

    if (result.status === 'email_conflict') {
      return errorResponse(
        res,
        `A user with email "${result.conflictEmail}" already exists.`,
        'DUPLICATE_RECORD',
        409
      );
    }

    if (result.temporaryPassword) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
    }

    return successResponse(
      res,
      {
        message: `Company Admin provisioned for "${company.name}".`,
        user: result.user,
        companyAdminRole: result.companyAdminRole,
        ...(result.temporaryPassword ? { temporaryPassword: result.temporaryPassword } : {}),
        mustChangePassword: true,
      },
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function getLastEntryDate(req, res, next) {
  try {
    const { id } = req.params;
    const company = await Company.findById(id);

    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((cid) => cid.toString());
      if (!assigned.includes(company._id.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }
    }

    const lastTransaction = await Transaction.findOne({
      company: company._id,
      status: 'posted',
    })
      .sort({ date: -1 })
      .select('date type referenceNumber description');

    return successResponse(res, {
      companyId: company._id,
      lastEntryDate: lastTransaction ? lastTransaction.date : null,
      transaction: lastTransaction || null,
      displayText: lastTransaction
        ? new Date(lastTransaction.date).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
        : 'No entries yet',
    });
  } catch (err) {
    next(err);
  }
}
