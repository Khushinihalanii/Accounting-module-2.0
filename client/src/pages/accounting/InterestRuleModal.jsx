import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { interestApi } from '../../api/interest.js';
import { listLedgers } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import {
  Calendar,
  Layers,
  AlertCircle,
  Percent,
  Clock,
  BookOpen,
  IndianRupee,
} from 'lucide-react';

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
  const [rate, setRate] = useState('');
  const [ratePeriod, setRatePeriod] = useState('yearly');
  const [calculationMethod, setCalculationMethod] = useState('simple');
  const [gracePeriod, setGracePeriod] = useState('0');
  const [gracePeriodTreatment, setGracePeriodTreatment] = useState('deduct_grace_period');
  const [defaultCreditPeriod, setDefaultCreditPeriod] = useState('30');
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().split('T')[0]);
  const [effectiveTo, setEffectiveTo] = useState('');
  const [interestLedgerId, setInterestLedgerId] = useState('');
  const [status, setStatus] = useState('active');
  const [description, setDescription] = useState('');

  const [ledgers, setLedgers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Load candidate ledgers and groups
  useEffect(() => {
    if (!companyId || !isOpen) return;
    setLoadingMasters(true);

    Promise.all([
      listLedgers(companyId, { limit: 300 }).catch(() => ({ ledgers: [] })),
      accountingGroupsApi.list(companyId, { limit: 200 }).catch(() => ({ groups: [] })),
    ])
      .then(([ledRes, grpRes]) => {
        setLedgers(ledRes.data?.ledgers || ledRes.ledgers || []);
        setGroups(grpRes.data?.groups || grpRes.groups || []);
      })
      .finally(() => setLoadingMasters(false));
  }, [companyId, isOpen]);

  // Initialize form state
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
      setRate(initialRule.rate !== undefined ? String(initialRule.rate) : '');
      setRatePeriod(initialRule.ratePeriod || 'yearly');
      setCalculationMethod(initialRule.calculationMethod || 'simple');
      setGracePeriod(String(initialRule.gracePeriod || 0));
      setGracePeriodTreatment(initialRule.gracePeriodTreatment || 'deduct_grace_period');
      setDefaultCreditPeriod(String(initialRule.defaultCreditPeriod || 30));
      setEffectiveFrom(initialRule.effectiveFrom ? initialRule.effectiveFrom.slice(0, 10) : '');
      setEffectiveTo(initialRule.effectiveTo ? initialRule.effectiveTo.slice(0, 10) : '');
      setInterestLedgerId(initialRule.interestLedger?._id || initialRule.interestLedger || '');
      setStatus(initialRule.status || 'active');
      setDescription(initialRule.description || '');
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
      setEffectiveFrom(new Date().toISOString().split('T')[0]);
      setEffectiveTo('');
      setInterestLedgerId('');
      setStatus('active');
      setDescription('');
    }
  }, [initialRule, isOpen]);

  // Options for dropdowns
  const partyLedgerOptions = useMemo(() => {
    return ledgers.map((l) => ({
      label: `${l.name} (${l.accountType || 'Ledger'})`,
      value: l._id,
    }));
  }, [ledgers]);

  const groupOptions = useMemo(() => {
    return groups.map((g) => ({
      label: `${g.name} (${g.nature || 'Group'})`,
      value: g._id,
    }));
  }, [groups]);

  const interestLedgerOptions = useMemo(() => {
    return ledgers.map((l) => ({
      label: `${l.name} [${l.code || 'GL'}]`,
      value: l._id,
    }));
  }, [ledgers]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Rule name is required.');
      return;
    }

    const numRate = parseFloat(rate);
    if (isNaN(numRate) || numRate < 0) {
      setError('Please enter a valid non-negative interest rate percentage.');
      return;
    }

    if (applyTo === 'ledger' && !ledgerId) {
      setError('Please select the party ledger for this rule.');
      return;
    }

    if (applyTo === 'group' && !groupId) {
      setError('Please select the accounting group for this rule.');
      return;
    }

    if (!effectiveFrom) {
      setError('Effective from date is required.');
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
      defaultCreditPeriod: Math.max(0, parseInt(defaultCreditPeriod, 10) || 30),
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

      if (onSuccess) {
        onSuccess(res.data?.rule || res.rule);
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save interest rule.');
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
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: '#b91c1c',
              fontSize: '0.85rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span style={{ fontWeight: 600 }}>{error}</span>
          </div>
        )}

        {/* Section 1: Basic Information */}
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
              <label className="form-label required">Rule Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Standard Debtors 18% p.a."
                className="form-input"
                required
              />
            </div>

            <div>
              <label className="form-label required">Interest Type</label>
              <select
                value={interestType}
                onChange={(e) => setInterestType(e.target.value)}
                className="form-select"
              >
                <option value="receivable">Receivable (Debtors / Customers)</option>
                <option value="payable">Payable (Creditors / Vendors)</option>
              </select>
            </div>

            <div>
              <label className="form-label required">Applicability Scope</label>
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
              <div>
                <label className="form-label required">Target Party Ledger</label>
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
              <div>
                <label className="form-label required">Target Accounting Group</label>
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
              <label className="form-label required">Rule Status</label>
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

        {/* Section 2: Interest Rates & Grace Parameters */}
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
              <label className="form-label required">Interest Rate (%)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder="18.00"
                className="form-input"
                style={{ fontWeight: 700, fontFamily: 'monospace' }}
                required
              />
            </div>

            <div>
              <label className="form-label required">Rate Period</label>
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
              <label className="form-label required">Grace Period (Days)</label>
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
              <label className="form-label required">Grace Period Treatment</label>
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
              <label className="form-label required">Default Credit Period (Days)</label>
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
              <label className="form-label required">Effective From</label>
              <input
                type="date"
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
                    ? 'Default: Interest Received A/c'
                    : 'Default: Interest Paid A/c'
                }
                searchPlaceholder="Search income/expense ledger..."
              />
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label className="form-label">Strategic Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional purpose, agreement terms, or operational scope..."
                className="form-input"
              />
            </div>
          </div>
        </div>

        {/* Modal Footer Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: '1rem',
            borderTop: '1px solid #e2e8f0',
          }}
        >
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            {isEditing ? 'Updating existing interest rule' : 'Defining new corporate interest parameter'}
          </div>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn btn-secondary"
              style={{ fontSize: '0.85rem' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn btn-primary"
              style={{ fontSize: '0.85rem', fontWeight: 600 }}
            >
              {submitting ? 'Saving Rule...' : isEditing ? 'Update Rule' : 'Create Rule'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

