import React from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../../components/common/Modal.jsx';
import {
  Calendar,
  Layers,
  BookOpen,
  Tag,
  Target,
  FileText,
  IndianRupee,
  TrendingUp,
  Edit,
} from 'lucide-react';

export default function BudgetDisplayModal({
  isOpen,
  onClose,
  budget,
  onEdit,
}) {
  const navigate = useNavigate();

  if (!budget) return null;

  const handleOpenReport = () => {
    onClose();
    navigate(`/reports/budget-vs-actual?budgetId=${budget._id}`);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Budget Details: ${budget.name}`}
      maxWidth="840px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Master Header Card */}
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
              justifyContent: 'space-between',
              paddingBottom: '0.75rem',
              borderBottom: '1px solid #e2e8f0',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                  {budget.name}
                </h2>
                {budget.code && (
                  <span
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      backgroundColor: '#e2e8f0',
                      color: '#334155',
                      padding: '2px 6px',
                      borderRadius: 4,
                    }}
                  >
                    {budget.code}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 4 }}>
                {budget.description || 'No strategic description provided.'}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 12,
                  backgroundColor: budget.status === 'active' ? '#ecfdf5' : '#f1f5f9',
                  color: budget.status === 'active' ? '#047857' : '#64748b',
                  border: `1px solid ${budget.status === 'active' ? '#a7f3d0' : '#cbd5e1'}`,
                }}
              >
                {budget.status === 'active' ? 'Active' : 'Inactive'}
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 12,
                  backgroundColor: '#eff6ff',
                  color: '#1d4ed8',
                  border: '1px solid #bfdbfe',
                }}
              >
                {budget.budgetPeriod || 'Annually'}
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: 12,
                  backgroundColor: '#eef2ff',
                  color: '#4338ca',
                  border: '1px solid #c7d2fe',
                }}
              >
                {budget.budgetType || 'Primary'}
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1rem',
              marginTop: '1rem',
              fontSize: '0.8rem',
            }}
          >
            <div>
              <span style={{ color: '#64748b', display: 'block', fontWeight: 500 }}>Financial Year</span>
              <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem', marginTop: 2, display: 'block' }}>
                {budget.financialYear || '-'}
              </span>
            </div>
            <div>
              <span style={{ color: '#64748b', display: 'block', fontWeight: 500 }}>Period Validity</span>
              <span style={{ fontWeight: 600, color: '#334155', marginTop: 2, display: 'block' }}>
                {formatDate(budget.startDate)} – {formatDate(budget.endDate)}
              </span>
            </div>
            <div>
              <span style={{ color: '#64748b', display: 'block', fontWeight: 500 }}>Allocations Count</span>
              <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem', marginTop: 2, display: 'block' }}>
                {budget.allocations?.length || 0} target(s)
              </span>
            </div>
            <div>
              <span style={{ color: '#64748b', display: 'block', fontWeight: 500 }}>Total Allocated Budget</span>
              <span
                style={{
                  fontWeight: 800,
                  color: '#1e40af',
                  fontFamily: 'monospace',
                  fontSize: '1rem',
                  marginTop: 2,
                  display: 'block',
                }}
              >
                ₹{(budget.totalBudgetAmount || 0).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
          </div>
        </div>

        {/* Allocations Table */}
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.65rem' }}>
            <Layers size={16} style={{ color: '#2563eb' }} />
            Allocated Entities & Targets
          </div>

          <div className="table-container" style={{ backgroundColor: '#ffffff', overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto', width: '100%' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 42, textAlign: 'center' }}>#</th>
                    <th style={{ width: 140 }}>Level</th>
                    <th>Target Entity Name</th>
                    <th style={{ width: 150, textAlign: 'right' }}>Budget Amount</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {(budget.allocations || []).map((alloc, idx) => {
                    let targetName = '—';
                    let targetSub = '';
                    let levelLabel = 'Ledger';

                    if (alloc.allocationType === 'group') {
                      levelLabel = 'Group';
                      targetName = alloc.group?.name || 'Group';
                      targetSub = alloc.group?.nature || 'Accounting Group';
                    } else if (alloc.allocationType === 'ledger') {
                      levelLabel = 'Ledger';
                      targetName = alloc.ledger?.name || 'Ledger';
                      targetSub = alloc.ledger?.code ? `Code: ${alloc.ledger.code}` : 'General Ledger';
                    } else if (alloc.allocationType === 'cost_centre') {
                      levelLabel = 'Cost Centre';
                      targetName = alloc.costCentre?.name || 'Cost Centre';
                      targetSub = alloc.costCentre?.code ? `Code: ${alloc.costCentre.code}` : '';
                    } else if (alloc.allocationType === 'cost_category') {
                      levelLabel = 'Cost Category';
                      targetName = alloc.costCategory?.name || 'Cost Category';
                      targetSub = alloc.costCategory?.code ? `Code: ${alloc.costCategory.code}` : '';
                    }

                    return (
                      <tr key={alloc._id || idx}>
                        <td style={{ textAlign: 'center', color: '#94a3b8', fontWeight: 600 }}>
                          {idx + 1}
                        </td>
                        <td>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              padding: '2px 6px',
                              borderRadius: 4,
                              backgroundColor: '#f1f5f9',
                              color: '#334155',
                              border: '1px solid #e2e8f0',
                              textTransform: 'uppercase',
                              letterSpacing: '0.03em',
                            }}
                          >
                            {levelLabel}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{targetName}</div>
                          {targetSub && (
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{targetSub}</div>
                          )}
                        </td>
                        <td
                          style={{
                            textAlign: 'right',
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            color: '#1e40af',
                          }}
                        >
                          ₹{(alloc.amount || 0).toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td style={{ color: '#64748b', fontSize: '0.8rem', fontStyle: 'italic' }}>
                          {alloc.notes || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #e2e8f0', fontWeight: 700 }}>
                    <td colSpan={3} style={{ textAlign: 'right', padding: '0.65rem 1rem', fontSize: '0.825rem' }}>
                      Total Allocated Budget:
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
                      ₹{(budget.totalBudgetAmount || 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: '1rem',
            borderTop: '1px solid #e2e8f0',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <button
            type="button"
            onClick={handleOpenReport}
            className="btn btn-secondary"
            style={{
              fontSize: '0.825rem',
              backgroundColor: '#ecfdf5',
              borderColor: '#a7f3d0',
              color: '#047857',
              fontWeight: 600,
            }}
          >
            <TrendingUp size={15} style={{ color: '#059669' }} />
            View Budget vs Actual Report
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(budget);
                }}
                className="btn btn-secondary"
                style={{ fontSize: '0.825rem', fontWeight: 600 }}
              >
                <Edit size={14} /> Edit Budget
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary"
              style={{ fontSize: '0.825rem' }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
