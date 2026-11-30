import { successResponse, errorResponse } from '../utils/response.js';
import {
  getNextContactCode,
  createContact,
  listContacts,
  getContactById,
  updateContact,
  deleteContact,
  getPartyContacts,
} from '../services/contactService.js';

function resolveCompanyId(req) {
  return (
    req.params.companyId ||
    req.body.companyId ||
    req.query.companyId ||
    req.headers['x-company-id'] ||
    null
  );
}

export async function list(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await listContacts(companyId, req.query);
    return successResponse(res, result.contacts, 'Contacts retrieved successfully', 200, {
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function getById(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !id) {
      return errorResponse(res, 'Company ID and Contact ID are required.', 'VALIDATION_ERROR', 400);
    }
    const contact = await getContactById(companyId, id);
    if (!contact) {
      return errorResponse(res, 'Contact record not found.', 'NOT_FOUND', 404);
    }
    return successResponse(res, contact, 'Contact retrieved successfully');
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const contact = await createContact(companyId, req.body, req.user?._id);
    return successResponse(res, contact, 'Contact created successfully', 201);
  } catch (err) {
    next(err);
  }
}

export async function update(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !id) {
      return errorResponse(res, 'Company ID and Contact ID are required.', 'VALIDATION_ERROR', 400);
    }
    const updated = await updateContact(companyId, id, req.body, req.user?._id);
    return successResponse(res, updated, 'Contact updated successfully');
  } catch (err) {
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !id) {
      return errorResponse(res, 'Company ID and Contact ID are required.', 'VALIDATION_ERROR', 400);
    }
    const result = await deleteContact(companyId, id);
    return successResponse(res, result, 'Contact deleted successfully');
  } catch (err) {
    next(err);
  }
}

export async function getNextCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const nextCode = await getNextContactCode(companyId);
    return successResponse(res, { nextCode }, 'Next contact code generated');
  } catch (err) {
    next(err);
  }
}

export async function getByParty(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { partyId } = req.params;
    if (!companyId || !partyId) {
      return errorResponse(res, 'Company ID and Party ID are required.', 'VALIDATION_ERROR', 400);
    }
    const contacts = await getPartyContacts(companyId, partyId);
    return successResponse(res, contacts, 'Party contacts retrieved successfully');
  } catch (err) {
    next(err);
  }
}
