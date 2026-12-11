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

async function generateNextFpoCode() {
  const companies = await Company.find({ fpoCode: /^FPO-\d+$/i }).select('fpoCode').lean();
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

    if (status) {
      query.status = status;
    }

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { mailingName: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } },
        { state: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const [companies, total] = await Promise.all([
      Company.find(query)
        .populate('group', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit, 10)),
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
      phone,
      mobile,
      fax,
      email,
      website,
      whatsapp,
      financialYearFrom,
      booksBeginningFrom,
      currencyCode = 'INR',
      currencySymbol = '₹',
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

    if (!name) {
      return errorResponse(res, 'Company name is required.', 'VALIDATION_ERROR', 400);
    }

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

    // Statutory and Tax validations
    let cleanPan = pan ? pan.trim().toUpperCase() : '';
    const cleanGstType = (gstRegistrationType || 'Unregistered').trim();
    let cleanGstin = gstin ? gstin.trim().toUpperCase() : '';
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
      name: name.trim(),
      mailingName: (mailingName || name).trim(),
      legalName: cleanLegalName,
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
      address: address || '',
      country: country || 'India',
      state: state || '',
      city: city || '',
      pinCode: pinCode || '',
      phone: phone || '',
      mobile: mobile || '',
      fax: fax || '',
      email: email ? email.trim().toLowerCase() : '',
      website: website || '',
      whatsapp: whatsapp || '',
      financialYearFrom: fyDate,
      booksBeginningFrom: booksDate,
      currencyCode: currencyCode.toUpperCase(),
      currencySymbol: currencySymbol || '₹',
      group: group || null,
      status: 'active',
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await company.save();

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
      // Auto-provision from verified company email if present, or mark pending_email without inventing emails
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

    if (name !== undefined && !String(name).trim()) {
      return errorResponse(res, 'Company name cannot be empty.', 'VALIDATION_ERROR', 400);
    }

    // Statutory and Tax validations
    let targetPan = pan !== undefined ? pan.trim().toUpperCase() : (company.pan || '');
    const targetGstType = gstRegistrationType !== undefined ? gstRegistrationType.trim() : (company.gstRegistrationType || 'Unregistered');
    let targetGstin = gstin !== undefined ? gstin.trim().toUpperCase() : (company.gstin || '');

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

    if (name) company.name = name.trim();
    if (mailingName !== undefined) company.mailingName = mailingName.trim();
    if (address !== undefined) company.address = address;
    if (country !== undefined) company.country = country;
    if (state !== undefined) company.state = state;
    if (city !== undefined) company.city = city;
    if (pinCode !== undefined) company.pinCode = pinCode;
    if (phone !== undefined) company.phone = phone;
    if (mobile !== undefined) company.mobile = mobile;
    if (fax !== undefined) company.fax = fax;
    if (email !== undefined) company.email = email.trim().toLowerCase();
    if (website !== undefined) company.website = website;
    if (whatsapp !== undefined) company.whatsapp = whatsapp;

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

    if (currencyCode) company.currencyCode = currencyCode.toUpperCase();
    if (currencySymbol) company.currencySymbol = currencySymbol;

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
    await company.save();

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
        'A valid verified company or administrator email address is required to complete provisioning.',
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
