import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import Transaction from '../models/Transaction.js';
import Group from '../models/Group.js';
import AuditLog from '../models/AuditLog.js';
import { seedCompanyPredefinedGroups } from '../services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../services/ledgerService.js';
import { successResponse, errorResponse } from '../utils/response.js';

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

    // Enhance each company with live branchCount and lastEntryDate derived from transactions
    const enhancedCompanies = await Promise.all(
      companies.map(async (company) => {
        const [branchCount, lastTx] = await Promise.all([
          Branch.countDocuments({ company: company._id, status: 'active' }),
          Transaction.findOne({ company: company._id, status: 'posted' })
            .sort({ date: -1 })
            .select('date'),
        ]);

        const compObj = company.toObject();
        compObj.branchCount = branchCount;
        compObj.lastEntryDate = lastTx ? lastTx.date : null;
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

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export async function createCompany(req, res, next) {
  try {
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

    // Validate group if assigned
    if (group) {
      const groupDoc = await Group.findById(group);
      if (!groupDoc) {
        return errorResponse(res, 'Specified Group Company does not exist.', 'VALIDATION_ERROR', 400);
      }
    }

    const company = new Company({
      name: name.trim(),
      mailingName: (mailingName || name).trim(),
      legalName: cleanLegalName,
      pan: cleanPan,
      gstRegistrationType: cleanGstType,
      gstin: cleanGstin,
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

    // If a group was specified, automatically register this company into the group members list
    if (group) {
      await Group.findByIdAndUpdate(group, {
        $addToSet: { members: company._id },
      });
    }

    // Auto-assign created company to the creator if not Super Admin so they immediately retain access
    if (!req.isSuperAdmin) {
      await req.user.updateOne({
        $addToSet: { assignedCompanies: company._id },
      });
    }

    const populated = await Company.findById(company._id).populate('group', 'name');
    const compObj = populated.toObject();
    compObj.branchCount = 0;
    compObj.lastEntryDate = null;

    return successResponse(res, { company: compObj }, 201);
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

    const [branchCount, lastTx] = await Promise.all([
      Branch.countDocuments({ company: company._id, status: 'active' }),
      Transaction.findOne({ company: company._id, status: 'posted' })
        .sort({ date: -1 })
        .select('date'),
    ]);

    const compObj = company.toObject();
    compObj.branchCount = branchCount;
    compObj.lastEntryDate = lastTx ? lastTx.date : null;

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
    return successResponse(res, { company: populated, changes });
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

    return successResponse(res, {
      message: `Company status changed to ${status}.`,
      company: { id: company._id, status: company.status },
    });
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
