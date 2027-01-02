import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Edit2, ExternalLink } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import AmountInput from '../../components/common/AmountInput.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';
import { createLedger, getNextLedgerCode, updateLedger } from '../../api/ledgers.js';
import { notify } from '../../utils/notificationStore.js';
import { partyAccountType } from '../../utils/partyLedger.js';
import {
  AUDIT_STATUSES,
  BALANCE_ALIGNMENTS,
  NOT_REVIEWED,
  PRIMARY_GROUPS,
  SUBLEDGER_TYPES,
  describeGroup,
  mainGroupText,
  expectedSign,
  sideName,
  signText,
} from '../../utils/chartOfAccounts.js';
import './chartOfAccounts.css';

const STEPS = [
  { id: 'group', title: 'Group & Schedule', subtitle: 'Where the GL belongs' },
  { id: 'account', title: 'GL Account', subtitle: 'Code, name and side' },
  { id: 'sign', title: 'Sign & Type', subtitle: 'Alignment and subledger' },
  { id: 'audit', title: 'Audit & Remarks', subtitle: 'Status and notes' },
  { id: 'review', title: 'Review & Save' },
];

const SERVER_FIELD = {
  DUPLICATE_LEDGER_CODE: 'glCode',
  CODE_IMMUTABLE: 'glCode',
  DUPLICATE_LEDGER_NAME: 'glName',
  NAME_REQUIRED: 'glName',
  INVALID_PREVIOUS_CODE: 'previousCode',
};

const startValues = (ledger, groupId) => ({
  groupId: groupId || '',
  primaryGroup: '',
  glCode: ledger?.code || '',
  previousCode: ledger?.previousCode || '',
  glName: ledger?.name || '',
  normalBalance: ledger?.normalBalance || '',
  scheduleSign: ledger?.scheduleSign ? String(ledger.scheduleSign) : '',
  balanceAlignment: ledger?.balanceAlignment || '',
  subledgerType: ledger?.subledgerType || '',
  auditStatus: ledger?.auditStatus || '',
  linkageRemark: ledger?.linkageRemark || '',
  realignmentNotes: ledger?.realignmentNotes || '',
  openingBalance: '0',
  openingBalanceType: 'Dr',
});

function Field({ id, label, error, hint, children, wide = false, required = false }) {
  return (
    <div className={`form-group coa-field${wide ? ' wide' : ''}`}>
      <label className={`form-label${required ? ' required' : ''}`} htmlFor={id}>
        {label}
      </label>
      {children}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {hint && <div className="coa-hint">{hint}</div>}
    </div>
  );
}

