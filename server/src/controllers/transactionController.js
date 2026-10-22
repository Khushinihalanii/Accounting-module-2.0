import Transaction from '../models/Transaction.js';
import Company from '../models/Company.js';
import { successResponse, errorResponse } from '../utils/response.js';

export async function createTransaction(req, res, next) {
  try {
    const { company, branch, date, type, status, referenceNumber, description } = req.body;

    if (!company) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const companyDoc = await Company.findById(company);
    if (!companyDoc) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
      if (!assigned.includes(company.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }
    }

    const txDate = date ? new Date(date) : new Date();

    const transaction = new Transaction({
      company,
      branch: branch || null,
      date: txDate,
      type: type || 'journal',
      status: status || 'posted',
      referenceNumber: referenceNumber || '',
      description: description || '',
      createdBy: req.user._id,
    });

    await transaction.save();
    return successResponse(res, { transaction }, 201);
  } catch (err) {
    next(err);
  }
}

export async function listTransactions(req, res, next) {
  try {
    const { company, branch, status, limit = 50 } = req.query;

    if (!company) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    if (!req.isSuperAdmin) {
      const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
      if (!assigned.includes(company.toString())) {
        return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
      }
    }

    const query = { company };
    if (branch) query.branch = branch;
    if (status) query.status = status;

    const transactions = await Transaction.find(query)
      .sort({ date: -1 })
      .limit(parseInt(limit, 10));

    return successResponse(res, { transactions });
  } catch (err) {
    next(err);
  }
}
