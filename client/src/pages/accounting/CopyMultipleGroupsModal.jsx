import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import {
  Copy,
  Layers,
  ArrowRight,
  Search,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  XCircle,
  Info,
  ChevronRight,
  Shield,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

export default function CopyMultipleGroupsModal({
  isOpen,
  onClose,
  companies = [],
  currentCompany,
  currentCompanyId,
  onSuccess,
}) {
  const [step, setStep] = useState(1); // 1: Selection, 2: Preview & Validation, 3: Completed Summary

  const [sourceCompanyId, setSourceCompanyId] = useState('');
  const [destinationCompanyId, setDestinationCompanyId] = useState('');

  const [sourceGroups, setSourceGroups] = useState([]);
  const [destGroups, setDestGroups] = useState([]);
  const [loadingSourceGroups, setLoadingSourceGroups] = useState(false);

  const [selectedGroupIds, setSelectedGroupIds] = useState(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [filterNature, setFilterNature] = useState('ALL');

  // Preview & Mapping
  const [previewItems, setPreviewItems] = useState([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [parentMappings, setParentMappings] = useState({}); // sourceGroupId -> destinationParentId
  const [duplicateHandling, setDuplicateHandling] = useState('skip'); // 'skip' | 'error'

  // Execution
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [summaryResult, setSummaryResult] = useState(null);

  useEffect(() => {
    if (!isOpen) return;

    setStep(1);
    setError('');
    setSelectedGroupIds(new Set());
    setSearchTerm('');
    setFilterNature('ALL');
    setPreviewItems([]);
    setParentMappings({});
    setSummaryResult(null);

    const activeId = currentCompany?._id || currentCompanyId;
    if (activeId) {
      setDestinationCompanyId(activeId);
    }

    const otherComp = companies.find((c) => c._id !== activeId);
    if (otherComp) {
      setSourceCompanyId(otherComp._id);
    } else if (companies.length > 0) {
      setSourceCompanyId(companies[0]._id);
    } else {
      setSourceCompanyId('');
    }
  }, [isOpen, currentCompany, companies]);

  // Load destination groups
  useEffect(() => {
    if (!destinationCompanyId) {
      setDestGroups([]);
      return;
    }
    accountingGroupsApi
      .list(destinationCompanyId)
      .then((res) => setDestGroups(res.groups || []))
      .catch((err) => console.warn('Failed to load destination groups:', err.message));
  }, [destinationCompanyId]);

  // Load source groups
  useEffect(() => {
    if (!sourceCompanyId) {
      setSourceGroups([]);
      setSelectedGroupIds(new Set());
      return;
    }

    setLoadingSourceGroups(true);
    setSelectedGroupIds(new Set());
    accountingGroupsApi
      .list(sourceCompanyId)
      .then((res) => setSourceGroups(res.groups || []))
      .catch((err) => setError(`Failed to load groups from source company: ${err.message}`))
      .finally(() => setLoadingSourceGroups(false));
  }, [sourceCompanyId]);

  // Filtered source groups in Step 1
  const filteredSourceGroups = useMemo(() => {
    return sourceGroups.filter((g) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesName = g.name.toLowerCase().includes(q);
        const matchesAlias = g.alias?.toLowerCase().includes(q);
        const matchesCode = g.code?.toLowerCase().includes(q);
        if (!matchesName && !matchesAlias && !matchesCode) return false;
      }
      if (filterNature !== 'ALL' && g.nature !== filterNature) return false;
      return true;
    });
  }, [sourceGroups, searchTerm, filterNature]);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      const allIds = new Set(filteredSourceGroups.map((g) => g._id));
      setSelectedGroupIds(allIds);
    } else {
      setSelectedGroupIds(new Set());
    }
  };

  const handleToggleGroup = (id) => {
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Move to Step 2: Preview
  const handleProceedToPreview = async () => {
    setError('');
    if (selectedGroupIds.size === 0) {
      setError('Please select at least one accounting group to copy.');
      return;
    }

    if (!sourceCompanyId || !destinationCompanyId) {
      setError('Both source and destination companies are required.');
      return;
    }

    if (sourceCompanyId === destinationCompanyId) {
      setError('Source and destination companies must be different.');
      return;
    }

    setLoadingPreview(true);
    try {
      const res = await accountingGroupsApi.previewCopyMultiple(destinationCompanyId, {
        sourceCompanyId,
        groupIds: Array.from(selectedGroupIds),
      });

      setPreviewItems(res.preview || []);
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to generate preview.');
    } finally {
      setLoadingPreview(false);
    }
  };

  // Submit Copy in Step 2
  const handleExecuteCopy = async () => {
    setError('');

    // Check if any missing_parent items remain unmapped
    const unmappedMissing = previewItems.filter(
      (item) => item.status === 'missing_parent' && !parentMappings[item.sourceGroupId]
    );

    if (unmappedMissing.length > 0) {
      setError(
        `Please map destination parents for all missing parent groups (${unmappedMissing.map((m) => m.name).join(', ')}) before copying.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        sourceCompanyId,
        groupIds: Array.from(selectedGroupIds),
        parentMappings,
        duplicateHandling,
      };

      const res = await accountingGroupsApi.copyMultiple(destinationCompanyId, payload);
      setSummaryResult(res.result);
      setStep(3);
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Batch copy failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const sourceCompanyOptions = companies.map((c) => ({ label: c.name, value: c._id }));
  const destCompanyOptions = companies.map((c) => ({ label: c.name, value: c._id }));

  const destParentOptions = [
    { label: '■ Primary (None - Top Level)', value: '' },
    ...destGroups.map((g) => ({
      label: `${g.name} (${g.nature})`,
      value: g._id,
    })),
  ];

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Copy Multiple Accounting Groups" maxWidth="880px">
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {/* Step Progress Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '0.85rem 1.5rem',
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            gap: '1rem',
            fontSize: '0.82rem',
            fontWeight: 600,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: step >= 1 ? '#2563eb' : '#94a3b8' }}>
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                backgroundColor: step >= 1 ? '#2563eb' : '#e2e8f0',
                color: step >= 1 ? '#ffffff' : '#64748b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.75rem',
              }}
            >
              1
            </span>
            <span>Select Groups ({selectedGroupIds.size})</span>
          </div>

          <ChevronRight size={16} color="#cbd5e1" />

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: step >= 2 ? '#2563eb' : '#94a3b8' }}>
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                backgroundColor: step >= 2 ? '#2563eb' : '#e2e8f0',
                color: step >= 2 ? '#ffffff' : '#64748b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.75rem',
              }}
            >
              2
            </span>
            <span>Preview & Validate Hierarchy</span>
          </div>

          <ChevronRight size={16} color="#cbd5e1" />

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: step === 3 ? '#10b981' : '#94a3b8' }}>
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                backgroundColor: step === 3 ? '#10b981' : '#e2e8f0',
                color: step === 3 ? '#ffffff' : '#64748b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.75rem',
              }}
            >
              3
            </span>
            <span>Batch Summary</span>
          </div>
        </div>

        <div className="modal-body" style={{ padding: '1.25rem', overflowY: 'auto' }}>
          {error && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '0.65rem 0.85rem',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.84rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: GROUP SELECTION */}
          {step === 1 && (
            <div>
              {/* Companies Header */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto 1fr',
                  gap: '0.75rem',
                  alignItems: 'center',
                  backgroundColor: '#f8fafc',
                  padding: '1rem',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  marginBottom: '1rem',
                }}
              >
                <div>
                  <label className="form-label required" style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    Source Company (From)
                  </label>
                  <select
                    className="form-select"
                    value={sourceCompanyId}
                    onChange={(e) => setSourceCompanyId(e.target.value)}
                    style={{ height: '38px', fontSize: '0.84rem' }}
                  >
                    <option value="">Select Source Company</option>
                    {sourceCompanyOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ color: '#94a3b8', paddingTop: '1.25rem' }}>
                  <ArrowRight size={20} />
                </div>

                <div>
                  <label className="form-label required" style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    Destination Company (To)
                  </label>
                  <select
                    className="form-select"
                    value={destinationCompanyId}
                    onChange={(e) => setDestinationCompanyId(e.target.value)}
                    style={{ height: '38px', fontSize: '0.84rem' }}
                  >
                    <option value="">Select Destination Company</option>
                    {destCompanyOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Filter Bar */}
              <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.75rem', alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Search source groups by name, alias..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    style={{ paddingLeft: '2rem', height: '36px', fontSize: '0.825rem' }}
                  />
                </div>

                <select
                  className="form-select"
                  value={filterNature}
                  onChange={(e) => setFilterNature(e.target.value)}
                  style={{ width: 160, height: '36px', fontSize: '0.825rem' }}
                >
                  <option value="ALL">All Natures</option>
                  <option value="Assets">Assets</option>
                  <option value="Liabilities">Liabilities</option>
                  <option value="Income">Income</option>
                  <option value="Expenses">Expenses</option>
                </select>
              </div>

              {/* Selectable Table */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden', maxHeight: '340px', overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', position: 'sticky', top: 0, zIndex: 2 }}>
                      <th style={{ padding: '8px 10px', width: 35, textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={filteredSourceGroups.length > 0 && selectedGroupIds.size === filteredSourceGroups.length}
                          onChange={handleSelectAll}
                          style={{ cursor: 'pointer' }}
                        />
                      </th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#1e293b' }}>Group Name</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', width: 110, color: '#1e293b' }}>Nature</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', width: 170, color: '#1e293b' }}>Parent</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center', width: 85, color: '#1e293b' }}>Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingSourceGroups ? (
                      <tr>
                        <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                          Loading groups from source company...
                        </td>
                      </tr>
                    ) : filteredSourceGroups.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                          {sourceCompanyId ? 'No matching groups found in source company.' : 'Select a source company above.'}
                        </td>
                      </tr>
                    ) : (
                      filteredSourceGroups.map((g) => {
                        const isSelected = selectedGroupIds.has(g._id);
                        return (
                          <tr
                            key={g._id}
                            onClick={() => handleToggleGroup(g._id)}
                            style={{
                              borderBottom: '1px solid #f1f5f9',
                              backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                              cursor: 'pointer',
                            }}
                          >
                            <td style={{ padding: '6px 10px', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleGroup(g._id)}
                                style={{ cursor: 'pointer' }}
                              />
                            </td>
                            <td style={{ padding: '6px 10px', fontWeight: isSelected ? 600 : 500, color: '#0f172a' }}>
                              {g.name}
                              {g.alias && <span style={{ color: '#64748b', fontSize: '0.75rem', marginLeft: 4 }}>({g.alias})</span>}
                            </td>
                            <td style={{ padding: '6px 10px' }}>
                              <span
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  backgroundColor: NATURE_COLORS[g.nature]?.bg,
                                  color: NATURE_COLORS[g.nature]?.text,
                                }}
                              >
                                {g.nature}
                              </span>
                            </td>
                            <td style={{ padding: '6px 10px', color: '#64748b' }}>
                              {g.parent?.name || 'Primary (Top Level)'}
                            </td>
                            <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                              <span style={{ fontSize: '0.7rem', color: g.isSystem ? '#2563eb' : '#a21caf', fontWeight: 600 }}>
                                {g.isSystem ? 'System' : 'Custom'}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 2: PREVIEW & VALIDATION */}
          {step === 2 && (
            <div>
              <div
                style={{
                  padding: '0.85rem 1rem',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: 6,
                  marginBottom: '1rem',
                  fontSize: '0.82rem',
                  color: '#1e40af',
                }}
              >
                <strong>Pre-Flight Validation Preview:</strong> Groups will be topologically sorted (parents copied before
                dependent children). Check duplicates and map any missing parent groups.
              </div>

              {/* Duplicate Handling Policy */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '0.75rem', fontSize: '0.82rem' }}>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>Duplicate Groups Handling:</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="dupHandling"
                    value="skip"
                    checked={duplicateHandling === 'skip'}
                    onChange={() => setDuplicateHandling('skip')}
                  />
                  <span>Skip existing groups and link children to them</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="dupHandling"
                    value="error"
                    checked={duplicateHandling === 'error'}
                    onChange={() => setDuplicateHandling('error')}
                  />
                  <span>Fail batch on duplicate</span>
                </label>
              </div>

              {/* Preview Table */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden', maxHeight: '340px', overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', position: 'sticky', top: 0, zIndex: 2 }}>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#1e293b' }}>Group Name</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', width: 90, color: '#1e293b' }}>Nature</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', width: 140, color: '#1e293b' }}>Parent</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', width: 130, color: '#1e293b' }}>Status</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', width: 220, color: '#1e293b' }}>Resolution / Mapping</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewItems.map((item) => {
                      return (
                        <tr key={item.sourceGroupId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '6px 10px', fontWeight: 600, color: '#0f172a' }}>{item.name}</td>
                          <td style={{ padding: '6px 10px' }}>
                            <span
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                padding: '1px 6px',
                                borderRadius: 4,
                                backgroundColor: NATURE_COLORS[item.nature]?.bg,
                                color: NATURE_COLORS[item.nature]?.text,
                              }}
                            >
                              {item.nature}
                            </span>
                          </td>
                          <td style={{ padding: '6px 10px', color: '#64748b' }}>{item.parentName || 'Primary'}</td>
                          <td style={{ padding: '6px 10px' }}>
                            {item.status === 'ready' && (
                              <span style={{ color: '#047857', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                                <CheckCircle2 size={13} /> Ready
                              </span>
                            )}
                            {item.status === 'duplicate' && (
                              <span style={{ color: '#64748b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                                <Info size={13} /> Exists (Skip)
                              </span>
                            )}
                            {item.status === 'missing_parent' && (
                              <span style={{ color: '#b45309', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                                <AlertTriangle size={13} /> Missing Parent
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '6px 10px' }}>
                            {item.status === 'missing_parent' ? (
                              <select
                                className="form-select"
                                value={parentMappings[item.sourceGroupId] || ''}
                                onChange={(e) =>
                                  setParentMappings((prev) => ({
                                    ...prev,
                                    [item.sourceGroupId]: e.target.value,
                                  }))
                                }
                                style={{ height: '30px', fontSize: '0.75rem', borderColor: '#f59e0b', backgroundColor: '#fffbeb' }}
                              >
                                <option value="">Select Destination Parent *</option>
                                {destParentOptions.map((p) => (
                                  <option key={p.value} value={p.value}>
                                    {p.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{item.reason}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 3: COMPLETED SUMMARY */}
          {step === 3 && summaryResult && (
            <div style={{ textAlign: 'center', padding: '1.5rem 1rem' }}>
              <div
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: '50%',
                  backgroundColor: '#ecfdf5',
                  color: '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1rem',
                }}
              >
                <CheckCircle2 size={32} />
              </div>
              <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.25rem', fontWeight: 700, color: '#1e293b' }}>
                Batch Copy Completed!
              </h3>
              <p style={{ margin: '0 0 1.5rem', color: '#64748b', fontSize: '0.875rem' }}>
                Successfully created <strong>{summaryResult.copiedCount}</strong> groups in destination company
                {summaryResult.skippedCount > 0 && ` (${summaryResult.skippedCount} existing groups skipped)`}.
              </p>

              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1rem',
                  maxWidth: '520px',
                  margin: '0 auto',
                  textAlign: 'left',
                  fontSize: '0.84rem',
                }}
              >
                <div style={{ fontWeight: 600, color: '#1e293b', marginBottom: 6 }}>Copied Hierarchy Summary:</div>
                <ul style={{ margin: 0, paddingLeft: 20, color: '#334155' }}>
                  {summaryResult.copied.map((c) => (
                    <li key={c._id} style={{ marginBottom: 3 }}>
                      <strong>{c.name}</strong> ({c.nature})
                    </li>
                  ))}
                  {summaryResult.skipped.map((s) => (
                    <li key={s._id} style={{ marginBottom: 3, color: '#64748b' }}>
                      {s.name} — <em>{s.reason}</em>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="modal-footer">
          {step === 1 && (
            <>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleProceedToPreview}
                disabled={loadingPreview || selectedGroupIds.size === 0}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                Next: Preview & Validate <ChevronRight size={15} />
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setStep(1)} disabled={submitting}>
                Back to Selection
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleExecuteCopy}
                disabled={submitting}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <Copy size={15} /> {submitting ? 'Copying Batch...' : 'Confirm & Copy Groups'}
              </button>
            </>
          )}

          {step === 3 && (
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Done
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
