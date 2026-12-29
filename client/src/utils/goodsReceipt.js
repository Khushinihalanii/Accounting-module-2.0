/** Labels, formats and row arithmetic of the Goods Receipt Note pages. The server calculates again on every save. */

export const GRN_STATUS = {
  draft: { label: 'Draft', variant: 'warning' },
  pending_approval: { label: 'Pending Approval', variant: 'secondary' },
  posted: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'danger' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
};

export const grnStatusLabel = (status) => GRN_STATUS[status]?.label || status || '';
export const isEditableGrn = (status) => status === 'draft' || status === 'rejected';

const round = (value, factor) => Math.round((value + Number.EPSILON) * factor) / factor;
const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

export function calculateGrnRow({ receivedQuantity, rejectedQuantity, rate, gstRate }) {
  const accepted = round(toNumber(receivedQuantity) - toNumber(rejectedQuantity), 10000);
  const taxable = round(Math.max(0, accepted) * toNumber(rate), 100);
  const gst = round((taxable * toNumber(gstRate)) / 100, 100);
  return { accepted, taxable, gst, total: round(taxable + gst, 100) };
}

export function sumGrnRows(rows) {
  return rows.reduce(
    (sum, row) => {
      const amounts = calculateGrnRow(row);
      return {
        accepted: round(sum.accepted + amounts.accepted, 10000),
        taxable: round(sum.taxable + amounts.taxable, 100),
        gst: round(sum.gst + amounts.gst, 100),
        total: round(sum.total + amounts.total, 100),
      };
    },
    { accepted: 0, taxable: 0, gst: 0, total: 0 }
  );
}

export const formatMoney = (value) =>
  toNumber(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatQuantity = (value) => toNumber(value).toLocaleString('en-IN', { maximumFractionDigits: 4 });

/** GRN, challan and invoice dates are calendar dates kept at midnight UTC, so they are read back in UTC. */
export function formatDay(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatMoment(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
  });
}

export const dayInput = (value) => (value ? String(value).slice(0, 10) : '');

/** Godowns a branch may receive into: its own and those shared by all branches. */
export const godownsOfBranch = (godowns, branchId) =>
  godowns.filter((godown) => {
    const owner = godown.branch?._id || godown.branch;
    return !owner || String(owner) === String(branchId);
  });

/**
 * Why the godown list of a branch is empty and what the user can do about it. `godowns` holds only what this user may
 * see, so an empty list does not prove that the company has none.
 */
export function noGodownMessage({ godowns, branchName, canAdd }) {
  const reason = `No active godown found for ${branchName}${godowns.length ? '; the active godowns belong to other branches' : ''}.`;
  const action = canAdd
    ? 'Add one in the Godown Master, then press Refresh.'
    : 'Ask the Company Admin to add one in the Godown Master, then press Refresh.';
  return `${reason} ${action}`;
}
