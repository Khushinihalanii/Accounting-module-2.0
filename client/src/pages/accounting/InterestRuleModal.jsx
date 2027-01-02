import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { interestApi } from '../../api/interest.js';
import { listLedgers } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  Calendar,
  Layers,
  AlertCircle,
  Percent,
  Clock,
  BookOpen,
  IndianRupee,
  CheckCircle2,
  RefreshCw,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { todayInput } from '../../utils/localDate.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const INTEREST_RULE_STEPS = [
  { id: 'rule', title: 'Rule & Applicability', subtitle: 'Name, type and target' },
  { id: 'rates', title: 'Rates & Dates', subtitle: 'Rate, grace, period' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

export default function InterestRuleModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialRule = null,
  onSuccess,
}) {
  const isEditing = Boolean(initialRule?._id);

  const [name, setName] = useState('');
  const [interestType, setInterestType] = useState('receivable');
  const [applyTo, setApplyTo] = useState('ledger'); // 'ledger' | 'group' | 'company'
  const [ledgerId, setLedgerId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [rate, setRate] = useState('18');
  const [ratePeriod, setRatePeriod] = useState('yearly');
  const [calculationMethod, setCalculationMethod] = useState('simple');
  const [gracePeriod, setGracePeriod] = useState('5');
  const [gracePeriodTreatment, setGracePeriodTreatment] = useState('deduct_grace_period');
  const [defaultCreditPeriod, setDefaultCreditPeriod] = useState('30');
  const [effectiveFrom, setEffectiveFrom] = useState(() => todayInput());
  const [effectiveTo, setEffectiveTo] = useState('');
  const [interestLedgerId, setInterestLedgerId] = useState('');
  const [status, setStatus] = useState('active');
  const [description, setDescription] = useState('');

  const [ledgers, setLedgers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Interest Rule Validation');

  // Load candidate ledgers and groups
  useEffect(() => {
    if (!companyId || !isOpen) return;
    setLoadingMasters(true);

    Promise.all([
      listLedgers(companyId, { limit: 500 }).catch(() => ({ ledgers: [] })),
      accountingGroupsApi.list(companyId, { limit: 300 }).catch(() => ({ groups: [] })),
    ])
      .then(([ledRes, grpRes]) => {
        setLedgers(ledRes.data?.ledgers || ledRes.ledgers || []);
        setGroups(grpRes.data?.groups || grpRes.groups || []);
      })
      .finally(() => setLoadingMasters(false));
  }, [companyId, isOpen]);

  // Initialize or reset form state
  useEffect(() => {
    if (initialRule) {
      setName(initialRule.name || '');
      setInterestType(initialRule.interestType || 'receivable');
      if (initialRule.ledger) {
        setApplyTo('ledger');
        setLedgerId(initialRule.ledger?._id || initialRule.ledger);
        setGroupId('');
      } else if (initialRule.group) {
        setApplyTo('group');
        setGroupId(initialRule.group?._id || initialRule.group);
        setLedgerId('');
      } else {
        setApplyTo('company');
        setLedgerId('');
        setGroupId('');
      }
      setRate(initialRule.rate !== undefined ? String(initialRule.rate) : '18');
      setRatePeriod(initialRule.ratePeriod || 'yearly');
      setCalculationMethod(initialRule.calculationMethod || 'simple');
      setGracePeriod(String(initialRule.gracePeriod !== undefined ? initialRule.gracePeriod : 5));
      setGracePeriodTreatment(initialRule.gracePeriodTreatment || 'deduct_grace_period');
      setDefaultCreditPeriod(String(initialRule.defaultCreditPeriod !== undefined ? initialRule.defaultCreditPeriod : 30));
      setEffectiveFrom(initialRule.effectiveFrom ? initialRule.effectiveFrom.slice(0, 10) : todayInput());
      setEffectiveTo(initialRule.effectiveTo ? initialRule.effectiveTo.slice(0, 10) : '');
      setInterestLedgerId(initialRule.interestLedger?._id || initialRule.interestLedger || '');
      setStatus(initialRule.status || 'active');
      setDescription(initialRule.description || '');
      setError(null);
    } else {
      setName('');
      setInterestType('receivable');
      setApplyTo('ledger');
      setLedgerId('');
      setGroupId('');
      setRate('18');
      setRatePeriod('yearly');
      setCalculationMethod('simple');
      setGracePeriod('5');
      setGracePeriodTreatment('deduct_grace_period');
      setDefaultCreditPeriod('30');
      setEffectiveFrom(todayInput());
      setEffectiveTo('');
      setInterestLedgerId('');
      setStatus('active');
      setDescription('');
      setError(null);
    }
  }, [initialRule, isOpen]);

  // Options for Party Ledgers (when applyTo === 'ledger')
  const partyLedgerOptions = useMemo(() => {
    return ledgers
      .map((l) => {
        const type = l.accountType || 'Ledger';
        const groupName = l.group?.name || l.group?.nature || 'General';
        let isPreferred = false;
        if (interestType === 'receivable') {
          isPreferred = type === 'Customer' || l.group?.nature === 'Assets' || type === 'Employee';
        } else {
          isPreferred = type === 'Vendor' || l.group?.nature === 'Liabilities';
        }
        return {
          label: `${l.name} (${type} • ${groupName})`,
          value: l._id,
          isPreferred,
        };
      })
      .sort((a, b) => {
        if (a.isPreferred && !b.isPreferred) return -1;
        if (!a.isPreferred && b.isPreferred) return 1;
        return a.label.localeCompare(b.label);
      });
  }, [ledgers, interestType]);

  // Options for Accounting Groups (when applyTo === 'group')
  const groupOptions = useMemo(() => {
    return groups
      .map((g) => {
        const nature = g.nature || 'Group';
        let isPreferred = false;
        if (interestType === 'receivable') {
          isPreferred = nature === 'Assets' || (g.name || '').toLowerCase().includes('debtor');
        } else {
          isPreferred = nature === 'Liabilities' || (g.name || '').toLowerCase().includes('creditor');
        }
        return {
          label: `${g.name} (${nature})`,
          value: g._id,
          isPreferred,
        };
      })
      .sort((a, b) => {
        if (a.isPreferred && !b.isPreferred) return -1;
        if (!a.isPreferred && b.isPreferred) return 1;
        return a.label.localeCompare(b.label);
      });
  }, [groups, interestType]);

  // Options for Default Booking Ledger:
  // - Filters out TDS, Tax liability, Bank, Cash accounts
  // - Prioritizes Interest Income for Receivables, and Interest Expense for Payables
  const interestLedgerOptions = useMemo(() => {
    const list = [
      {
        label:
          interestType === 'receivable'
            ? 'Default: Auto-resolve to Interest Received A/c (Income)'
            : 'Default: Auto-resolve to Interest Paid A/c (Expense)',
        value: '',
      },
    ];

    const eligible = ledgers.filter((l) => {
      const lName = (l.name || '').toLowerCase();
      // Exclude TDS, Tax Deduction, Bank, Cash
      if (
        lName.includes('tds') ||
        lName.includes('tax deducted') ||
        l.accountType === 'Bank' ||
        l.accountType === 'Cash'
      ) {
        return false;
      }
      return true;
    });

    const mapped = eligible
      .map((l) => {
        const lName = (l.name || '').toLowerCase();
        const nature = l.group?.nature;
        const groupName = l.group?.name || '';
        let isPreferred = false;

        if (interestType === 'receivable') {
          isPreferred =
            nature === 'Income' ||
            lName.includes('interest received') ||
            lName.includes('interest income');
        } else {
          isPreferred =
            nature === 'Expenses' ||
            lName.includes('interest paid') ||
            lName.includes('interest expense');
        }

        return {
          label: `${l.name} [${groupName || nature || 'General Ledger'}]`,
          value: l._id,
          isPreferred,
        };
      })
      .sort((a, b) => {
        if (a.isPreferred && !b.isPreferred) return -1;
        if (!a.isPreferred && b.isPreferred) return 1;
        return a.label.localeCompare(b.label);
      });

    return [...list, ...mapped];
  }, [ledgers, interestType]);

  // Client-side Validation Checks
  const numRate = parseFloat(rate);
  const isRateValid = !isNaN(numRate) && numRate >= 0;
  const isTargetValid =
    applyTo === 'company' ||
    (applyTo === 'ledger' && Boolean(ledgerId)) ||
    (applyTo === 'group' && Boolean(groupId));
  const isDatesValid =
    Boolean(effectiveFrom) &&
    (!effectiveTo || new Date(effectiveTo) >= new Date(effectiveFrom));
  const isFormValid = Boolean(name.trim()) && isRateValid && isTargetValid && isDatesValid;

  const validationHint = useMemo(() => {
    if (!name.trim()) return 'Rule Name is required';
    if (!isRateValid) return 'Valid non-negative interest rate is required';
    if (applyTo === 'ledger' && !ledgerId) return 'Target Party Ledger must be selected';
    if (applyTo === 'group' && !groupId) return 'Target Accounting Group must be selected';
    if (!effectiveFrom) return 'Effective From date is required';
    if (effectiveTo && new Date(effectiveTo) < new Date(effectiveFrom)) {
      return 'Effective To cannot be before Effective From';
    }
    return null;
  }, [name, isRateValid, applyTo, ledgerId, groupId, effectiveFrom, effectiveTo]);

  // The rules of handleSubmit, tied to their fields
  const collectErrors = () => {
    const errs = {};
    if (!name.trim()) errs.name = 'Rule Name is required.';
    if (applyTo === 'ledger' && !ledgerId) errs.ledgerId = 'Please select the Target Party Ledger for this rule.';
    if (applyTo === 'group' && !groupId) errs.groupId = 'Please select the Target Accounting Group for this rule.';
    if (!isRateValid) errs.rate = 'Please enter a valid non-negative interest rate percentage.';
    if (!effectiveFrom) errs.effectiveFrom = 'Effective From date is required.';
    if (effectiveFrom && !isDatesValid) errs.effectiveTo = 'Effective To date cannot be earlier than Effective From date.';
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Rule Name is required.');
      return;
    }

    if (!isRateValid) {
      setError('Please enter a valid non-negative interest rate percentage.');
      return;
    }

    if (applyTo === 'ledger' && !ledgerId) {
      setError('Please select the Target Party Ledger for this rule.');
      return;
    }

    if (applyTo === 'group' && !groupId) {
      setError('Please select the Target Accounting Group for this rule.');
      return;
    }

    if (!effectiveFrom) {
      setError('Effective From date is required.');
      return;
    }

    if (effectiveTo && new Date(effectiveTo) < new Date(effectiveFrom)) {
      setError('Effective To date cannot be earlier than Effective From date.');
      return;
    }

    const payload = {
      name: name.trim(),
      interestType,
      ledger: applyTo === 'ledger' ? ledgerId : null,
      group: applyTo === 'group' ? groupId : null,
      rate: numRate,
      ratePeriod,
      calculationMethod,
      gracePeriod: Math.max(0, parseInt(gracePeriod, 10) || 0),
      gracePeriodTreatment,
      defaultCreditPeriod: defaultCreditPeriod === '' ? 30 : Number(defaultCreditPeriod),
      effectiveFrom,
      effectiveTo: effectiveTo || null,
      interestLedger: interestLedgerId || null,
      status,
      description: description.trim(),
    };

    try {
      setSubmitting(true);
      let res;
      if (isEditing) {
        res = await interestApi.updateRule(companyId, initialRule._id, payload);
      } else {
        res = await interestApi.createRule(companyId, payload);
      }

      const saved = res.data?.rule || res.rule;
      if (onSuccess) {
        onSuccess(saved);
      }
      onClose();
    } catch (err) {
      const errMsg =
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message ||
        'Failed to save interest rule. Please try again.';
      setError(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Interest Rule: ${initialRule?.name || ''}` : 'Configure New Interest Rule'}
      maxWidth="860px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(86vh, calc(100vh - 2rem))',
      }}
    >
      <StepperForm steps={INTEREST_RULE_STEPS} getErrors={collectErrors} onSubmit={handleSubmit}
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {/* Scrollable Modal Content Body */}
        <div
          className="modal-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '1.25rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          {error && (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                color: '#b91c1c',
                fontSize: '0.85rem',
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span style={{ fontWeight: 600 }}>{error}</span>
            </div>
          )}

          <FormStep id="rule">
          {/* Section 1: Rule Definition & Applicability */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1.25rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                paddingBottom: '0.75rem',
                borderBottom: '1px solid #e2e8f0',
                fontWeight: 700,
                fontSize: '0.875rem',
                color: '#1e293b',
                marginBottom: '1rem',
              }}
            >
              <Percent size={16} style={{ color: '#2563eb' }} />
              <span>Rule Definition & Applicability</span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: '1rem',
              }}
            >
              <div>
                <label className="form-label required">Rule Name *</label>
                <input
                  type="text"
                  data-field="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Standard Debtors 18% p.a."
                  className="form-input"
                  maxLength={120}
                  required
                />
              </div>

              <div>
                <label className="form-label required">Interest Type *</label>
                <select
                  value={interestType}
                  onChange={(e) => {
                    const newType = e.target.value;
                    setInterestType(newType);
                    // Reset custom interest ledger if switched to avoid mismatch
                    setInterestLedgerId('');
                  }}
                  className="form-select"
                >
                  <option value="receivable">Receivable (Debtors / Customers)</option>
                  <option value="payable">Payable (Creditors / Vendors)</option>
                </select>
              </div>

              <div>
                <label className="form-label required">Applicability Scope *</label>
                <select
                  value={applyTo}
                  onChange={(e) => setApplyTo(e.target.value)}
                  className="form-select"
                >
                  <option value="ledger">Specific Ledger Account</option>
                  <option value="group">Entire Accounting Group</option>
                  <option value="company">All Eligible Company Ledgers</option>
                </select>
              </div>

              {applyTo === 'ledger' && (
                <div data-field="ledgerId">
                  <label className="form-label required">Target Party Ledger *</label>
                  <SearchableSelect
                    options={partyLedgerOptions}
                    value={ledgerId}
                    onChange={setLedgerId}
                    placeholder="Select Party Ledger..."
                    searchPlaceholder="Search party ledger..."
                  />
                </div>
              )}

              {applyTo === 'group' && (
                <div data-field="groupId">
                  <label className="form-label required">Target Accounting Group *</label>
                  <SearchableSelect
                    options={groupOptions}
                    value={groupId}
                    onChange={setGroupId}
                    placeholder="Select Group (e.g. Sundry Debtors)..."
                    searchPlaceholder="Search group..."
                  />
                </div>
              )}

              <div>
                <label className="form-label required">Rule Status *</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="form-select"
                >
                  <option value="active">Active (Calculate Interest)</option>
                  <option value="inactive">Inactive (Dormant)</option>
                </select>
              </div>
            </div>
          </div>
          </FormStep>

          <FormStep id="rates">
          {/* Section 2: Interest Rates, Overdue Boundaries & Grace Periods */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1.25rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                paddingBottom: '0.75rem',
                borderBottom: '1px solid #e2e8f0',
                fontWeight: 700,
                fontSize: '0.875rem',
                color: '#1e293b',
                marginBottom: '1rem',
              }}
            >
              <Clock size={16} style={{ color: '#2563eb' }} />
              <span>Rates, Overdue Boundaries & Grace Periods</span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '1rem',
              }}
            >
              <div>
                <label className="form-label required">Interest Rate (%) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  data-field="rate"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  placeholder="18.00"
                  className="form-input"
                  style={{ fontWeight: 700, fontFamily: 'monospace' }}
                  required
                />
              </div>

              <div>
                <label className="form-label required">Rate Period *</label>
                <select
                  value={ratePeriod}
                  onChange={(e) => setRatePeriod(e.target.value)}
                  className="form-select"
                >
                  <option value="yearly">Per Year (365-day year)</option>
                  <option value="monthly">Per Month (30-day month)</option>
                  <option value="daily">Per Day (Daily Rate)</option>
                </select>
              </div>

              <div>
                <label className="form-label required">Grace Period (Days) *</label>
                <input
                  type="number"
                  min="0"
                  value={gracePeriod}
                  onChange={(e) => setGracePeriod(e.target.value)}
                  placeholder="0"
                  className="form-input"
                />
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                  Penalty-free days after bill due date
                </div>
              </div>

              <div>
                <label className="form-label required">Grace Period Treatment *</label>
                <select
                  value={gracePeriodTreatment}
                  onChange={(e) => setGracePeriodTreatment(e.target.value)}
                  className="form-select"
                >
                  <option value="deduct_grace_period">Deduct Grace Days (Charge past grace)</option>
                  <option value="charge_from_due_date">Charge from Due Date (Once overdue)</option>
                </select>
              </div>

              <div>
                <label className="form-label required">Default Credit Period (Days) *</label>
                <input
                  type="number"
                  min="0"
                  value={defaultCreditPeriod}
                  onChange={(e) => setDefaultCreditPeriod(e.target.value)}
                  placeholder="30"
                  className="form-input"
                />
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                  Used if party ledger has no credit days set
                </div>
              </div>

              <div>
                <label className="form-label required">Effective From *</label>
                <input
                  type="date"
                  data-field="effectiveFrom"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="form-input"
                  required
                />
              </div>

              <div>
                <label className="form-label">Effective To (Optional)</label>
                <input
                  type="date"
                  data-field="effectiveTo"
                  value={effectiveTo}
                  onChange={(e) => setEffectiveTo(e.target.value)}
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">Default Booking Ledger</label>
                <SearchableSelect
                  options={interestLedgerOptions}
                  value={interestLedgerId}
                  onChange={setInterestLedgerId}
                  placeholder={
                    interestType === 'receivable'
                      ? 'Default: Auto-resolve to Interest Received A/c'
                      : 'Default: Auto-resolve to Interest Paid A/c'
                  }
                  searchPlaceholder="Search income/expense ledger..."
                />
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                  {interestType === 'receivable'
                    ? 'Credit to Interest Income ledger on customer overdue'
                    : 'Debit to Interest Expense ledger on vendor overdue'}
                </div>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Strategic Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional purpose, agreement terms, or operational scope..."
                  className="form-input"
                  maxLength={500}
                />
              </div>
            </div>
          </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        {/* Modal Footer Controls - ALWAYS VISIBLE AND PINNED TO BOTTOM */}
        <div
          className="modal-footer"
          style={{
            flexShrink: 0,
            padding: '0.75rem 1.25rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 -2px 6px rgba(0,0,0,0.03)',
            zIndex: 10,
          }}
        >
          {/* Validation Status Indicator */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem' }}>
            {validationHint ? (
              <span style={{ color: '#d97706', display: 'flex', alignItems: 'center', gap: 5 }}>
                <AlertCircle size={14} />
                <span>{validationHint}</span>
              </span>
            ) : (
              <span style={{ color: '#059669', display: 'flex', alignItems: 'center', gap: 5, fontWeight: 500 }}>
                <CheckCircle2 size={14} />
                <span>Ready to {isEditing ? 'update' : 'create'} rule</span>
              </span>
            )}
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn btn-secondary"
              style={{
                padding: '0.5rem 1.15rem',
                fontSize: '0.85rem',
                fontWeight: 500,
                cursor: submitting ? 'not-allowed' : 'pointer',
                borderRadius: '6px',
              }}
            >
              Cancel
            </button>
            <StepperActions disabled={submitting}>
              <button
                type="submit"
                disabled={submitting || !isFormValid}
                className="btn btn-primary"
                style={{
                  padding: '0.5rem 1.35rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  borderRadius: '6px',
                  cursor: submitting || !isFormValid ? 'not-allowed' : 'pointer',
                  backgroundColor: !isFormValid || submitting ? '#94a3b8' : '#2563eb',
                  borderColor: !isFormValid || submitting ? '#94a3b8' : '#2563eb',
                  color: '#ffffff',
                  boxShadow: isFormValid && !submitting ? '0 1px 3px rgba(37, 99, 235, 0.3)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                {submitting && (
                  <RefreshCw size={14} style={{ animation: 'spin 0.8s linear infinite' }} />
                )}
                <span>{submitting ? 'Saving Rule...' : isEditing ? 'Update Rule' : 'Create Rule'}</span>
              </button>
            </StepperActions>
          </div>
        </div>
      </StepperForm>
    </Modal>
  );
}
