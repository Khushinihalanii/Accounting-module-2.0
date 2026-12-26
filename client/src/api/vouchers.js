import { apiRequest } from './client.js';
import { todayInput } from '../utils/localDate.js';

function getActiveCompanyId() {
  return localStorage.getItem('fids_active_company_id') || '';
}

export async function listVouchers(companyIdOrParams, params = {}) {
  let companyId = companyIdOrParams;
  let queryParams = params;

  if (typeof companyIdOrParams === 'object' && companyIdOrParams !== null) {
    companyId = companyIdOrParams.companyId || companyIdOrParams.company?._id || companyIdOrParams.company || getActiveCompanyId();
    queryParams = { ...companyIdOrParams };
    delete queryParams.companyId;
    delete queryParams.company;
  } else if (!companyId) {
    companyId = getActiveCompanyId();
  }

  const query = new URLSearchParams();
  Object.entries(queryParams).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/vouchers${qs}`);
}

export async function getDayBook(companyIdOrParams, params = {}) {
  let companyId = companyIdOrParams;
  let queryParams = params;

  if (typeof companyIdOrParams === 'object' && companyIdOrParams !== null) {
    companyId = companyIdOrParams.companyId || companyIdOrParams.company?._id || companyIdOrParams.company || getActiveCompanyId();
    queryParams = { ...companyIdOrParams };
    delete queryParams.companyId;
    delete queryParams.company;
  } else if (!companyId) {
    companyId = getActiveCompanyId();
  }

  const query = new URLSearchParams();
  Object.entries(queryParams).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.append(k, v);
    }
  });
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/companies/${companyId}/reports/day-book${qs}`);
}

export async function getPartyBills(companyIdOrPartyId, maybePartyId, asOfDate) {
  let companyId = companyIdOrPartyId;
  let partyId = maybePartyId;

  if (!maybePartyId) {
    partyId = companyIdOrPartyId;
    companyId = getActiveCompanyId();
  } else if (!companyId || companyId === 'undefined' || companyId === 'null') {
    companyId = getActiveCompanyId();
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to fetch party bills.');
  }
  if (!partyId || partyId === 'undefined' || partyId === 'null') {
    throw new Error('Party ID is required to fetch party bills.');
  }

  const qs = asOfDate ? `?asOfDate=${encodeURIComponent(asOfDate)}` : '';
  return apiRequest(`/companies/${companyId}/vouchers/party-bills/${partyId}${qs}`);
}

export async function getVoucher(companyIdOrId, maybeId) {
  let companyId = companyIdOrId;
  let id = maybeId;

  if (!maybeId) {
    id = companyIdOrId;
    companyId = getActiveCompanyId();
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to retrieve a voucher.');
  }
  if (!id || id === 'undefined' || id === 'null') {
    throw new Error('A valid Voucher ID is required to retrieve voucher details.');
  }

  return apiRequest(`/companies/${companyId}/vouchers/${id}`);
}

export async function getNextVoucherNumber(companyIdOrParams, voucherTypeId, date, branchId = null) {
  let companyId = companyIdOrParams;
  let vTypeId = voucherTypeId;
  let vDate = date;
  let bId = branchId;

  if (typeof companyIdOrParams === 'object' && companyIdOrParams !== null) {
    companyId = companyIdOrParams.companyId || companyIdOrParams.company?._id || companyIdOrParams.company || getActiveCompanyId();
    vTypeId = companyIdOrParams.voucherTypeId || companyIdOrParams.voucherType;
    vDate = companyIdOrParams.date || companyIdOrParams.voucherDate;
    bId = companyIdOrParams.branchId || companyIdOrParams.branch;
  } else {
    if (!companyId || companyId === 'undefined' || companyId === 'null') {
      companyId = getActiveCompanyId();
    }
    // Detect argument order inversion: (companyId, vTypeId, branchId, date)
    const isHex24 = (val) => typeof val === 'string' && /^[0-9a-fA-F]{24}$/.test(val);
    const isDateLike = (val) => val instanceof Date || (typeof val === 'string' && (val.includes('-') || val.includes('/')) && !isHex24(val));

    if (isHex24(date) && (!branchId || isDateLike(branchId))) {
      bId = date;
      vDate = branchId || todayInput();
    } else if (isDateLike(date) && isHex24(branchId)) {
      vDate = date;
      bId = branchId;
    }
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to generate voucher number.');
  }
  if (!vTypeId || vTypeId === 'undefined' || vTypeId === 'null') {
    throw new Error('Voucher Type ID is required to generate voucher number.');
  }

  const query = new URLSearchParams();
  if (vTypeId) query.append('voucherTypeId', vTypeId);
  if (vDate && vDate !== 'all') {
    const formattedDate = vDate instanceof Date ? vDate.toISOString().split('T')[0] : vDate;
    query.append('date', formattedDate);
  }
  if (bId && bId !== 'all') query.append('branchId', bId);

  const res = await apiRequest(`/companies/${companyId}/vouchers/next-number?${query.toString()}`);
  const payload = (res && typeof res === 'object' && res.data !== undefined) ? res.data : (res || {});
  const resolvedNum = payload.nextNumber || payload.voucherNumber || '';

  return {
    ...payload,
    nextNumber: resolvedNum,
    voucherNumber: resolvedNum,
    data: {
      ...payload,
      nextNumber: resolvedNum,
      voucherNumber: resolvedNum,
    },
  };
}

