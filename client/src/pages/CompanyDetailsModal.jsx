import React, { useState, useEffect } from 'react';
import Modal from '../components/common/Modal.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState } from '../components/common/Feedback.jsx';
import {
  Building2,
  ShieldCheck,
  Edit2,
  MapPin,
  Phone,
  Calendar,
  Landmark,
  History,
  Lock,
} from 'lucide-react';
import { companiesApi } from '../api/companies.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function CompanyDetailsModal({ isOpen, onClose, companyId, onSuperAdminEdit }) {
  const { isSuperAdmin } = useAuth();
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen && companyId) {
      setLoading(true);
      setError(null);
      companiesApi
        .getById(companyId)
        .then((res) => {
          setCompany(res.company || null);
        })
        .catch((err) => {
          setError(err.message || 'Failed to load company profile.');
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setCompany(null);
    }
  }, [isOpen, companyId]);

  if (!isOpen) return null;

  const formatDate = (val) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={company ? `Company Details — ${company.name}` : 'Company Details'}
      maxWidth="820px"
    >
      <div className="modal-body" style={{ maxHeight: '78vh', overflowY: 'auto', padding: '1.25rem 1.5rem' }}>
        {loading ? (
          <LoadingState message="Loading company profile..." />
        ) : error ? (
          <div
            style={{
              padding: '1rem',
              backgroundColor: '#fef2f2',
              color: '#b91c1c',
              borderRadius: '6px',
              border: '1px solid #fecaca',
              fontSize: '0.875rem',
            }}
          >
            {error}
          </div>
        ) : company ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            {/* Top Summary & Controlled Action Banner */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: '1rem',
                padding: '1rem 1.25rem',
                backgroundColor: 'var(--bg-subtle, #f8fafc)',
                border: '1px solid var(--border-light, #e2e8f0)',
                borderRadius: '8px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  {company.logo ? (
                    <img
                      src={company.logo}
                      alt={`${company.name} logo`}
                      style={{ width: 32, height: 32, objectFit: 'contain', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
                    />
                  ) : (
                    <Building2 size={20} color="#2563eb" />
                  )}
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-main, #0f172a)' }}>
                    {company.name}
                  </h3>
                  {company.fpoCode && (
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 7px', borderRadius: 999, backgroundColor: '#dbeafe', color: '#1d4ed8', fontFamily: 'monospace' }}>
                      {company.fpoCode}
                    </span>
                  )}
                  <Badge status={company.status || 'active'} />
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', marginTop: '0.35rem' }}>
                  Mailing Name: <strong>{company.mailingName || company.name}</strong>
                  {company.group?.name ? ` • Group: ${company.group.name}` : ' • Independent Entity'}
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-dim, #94a3b8)', marginTop: '0.25rem', fontFamily: 'monospace' }}>
                  Company ID: {company._id}
                </div>
              </div>

              {isSuperAdmin ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      fontSize: '0.82rem',
                      padding: '0.45rem 0.9rem',
                    }}
                    onClick={() => {
                      onClose();
                      if (onSuperAdminEdit) onSuperAdminEdit(company);
                    }}
                  >
                    <ShieldCheck size={15} />
                    <Edit2 size={13} />
                    <span>Super Admin: Edit Company</span>
                  </button>
                  <span style={{ fontSize: '0.7rem', color: '#b45309', fontWeight: 600 }}>
                    Controlled override — preserves ID &amp; writes audit log
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.35rem 0.7rem',
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    color: '#475569',
                    fontWeight: 600,
                  }}
                >
                  <Lock size={13} />
                  <span>Read-Only Profile</span>
                </div>
              )}
            </div>

            {/* Statutory & Tax Section */}
            <div
              style={{
                border: '1px solid var(--border-light, #e2e8f0)',
                borderRadius: '8px',
                padding: '1rem 1.25rem',
                backgroundColor: 'var(--bg-card, #ffffff)',
              }}
            >
              <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.88rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Landmark size={15} color="#2563eb" /> Statutory &amp; Tax Details
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', fontSize: '0.82rem' }}>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>Legal Name</div>
                  <div style={{ fontWeight: 600 }}>{company.legalName || company.name || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>GST Registration Type</div>
                  <div style={{ fontWeight: 600 }}>{company.gstRegistrationType || 'Unregistered'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>GSTIN</div>
                  <div style={{ fontWeight: 600, fontFamily: 'monospace' }}>{company.gstin || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>PAN Number</div>
                  <div style={{ fontWeight: 600, fontFamily: 'monospace' }}>{company.pan || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>FPO Code</div>
                  <div style={{ fontWeight: 600, fontFamily: 'monospace' }}>{company.fpoCode || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>Registered Under</div>
                  <div style={{ fontWeight: 600 }}>{company.registeredUnder || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>Date of Incorporation</div>
                  <div style={{ fontWeight: 600 }}>{company.dateOfIncorporation ? formatDate(company.dateOfIncorporation) : '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>CIN / Registration No.</div>
                  <div style={{ fontWeight: 600, fontFamily: 'monospace' }}>{company.cinNumber || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>TAN No.</div>
                  <div style={{ fontWeight: 600, fontFamily: 'monospace' }}>{company.tanNumber || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>PF / ESIC Code</div>
                  <div style={{ fontWeight: 600 }}>{[company.pfRegistrationCode, company.esicRegistrationCode].filter(Boolean).join(' / ') || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>PT No. (Org / Employer)</div>
                  <div style={{ fontWeight: 600 }}>{[company.ptOrganizationNo, company.ptEmployerNo].filter(Boolean).join(' / ') || '—'}</div>
                </div>
              </div>
            </div>

            {/* Financial & Operational Metadata */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
              <div
                style={{
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '8px',
                  padding: '1rem 1.25rem',
                  backgroundColor: 'var(--bg-card, #ffffff)',
                }}
              >
                <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.88rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Calendar size={15} color="#2563eb" /> Financial &amp; Branch Scope
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.82rem' }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Financial Year From: </span>
                    <strong>{formatDate(company.financialYearFrom)}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Books Beginning From: </span>
                    <strong>{formatDate(company.booksBeginningFrom)}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Base Currency: </span>
                    <strong>
                      {company.currencySymbol || '₹'} {company.currencyCode || 'INR'}
                      {company.currencyFormalName ? ` — ${company.currencyFormalName}` : ''}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Active Branches: </span>
                    <strong>{company.branchCount ?? 0}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Last Posted Entry: </span>
                    <strong>{company.lastEntryDate ? formatDate(company.lastEntryDate) : 'No entries yet'}</strong>
                  </div>
                </div>
              </div>

              <div
                style={{
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '8px',
                  padding: '1rem 1.25rem',
                  backgroundColor: 'var(--bg-card, #ffffff)',
                }}
              >
                <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.88rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <MapPin size={15} color="#2563eb" /> Address &amp; Contact Information
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.82rem' }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Address: </span>
                    <strong>{company.address || '—'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Location: </span>
                    <strong>
                      {[company.postOffice, company.city, company.state, company.country, company.pinCode].filter(Boolean).join(', ') || '—'}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Phone size={13} color="#64748b" />
                    <span>
                      {[
                        company.phone,
                        company.mobile ? `${company.mobileCountryCode || '+91'} ${company.mobile}` : '',
                      ]
                        .filter(Boolean)
                        .join(' / ') || 'No phone recorded'}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Email: </span>
                    <strong>{company.email || '—'}</strong>
                    {company.email && company.emailVerified && (
                      <span
                        style={{
                          marginLeft: '0.45rem',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          color: '#15803d',
                          backgroundColor: '#dcfce7',
                          border: '1px solid #86efac',
                          borderRadius: 999,
                          padding: '1px 6px',
                        }}
                      >
                        Verified
                      </span>
                    )}
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Website / WhatsApp: </span>
                    <strong>{[company.website, company.whatsapp].filter(Boolean).join(' • ') || '—'}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Super Admin Audit Log History */}
            {isSuperAdmin && Array.isArray(company.auditLogs) && (
              <div
                style={{
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '8px',
                  padding: '1rem 1.25rem',
                  backgroundColor: 'var(--bg-card, #ffffff)',
                }}
              >
                <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.88rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <History size={15} color="#2563eb" /> Controlled Modification Audit Trail ({company.auditLogs.length})
                </h4>
                {company.auditLogs.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    No post-creation modifications recorded for this company.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {company.auditLogs.map((log) => (
                      <div
                        key={log._id}
                        style={{
                          padding: '0.6rem 0.85rem',
                          backgroundColor: 'var(--bg-subtle, #f8fafc)',
                          borderRadius: '6px',
                          border: '1px solid var(--border-light, #e2e8f0)',
                          fontSize: '0.78rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, marginBottom: '0.25rem' }}>
                          <span>
                            {log.action} — by {log.performedBy?.name || log.performedBy?.email || 'Super Admin'}
                          </span>
                          <span style={{ color: '#64748b', fontWeight: 500 }}>
                            {new Date(log.createdAt).toLocaleString('en-IN')}
                          </span>
                        </div>
                        {Array.isArray(log.details?.changes) && log.details.changes.length > 0 && (
                          <div style={{ color: '#475569', display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                            {log.details.changes.map((c, i) => (
                              <span
                                key={i}
                                style={{
                                  backgroundColor: '#ffffff',
                                  border: '1px solid #e2e8f0',
                                  padding: '0.12rem 0.45rem',
                                  borderRadius: '4px',
                                  fontSize: '0.72rem',
                                }}
                              >
                                <strong>{c.field}:</strong> "{c.previousValue || '—'}" → "{c.newValue || '—'}"
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