function Choice({ id, value, onChange, empty, options }) {
  return (
    <select id={id} className="form-select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

/**
 * Create or edit a GL with the 17 Chart of Accounts fields, in the client's order.
 * `groups` is the flat list of accounting groups of the chart; `rows` are the GLs already in it.
 */
export default function GlAccountFormModal({
  onClose,
  companyId,
  row = null,
  serial = null,
  initialGroupId = '',
  groups,
  rows,
  canEditGroups,
  onEditGroup,
  onOpenFullForm,
  onSaved,
}) {
  const ledger = row?.ledger || null;
  const isEditing = Boolean(ledger);
  const isSystem = Boolean(ledger?.isSystem);
  const [form, setForm] = useState(() => startValues(ledger, row?.groupId || initialGroupId));
  const [errors, setErrors] = useState({});
  const [nextCode, setNextCode] = useState('');
  const [saving, setSaving] = useState(false);

  const groupsById = useMemo(() => new Map(groups.map((group) => [String(group._id), group])), [groups]);
  const described = useMemo(() => groups.map((group) => describeGroup(groupsById, group._id)), [groups, groupsById]);
  const info = described.find((item) => item.groupId === String(form.groupId)) || null;
  const group = groupsById.get(String(form.groupId)) || null;
  const primaryGroup = info?.primaryGroup || form.primaryGroup;
  const partyType = partyAccountType(groups, form.groupId);

  const set = (field) => (value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };
  const typed = (field) => (event) => set(field)(event.target.value);

  useEffect(() => {
    if (isEditing) return undefined;
    let active = true;
    getNextLedgerCode(companyId, { accountType: partyType || 'General Ledger' })
      .then((res) => active && setNextCode(res?.nextCode || ''))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [companyId, isEditing, partyType]);

  const groupOptions = useMemo(
    () =>
      described
        .filter((item) => !primaryGroup || item.primaryGroup === primaryGroup)
        .filter((item) => groupsById.get(item.groupId).status !== 'inactive' || item.groupId === String(form.groupId))
        .map((item) => ({
          value: item.groupId,
          label: [item.subGroupCode, item.subGroup].filter(Boolean).join(' - '),
          searchText: `${item.scheduleId} ${item.mainGroup} ${groupsById.get(item.groupId).parent?.name || ''}`,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true })),
    [described, groupsById, primaryGroup, form.groupId]
  );

  const chooseGroup = (groupId) => {
    const next = described.find((item) => item.groupId === String(groupId));
    setForm((current) => ({
      ...current,
      groupId,
      openingBalanceType: next && Number(current.openingBalance || 0) === 0 ? next.subGroupNormal : current.openingBalanceType,
    }));
    setErrors((current) => ({ ...current, group: undefined }));
  };

  const choosePrimary = (value) =>
    setForm((current) => ({ ...current, primaryGroup: value, groupId: info && info.primaryGroup !== value ? '' : current.groupId }));

  const getErrors = () => {
    const found = {};
    const others = rows.filter((item) => item.ledger._id !== ledger?._id);
    const name = form.glName.replace(/\s+/g, ' ').trim().toLowerCase();
    const code = form.glCode.trim().toLowerCase();
    if (!form.groupId) found.group = 'Select the Sub-Group of this GL.';
    if (!name) found.glName = 'GL Account Name is required.';
    else if (others.some((item) => item.glName.replace(/\s+/g, ' ').trim().toLowerCase() === name)) {
      found.glName = 'A GL with this name already exists in this company.';
    }
    const codeOwner = code && others.find((item) => item.glCode.toLowerCase() === code);
    if (codeOwner) found.glCode = `GL Code ${form.glCode.trim()} is already used by "${codeOwner.glName}".`;
    if (!isEditing && form.openingBalance === '') found.openingBalance = 'Enter a valid opening balance, or 0.';
    return found;
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    const code = form.glCode.trim();
    const payload = {
      ...(isSystem ? {} : { name: form.glName.trim() }),
      ...(isEditing && String(form.groupId) === row.groupId ? {} : { group: form.groupId }),
      ...(code && !ledger?.code ? { code } : {}),
      previousCode: form.previousCode.trim(),
      normalBalance: form.normalBalance,
      scheduleSign: form.scheduleSign ? Number(form.scheduleSign) : null,
      balanceAlignment: form.balanceAlignment,
      subledgerType: form.subledgerType,
      auditStatus: form.auditStatus,
      linkageRemark: form.linkageRemark.trim(),
      realignmentNotes: form.realignmentNotes.trim(),
      ...(isEditing
        ? {}
        : {
            autoGenerateCode: !code,
            openingBalance: Number(form.openingBalance) || 0,
            openingBalanceType: form.openingBalanceType,
            maintainBalancesBillByBill: Boolean(partyType || group?.isSubLedger),
          }),
    };

    try {
      const result = isEditing ? await updateLedger(companyId, ledger._id, payload) : await createLedger(companyId, payload);
      notify.success(`GL "${result.ledger.name}" (${result.ledger.code}) ${isEditing ? 'updated' : 'created'}.`);
      if (result.warnings?.length) notify.warning(result.warnings.join(' '), { duration: 12000 });
      onSaved(result.ledger);
      onClose();
    } catch (err) {
      const message = err.message || 'The GL could not be saved.';
      const field = SERVER_FIELD[err.code];
      if (field) setErrors({ [field]: message });
      else notify.error(message, { title: 'GL not saved' });
      setSaving(false);
    }
  };

  const sign = form.scheduleSign ? Number(form.scheduleSign) : null;
  const erpSign = info ? expectedSign(form.normalBalance, info.subGroupNormal) : null;
  const groupHint = (from, value) =>
    !info ? 'Filled from the Sub-Group.' : value ? (from ? `From parent group "${from}".` : 'From the Sub-Group.') : 'Not set on this Sub-Group yet.';

  return (
    <Modal isOpen onClose={onClose} title={isEditing ? `Edit GL Account - ${ledger.name}` : 'Create GL Account'} maxWidth="860px">
      <StepperForm steps={STEPS} onSubmit={save} getErrors={getErrors} onErrors={setErrors} errors={errors}>
        <div className="modal-body coa-form-body">
          <FormStep id="group">
            <div className="coa-grid">
              <Field id="coa-serial" label="S.No." hint="Running number of the list. It is given automatically and is not a GL identifier.">
                <input id="coa-serial" className="form-input" disabled value={serial || 'Automatic'} />
              </Field>
              <Field id="coa-primary" label="Primary Group" hint="Choose it first to shorten the Sub-Group list, or pick the Sub-Group directly.">
                <select
                  id="coa-primary"
                  className="form-select"
                  value={primaryGroup}
                  disabled={isSystem}
                  onChange={(e) => choosePrimary(e.target.value)}
                >
                  <option value="">All primary groups</option>
                  {PRIMARY_GROUPS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="coa-main" label="Main Group (BS/P&L)" hint={groupHint(info?.mainGroupFrom, info?.mainGroup)}>
                <input id="coa-main" className="form-input" disabled value={mainGroupText(info)} />
              </Field>
              <Field id="coa-sub-code" label="Sub-Group Code" hint={groupHint(info?.subGroupCodeFrom, info?.subGroupCode)}>
                <input id="coa-sub-code" className="form-input" disabled value={info?.subGroupCode || ''} />
              </Field>
              <Field label="Sub-Group (Schedule Title)" required error={errors.group} hint={isSystem ? 'The group of a default account is locked.' : ''}>
                <div data-field="group">
                  <SearchableSelect
                    id="coa-sub-group"
                    value={form.groupId}
                    onChange={chooseGroup}
                    options={groupOptions}
                    disabled={isSystem}
                    placeholder="Select the Sub-Group"
                    disabledPlaceholder={info?.subGroup || ''}
                    searchPlaceholder="Search by code, name or schedule..."
                  />
                </div>
              </Field>
              <Field
                id="coa-schedule"
                label="Schedule/Note ID"
                hint={row?.ownSchedule ? 'Own schedule of this GL, set in the Accounts master.' : groupHint(info?.scheduleFrom, info?.scheduleId)}
              >
                <input id="coa-schedule" className="form-input" disabled value={(row?.ownSchedule && row.scheduleId) || info?.scheduleId || ''} />
              </Field>
            </div>
            {info && canEditGroups && (
              <div className="coa-note">
                <span>Main Group, Sub-Group Code and Schedule/Note ID are saved once on the Sub-Group and apply to all its GLs.</span>
                <button type="button" className="btn btn-secondary" onClick={() => onEditGroup(group)}>
                  <Edit2 size={13} /> Edit Sub-Group
                </button>
              </div>
            )}
            <div className="coa-note">
              <span>Bank, address, GST and credit details are in the full ledger form.</span>
              <button type="button" className="btn btn-secondary" onClick={() => onOpenFullForm(ledger, form.groupId)}>
                <ExternalLink size={13} /> Full Ledger Form
              </button>
            </div>
          </FormStep>

          <FormStep id="account">
            <div className="coa-grid">
              <Field
                id="coa-code"
                label="GL Code"
                error={errors.glCode}
                hint={
                  ledger?.code
                    ? 'The GL Code of a saved GL never changes.'
                    : `Type a code such as ${info?.subGroupCode || '1110'}0001, or leave it empty${nextCode ? ` to get ${nextCode}` : ' for an automatic code'}. It cannot be changed later.`
                }
              >
                <input
                  id="coa-code"
                  data-field="glCode"
                  className="form-input"
                  maxLength={30}
                  disabled={Boolean(ledger?.code)}
                  value={form.glCode}
                  onChange={typed('glCode')}
                  placeholder="Automatic"
                />
                {!ledger?.code && form.glCode.trim() && info?.subGroupCode && !form.glCode.trim().startsWith(info.subGroupCode) && (
                  <div className="coa-warning">
                    <AlertTriangle size={13} /> This code does not start with the Sub-Group Code {info.subGroupCode}.
                  </div>
                )}
              </Field>
              <Field id="coa-previous" label="Previous GL Code" error={errors.previousCode} hint="Optional. The code in the earlier books.">
                <input
                  id="coa-previous"
                  data-field="previousCode"
                  className="form-input"
                  maxLength={30}
                  value={form.previousCode}
                  onChange={typed('previousCode')}
                />
              </Field>
              <Field
                id="coa-name"
                label="GL Account Name"
                required
                wide
                error={errors.glName}
                hint={isSystem ? 'The name of a default account is locked.' : ''}
              >
                <input
                  id="coa-name"
                  data-field="glName"
                  className="form-input"
                  maxLength={120}
                  disabled={isSystem}
                  value={form.glName}
                  onChange={typed('glName')}
                />
              </Field>
              <Field
                id="coa-normal"
                label="Normal Balance"
                hint={
                  erpSign === -1
                    ? 'Opposite to its Sub-Group, so this GL counts as a contra (-1).'
                    : 'Choose the opposite side only for a contra GL, such as a Depreciation Reserve.'
                }
              >
                <select id="coa-normal" className="form-select" value={form.normalBalance} onChange={typed('normalBalance')}>
                  <option value="">Same as the Sub-Group</option>
                  <option value="Dr">DEBIT</option>
                  <option value="Cr">CREDIT</option>
                </select>
              </Field>
              <Field id="coa-sub-normal" label="Sub Group Normal" hint="Worked out from the nature of the Sub-Group.">
                <input id="coa-sub-normal" className="form-input" disabled value={sideName(info?.subGroupNormal)} />
              </Field>
            </div>
          </FormStep>

          <FormStep id="sign">
            <div className="coa-grid">
              <Field id="coa-sign" label="Schedule Sign (-1 Contra)" hint="Saved for reference. It does not change the amounts of any report.">
                <select id="coa-sign" className="form-select" value={form.scheduleSign} onChange={typed('scheduleSign')}>
                  <option value="">Not set</option>
                  <option value="1">+1</option>
                  <option value="-1">-1 (Contra)</option>
                </select>
                {sign !== null && erpSign !== null && sign !== erpSign && (
                  <div className="coa-warning">
                    <AlertTriangle size={13} /> The expected sign is {signText(erpSign)}, because the Normal Balance of this GL is{' '}
                    {erpSign === 1 ? 'the same as' : 'opposite to'} its Sub-Group. Please check the Normal Balance or this sign.
                  </div>
                )}
              </Field>
              <Field id="coa-alignment" label="Balance Alignment">
                <Choice id="coa-alignment" value={form.balanceAlignment} onChange={set('balanceAlignment')} empty="Not set" options={BALANCE_ALIGNMENTS} />
              </Field>
              <Field id="coa-type" label="Subledger / Account Type">
                <Choice id="coa-type" value={form.subledgerType} onChange={set('subledgerType')} empty="Not set" options={SUBLEDGER_TYPES} />
              </Field>
            </div>
          </FormStep>

          <FormStep id="audit">
            <div className="coa-grid">
              <Field id="coa-audit" label="Audited Status">
                <Choice id="coa-audit" value={form.auditStatus} onChange={set('auditStatus')} empty={NOT_REVIEWED} options={AUDIT_STATUSES} />
              </Field>
              <Field id="coa-remark" label="Remark / Balance Linkage Logic" wide>
                <textarea id="coa-remark" className="form-textarea" rows={2} maxLength={500} value={form.linkageRemark} onChange={typed('linkageRemark')} />
              </Field>
              <Field id="coa-realign" label="Schedule Realignment Notes" wide>
                <textarea id="coa-realign" className="form-textarea" rows={2} maxLength={500} value={form.realignmentNotes} onChange={typed('realignmentNotes')} />
              </Field>
              {!isEditing && (
                <>
                  <Field id="coa-opening" label="Opening Balance" error={errors.openingBalance} hint="Keep 0 when there is no opening balance.">
                    <AmountInput
                      id="coa-opening"
                      data-field="openingBalance"
                      className="form-input"
                      value={form.openingBalance}
                      onChange={set('openingBalance')}
                    />
                  </Field>
                  <Field id="coa-opening-type" label="Opening Balance Side">
                    <select id="coa-opening-type" className="form-select" value={form.openingBalanceType} onChange={typed('openingBalanceType')}>
                      <option value="Dr">DEBIT</option>
                      <option value="Cr">CREDIT</option>
                    </select>
                  </Field>
                </>
              )}
            </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <StepperActions disabled={saving}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEditing ? 'Update GL Account' : 'Create GL Account'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
