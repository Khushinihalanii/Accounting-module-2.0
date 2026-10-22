import Branch from '../models/Branch.js';
import Company from '../models/Company.js';
import { successResponse, errorResponse } from '../utils/response.js';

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

    const { status, search } = req.query;
    const query = { company: companyId };
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } },
      ];
    }

    const branches = await Branch.find(query).sort({ code: 1 });
    return successResponse(res, { branches, companyName: company.name });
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

    const { name, code, address, city, state, country, pinCode, phone, email } = req.body;

    if (!name || !code) {
      return errorResponse(res, 'Branch name and branch code are required.', 'VALIDATION_ERROR', 400);
    }

    const normalizedCode = code.trim().toUpperCase();

    // Check code uniqueness within this company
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

    const branch = new Branch({
      company: companyId,
      name: name.trim(),
      code: normalizedCode,
      address: address || '',
      city: city || '',
      state: state || '',
      country: country || 'India',
      pinCode: pinCode || '',
      phone: phone || '',
      email: email ? email.trim().toLowerCase() : '',
      status: 'active',
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await branch.save();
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
    }

    const { name, code, address, city, state, country, pinCode, phone, email } = req.body;

    if (code) {
      const normalizedCode = code.trim().toUpperCase();
      if (normalizedCode !== branch.code) {
        const existing = await Branch.findOne({
          company: branch.company,
          code: normalizedCode,
          _id: { $ne: branch._id },
        });
        if (existing) {
          return errorResponse(
            res,
            `A branch with code '${normalizedCode}' already exists for this company.`,
            'DUPLICATE_RECORD',
            409
          );
        }
        branch.code = normalizedCode;
      }
    }

    if (name) branch.name = name.trim();
    if (address !== undefined) branch.address = address;
    if (city !== undefined) branch.city = city;
    if (state !== undefined) branch.state = state;
    if (country !== undefined) branch.country = country;
    if (pinCode !== undefined) branch.pinCode = pinCode;
    if (phone !== undefined) branch.phone = phone;
    if (email !== undefined) branch.email = email ? email.trim().toLowerCase() : '';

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
