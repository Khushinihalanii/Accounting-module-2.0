import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Edit2, Eraser, Eye, Save } from 'lucide-react';
import { inventoryMastersApi } from '../../../api/inventory.js';
import AutoCodeField from '../../../components/common/AutoCodeField.jsx';
import Badge from '../../../components/common/Badge.jsx';
import { AlertBanner, LoadingState } from '../../../components/common/Feedback.jsx';
import SearchableSelect from '../../../components/common/SearchableSelect.jsx';
import { findInventoryMaster } from '../../../config/inventoryMasters.js';
import { categoryPayload, categoryToForm, parentChoices, validateCategoryForm } from '../../../utils/itemCategory.js';
import { notify } from '../../../utils/notificationStore.js';
import { Facts, Field } from '../MasterFields.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../../components/common/StepperForm.jsx';

const CATEGORY_STEPS = [
  { id: 'general', title: 'Category Details', subtitle: 'Code, name and status' },
  { id: 'parent', title: 'Parent & Description', subtitle: 'Place in the tree' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const LIST_PATH = findInventoryMaster('item-categories').path;
const inactiveNote = (category) => (category?.status === 'inactive' ? 'This category is inactive now.' : '');

function ItemCategoryDetails({ category }) {
  const { parent } = category;
  const grandParent = parent?.parent;
  return (
    <section className="card">
      <h2 className="im-section-title">General Information</h2>
      <Facts
        rows={[
          ['Category Code', category.code], ['Category Name', category.name],
          ['Status', <Badge key="s" status={category.status} label={category.status === 'inactive' ? 'Inactive' : 'Active'} />],
          ['Parent Code', parent?.code], ['Parent Category Name', parent?.name],
          ['Grand Parent Code', grandParent?.code], ['Grand Parent Category Name', grandParent?.name],
          ['Description', category.description],
        ]}
      />
    </section>
  );
}

/** Add, edit and view one item category. `categoryId` is "new" or the id of the category. */
export default function ItemCategoryForm({ companyId, categoryId, isEditing, rights }) {
  const navigate = useNavigate();
  const { canCreate, canEdit } = rights;
  const isNew = categoryId === 'new';
  const isView = !isNew && !isEditing;

  const [category, setCategory] = useState(null);
  const [allCategories, setAllCategories] = useState([]);
  const [nextCode, setNextCode] = useState('');
  const [form, setForm] = useState(() => categoryToForm());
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
          isNew ? null : inventoryMastersApi.getCategory(companyId, categoryId),
          isNew ? inventoryMastersApi.getNextCategoryCode(companyId) : null,
          isView ? null : inventoryMastersApi.listCategories(companyId),
        ]);
        if (!active) return;
        setCategory(found?.category || null);
        setForm(categoryToForm(found?.category));
        setNextCode(code?.nextCode || '');
        setAllCategories(all?.categories || []);
      } catch (err) {
        if (active) setLoadError(err.message || 'The category could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [companyId, categoryId, isNew, isView]);

  const isDirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(categoryToForm(category)), [form, category]);
  const parents = useMemo(() => parentChoices(allCategories, category), [allCategories, category]);
  const parentOptions = useMemo(
    () => [{ value: '', label: 'None (main category)' }, ...parents.map((p) => ({ value: p._id, label: `${p.code || '—'} - ${p.name}` }))],
    [parents]
  );
  const parent = parents.find((p) => p._id === form.parent);
  const grandParent = parent?.parent;

  const leave = (to) => {
    if (!isView && isDirty && !window.confirm('Leave without saving the changes?')) return;
    navigate(to);
  };
  const clear = () => {
    setForm(categoryToForm(category));
    setErrors({});
    setError('');
  };
  const change = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const save = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    const found = validateCategoryForm(form);
    setErrors(found);
    if (Object.keys(found).length) {
      setError('Please correct the marked fields.');
      return;
    }
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const body = categoryPayload(form);
      const { category: saved } = isNew
        ? await inventoryMastersApi.createCategory(companyId, body)
        : await inventoryMastersApi.updateCategory(companyId, categoryId, body);
      notify.success(isNew ? `Category ${saved.code} created.` : `Category ${saved.name} updated.`);
      navigate(`?category=${saved._id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'The category could not be saved.');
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

  if (loading) return <LoadingState message="Loading category..." />;
  if (loadError || (isNew ? !canCreate : isEditing && !canEdit)) {
    return (
      <div className="im-page">
        <AlertBanner error={loadError || 'You do not have permission to change item categories.'} />
        <div>{exitButton}</div>
      </div>
    );
  }

  const title = (
    <div>
      <h1 className="page-title">{isNew ? 'Add New Category' : isView ? category.name : `Edit ${category.name}`}</h1>
      <p className="page-subtitle">Inventory Management / Masters Record / Item Category Master</p>
    </div>
  );

  if (isView) {
    return (
      <div className="im-page">
        <div className="page-header">
          {title}
          <div className="im-actions">
            {canEdit && (
              <button type="button" className="btn btn-primary" onClick={() => navigate(`?category=${category._id}&edit=1`)}>
                <Edit2 size={16} /> Edit
              </button>
            )}
            {exitButton}
          </div>
        </div>
        <ItemCategoryDetails category={category} />
      </div>
    );
  }

  const readOnly = (id, label, value, hint) => (
    <Field label={label} id={id} hint={hint}>
      <input id={id} className="form-input im-readonly" value={value || ''} placeholder="—" readOnly disabled />
    </Field>
  );

  return (
    <StepperForm steps={CATEGORY_STEPS} native={false} getErrors={() => validateCategoryForm(form)} onErrors={setErrors} fieldIds={(field) => `im-${field}`} className="im-page" onSubmit={save}>
      <div className="page-header">
        {title}
        {exitButton}
      </div>
      <AlertBanner error={error} onDismiss={() => setError('')} />

      <FormStep id="general">
      <section className="card">
        <h2 className="im-section-title">General Information</h2>
        <div className="im-grid">
          <AutoCodeField label="Category Code" value={isNew ? nextCode : category.code} isEditing={!isNew} compactBadge hint={isNew ? 'The final code is given on saving.' : 'The code cannot be changed.'} />
          <Field label="Category Name" id="im-name" required error={errors.name}>
            <input id="im-name" className="form-input" maxLength={100} value={form.name} onChange={(e) => change('name', e.target.value)} />
          </Field>
          <Field label="Status" id="im-status">
            <select id="im-status" className="form-select" value={form.status} onChange={(e) => change('status', e.target.value)}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>
        </div>
      </section>
      </FormStep>

      <FormStep id="parent">
      <section className="card">
        <h2 className="im-section-title">Parent Category</h2>
        <div className="im-grid">
          <Field label="Parent Code" id="im-parent" hint={inactiveNote(parent)}>
            <SearchableSelect id="im-parent" value={form.parent} onChange={(value) => change('parent', value)} options={parentOptions} searchPlaceholder="Name or code" noResultsText="No category found that can be the parent" />
          </Field>
          {readOnly('im-parentName', 'Parent Category Name', parent?.name)}
          {readOnly('im-grandParentCode', 'Grand Parent Code', grandParent?.code, 'Filled from the parent category.')}
          {readOnly('im-grandParentName', 'Grand Parent Category Name', grandParent?.name, inactiveNote(grandParent))}
          <Field label="Description" id="im-description" wide>
            <textarea id="im-description" className="form-textarea" rows={2} maxLength={300} value={form.description} onChange={(e) => change('description', e.target.value)} />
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
          <button type="button" className="btn btn-secondary" onClick={() => leave(`?category=${category._id}`)} disabled={saving}>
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
