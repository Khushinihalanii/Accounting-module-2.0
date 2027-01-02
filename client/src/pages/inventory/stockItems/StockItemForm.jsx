import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Edit2, Eraser, Eye, Save } from 'lucide-react';
import { inventoryMastersApi } from '../../../api/inventory.js';
import AutoCodeField from '../../../components/common/AutoCodeField.jsx';
import Badge from '../../../components/common/Badge.jsx';
import { AlertBanner, LoadingState } from '../../../components/common/Feedback.jsx';
import SearchableSelect from '../../../components/common/SearchableSelect.jsx';
import { STOCK_ITEMS_PATH } from '../../../config/inventoryMasters.js';
import { notify } from '../../../utils/notificationStore.js';
import {
  CHECKBOX_FIELDS,
  YES_NO_FIELDS,
  itemFlag,
  itemPayload,
  itemToForm,
  selectableRecords,
  validateItemForm,
  withUnits,
} from '../../../utils/stockItem.js';
import { standardFactor, uomLabel } from '../../../utils/uom.js';
import { Facts, Field } from '../MasterFields.jsx';
import { useStockItemRights } from './stockItemView.js';
import './stockItems.css';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../../components/common/StepperForm.jsx';

const STOCK_ITEM_STEPS = [
  { id: 'general', title: 'General Information', subtitle: 'Name, type and status' },
  { id: 'units', title: 'Category & Units', subtitle: 'Stock and purchase unit' },
  { id: 'rates', title: 'Class, Tax & Rates', subtitle: 'HSN, GST, rates' },
  { id: 'checks', title: 'Usage & Checks', subtitle: 'Yes/No settings' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const codeLabel = (r) => `${r.name} (${r.code})`;

function StockItemDetails({ item }) {
  const yesNo = (field) => (itemFlag(item, field) ? 'Yes' : 'No');
  const relation = item.uomLargest && item.uomSmallest ? `1 ${item.uomLargest.symbol} = ${item.uomRelation} ${item.uomSmallest.symbol}` : '';
  return (
    <>
      <section className="card">
        <h2 className="im-section-title">General Information</h2>
        <Facts
          rows={[
            ['Item Code', item.code], ['Item Name (Short Name)', item.name], ['Part No.', item.partNo], ['Item Type', item.itemType],
            ['Parent Item', item.parentItem ? codeLabel(item.parentItem) : ''],
            ['Status', <Badge key="s" status={item.status} label={item.status === 'inactive' ? 'Inactive' : 'Active'} />],
            ['Item Specification', item.specification],
          ]}
        />
      </section>
      <section className="card">
        <h2 className="im-section-title">Item Information</h2>
        <Facts
          rows={[
            ['Category', item.category?.name],
            ['UOM (Largest Unit)', item.uomLargest && uomLabel(item.uomLargest)],
            ['UOM (Smallest Unit)', item.uomSmallest && uomLabel(item.uomSmallest)],
            ['UOM Relation', relation],
            ['UOM Purchase', (item.uomPurchase || item.uom) && uomLabel(item.uomPurchase || item.uom)],
            ['UOM Stock', item.uom && uomLabel(item.uom)],
            ['Class', item.itemClass], ['Item Group', item.itemGroup], ['HSN/SAC Code', item.hsnCode],
            ['GST Rate', `${item.gstRate ?? 0}%`],
            ['Purchase Rate', item.standardPurchaseRate ?? 0], ['Selling Rate', item.standardSellingRate ?? 0],
            ['Default Godown', item.defaultWarehouse ? codeLabel(item.defaultWarehouse) : ''],
            ['Current Stock', `${item.currentStock ?? 0} ${item.uom?.symbol || ''}`],
            ...[...YES_NO_FIELDS, ...CHECKBOX_FIELDS].map(([field, label]) => [label, yesNo(field)]),
          ]}
        />
      </section>
    </>
  );
}

/** Add, edit and view one stock item. `itemId` is "new" or the id of the item. */
export default function StockItemForm({ companyId, itemId, isEditing, categories, uoms, warehouses }) {
  const navigate = useNavigate();
  const { canCreate, canEdit } = useStockItemRights();
  const isNew = itemId === 'new';
  const isView = !isNew && !isEditing;

  const [item, setItem] = useState(null);
  const [isUsed, setIsUsed] = useState(false);
  const [nextCode, setNextCode] = useState('');
  const [options, setOptions] = useState({ itemType: [], itemClass: [], itemGroup: [] });
  const [parents, setParents] = useState([]);
  const [form, setForm] = useState(() => itemToForm());
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [found, code, lists, items] = await Promise.all([
          isNew ? null : inventoryMastersApi.getStockItem(companyId, itemId),
          isNew ? inventoryMastersApi.getNextStockItemCode(companyId) : null,
          isView ? null : inventoryMastersApi.getStockItemOptions(companyId),
          isView ? null : inventoryMastersApi.listStockItems(companyId, { status: 'active' }),
        ]);
        if (!active) return;
        setItem(found?.item || null);
        setIsUsed(Boolean(found?.isUsed));
        setForm(itemToForm(found?.item));
        setNextCode(code?.nextCode || '');
        if (lists) setOptions(lists);
        setParents((items?.items || []).filter((i) => i._id !== itemId));
      } catch (err) {
        if (active) setLoadError(err.message || 'The item could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [companyId, itemId, isNew, isView]);

  const isDirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(itemToForm(item)), [form, item]);
  const parentOptions = useMemo(
    () => [{ value: '', label: 'None' }, ...selectableRecords(parents, item?.parentItem).map((p) => ({ value: p._id, label: codeLabel(p) }))],
    [parents, item]
  );

  const leave = (to) => {
    if (!isView && isDirty && !window.confirm('Leave without saving the changes?')) return;
    navigate(to);
  };
  const clear = () => {
    setForm(itemToForm(item));
    setErrors({});
    setError('');
  };

  const change = (changes) => {
    setForm((prev) => ({ ...prev, ...changes }));
    setErrors((prev) => ({ ...prev, ...Object.fromEntries(Object.keys(changes).map((field) => [field, ''])) }));
  };
  const set = (field) => (e) => change({ [field]: e.target.value });
  const stockUnitLocked = isUsed && Boolean(item?.uom);
  const standardOf = (from, to) => standardFactor(uoms, from, to);
  const setUnit = (field) => (e) => {
    const { value } = e.target;
    setForm((prev) => withUnits(prev, { [field]: value }, { keepStockUnit: stockUnitLocked, standardOf }));
    setErrors((prev) => ({ ...prev, uomLargest: '', uomSmallest: '', uomRelation: '', uom: '' }));
  };

  const save = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    const found = validateItemForm(form);
    setErrors(found);
    if (Object.keys(found).length) {
      setError('Please correct the marked fields.');
      return;
    }
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const body = itemPayload(form);
      const { item: saved } = isNew
        ? await inventoryMastersApi.createStockItem(companyId, body)
        : await inventoryMastersApi.updateStockItem(companyId, itemId, body);
      notify.success(isNew ? `Item ${saved.code} created.` : `Item ${saved.code} updated.`);
      navigate(`?item=${saved._id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'The item could not be saved.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const exitButton = (
    <button type="button" className="btn btn-secondary" onClick={() => leave(STOCK_ITEMS_PATH)}>
      <ArrowLeft size={16} /> Exit
    </button>
  );

  if (loading) return <LoadingState message="Loading item..." />;
  if (loadError || (isNew ? !canCreate : isEditing && !canEdit)) {
    return (
      <div className="im-page">
        <AlertBanner error={loadError || 'You do not have permission to change stock items.'} />
        <div>{exitButton}</div>
      </div>
    );
  }

  const title = (
    <div>
      <h1 className="page-title">{isNew ? 'Add New Item' : isView ? item.name : `Edit ${item.code}`}</h1>
      <p className="page-subtitle">Inventory Management / Masters Record / Stock Item Master</p>
    </div>
  );

  if (isView) {
    return (
      <div className="im-page">
        <div className="page-header">
          {title}
          <div className="im-actions">
            {canEdit && (
              <button type="button" className="btn btn-primary" onClick={() => navigate(`?item=${item._id}&edit=1`)}>
                <Edit2 size={16} /> Edit
              </button>
            )}
            {exitButton}
          </div>
        </div>
        <StockItemDetails item={item} />
      </div>
    );
  }

  const select = (field, records, label, { placeholder = 'Select', onChange = set(field), disabled = false } = {}) => (
    <select id={`im-${field}`} className="form-select" value={form[field]} onChange={onChange} disabled={disabled}>
      <option value="">{placeholder}</option>
      {records.map((r) => <option key={r._id} value={r._id}>{label(r)}</option>)}
    </select>
  );
  // Lists the client has not confirmed yet are shown, but cannot be filled
  const optionField = (field, label) => {
    const list = options[field] || [];
    const values = form[field] && !list.includes(form[field]) ? [...list, form[field]] : list;
    return (
      <Field label={label} id={`im-${field}`} hint={values.length ? '' : 'Options are not set up yet.'}>
        <select id={`im-${field}`} className="form-select" value={form[field]} onChange={set(field)} disabled={!values.length}>
          <option value="">{values.length ? 'Select' : 'Not set up yet'}</option>
          {values.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      </Field>
    );
  };
  const yesNoField = ([field, label], hint) => (
    <Field key={field} label={label} id={`im-${field}`} hint={hint}>
      <select id={`im-${field}`} className="form-select" value={form[field] ? 'yes' : 'no'} onChange={(e) => change({ [field]: e.target.value === 'yes' })}>
        <option value="no">No</option>
        <option value="yes">Yes</option>
      </select>
    </Field>
  );
  const number = (field, props = {}) => (
    <input id={`im-${field}`} type="number" min="0" step="any" className="form-input" value={form[field]} onChange={set(field)} onWheel={(e) => e.currentTarget.blur()} {...props} />
  );

  const units = (field) => selectableRecords(uoms, item?.[field]);
  const hasConversion = Boolean(form.uomLargest && form.uomSmallest);
  const symbolOf = (id) => uoms.find((u) => u._id === id)?.symbol || '';
  const relationText = (relation) => `1 ${symbolOf(form.uomLargest)} = ${relation} ${symbolOf(form.uomSmallest)}`;
  const standard = hasConversion && form.uomLargest !== form.uomSmallest ? standardOf(form.uomLargest, form.uomSmallest) : null;
  const isStandard = standard !== null && Number(form.uomRelation) === standard;
  let relationHint = 'Select the largest and smallest unit first.';
  if (standard !== null) relationHint = `${isStandard ? 'From' : 'Must agree with'} the UOM Master: ${relationText(standard)}`;
  else if (hasConversion) relationHint = relationText(form.uomRelation || '?');
  const wrongOrder = standard !== null && standard < 1 ? `${symbolOf(form.uomLargest)} is smaller than ${symbolOf(form.uomSmallest)}: select them the other way round.` : '';
  const ofItem = (field) => (hasConversion ? units(field).filter((u) => [form.uomLargest, form.uomSmallest].includes(u._id)) : units(field));

  return (
    <StepperForm steps={STOCK_ITEM_STEPS} native={false} getErrors={() => validateItemForm(form)} onErrors={setErrors} fieldIds={(field) => `im-${field}`} className="im-page" onSubmit={save}>
      <div className="page-header">
        {title}
        {exitButton}
      </div>
      <AlertBanner error={error} onDismiss={() => setError('')} />

      <FormStep id="general">
      <section className="card">
        <h2 className="im-section-title">General Information</h2>
        <div className="im-grid">
          <AutoCodeField label="Item Code" value={isNew ? nextCode : item.code} isEditing={!isNew} compactBadge hint={isNew ? 'The final code is given on saving.' : 'The code cannot be changed.'} />
          <Field label="Item Name (Short Name)" id="im-name" required error={errors.name}>
            <input id="im-name" className="form-input" maxLength={150} value={form.name} onChange={set('name')} />
          </Field>
          <Field label="Part No." id="im-partNo">
            <input id="im-partNo" className="form-input" maxLength={60} value={form.partNo} onChange={set('partNo')} />
          </Field>
          {optionField('itemType', 'Item Type')}
          <Field label="Parent Item" id="im-parentItem">
            <SearchableSelect id="im-parentItem" value={form.parentItem} onChange={(value) => change({ parentItem: value })} options={parentOptions} placeholder="None" searchPlaceholder="Name or code" noResultsText="No active item found" />
          </Field>
          <Field label="Status" id="im-status">
            <select id="im-status" className="form-select" value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>
          <Field label="Item Specification" id="im-specification" wide>
            <textarea id="im-specification" className="form-textarea" rows={2} maxLength={500} value={form.specification} onChange={set('specification')} />
          </Field>
        </div>
      </section>
      </FormStep>

      <FormStep id="units">
      <section className="card">
        <h2 className="im-section-title">Category and Units</h2>
        <div className="im-grid">
          <Field label="Category" id="im-category" required error={errors.category}>
            {select('category', selectableRecords(categories, item?.category), codeLabel)}
          </Field>
          <Field label="UOM (Largest Unit)" id="im-uomLargest" error={errors.uomLargest}>
            {select('uomLargest', units('uomLargest'), uomLabel, { onChange: setUnit('uomLargest'), placeholder: 'No conversion' })}
          </Field>
          <Field label="UOM (Smallest Unit)" id="im-uomSmallest" error={errors.uomSmallest}>
            {select('uomSmallest', units('uomSmallest'), uomLabel, { onChange: setUnit('uomSmallest'), placeholder: 'No conversion' })}
          </Field>
          <Field
            label="UOM Relation" id="im-uomRelation" required={hasConversion} error={errors.uomRelation || wrongOrder}
            hint={relationHint}
          >
            {number('uomRelation', { disabled: !hasConversion || form.uomLargest === form.uomSmallest || isStandard })}
          </Field>
          <Field label="UOM Purchase" id="im-uomPurchase" hint={hasConversion ? '' : 'Same as the stock unit when there is no conversion.'}>
            {select('uomPurchase', ofItem('uomPurchase'), uomLabel, { placeholder: 'Same as stock unit', disabled: !hasConversion })}
          </Field>
          <Field label="UOM Stock" id="im-uom" required error={errors.uom} hint={stockUnitLocked ? 'Locked: the item is already used in this unit.' : ''}>
            {select('uom', stockUnitLocked ? units('uom') : ofItem('uom'), uomLabel, { disabled: stockUnitLocked })}
          </Field>
        </div>
      </section>
      </FormStep>

      <FormStep id="rates">
      <section className="card">
        <h2 className="im-section-title">Class, Tax and Rates</h2>
        <div className="im-grid">
          {optionField('itemClass', 'Class')}
          {optionField('itemGroup', 'Item Group')}
          <Field label="HSN/SAC Code" id="im-hsnCode">
            <input id="im-hsnCode" className="form-input" maxLength={20} value={form.hsnCode} onChange={set('hsnCode')} />
          </Field>
          <Field label="GST Rate (%)" id="im-gstRate" required error={errors.gstRate}>{number('gstRate', { max: 100 })}</Field>
          <Field label="Purchase Rate (₹)" id="im-standardPurchaseRate" error={errors.standardPurchaseRate} hint="Per stock unit. Filled into a new GRN.">{number('standardPurchaseRate')}</Field>
          <Field label="Selling Rate (₹)" id="im-standardSellingRate" error={errors.standardSellingRate}>{number('standardSellingRate')}</Field>
          <Field label="Default Godown" id="im-defaultWarehouse">
            {select('defaultWarehouse', selectableRecords(warehouses, item?.defaultWarehouse), codeLabel, { placeholder: 'None' })}
          </Field>
        </div>
      </section>
      </FormStep>

      <FormStep id="checks">
      <section className="card">
        <h2 className="im-section-title">Usage and Checks</h2>
        <div className="im-grid">
          {YES_NO_FIELDS.map((field) => yesNoField(field))}
        </div>
        <fieldset className="im-checks">
          <legend>Usage and checks</legend>
          {CHECKBOX_FIELDS.map(([field, label]) => (
            <label key={field} className="im-check" htmlFor={`im-${field}`}>
              <input id={`im-${field}`} type="checkbox" checked={form[field]} onChange={(e) => change({ [field]: e.target.checked })} />
              {label}
            </label>
          ))}
        </fieldset>
      </section>
      </FormStep>

      <FormStep id="review">
        <section className="card">
          <h2 className="im-section-title">Review</h2>
          <FormReview />
        </section>
      </FormStep>

      <div className="im-actions" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-secondary" onClick={clear} disabled={saving || !isDirty}>
          <Eraser size={16} /> Clear
        </button>
        {!isNew && (
          <button type="button" className="btn btn-secondary" onClick={() => leave(`?item=${item._id}`)} disabled={saving}>
            <Eye size={16} /> View
          </button>
        )}
        <StepperActions disabled={saving}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save'}
          </button>
        </StepperActions>
      </div>
    </StepperForm>
  );
}