export async function listBranchVoucherNumbering(companyId, branchId) {
  const cId = companyId || getActiveCompanyId();
  return apiRequest(`/companies/${cId}/branch-voucher-numbering/${branchId}`);
}

export async function updateBranchVoucherNumbering(companyId, branchId, voucherTypeId, data) {
  const cId = companyId || getActiveCompanyId();
  return apiRequest(`/companies/${cId}/branch-voucher-numbering/${branchId}/${voucherTypeId}`, {
    method: 'PUT',
    body: data,
  });
}

export async function createVoucher(companyIdOrData, maybeData) {
  let companyId = companyIdOrData;
  let data = maybeData;

  if (typeof companyIdOrData === 'object' && companyIdOrData !== null && !maybeData) {
    data = companyIdOrData;
    companyId = data.companyId || data.company?._id || data.company || getActiveCompanyId();
  } else if (!companyId || companyId === 'undefined' || companyId === 'null') {
    companyId = data?.companyId || data?.company?._id || data?.company || getActiveCompanyId();
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to create a voucher.');
  }

  return apiRequest(`/companies/${companyId}/vouchers`, {
    method: 'POST',
    body: data,
  });
}

export async function updateVoucher(companyIdOrId, idOrData, maybeData) {
  let companyId = companyIdOrId;
  let id = idOrData;
  let data = maybeData;

  if (!maybeData) {
    id = companyIdOrId;
    data = idOrData;
    companyId = data?.companyId || data?.company?._id || data?.company || getActiveCompanyId();
  } else if (!companyId || companyId === 'undefined' || companyId === 'null') {
    companyId = data?.companyId || data?.company?._id || data?.company || getActiveCompanyId();
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to update a voucher.');
  }
  if (!id || id === 'undefined' || id === 'null') {
    throw new Error('A valid Voucher ID is required to update a voucher.');
  }

  return apiRequest(`/companies/${companyId}/vouchers/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export async function correctPostedVoucher(companyIdOrId, idOrData, maybeData) {
  let companyId = companyIdOrId;
  let id = idOrData;
  let data = maybeData;

  if (!maybeData) {
    id = companyIdOrId;
    data = idOrData;
    companyId = data?.companyId || data?.company?._id || data?.company || getActiveCompanyId();
  } else if (!companyId || companyId === 'undefined' || companyId === 'null') {
    companyId = data?.companyId || data?.company?._id || data?.company || getActiveCompanyId();
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to correct a posted voucher.');
  }
  if (!id || id === 'undefined' || id === 'null') {
    throw new Error('A valid Voucher ID is required to correct a posted voucher.');
  }

  return apiRequest(`/companies/${companyId}/vouchers/${id}/correct`, {
    method: 'POST',
    body: data,
  });
}

export async function postVoucher(companyIdOrId, maybeId, data) {
  let companyId = companyIdOrId;
  let id = maybeId;

  if (!maybeId) {
    id = companyIdOrId;
    companyId = getActiveCompanyId();
  } else if (!companyId || companyId === 'undefined' || companyId === 'null') {
    companyId = getActiveCompanyId();
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to post a voucher.');
  }
  if (!id || id === 'undefined' || id === 'null') {
    throw new Error('A valid Voucher ID is required to post a voucher.');
  }

  return apiRequest(`/companies/${companyId}/vouchers/${id}/post`, {
    method: 'POST',
    body: data,
  });
}

export async function cancelVoucher(companyIdOrId, idOrReason, maybeReason) {
  let companyId = companyIdOrId;
  let id = idOrReason;
  let reason = maybeReason;

  if (typeof idOrReason === 'string' && !maybeReason) {
    reason = idOrReason;
    id = companyIdOrId;
    companyId = getActiveCompanyId();
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to cancel a voucher.');
  }
  if (!id || id === 'undefined' || id === 'null') {
    throw new Error('A valid Voucher ID is required to cancel a voucher.');
  }

  if (maybeReason === undefined) {
    id = companyIdOrId;
    reason = idOrReason;
    companyId = getActiveCompanyId();
  }

  return apiRequest(`/companies/${companyId}/vouchers/${id}/cancel`, {
    method: 'POST',
    body: { reason },
  });
}

export async function deleteVoucher(companyIdOrId, maybeId) {
  let companyId = companyIdOrId;
  let id = maybeId;

  if (!maybeId) {
    id = companyIdOrId;
    companyId = getActiveCompanyId();
  } else if (!companyId || companyId === 'undefined' || companyId === 'null') {
    companyId = getActiveCompanyId();
  }

  if (!companyId || companyId === 'undefined' || companyId === 'null') {
    throw new Error('Active Company ID is required to delete a voucher.');
  }
  if (!id || id === 'undefined' || id === 'null') {
    throw new Error('A valid Voucher ID is required to delete a voucher.');
  }

  return apiRequest(`/companies/${companyId}/vouchers/${id}`, {
    method: 'DELETE',
  });
}

export async function deleteDraftVoucher(companyIdOrId, maybeId) {
  return deleteVoucher(companyIdOrId, maybeId);
}
