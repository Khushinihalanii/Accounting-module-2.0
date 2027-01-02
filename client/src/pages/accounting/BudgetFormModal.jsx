import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { budgetsApi } from '../../api/budgets.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { listLedgers } from '../../api/ledgers.js';
import { costCategoriesApi } from '../../api/costCategories.js';
import { costCentresApi } from '../../api/costCentres.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  Plus,
  Trash2,
  AlertCircle,
  Calendar,
  Layers,
  BookOpen,
  Tag,
  Target,
  FileText,
  IndianRupee,
  Calculator,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const BUDGET_STEPS = [
  { id: 'details', title: 'Budget Details', subtitle: 'Year, period and type' },
  { id: 'allocations', title: 'Allocations', subtitle: 'Amount per target' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

export default function BudgetFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialBudget = null,
  onSuccess,
}) {
  const isEditing = Boolean(initialBudget?._id);

  // Master lists for targets
  const [groups, setGroups] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [centres, setCentres] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(false);

  // Form State
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeLoading, setCodeLoading] = useState(false);
  const [financialYear, setFinancialYear] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budgetPeriod, setBudgetPeriod] = useState('Annually');
  const [budgetType, setBudgetType] = useState('Primary');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');

  // Allocation Rows
  const [allocations, setAllocations] = useState([
    {
      id: 'row-1',
      allocationType: 'ledger',
      targetId: '',
      amount: '',
      notes: '',
      periodBreakdown: [],
    },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Budget Validation');

  // Load master data for dropdown targets
  useEffect(() => {
    if (!companyId) return;

    let mounted = true;
    setLoadingMasters(true);

    Promise.all([
      accountingGroupsApi.list(companyId, { limit: 200 }).catch(() => ({ groups: [] })),
      listLedgers(companyId, { limit: 200 }).catch(() => ({ ledgers: [] })),
      costCategoriesApi.list(companyId, { limit: 100 }).catch(() => ({ categories: [] })),
      costCentresApi.list(companyId, { limit: 200 }).catch(() => ({ centres: [] })),
    ])
      .then(([grpRes, ledRes, catRes, cenRes]) => {
        if (!mounted) return;
        setGroups(grpRes.data?.groups || grpRes.groups || []);
        setLedgers(ledRes.data?.ledgers || ledRes.ledgers || []);
        setCategories(catRes.data?.categories || catRes.categories || []);
        setCentres(cenRes.data?.centres || cenRes.centres || []);
      })
      .finally(() => {
        if (mounted) setLoadingMasters(false);
      });

    return () => {
      mounted = false;
    };
  }, [companyId]);

  // Determine current FY from company
  const defaultFYInfo = useMemo(() => {
    if (selectedCompany?.financialYearFrom) {
      const d = new Date(selectedCompany.financialYearFrom);
      const startYear = d.getFullYear();
      const endYear = startYear + 1;
      return {
        financialYear: `${startYear}-${endYear}`,
        startDate: `${startYear}-04-01`,
        endDate: `${endYear}-03-31`,
      };
    }
    const now = new Date();
    const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const endYear = startYear + 1;
    return {
      financialYear: `${startYear}-${endYear}`,
      startDate: `${startYear}-04-01`,
      endDate: `${endYear}-03-31`,
    };
  }, [selectedCompany]);

  // Populate initial values when opening modal
  useEffect(() => {
    if (initialBudget) {
      setName(initialBudget.name || '');
      setCode(initialBudget.code || '');
      setFinancialYear(initialBudget.financialYear || defaultFYInfo.financialYear);
      setStartDate(initialBudget.startDate ? initialBudget.startDate.substring(0, 10) : defaultFYInfo.startDate);
      setEndDate(initialBudget.endDate ? initialBudget.endDate.substring(0, 10) : defaultFYInfo.endDate);
      setBudgetPeriod(initialBudget.budgetPeriod || 'Annually');
      setBudgetType(initialBudget.budgetType || 'Primary');
      setDescription(initialBudget.description || '');
      setStatus(initialBudget.status || 'active');

      if (initialBudget.allocations && initialBudget.allocations.length > 0) {
        setAllocations(
          initialBudget.allocations.map((a, idx) => {
            let targetId = '';
            if (a.allocationType === 'group') targetId = a.group?._id || a.group;
            else if (a.allocationType === 'ledger') targetId = a.ledger?._id || a.ledger;
            else if (a.allocationType === 'cost_category') targetId = a.costCategory?._id || a.costCategory;
            else if (a.allocationType === 'cost_centre') targetId = a.costCentre?._id || a.costCentre;

            return {
              id: `row-${idx + 1}`,
              allocationType: a.allocationType || 'ledger',
              targetId: targetId || '',
              amount: a.amount?.toString() || '',
              notes: a.notes || '',
              periodBreakdown: a.periodBreakdown || [],
            };
          })
        );
      }
    } else if (isOpen) {
      // Default new budget state
      setName('');
      setCode('');
      setFinancialYear(defaultFYInfo.financialYear);
      setStartDate(defaultFYInfo.startDate);
      setEndDate(defaultFYInfo.endDate);
      setBudgetPeriod('Annually');
      setBudgetType('Primary');
      setDescription('');
      setStatus('active');
      setAllocations([
        {
          id: 'row-1',
          allocationType: 'ledger',
          targetId: '',
          amount: '',
          notes: '',
          periodBreakdown: [],
        },
      ]);
      if (companyId) {
        setCodeLoading(true);
        budgetsApi
          .getNextCode(companyId)
          .then((res) => {
            if (res?.nextCode) setCode(res.nextCode);
          })
          .catch(() => {})
          .finally(() => setCodeLoading(false));
      }
    }
  }, [initialBudget, defaultFYInfo, isOpen, companyId]);

  // Automatically update start and end dates when financial year is typed
  const handleFinancialYearChange = (val) => {
    setFinancialYear(val);
    const match = val.match(/^(\d{4})[-–](\d{2,4})$/);
    if (match) {
      const startYear = parseInt(match[1], 10);
      const endYear = startYear + 1;
      setStartDate(`${startYear}-04-01`);
      setEndDate(`${endYear}-03-31`);
    }
  };

  // Add allocation row
  const handleAddRow = () => {
    setAllocations((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        allocationType: 'ledger',
        targetId: '',
        amount: '',
        notes: '',
        periodBreakdown: [],
      },
    ]);
  };

  // Remove allocation row
  const handleRemoveRow = (id) => {
    setAllocations((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((r) => r.id !== id);
    });
  };

  // Update allocation row field
  const handleUpdateRow = (id, field, value) => {
    setAllocations((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (field === 'allocationType') {
          return { ...r, allocationType: value, targetId: '', periodBreakdown: [] };
        }
        return { ...r, [field]: value };
      })
    );
  };

  // Calculate total budget amount from allocation rows
  const totalBudgetAmount = useMemo(() => {
    return allocations.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
  }, [allocations]);

  // Options helpers
  const groupOptions = useMemo(
    () => groups.map((g) => ({ label: `${g.name} (${g.nature || 'Group'})`, value: g._id })),
    [groups]
  );

  const ledgerOptions = useMemo(
    () => ledgers.map((l) => ({ label: `${l.name} [${l.code || 'GL'}]`, value: l._id })),
    [ledgers]
  );

  const categoryOptions = useMemo(
    () => categories.map((c) => ({ label: `${c.name} (${c.code || 'CAT'})`, value: c._id })),
    [categories]
  );

  const centreOptions = useMemo(
    () => centres.map((c) => ({ label: `${c.name} (${c.code || 'CC'})`, value: c._id })),
    [centres]
  );

  const getTargetOptions = (type) => {
    if (type === 'group') return groupOptions;
    if (type === 'ledger') return ledgerOptions;
    if (type === 'cost_category') return categoryOptions;
    if (type === 'cost_centre') return centreOptions;
    return [];
  };

  // Client-side Validation Checks
  const isFormValid = useMemo(() => {
    if (!name.trim()) return false;
    if (!financialYear.trim()) return false;
    if (!startDate || !endDate) return false;
    if (new Date(endDate) < new Date(startDate)) return false;
    if (allocations.length === 0) return false;
    for (const row of allocations) {
      if (!row.targetId) return false;
      const num = parseFloat(row.amount);
      if (isNaN(num) || num < 0) return false;
    }
    return true;
  }, [name, financialYear, startDate, endDate, allocations]);

  const validationHint = useMemo(() => {
    if (!name.trim()) return 'Budget Name is required';
    if (!financialYear.trim()) return 'Financial Year is required';
    if (!startDate || !endDate) return 'Start & End Dates are required';
    if (new Date(endDate) < new Date(startDate)) return 'End Date cannot be before Start Date';
    if (allocations.length === 0) return 'At least one allocation row is required';
    for (let i = 0; i < allocations.length; i++) {
      if (!allocations[i].targetId) return `Row ${i + 1}: Target is required`;
      const num = parseFloat(allocations[i].amount);
      if (isNaN(num) || num < 0) return `Row ${i + 1}: Valid amount required`;
    }
    return null;
  }, [name, financialYear, startDate, endDate, allocations]);

  // The rules of handleSubmit, tied to their fields
  const collectErrors = () => {
    const errs = {};
    if (!name.trim()) errs.name = 'Budget Name is required.';
    if (!financialYear.trim()) errs.financialYear = 'Financial Year is required.';
    if (startDate && endDate && new Date(endDate) < new Date(startDate)) errs.endDate = 'End Date cannot precede Start Date.';
    const seen = new Set();
    allocations.forEach((row, i) => {
      const key = `${row.allocationType}:${row.targetId}`;
      if (!row.targetId) errs[`target-${row.id}`] = `Row ${i + 1}: Please select a target.`;
      else if (seen.has(key)) errs[`target-${row.id}`] = `Row ${i + 1}: This target is already used above.`;
      seen.add(key);
    });
    return errs;
  };

  // Submit Handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Budget Name is required.');
      return;
    }

    if (!financialYear.trim()) {
      setError('Financial Year is required.');
      return;
    }

    if (!startDate || !endDate) {
      setError('Start Date and End Date are required.');
      return;
    }

    if (new Date(endDate) < new Date(startDate)) {
      setError('End Date cannot precede Start Date.');
      return;
    }

    // Validate allocations
    if (allocations.length === 0) {
      setError('At least one allocation row is required.');
      return;
    }

    const seenTargets = new Set();
    const formattedAllocations = [];

    for (let i = 0; i < allocations.length; i++) {
      const row = allocations[i];
      if (!row.targetId) {
        setError(`Row ${i + 1}: Please select a target for "${row.allocationType.replace('_', ' ')}".`);
        return;
      }

      const duplicateKey = `${row.allocationType}:${row.targetId}`;
      if (seenTargets.has(duplicateKey)) {
        setError(`Row ${i + 1}: Duplicate allocation detected for this entity.`);
        return;
      }
      seenTargets.add(duplicateKey);

      const numAmount = parseFloat(row.amount);
      if (isNaN(numAmount) || numAmount < 0) {
        setError(`Row ${i + 1}: Allocation amount must be a positive number or zero.`);
        return;
      }

      const allocPayload = {
        allocationType: row.allocationType,
        amount: numAmount,
        notes: row.notes || '',
      };

      if (row.allocationType === 'group') allocPayload.group = row.targetId;
      else if (row.allocationType === 'ledger') allocPayload.ledger = row.targetId;
      else if (row.allocationType === 'cost_category') allocPayload.costCategory = row.targetId;
      else if (row.allocationType === 'cost_centre') allocPayload.costCentre = row.targetId;

      formattedAllocations.push(allocPayload);
    }

    const payload = {
      name: name.trim(),
      financialYear: financialYear.trim(),
      startDate,
      endDate,
      budgetPeriod,
      budgetType,
      description: description.trim(),
      status,
      allocations: formattedAllocations,
      ...(isEditing ? {} : { autoGenerateCode: true }),
    };

    try {
      setSubmitting(true);
      let response;
      if (isEditing) {
        response = await budgetsApi.update(companyId, initialBudget._id, payload);
      } else {
        response = await budgetsApi.create(companyId, payload);
      }

      if (onSuccess) {
        onSuccess(response.data?.budget || response.budget);
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save budget. Please review the form and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Budget: ${initialBudget?.name || ''}` : 'Create New Budget Master'}
      maxWidth="940px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(86vh, calc(100vh - 2rem))',
      }}
    >
      <StepperForm steps={BUDGET_STEPS} getErrors={collectErrors} onSubmit={handleSubmit}
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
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
              gap: 8,
              color: '#b91c1c',
              fontSize: '0.85rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span style={{ fontWeight: 600 }}>{error}</span>
          </div>
        )}

        <FormStep id="details">
        {/* Basic Header Details Card */}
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
            <Calendar size={16} style={{ color: '#2563eb' }} />
            <span>Budget Master Information</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '1rem',
            }}
          >
            <div>
              <label className="form-label required">Budget Name</label>
              <input
                type="text"
                data-field="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. FY 2026-27 Corporate Operational Budget"
                className="form-input"
                required
              />
            </div>

            <AutoCodeField
              label="Budget Code"
              value={code}
              loading={codeLoading}
              isEditing={isEditing}
              required={!isEditing}
              hint="Auto-generated budget code (e.g. BDG-001)"
            />

            <div>
              <label className="form-label required">Financial Year</label>
              <input
                type="text"
                data-field="financialYear"
                value={financialYear}
                onChange={(e) => handleFinancialYearChange(e.target.value)}
                placeholder="e.g. 2026-2027"
                className="form-input"
                required
              />
            </div>

            <div>
              <label className="form-label required">Budget Period</label>
              <select
                value={budgetPeriod}
                onChange={(e) => setBudgetPeriod(e.target.value)}
                className="form-select"
              >
                <option value="Annually">Annually (Full Year)</option>
                <option value="Monthly">Monthly</option>
                <option value="Quarterly">Quarterly</option>
                <option value="Half-Yearly">Half-Yearly</option>
                <option value="Custom">Custom Date Range</option>
              </select>
            </div>

            <div>
              <label className="form-label required">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="form-input"
                required
              />
            </div>

            <div>
              <label className="form-label required">End Date</label>
              <input
                type="date"
                data-field="endDate"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="form-input"
                required
              />
            </div>

            <div>
              <label className="form-label required">Budget Type</label>
              <select
                value={budgetType}
                onChange={(e) => setBudgetType(e.target.value)}
                className="form-select"
              >
                <option value="Primary">Primary Budget</option>
                <option value="Secondary">Secondary (Flexible) Budget</option>
              </select>
            </div>

            <div>
              <label className="form-label required">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="form-select"
              >
                <option value="active">Active (Enforce Monitoring)</option>
                <option value="inactive">Inactive (Dormant)</option>
              </select>
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label className="form-label">Description / Purpose</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional notes or operational scope..."
                className="form-input"
              />
            </div>
          </div>
        </div>
        </FormStep>

        <FormStep id="allocations">
        {/* Dynamic Allocations Table Section */}
        <div data-review-label="Allocations" data-review-value={`${allocations.length} ${allocations.length === 1 ? 'row' : 'rows'}, total ₹${totalBudgetAmount.toLocaleString('en-IN')}`}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.75rem',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Calculator size={16} style={{ color: '#2563eb' }} />
                Budget Allocations (Multi-Level)
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                Allocate targets at Group, Ledger, Cost Category, or Cost Centre levels.
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddRow}
              className="btn btn-secondary"
              style={{
                fontSize: '0.78rem',
                padding: '0.35rem 0.75rem',
                backgroundColor: '#eff6ff',
                borderColor: '#bfdbfe',
                color: '#1d4ed8',
                fontWeight: 600,
              }}
            >
              <Plus size={14} /> Add Allocation Row
            </button>
          </div>

          <div className="table-container" style={{ backgroundColor: '#ffffff', overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto', width: '100%' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 42, textAlign: 'center' }}>#</th>
                    <th style={{ width: 170 }}>Allocation Level</th>
                    <th style={{ minWidth: 260 }}>Target Entity</th>
                    <th style={{ width: 160, textAlign: 'right' }}>Budget Amount</th>
                    <th style={{ minWidth: 180 }}>Notes</th>
                    <th style={{ width: 48, textAlign: 'center' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {allocations.map((row, index) => {
                    const targetOptions = getTargetOptions(row.allocationType);
                    return (
                      <tr key={row.id}>
                        <td style={{ textAlign: 'center', color: '#94a3b8', fontWeight: 600 }}>
                          {index + 1}
                        </td>
                        <td>
                          <select
                            value={row.allocationType}
                            onChange={(e) => handleUpdateRow(row.id, 'allocationType', e.target.value)}
                            className="form-select"
                            style={{ height: 34, fontSize: '0.8rem' }}
                          >
                            <option value="ledger">Ledger-wise</option>
                            <option value="group">Group-wise</option>
                            <option value="cost_centre">Cost Centre-wise</option>
                            <option value="cost_category">Cost Category-wise</option>
                          </select>
                        </td>
                        <td data-field={`target-${row.id}`}>
                          <SearchableSelect
                            options={targetOptions}
                            value={row.targetId}
                            onChange={(val) => handleUpdateRow(row.id, 'targetId', val)}
                            placeholder={`Select ${row.allocationType.replace('_', ' ')}...`}
                            searchPlaceholder="Type to search..."
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label="Budget Amount"
                            value={row.amount}
                            onChange={(e) => handleUpdateRow(row.id, 'amount', e.target.value)}
                            placeholder="0.00"
                            className="form-input"
                            style={{
                              textAlign: 'right',
                              fontWeight: 700,
                              fontFamily: 'monospace',
                              height: 34,
                            }}
                            required
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.notes}
                            onChange={(e) => handleUpdateRow(row.id, 'notes', e.target.value)}
                            placeholder="Optional remark..."
                            className="form-input"
                            style={{ height: 34, fontSize: '0.8rem' }}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.id)}
                            disabled={allocations.length <= 1}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: allocations.length <= 1 ? '#cbd5e1' : '#dc2626',
                              cursor: allocations.length <= 1 ? 'not-allowed' : 'pointer',
                              padding: 4,
                            }}
                            title="Remove row"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #e2e8f0', fontWeight: 700 }}>
                    <td colSpan={3} style={{ textAlign: 'right', padding: '0.65rem 1rem', fontSize: '0.825rem' }}>
                      Total Allocated Budget ({allocations.length} {allocations.length === 1 ? 'item' : 'items'}):
                    </td>
                    <td
                      style={{
                        textAlign: 'right',
                        fontFamily: 'monospace',
                        color: '#1e40af',
                        fontSize: '0.95rem',
                        fontWeight: 800,
                        padding: '0.65rem 1rem',
                      }}
                    >
                      ₹{totalBudgetAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
        </FormStep>

        <FormStep id="review">
          <FormReview />
        </FormStep>
      </div>

      {/* Modal Footer Controls - ALWAYS VISIBLE AT BOTTOM */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              color: '#1e40af',
              fontWeight: 700,
              backgroundColor: '#eff6ff',
              padding: '0.35rem 0.75rem',
              borderRadius: 6,
              border: '1px solid #bfdbfe',
              fontSize: '0.825rem',
            }}
          >
            <IndianRupee size={14} />
            <span>
              Total: ₹{totalBudgetAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          {validationHint ? (
            <span style={{ color: '#d97706', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem' }}>
              <AlertCircle size={14} />
              <span>{validationHint}</span>
            </span>
          ) : (
            <span style={{ color: '#059669', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', fontWeight: 500 }}>
              <CheckCircle2 size={14} />
              <span>Ready to {isEditing ? 'update' : 'create'} budget</span>
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn btn-secondary"
            style={{
              padding: '0.55rem 1.25rem',
              fontSize: '0.875rem',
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
                padding: '0.55rem 1.5rem',
                fontSize: '0.875rem',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                borderRadius: '6px',
                cursor: submitting || !isFormValid ? 'not-allowed' : 'pointer',
                backgroundColor: !isFormValid || submitting ? '#94a3b8' : '#2563eb',
                borderColor: !isFormValid || submitting ? '#94a3b8' : '#2563eb',
                color: '#ffffff',
                boxShadow: isFormValid && !submitting ? '0 2px 4px rgba(37, 99, 235, 0.25)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              {submitting && (
                <RefreshCw size={15} style={{ animation: 'spin 0.8s linear infinite' }} />
              )}
              <span>{submitting ? 'Saving Budget...' : isEditing ? 'Update Budget' : 'Create Budget'}</span>
            </button>
          </StepperActions>
        </div>
      </div>
    </StepperForm>
  </Modal>
  );
}
