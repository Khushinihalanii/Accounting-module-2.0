import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import { goodsReceiptsApi } from '../../../api/goodsReceipts.js';
import { inventoryMastersApi } from '../../../api/inventory.js';
import { transportersApi } from '../../../api/transporters.js';
import { vendorsApi } from '../../../api/vendors.js';
import { AlertBanner, LoadingState, WarningBanner } from '../../../components/common/Feedback.jsx';
import SearchableSelect from '../../../components/common/SearchableSelect.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useBranch } from '../../../context/BranchContext.jsx';
import { useCompany } from '../../../context/CompanyContext.jsx';
import { findInventoryMaster } from '../../../config/inventoryMasters.js';
import {
  calculateGrnRow,
  dayInput,
  formatMoney,
  formatQuantity,
  godownsOfBranch,
  isEditableGrn,
  noGodownMessage,
  sumGrnRows,
} from '../../../utils/goodsReceipt.js';
import { todayInput } from '../../../utils/localDate.js';
import { fetchAllPages } from '../../../utils/masterExport.js';
import { notify } from '../../../utils/notificationStore.js';
import { canReceiveItem } from '../../../utils/stockItem.js';
import './goodsReceipts.css';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../../components/common/StepperForm.jsx';

const GRN_STEPS = [
  { id: 'general', title: 'General Information', subtitle: 'Date, branch, godown' },
  { id: 'supplier', title: 'Supplier', subtitle: 'Challan and invoice' },
  { id: 'material', title: 'Material Details', subtitle: 'Items and quantities' },
  { id: 'other', title: 'Other Information', subtitle: 'Transport and remarks' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

let rowKey = 0;
const blankRow = () => ({
  key: ++rowKey, stockItem: '', orderedQuantity: '', receivedQuantity: '', rejectedQuantity: '', rejectionReason: '', rate: '',
});
const blankForm = () => ({
  branch: '', godown: '', date: todayInput(), supplier: '', supplierInvoiceNumber: '', supplierInvoiceDate: '',
  challanNumber: '', challanDate: '', transporter: '', vehicleNumber: '', lrNumber: '', remarks: '', items: [blankRow()],
});
const shown = (quantity) => (quantity ? String(quantity) : '');

function formFromReceipt(receipt) {
  const grn = receipt.goodsReceipt;
  return {
    branch: receipt.branch?._id || '',
    godown: receipt.destinationWarehouse?._id || '',
    date: dayInput(receipt.date),
    supplier: grn.supplier || '',
    supplierInvoiceNumber: grn.supplierInvoiceNumber,
    supplierInvoiceDate: dayInput(grn.supplierInvoiceDate),
    challanNumber: grn.challanNumber,
    challanDate: dayInput(grn.challanDate),
    transporter: grn.transporter || '',
    vehicleNumber: grn.vehicleNumber,
    lrNumber: grn.lrNumber,
    remarks: receipt.narration || '',
    items: receipt.items.length
      ? receipt.items.map((row) => ({
          key: ++rowKey,
          stockItem: row.stockItem,
          orderedQuantity: shown(row.orderedQuantity),
          receivedQuantity: shown(row.receivedQuantity),
          rejectedQuantity: shown(row.rejectedQuantity),
          rejectionReason: row.rejectionReason || '',
          rate: String(row.rate ?? ''),
        }))
      : [blankRow()],
  };
}

function Field({ label, id, required, hint, error, children, wide }) {
  return (
    <div className={wide ? 'grn-wide' : undefined}>
      <label className={`form-label ${required ? 'required' : ''}`} htmlFor={id}>{label}</label>
      {children}
      {(error || hint) && <div className={`grn-hint ${error ? 'error' : ''}`}>{error || hint}</div>}
    </div>
  );
}

const GODOWN_MASTER = 'Godown Master';
const readGodowns = (companyId) => inventoryMastersApi.listWarehouses(companyId, { status: 'active' }).then((r) => r.warehouses);
const failedLabel = (label, err) => (err.status === 403 ? `${label} (no permission)` : label);

/** Masters are read through their own existing APIs. One that cannot be read is named instead of failing the page. */
async function loadMasters(companyId) {
  const sources = {
    items: ['Item Master', () => inventoryMastersApi.listStockItems(companyId, { status: 'active' }).then((r) => r.items)],
    categories: ['Item Category', () => inventoryMastersApi.listCategories(companyId).then((r) => r.categories)],
    uoms: ['Unit Master', () => inventoryMastersApi.listUoms(companyId).then((r) => r.uoms)],
    godowns: [GODOWN_MASTER, () => readGodowns(companyId)],
    suppliers: ['Supplier Master', () => vendorsApi.getActiveSupplierDropdown(companyId).then((r) => r.suppliers || r)],
    transporters: [
      'Transporter Master',
      () => fetchAllPages((paging) => transportersApi.list(companyId, { status: 'Active', ...paging }), (r) => r.transporters),
    ],
  };
  const masters = {};
  const failed = [];
  await Promise.all(
    Object.entries(sources).map(async ([key, [label, read]]) => {
      try {
        const rows = await read();
        masters[key] = Array.isArray(rows) ? rows : [];
      } catch (err) {
        masters[key] = [];
        failed.push(failedLabel(label, err));
      }
    })
  );
  return { masters, failed };
}

function GoodsReceiptForm({ companyId, companyName, receiptId }) {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { authorizedBranches, selectedBranch, loadingBranches } = useBranch();

  const [form, setForm] = useState(blankForm);
  const [masters, setMasters] = useState({ items: [], categories: [], uoms: [], godowns: [], suppliers: [], transporters: [] });
  const [failedMasters, setFailedMasters] = useState([]);
  const [number, setNumber] = useState('');
  const [rejection, setRejection] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [refreshingGodowns, setRefreshingGodowns] = useState(false);
  const busy = useRef(false);
  // Set after the first save, so pressing a button again updates that GRN instead of creating another one
  const savedId = useRef(receiptId || '');
  const [isSaved, setIsSaved] = useState(Boolean(receiptId));

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ masters: loaded, failed }, existing] = await Promise.all([
          loadMasters(companyId),
          receiptId ? goodsReceiptsApi.get(companyId, receiptId) : goodsReceiptsApi.getNextNumber(companyId),
        ]);
        if (!active) return;
        if (receiptId) {
          const { receipt } = existing;
          if (!isEditableGrn(receipt.status)) {
            navigate(`/inventory/goods-receipts/${receiptId}`, { replace: true });
            return;
          }
          const grn = receipt.goodsReceipt;
          // A chosen supplier outside the first 100 of the dropdown must still be shown by name
          if (grn.supplier && !loaded.suppliers.some((s) => s._id === grn.supplier)) {
            loaded.suppliers.push({ _id: grn.supplier, vendorName: grn.supplierName, accountingCode: grn.supplierCode, gstin: grn.supplierGstin });
          }
          setForm(formFromReceipt(receipt));
          setNumber(receipt.voucherNumber);
          setRejection(receipt.status === 'rejected' ? grn.rejectionReason : '');
        } else {
          setNumber(existing.nextNumber);
        }
        // Only items bought into stock can be received; an item already on this GRN is still shown by name
        const onReceipt = new Set((existing.receipt?.items || []).map((row) => row.stockItem));
        loaded.items = loaded.items.filter((item) => canReceiveItem(item) || onReceipt.has(item._id));
        setMasters(loaded);
        setFailedMasters(failed);
      } catch (err) {
        if (active) setLoadError(err.message || 'The GRN form could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [companyId, receiptId, navigate]);

  const branches = useMemo(() => authorizedBranches.filter((b) => !b.status || b.status === 'active'), [authorizedBranches]);
  const godowns = useMemo(() => godownsOfBranch(masters.godowns, form.branch), [masters.godowns, form.branch]);
  const godownsFailed = failedMasters.some((m) => m.startsWith(GODOWN_MASTER));

  // A new GRN starts on the branch chosen in the header, or on the only branch the user has
  useEffect(() => {
    if (receiptId || loading || loadingBranches || form.branch) return;
    const start = branches.find((b) => b._id === selectedBranch?._id) || (branches.length === 1 ? branches[0] : null);
    if (start) setForm((prev) => ({ ...prev, branch: start._id }));
  }, [receiptId, loading, loadingBranches, branches, selectedBranch, form.branch]);

  // The godown must fit the branch; when only one fits it is chosen
  useEffect(() => {
    if (loading || !form.branch || godownsFailed) return;
    if (form.godown && godowns.some((g) => g._id === form.godown)) return;
    const next = godowns.length === 1 ? godowns[0]._id : '';
    if (next !== form.godown) setForm((prev) => ({ ...prev, godown: next }));
  }, [loading, form.branch, form.godown, godowns, godownsFailed]);

  const set = (field) => (eventOrValue) => {
    const value = eventOrValue?.target ? eventOrValue.target.value : eventOrValue;
    setForm((prev) => ({ ...prev, [field]: value }));
  };
  const setRow = (key, changes) =>
    setForm((prev) => ({ ...prev, items: prev.items.map((row) => (row.key === key ? { ...row, ...changes } : row)) }));
  const removeRow = (key) =>
    setForm((prev) => {
      const items = prev.items.filter((row) => row.key !== key);
      return { ...prev, items: items.length ? items : [blankRow()] };
    });

  const itemById = useMemo(() => new Map(masters.items.map((item) => [item._id, item])), [masters.items]);
  const uomById = useMemo(() => new Map(masters.uoms.map((uom) => [uom._id, uom])), [masters.uoms]);
  const itemOptions = useMemo(
    () => masters.items.map((i) => ({ value: i._id, label: `${i.name} (${i.code})`, searchText: `${i.code} ${i.hsnCode || ''} ${i.category?.name || ''}` })),
    [masters.items]
  );
  const supplierOptions = useMemo(
    () => masters.suppliers.map((s) => ({ value: s._id, label: `${s.vendorName} (${s.accountingCode || s.vendorCode})`, searchText: `${s.vendorCode || ''} ${s.gstin || ''}` })),
    [masters.suppliers]
  );
  const transporterOptions = useMemo(
    () => [
      { value: '', label: 'None / own vehicle' },
      ...masters.transporters.map((t) => ({ value: t._id, label: `${t.transporterName} (${t.transporterCode})` })),
    ],
    [masters.transporters]
  );

  // The supplier dropdown API returns 100 names at a time, so typing also searches on the server
  const searchRun = useRef(0);
  const searchSuppliers = useCallback(
    (text) => {
      const run = ++searchRun.current;
      if (text.trim().length < 2) return;
      setTimeout(async () => {
        if (run !== searchRun.current) return;
        try {
          const res = await vendorsApi.getActiveSupplierDropdown(companyId, text.trim());
          const found = res.suppliers || res;
          setMasters((prev) => {
            const known = new Set(prev.suppliers.map((s) => s._id));
            const added = found.filter((s) => !known.has(s._id));
            return added.length ? { ...prev, suppliers: [...prev.suppliers, ...added] } : prev;
          });
        } catch {
          // The names already loaded stay usable
        }
      }, 300);
    },
    [companyId]
  );

  // Reads only the godowns again, so a godown added meanwhile appears and everything already typed stays
  const refreshGodowns = async () => {
    setRefreshingGodowns(true);
    const otherFailures = (prev) => prev.filter((m) => !m.startsWith(GODOWN_MASTER));
    try {
      const rows = await readGodowns(companyId);
      setMasters((prev) => ({ ...prev, godowns: Array.isArray(rows) ? rows : [] }));
      setFailedMasters(otherFailures);
    } catch (err) {
      setFailedMasters((prev) => [...otherFailures(prev), failedLabel(GODOWN_MASTER, err)]);
      notify.error(err.message || 'The godown list could not be read.');
    } finally {
      setRefreshingGodowns(false);
    }
  };

  const supplier = masters.suppliers.find((s) => s._id === form.supplier);
  const rows = form.items.map((row) => ({ ...row, gstRate: itemById.get(row.stockItem)?.gstRate || 0 }));
  const totals = sumGrnRows(rows);

  const chooseItem = (key, stockItem) => {
    const item = itemById.get(stockItem);
    setRow(key, { stockItem, rate: item?.standardPurchaseRate ? String(item.standardPurchaseRate) : '' });
  };
  const chooseTransporter = (transporter) => {
    const vehicle = masters.transporters.find((t) => t._id === transporter)?.defaultVehicleNumber || '';
    setForm((prev) => ({ ...prev, transporter, vehicleNumber: prev.vehicleNumber || vehicle }));
  };

  // Rows left completely empty are not sent, so they need nothing
  const collectErrors = () => {
    const errs = {};
    if (!form.branch) errs['grn-branch'] = 'Select the branch.';
    form.items.forEach((row, i) => {
      const used = row.receivedQuantity || row.orderedQuantity || row.rejectedQuantity || row.rate;
      if (used && !row.stockItem) errs[`grn-item-${i}`] = 'Please select an item.';
      if (Number(row.rejectedQuantity) > Number(row.receivedQuantity)) errs[`grn-rejected-${i}`] = 'Rejected is more than received.';
    });
    return errs;
  };
  const reviewItems = rows
    .filter((row) => row.stockItem)
    .map((row) => {
      const item = itemById.get(row.stockItem);
      return `${item?.name || 'Item'}: ${formatQuantity(calculateGrnRow(row).accepted)} ${(uomById.get(item?.uom?._id) || item?.uom)?.symbol || ''} accepted @ ₹${formatMoney(Number(row.rate) || 0)}`;
    })
    .join('; ');

  const save = async (submit) => {
    if (busy.current) return;
    if (!form.branch) {
      setError('Select the branch.');
      return;
    }
    busy.current = true;
    setSaving(submit ? 'submit' : 'draft');
    setError('');
    try {
      // Rows left completely empty are not sent; a row with values but no item is, so the server can point to it
      const items = form.items
        .filter((row) => row.stockItem || row.receivedQuantity || row.orderedQuantity || row.rejectedQuantity || row.rate)
        .map(({ key: _key, ...row }) => row);
      const body = { ...form, items };
      const result = savedId.current
        ? await goodsReceiptsApi.update(companyId, savedId.current, body)
        : await goodsReceiptsApi.create(companyId, body);
      savedId.current = result.receipt._id;
      setNumber(result.receipt.voucherNumber);
      setIsSaved(true);
      if (submit) await goodsReceiptsApi.submit(companyId, savedId.current);
      notify.success(submit ? `${result.receipt.voucherNumber} sent for approval.` : `${result.receipt.voucherNumber} saved as draft.`);
      navigate(`/inventory/goods-receipts/${savedId.current}`, { replace: true });
    } catch (err) {
      setError(err.message || 'The GRN could not be saved.');
    } finally {
      busy.current = false;
      setSaving('');
    }
  };

  if (loading || loadingBranches) return <LoadingState message="Loading GRN form..." />;
  if (loadError) return <AlertBanner error={loadError} />;

  const today = todayInput();
  const canSubmit = hasPermission('purchasing.create') || hasPermission('purchasing.update');
  const canAddGodown =
    ['inventory_management.create', 'ledgers.create'].some(hasPermission) &&
    ['inventory_management.read', 'vouchers.read', 'ledgers.read'].some(hasPermission);
  const noGodown = Boolean(form.branch) && godowns.length === 0 && !godownsFailed;
  const branchName = branches.find((b) => b._id === form.branch)?.name || 'this branch';

  return (
    <StepperForm
      steps={GRN_STEPS}
      getErrors={collectErrors}
      className="grn-page"
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
    >
      <div className="page-header">
        <div>
          <h1 className="page-title">{receiptId ? `Edit ${number}` : 'New Goods Receipt Note'}</h1>
          <p className="grn-hint">Saving or submitting does not change stock. Accepted quantity is added when another user approves.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => navigate(receiptId ? `/inventory/goods-receipts/${receiptId}` : '/inventory/goods-receipts')}>
          <ArrowLeft size={16} /> Back
        </button>
      </div>

      {rejection && <WarningBanner title="Rejected" message={rejection} showToast={false} />}
      {failedMasters.length > 0 && (
        <WarningBanner
          title="Masters not available"
          message={`${failedMasters.join(', ')} could not be read, so those lists are empty. Ask the Company Admin to check your master permissions.`}
          showToast={false}
        />
      )}
      <AlertBanner error={error} onDismiss={() => setError('')} showToast={error === 'Select the branch.'} />

      <FormStep id="general">
      <section className="card">
        <h2 className="grn-section-title">General Information</h2>
        <div className="grn-grid">
          <Field label="GRN Number" id="grn-number" hint={isSaved ? '' : 'Given by the server on saving'}>
            <input id="grn-number" className="form-input" value={number} readOnly disabled />
          </Field>
          <Field label="GRN Date" id="grn-date" required>
            <input id="grn-date" type="date" className="form-input" max={today} value={form.date} onChange={set('date')} required />
          </Field>
          <Field label="Company" id="grn-company">
            <input id="grn-company" className="form-input" value={companyName} readOnly disabled />
          </Field>
          <Field label="Branch" id="grn-branch" required>
            <select id="grn-branch" className="form-input" value={form.branch} onChange={set('branch')}>
              <option value="">Select branch</option>
              {branches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
            </select>
          </Field>
          <Field
            label="Godown"
            id="grn-godown"
            required
            hint={form.branch && !form.godown && !noGodown ? 'Needed to submit. A draft can be saved without it.' : ''}
          >
            <div className="grn-select-row">
              <select id="grn-godown" className="form-input" value={form.godown} onChange={set('godown')} disabled={!form.branch} aria-describedby={noGodown ? 'grn-no-godown' : undefined}>
                <option value="">{form.branch ? 'Select godown' : 'Select branch first'}</option>
                {godowns.map((g) => <option key={g._id} value={g._id}>{g.name} ({g.code}){g.branch ? '' : ' - shared'}</option>)}
              </select>
              <button type="button" className="btn-icon" onClick={refreshGodowns} disabled={refreshingGodowns} title="Refresh godown list" aria-label="Refresh godown list">
                <RefreshCw size={16} className={refreshingGodowns ? 'spin' : undefined} />
              </button>
            </div>
          </Field>
          {noGodown && (
            <div id="grn-no-godown" className="grn-wide grn-notice" role="status">
              {noGodownMessage({ godowns: masters.godowns, branchName, canAdd: canAddGodown })} You can still save this GRN as a draft.
              {canAddGodown && (
                <a href={findInventoryMaster('godowns').path} target="_blank" rel="noreferrer">Open Godown Master (new tab)</a>
              )}
            </div>
          )}
        </div>
      </section>
      </FormStep>

      <FormStep id="supplier">
      <section className="card">
        <h2 className="grn-section-title">Supplier Information</h2>
        <div className="grn-grid">
          <Field label="Supplier" id="grn-supplier" required>
            <SearchableSelect id="grn-supplier" value={form.supplier} onChange={set('supplier')} options={supplierOptions} onSearchChange={searchSuppliers} placeholder="Select supplier" searchPlaceholder="Name or code" noResultsText="No active supplier found" />
          </Field>
          <Field label="Supplier Code" id="grn-supplier-code">
            <input id="grn-supplier-code" className="form-input" value={supplier?.accountingCode || supplier?.vendorCode || ''} readOnly disabled />
          </Field>
          <Field label="GSTIN" id="grn-gstin">
            <input id="grn-gstin" className="form-input" value={supplier ? supplier.gstin || 'Not registered' : ''} readOnly disabled />
          </Field>
          <Field label="Challan Number" id="grn-challan" required>
            <input id="grn-challan" className="form-input" maxLength={60} value={form.challanNumber} onChange={set('challanNumber')} />
          </Field>
          <Field label="Challan Date" id="grn-challan-date" required>
            <input id="grn-challan-date" type="date" className="form-input" max={today} value={form.challanDate} onChange={set('challanDate')} />
          </Field>
          <Field label="Supplier Invoice Number" id="grn-invoice">
            <input id="grn-invoice" className="form-input" maxLength={60} value={form.supplierInvoiceNumber} onChange={set('supplierInvoiceNumber')} />
          </Field>
          <Field label="Supplier Invoice Date" id="grn-invoice-date" required={Boolean(form.supplierInvoiceNumber)}>
            <input id="grn-invoice-date" type="date" className="form-input" max={today} value={form.supplierInvoiceDate} onChange={set('supplierInvoiceDate')} />
          </Field>
        </div>
      </section>
      </FormStep>

      <FormStep id="material">
      <section className="card">
        <div className="page-header" style={{ marginBottom: '0.6rem' }}>
          <h2 className="grn-section-title" style={{ margin: 0 }}>Material Details</h2>
          <button type="button" className="btn btn-secondary" onClick={() => setForm((prev) => ({ ...prev, items: [...prev.items, blankRow()] }))}>
            <Plus size={15} /> Add Item
          </button>
        </div>
        <div className="table-container" data-review-label="Items" data-review-value={reviewItems}>
          <table className="data-table grn-items-table">
            <thead>
              <tr>
                <th style={{ width: '18%' }}>Item *</th>
                <th style={{ width: '8%' }}>Code / Category</th>
                <th style={{ width: '4.5%' }}>UOM</th>
                <th className="num" style={{ width: '7%' }}>Ordered</th>
                <th className="num" style={{ width: '7.5%' }}>Received *</th>
                <th className="num" style={{ width: '7%' }}>Rejected</th>
                <th style={{ width: '11%' }}>Rejection Reason</th>
                <th className="num" style={{ width: '6.5%' }}>Accepted</th>
                <th className="num" style={{ width: '7.5%' }}>Rate (₹) *</th>
                <th className="num">Taxable (₹)</th>
                <th className="num">GST (₹)</th>
                <th className="num">Total (₹)</th>
                <th aria-label="Remove" style={{ width: 38 }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const item = itemById.get(row.stockItem);
                const uom = uomById.get(item?.uom?._id) || item?.uom;
                const step = 1 / 10 ** Number(uom?.decimalPlaces || 0);
                const amounts = calculateGrnRow(row);
                const quantity = (field, label) => (
                  <input
                    type="number" min="0" step={uom ? step : 'any'} className="form-input" aria-label={`Row ${index + 1} ${label}`} data-field={field === 'rejectedQuantity' ? `grn-rejected-${index}` : undefined}
                    value={row[field]} onChange={(e) => setRow(row.key, { [field]: e.target.value })} onWheel={(e) => e.currentTarget.blur()}
                  />
                );
                return (
                  <tr key={row.key}>
                    <td>
                      <SearchableSelect id={`grn-item-${index}`} value={row.stockItem} onChange={(value) => chooseItem(row.key, value)} options={itemOptions} placeholder="Select item" searchPlaceholder="Name, code or HSN" noResultsText="No active item found" minMenuWidth={320} />
                    </td>
                    <td><span className="grn-readonly">{item ? item.code : '—'}<br /><small>{item?.category?.name || ''}</small></span></td>
                    <td><span className="grn-readonly">{uom?.symbol || '—'}</span></td>
                    <td>{quantity('orderedQuantity', 'ordered quantity')}</td>
                    <td>{quantity('receivedQuantity', 'received quantity')}</td>
                    <td>{quantity('rejectedQuantity', 'rejected quantity')}</td>
                    <td>
                      <input
                        className="form-input" maxLength={300} aria-label={`Row ${index + 1} rejection reason`} value={row.rejectionReason}
                        disabled={!(Number(row.rejectedQuantity) > 0)} placeholder={Number(row.rejectedQuantity) > 0 ? 'Required' : ''}
                        onChange={(e) => setRow(row.key, { rejectionReason: e.target.value })}
                      />
                    </td>
                    <td className="num">
                      <strong className="grn-readonly">{formatQuantity(amounts.accepted)}</strong>
                      {amounts.accepted < 0 && <span className="grn-hint error">Rejected is more than received</span>}
                    </td>
                    <td>
                      <input
                        type="number" min="0" step="0.01" className="form-input" aria-label={`Row ${index + 1} rate`} value={row.rate}
                        onChange={(e) => setRow(row.key, { rate: e.target.value })} onWheel={(e) => e.currentTarget.blur()}
                      />
                    </td>
                    <td className="num"><span className="grn-readonly">{formatMoney(amounts.taxable)}</span></td>
                    <td className="num"><span className="grn-readonly">{formatMoney(amounts.gst)}<br /><small>{item ? `${row.gstRate}%` : ''}</small></span></td>
                    <td className="num"><span className="grn-readonly">{formatMoney(amounts.total)}</span></td>
                    <td>
                      <button type="button" className="btn-icon" onClick={() => removeRow(row.key)} title="Remove row" aria-label={`Remove row ${index + 1}`}>
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="grn-totals" data-review-label="Total Amount" data-review-value={`₹ ${formatMoney(totals.total)}`}>
          <div><span>Taxable Amount</span><span>₹ {formatMoney(totals.taxable)}</span></div>
          <div><span>GST</span><span>₹ {formatMoney(totals.gst)}</span></div>
          <div className="grand"><span>Total Amount</span><span>₹ {formatMoney(totals.total)}</span></div>
        </div>
      </section>
      </FormStep>

      <FormStep id="other">
      <section className="card">
        <h2 className="grn-section-title">Other Information</h2>
        <div className="grn-grid">
          <Field label="Transporter" id="grn-transporter">
            <SearchableSelect id="grn-transporter" value={form.transporter} onChange={chooseTransporter} options={transporterOptions} placeholder="Select transporter" searchPlaceholder="Name or code" />
          </Field>
          <Field label="Vehicle Number" id="grn-vehicle">
            <input id="grn-vehicle" className="form-input" maxLength={30} value={form.vehicleNumber} onChange={set('vehicleNumber')} style={{ textTransform: 'uppercase' }} />
          </Field>
          <Field label="LR Number" id="grn-lr">
            <input id="grn-lr" className="form-input" maxLength={60} value={form.lrNumber} onChange={set('lrNumber')} />
          </Field>
          <Field label="Remarks" id="grn-remarks" wide>
            <textarea id="grn-remarks" className="form-input" rows={2} maxLength={1000} value={form.remarks} onChange={set('remarks')} />
          </Field>
        </div>
      </section>
      </FormStep>

      <FormStep id="review">
        <section className="card">
          <h2 className="grn-section-title">Review</h2>
          <FormReview />
        </section>
      </FormStep>

      <div className="grn-actions" style={{ justifyContent: 'flex-end' }}>
        <StepperActions disabled={Boolean(saving)}>
          <button type="submit" className="btn btn-secondary" disabled={Boolean(saving)}>
            <Save size={16} /> {saving === 'draft' ? 'Saving...' : 'Save Draft'}
          </button>
          {canSubmit && (
            <button type="button" className="btn btn-primary" disabled={Boolean(saving)} onClick={() => save(true)}>
              <Send size={16} /> {saving === 'submit' ? 'Submitting...' : 'Submit for Approval'}
            </button>
          )}
        </StepperActions>
      </div>
    </StepperForm>
  );
}

export default function GoodsReceiptFormPage() {
  const { id } = useParams();
  const { selectedCompany } = useCompany();
  if (!selectedCompany?._id) return <LoadingState message="Loading company..." />;
  // Another company or another GRN starts a fresh form
  return (
    <GoodsReceiptForm key={`${selectedCompany._id}:${id || 'new'}`} companyId={selectedCompany._id} companyName={selectedCompany.name} receiptId={id} />
  );
}
