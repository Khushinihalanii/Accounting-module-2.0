import Branch from '../models/Branch.js';
import Company from '../models/Company.js';
import Voucher from '../models/Voucher.js';
import Transaction from '../models/Transaction.js';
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

    const branches = await Branch.find(query).sort({ isPrimary: -1, code: 1 });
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

    const { name, code, address, city, state, country, pinCode, phone, email, isPrimary, isDefault } = req.body;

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
      isPrimary: !!isPrimary,
      isDefault: !!isDefault,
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

    const { name, code, address, city, state, country, pinCode, phone, email, isPrimary, isDefault } = req.body;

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
    if (isPrimary !== undefined) branch.isPrimary = !!isPrimary;
    if (isDefault !== undefined) branch.isDefault = !!isDefault;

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
