import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Edit2, Eraser, Eye, Save } from 'lucide-react';
import { inventoryMastersApi } from '../../../api/inventory.js';
import AutoCodeField from '../../../components/common/AutoCodeField.jsx';
import Badge from '../../../components/common/Badge.jsx';
import { AlertBanner, LoadingState } from '../../../components/common/Feedback.jsx';
import SearchableSelect from '../../../components/common/SearchableSelect.jsx';
import { findInventoryMaster } from '../../../config/inventoryMasters.js';
import { notify } from '../../../utils/notificationStore.js';
import { baseChoices, uomLabel, uomPayload, uomToForm, validateUomForm } from '../../../utils/uom.js';
import { Facts, Field } from '../MasterFields.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../../components/common/StepperForm.jsx';

const UOM_STEPS = [
  { id: 'general', title: 'General Information', subtitle: 'Name, symbol and type' },
  { id: 'conversion', title: 'Conversion & Decimals', subtitle: 'Base unit and factor' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const LIST_PATH = findInventoryMaster('uoms').path;

function UomDetails({ uom }) {
  const { baseUom, decimalPlaces } = uom;
  return (
    <>
      <section className="card">
        <h2 className="im-section-title">General Information</h2>
        <Facts
          rows={[
            ['UOM Code', uom.code], ['UOM Name', uom.name], ['UOM Short Name / Symbol', uom.symbol], ['UOM Type', uom.uomType || 'Not set'],
            ['Status', <Badge key="s" status={uom.status} label={uom.status === 'inactive' ? 'Inactive' : 'Active'} />],
            ['Description', uom.description],
          ]}
        />
      </section>
      <section className="card">
        <h2 className="im-section-title">Conversion and Decimals</h2>
        <Facts
          rows={[
            ['Base UOM', uomLabel(baseUom)], ['Conversion Factor', uom.conversionFactor],
            ['Conversion', baseUom && `1 ${uom.symbol} = ${uom.conversionFactor} ${baseUom.symbol}`],
            ['Allow Decimal', decimalPlaces > 0 ? 'Yes' : 'No'], ['Decimal Precision', decimalPlaces > 0 ? decimalPlaces : ''],
          ]}
        />
      </section>
    </>
  );
}

/** Add, edit and view one unit. `uomId` is "new" or the id of the unit. */
export default function UomForm({ companyId, uomId, isEditing, rights, options }) {
  const navigate = useNavigate();
  const { canCreate, canEdit } = rights;
  const isNew = uomId === 'new';
  const isView = !isNew && !isEditing;

  const [uom, setUom] = useState(null);
  const [allUoms, setAllUoms] = useState([]);
  const [nextCode, setNextCode] = useState('');
  const [form, setForm] = useState(() => uomToForm());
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
        const [found, code, all] = await Promise.all([
          isNew ? null : inventoryMastersApi.getUom(companyId, uomId),
          isNew ? inventoryMastersApi.getNextUomCode(companyId) : null,
          isView ? null : inventoryMastersApi.listUoms(companyId),
        ]);
        if (!active) return;
        setUom(found?.uom || null);
        setForm(uomToForm(found?.uom));
        setNextCode(code?.nextCode || '');
        setAllUoms(all?.uoms || []);
      } catch (err) {
        if (active) setLoadError(err.message || 'The unit could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [companyId, uomId, isNew, isView]);

  const isDirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(uomToForm(uom)), [form, uom]);
  const canConvert = options.convertibleTypes.includes(form.uomType);
  const bases = useMemo(() => (canConvert ? baseChoices(allUoms, form.uomType, uom) : []), [allUoms, form.uomType, uom, canConvert]);
  const baseOptions = useMemo(
    () => [{ value: '', label: 'None' }, ...bases.map((u) => ({ value: u._id, label: uomLabel(u) }))],
    [bases]
  );
  const base = bases.find((u) => u._id === form.baseUom);

  const leave = (to) => {
    if (!isView && isDirty && !window.confirm('Leave without saving the changes?')) return;
    navigate(to);
  };
  const clear = () => {
    setForm(uomToForm(uom));
    setErrors({});
    setError('');
  };
  const change = (changes) => {
    setForm((prev) => ({ ...prev, ...changes }));
    setErrors((prev) => ({ ...prev, ...Object.fromEntries(Object.keys(changes).map((field) => [field, ''])) }));
  };
  const set = (field) => (e) => change({ [field]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    const found = validateUomForm(form);
    setErrors(found);
    if (Object.keys(found).length) {
      setError('Please correct the marked fields.');
      return;
    }
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const body = uomPayload(form);
      const { uom: saved } = isNew
        ? await inventoryMastersApi.createUom(companyId, body)
        : await inventoryMastersApi.updateUom(companyId, uomId, body);
      notify.success(isNew ? `UOM ${saved.code} created.` : `UOM ${saved.name} updated.`);
      navigate(`?uom=${saved._id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'The unit could not be saved.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const exitButton = (
    <button type="button" className="btn btn-secondary" onClick={() => leave(LIST_PATH)}>
      <ArrowLeft size={16} /> Exit
    </button>
  );

  if (loading) return <LoadingState message="Loading unit..." />;
  if (loadError || (isNew ? !canCreate : isEditing && !canEdit)) {
    return (
      <div className="im-page">
        <AlertBanner error={loadError || 'You do not have permission to change units of measurement.'} />
        <div>{exitButton}</div>
      </div>
    );
  }

  const title = (
    <div>
      <h1 className="page-title">{isNew ? 'Add New UOM' : isView ? uomLabel(uom) : `Edit ${uomLabel(uom)}`}</h1>
      <p className="page-subtitle">Inventory Management / Masters Record / UOM Master</p>
    </div>
  );

  if (isView) {
    return (
      <div className="im-page">
        <div className="page-header">
          {title}
          <div className="im-actions">
            {canEdit && (
              <button type="button" className="btn btn-primary" onClick={() => navigate(`?uom=${uom._id}&edit=1`)}>
                <Edit2 size={16} /> Edit
              </button>
            )}
            {exitButton}
          </div>
        </div>
        <UomDetails uom={uom} />
      </div>
    );
  }

  let baseHint = 'Only units of the same UOM type.';
  if (!form.uomType) baseHint = 'Select the UOM type first.';
  else if (!canConvert) baseHint = `${form.uomType} units differ per item: set the UOM Relation in the Stock Item Master.`;
  else if (base?.status === 'inactive') baseHint = 'This unit is inactive now.';
  const symbol = form.symbol.trim().toUpperCase() || 'this unit';

  return (
    <StepperForm steps={UOM_STEPS} native={false} getErrors={() => validateUomForm(form)} onErrors={setErrors} fieldIds={(field) => `im-${field}`} className="im-page" onSubmit={save}>
      <div className="page-header">
        {title}
        {exitButton}
      </div>
      <AlertBanner error={error} onDismiss={() => setError('')} />

      <FormStep id="general">
      <section className="card">
        <h2 className="im-section-title">General Information</h2>
        <div className="im-grid">
          <AutoCodeField label="UOM Code" value={isNew ? nextCode : uom.code} isEditing={!isNew} compactBadge hint={isNew ? 'The final code is given on saving.' : 'The code cannot be changed.'} />
          <Field label="UOM Name" id="im-name" required error={errors.name}>
            <input id="im-name" className="form-input" maxLength={50} placeholder="e.g. Kilogram" value={form.name} onChange={set('name')} />
          </Field>
          <Field label="UOM Short Name / Symbol" id="im-symbol" required error={errors.symbol}>
            <input id="im-symbol" className="form-input" maxLength={20} placeholder="e.g. KG" value={form.symbol} onChange={(e) => change({ symbol: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="UOM Type" id="im-uomType" required error={errors.uomType}>
            {/* A base unit of another type can no longer be right */}
            <select id="im-uomType" className="form-select" value={form.uomType} onChange={(e) => change({ uomType: e.target.value, baseUom: '', conversionFactor: '' })}>
              <option value="">Select</option>
              {options.uomTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </Field>
          <Field label="Status" id="im-status">
            <select id="im-status" className="form-select" value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>
          <Field label="Description" id="im-description" wide>
            <textarea id="im-description" className="form-textarea" rows={2} maxLength={300} value={form.description} onChange={set('description')} />
          </Field>
        </div>
      </section>
      </FormStep>

      <FormStep id="conversion">
      <section className="card">
        <h2 className="im-section-title">Conversion and Decimals</h2>
        <div className="im-grid">
          <Field label="Base UOM" id="im-baseUom" hint={baseHint}>
            <SearchableSelect
              id="im-baseUom" value={form.baseUom} disabled={!canConvert} options={baseOptions} placeholder="None" searchPlaceholder="Name or symbol"
              noResultsText="No active unit of this type found" onChange={(value) => change({ baseUom: value, ...(value ? {} : { conversionFactor: '' }) })}
            />
          </Field>
          <Field
            label="Conversion Factor" id="im-conversionFactor" required={Boolean(base)} error={errors.conversionFactor}
            hint={base ? `1 ${symbol} = ${form.conversionFactor || '?'} ${base.symbol}` : 'Needed only with a base UOM.'}
          >
            <input
              id="im-conversionFactor" type="number" min="0" step="any" className="form-input" disabled={!base} value={form.conversionFactor}
              onChange={set('conversionFactor')} onWheel={(e) => e.currentTarget.blur()}
            />
          </Field>
          <Field label="Allow Decimal" id="im-allowDecimal" hint={form.allowDecimal ? '' : 'Quantities in this unit are whole numbers.'}>
            <select
              id="im-allowDecimal" className="form-select" value={form.allowDecimal ? 'yes' : 'no'}
              onChange={(e) => change(e.target.value === 'yes' ? { allowDecimal: true, decimalPlaces: '2' } : { allowDecimal: false, decimalPlaces: '' })}
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
          </Field>
          <Field label="Decimal Precision" id="im-decimalPlaces" required={form.allowDecimal} error={errors.decimalPlaces} hint="Digits after the decimal point.">
            <select id="im-decimalPlaces" className="form-select" value={form.decimalPlaces} disabled={!form.allowDecimal} onChange={set('decimalPlaces')}>
              {!form.allowDecimal && <option value="">—</option>}
              {['1', '2', '3', '4'].map((places) => <option key={places} value={places}>{places}</option>)}
            </select>
          </Field>
        </div>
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
          <button type="button" className="btn btn-secondary" onClick={() => leave(`?uom=${uom._id}`)} disabled={saving}>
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
