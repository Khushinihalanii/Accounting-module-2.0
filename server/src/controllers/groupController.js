import Group from '../models/Group.js';
import Company from '../models/Company.js';
import { successResponse, errorResponse } from '../utils/response.js';

export async function listGroups(req, res, next) {
  try {
    const { search, status } = req.query;
    const query = {};

    if (status) query.status = status;
    if (search) {
      query.name = { $regex: search, $options: 'i' };
    }

    const groups = await Group.find(query)
      .populate('members', 'name mailingName status currencyCode')
      .sort({ name: 1 });

    return successResponse(res, { groups });
  } catch (err) {
    next(err);
  }
}

export async function createGroup(req, res, next) {
  try {
    const { name, description, members = [] } = req.body;

    if (!name) {
      return errorResponse(res, 'Group name is required.', 'VALIDATION_ERROR', 400);
    }

    const existing = await Group.findOne({ name: name.trim() });
    if (existing) {
      return errorResponse(res, 'A group with this name already exists.', 'DUPLICATE_RECORD', 409);
    }

    // Validate member companies if supplied
    if (Array.isArray(members) && members.length > 0) {
      const validCompanies = await Company.find({ _id: { $in: members } });
      if (validCompanies.length !== members.length) {
        return errorResponse(res, 'One or more specified member companies do not exist.', 'VALIDATION_ERROR', 400);
      }
    }

    const group = new Group({
      name: name.trim(),
      description: description || '',
      members,
      status: 'active',
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await group.save();

    // Link companies back to this group
    if (members.length > 0) {
      await Company.updateMany(
        { _id: { $in: members } },
        { $set: { group: group._id, updatedBy: req.user._id } }
      );
    }

    const populated = await Group.findById(group._id).populate('members', 'name mailingName');
    return successResponse(res, { group: populated }, 201);
  } catch (err) {
    next(err);
  }
}

export async function getGroup(req, res, next) {
  try {
    const { id } = req.params;
    const group = await Group.findById(id).populate('members', 'name mailingName status currencyCode state');

    if (!group) {
      return errorResponse(res, 'Group company not found.', 'NOT_FOUND', 404);
    }

    return successResponse(res, { group });
  } catch (err) {
    next(err);
  }
}

export async function updateGroup(req, res, next) {
  try {
    const { id } = req.params;
    const { name, description, status } = req.body;

    const group = await Group.findById(id);
    if (!group) {
      return errorResponse(res, 'Group not found.', 'NOT_FOUND', 404);
    }

    if (name) group.name = name.trim();
    if (description !== undefined) group.description = description;
    if (status && ['active', 'archived'].includes(status)) group.status = status;

    group.updatedBy = req.user._id;
    await group.save();

    const populated = await Group.findById(group._id).populate('members', 'name mailingName');
    return successResponse(res, { group: populated });
  } catch (err) {
    next(err);
  }
}

export async function addMemberCompany(req, res, next) {
  try {
    const { id } = req.params;
    const { companyId } = req.body;

    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const [group, company] = await Promise.all([
      Group.findById(id),
      Company.findById(companyId),
    ]);

    if (!group) {
      return errorResponse(res, 'Group not found.', 'NOT_FOUND', 404);
    }
    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    // If company is already in this group
    if (group.members.some((m) => m.toString() === company._id.toString())) {
      return errorResponse(res, 'Company is already a member of this group.', 'DUPLICATE_RECORD', 409);
    }

    // If company is already in another group, remove from that group
    if (company.group && company.group.toString() !== group._id.toString()) {
      await Group.findByIdAndUpdate(company.group, {
        $pull: { members: company._id },
      });
    }

    group.members.push(company._id);
    group.updatedBy = req.user._id;
    await group.save();

    company.group = group._id;
    company.updatedBy = req.user._id;
    await company.save();

    const populated = await Group.findById(group._id).populate('members', 'name mailingName');
    return successResponse(res, {
      message: 'Company added to group successfully.',
      group: populated,
    });
  } catch (err) {
    next(err);
  }
}

export async function removeMemberCompany(req, res, next) {
  try {
    const { id, companyId } = req.params;

    const group = await Group.findById(id);
    if (!group) {
      return errorResponse(res, 'Group not found.', 'NOT_FOUND', 404);
    }

    // Removing member company must NOT delete the company or its records
    group.members = group.members.filter((m) => m.toString() !== companyId);
    group.updatedBy = req.user._id;
    await group.save();

    await Company.findByIdAndUpdate(companyId, {
      $set: { group: null, updatedBy: req.user._id },
    });

    const populated = await Group.findById(group._id).populate('members', 'name mailingName');
    return successResponse(res, {
      message: 'Company removed from group successfully.',
      group: populated,
    });
  } catch (err) {
    next(err);
  }
}
