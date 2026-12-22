import Group from '../models/Group.js';
import Company from '../models/Company.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { resolveAssignedCompanyIds } from '../utils/tenantScope.js';

function escapeRegex(str) {
  return str.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
}

function sanitizeGroupForActor(groupDoc, isSuperAdmin, assignedSet) {
  if (isSuperAdmin || !groupDoc) return groupDoc;
  const obj = typeof groupDoc.toObject === 'function' ? groupDoc.toObject() : { ...groupDoc };
  if (Array.isArray(obj.members)) {
    obj.members = obj.members.filter((m) => {
      const mId = m && typeof m === 'object' ? String(m._id || m) : String(m);
      return assignedSet.has(mId);
    });
  }
  return obj;
}

export async function listGroups(req, res, next) {
  try {
    const { search, status } = req.query;
    const query = {};
    const assignedCompanyIds = resolveAssignedCompanyIds(req.user);
    const assignedSet = new Set(assignedCompanyIds);

    if (!req.isSuperAdmin) {
      if (assignedCompanyIds.length === 0) {
        return successResponse(res, { groups: [] });
      }
      query.members = { $in: assignedCompanyIds };
    }

    if (typeof status === 'string' && ['active', 'inactive'].includes(status)) {
      query.status = status;
    }
    if (typeof search === 'string' && search.trim()) {
      const safeRegex = escapeRegex(search.trim().slice(0, 100));
      query.$or = [
        { name: { $regex: safeRegex, $options: 'i' } },
        { mailingName: { $regex: safeRegex, $options: 'i' } },
        { state: { $regex: safeRegex, $options: 'i' } },
        { city: { $regex: safeRegex, $options: 'i' } },
      ];
    }

    const groups = await Group.find(query)
      .populate('members', 'name mailingName city state status currencyCode currencySymbol financialYearFrom')
      .sort({ name: 1 });

    const scopedGroups = req.isSuperAdmin
      ? groups
      : groups.map((g) => sanitizeGroupForActor(g, false, assignedSet));

    return successResponse(res, { groups: scopedGroups });
  } catch (err) {
    next(err);
  }
}

export async function createGroup(req, res, next) {
  try {
    const {
      name,
      mailingName,
      address,
      country = 'India',
      state = '',
      city = '',
      pinCode = '',
      phone = '',
      email = '',
      description = '',
      members = [],
    } = req.body;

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
      mailingName: (mailingName || name).trim(),
      address: address || '',
      country: country || 'India',
      state: state || '',
      city: city || '',
      pinCode: pinCode || '',
      phone: phone || '',
      email: email ? email.trim().toLowerCase() : '',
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

    const populated = await Group.findById(group._id).populate(
      'members',
      'name mailingName city state status currencyCode currencySymbol'
    );
    return successResponse(res, { group: populated }, 201);
  } catch (err) {
    next(err);
  }
}

export async function getGroup(req, res, next) {
  try {
    const { id } = req.params;
    const group = await Group.findById(id).populate(
      'members',
      'name mailingName city state status currencyCode currencySymbol financialYearFrom'
    );

    if (!group) {
      return errorResponse(res, 'Group company not found.', 'NOT_FOUND', 404);
    }

    if (!req.isSuperAdmin) {
      const assignedSet = new Set(resolveAssignedCompanyIds(req.user));
      const hasMemberAccess = (group.members || []).some((m) =>
        assignedSet.has(m && typeof m === 'object' ? String(m._id || m) : String(m))
      );
      if (!hasMemberAccess) {
        return errorResponse(res, 'Cross-company group access denied.', 'FORBIDDEN', 403);
      }
      return successResponse(res, { group: sanitizeGroupForActor(group, false, assignedSet) });
    }

    return successResponse(res, { group });
  } catch (err) {
    next(err);
  }
}

export async function updateGroup(req, res, next) {
  try {
    const { id } = req.params;
    const {
      name,
      mailingName,
      address,
      country,
      state,
      city,
      pinCode,
      phone,
      email,
      description,
      status,
      members,
    } = req.body;

    const group = await Group.findById(id);
    if (!group) {
      return errorResponse(res, 'Group not found.', 'NOT_FOUND', 404);
    }

    if (name) group.name = name.trim();
    if (mailingName !== undefined) group.mailingName = mailingName.trim();
    if (address !== undefined) group.address = address;
    if (country !== undefined) group.country = country;
    if (state !== undefined) group.state = state;
    if (city !== undefined) group.city = city;
    if (pinCode !== undefined) group.pinCode = pinCode;
    if (phone !== undefined) group.phone = phone;
    if (email !== undefined) group.email = email ? email.trim().toLowerCase() : '';
    if (description !== undefined) group.description = description;
    if (status && ['active', 'archived'].includes(status)) group.status = status;

    if (Array.isArray(members)) {
      // Find companies removed from this group
      const oldMembers = group.members.map((m) => m.toString());
      const newMembers = members.map((m) => m.toString());

      const removed = oldMembers.filter((m) => !newMembers.includes(m));
      const added = newMembers.filter((m) => !oldMembers.includes(m));

      if (removed.length > 0) {
        await Company.updateMany(
          { _id: { $in: removed }, group: group._id },
          { $set: { group: null, updatedBy: req.user._id } }
        );
      }

      if (added.length > 0) {
        await Company.updateMany(
          { _id: { $in: added } },
          { $set: { group: group._id, updatedBy: req.user._id } }
        );
      }

      group.members = members;
    }

    group.updatedBy = req.user._id;
    await group.save();

    const populated = await Group.findById(group._id).populate(
      'members',
      'name mailingName city state status currencyCode currencySymbol'
    );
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

    const populated = await Group.findById(group._id).populate(
      'members',
      'name mailingName city state status currencyCode currencySymbol'
    );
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

    const populated = await Group.findById(group._id).populate(
      'members',
      'name mailingName city state status currencyCode currencySymbol'
    );
    return successResponse(res, {
      message: 'Company removed from group successfully.',
      group: populated,
    });
  } catch (err) {
    next(err);
  }
}
