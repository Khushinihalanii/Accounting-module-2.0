import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import {
  FileText,
  FolderTree,
  Coins,
  Mail,
  Receipt,
  Landmark,
  Shield,
  Edit,
  X,
  ExternalLink,
  Building,
  User,
  Phone,
  CreditCard,
  MapPin,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

const TABS = [
  { id: 1, key: 'general', title: 'General Info', icon: FileText },
  { id: 2, key: 'mapping', title: 'Group Mapping', icon: FolderTree },
  { id: 3, key: 'balances', title: 'Balances & Terms', icon: Coins },
  { id: 4, key: 'communication', title: 'Communication', icon: Mail },
  { id: 5, key: 'tax', title: 'Tax & Statutory', icon: Receipt },
  { id: 6, key: 'banking', title: 'Banking Details', icon: Landmark },
];

export default function AccountDisplayModal({
  isOpen,
  onClose,
  account,
  onEdit,
}) {
  const [activeTab, setActiveTab] = useState(1);

  if (!account) return null;

  const isSystem = Boolean(account.isSystem);
  const isActive = account.isActive !== false;

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
    }).format(amount || 0);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span>{account.name}</span>
          {isSystem && (
            <span
              style={{
                fontSize: '0.72rem',
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                border: '1px solid #bfdbfe',
                padding: '2px 8px',
                borderRadius: 4,
                fontWeight: 600,
              }}
            >
              System
            </span>
          )}
          <span
            style={{
              fontSize: '0.72rem',
              backgroundColor: isActive ? '#f0fdf4' : '#fef2f2',
              color: isActive ? '#166534' : '#991b1b',
              border: `1px solid ${isActive ? '#bbf7d0' : '#fecaca'}`,
              padding: '2px 8px',
              borderRadius: 4,
              fontWeight: 600,
            }}
          >
            {isActive ? 'Active' : 'Inactive'}
          </span>
        </div>
      }
      maxWidth="800px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '480px' }}>
        {/* Quick Summary Pill Bar */}
        <div
          style={{
            padding: '0.85rem 1.5rem',
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div>
              <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>CODE</div>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#1e293b' }}>
                {account.code || '—'}
              </div>
            </div>
            <div style={{ width: 1, height: 28, backgroundColor: '#cbd5e1' }} />
            <div>
              <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>TYPE</div>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#2563eb' }}>
                {account.accountType || 'General Ledger'}
              </div>
            </div>
            <div style={{ width: 1, height: 28, backgroundColor: '#cbd5e1' }} />
            <div>
              <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>UNDER GROUP</div>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a' }}>
                {account.group?.name || '—'}
              </div>
            </div>
            <div style={{ width: 1, height: 28, backgroundColor: '#cbd5e1' }} />
            <div>
              <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>BRANCH</div>
              <div style={{ fontSize: '0.88rem', fontWeight: 500, color: '#475569' }}>
                {account.branch?.name || 'Global / All Branches'}
              </div>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600, textAlign: 'right' }}>
              OPENING BALANCE
            </div>
            <div style={{ fontSize: '0.98rem', fontWeight: 700, color: '#0f172a', textAlign: 'right' }}>
              {formatCurrency(account.openingBalance)}{' '}
              <span style={{ fontSize: '0.78rem', color: account.openingBalanceType === 'Cr' ? '#dc2626' : '#2563eb' }}>
                {account.openingBalanceType || 'Dr'}
              </span>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div
          style={{
            display: 'flex',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            overflowX: 'auto',
            padding: '0 0.75rem',
          }}
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isCurrent = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0.75rem 1rem',
                  fontSize: '0.82rem',
                  fontWeight: isCurrent ? 700 : 500,
                  color: isCurrent ? '#2563eb' : '#64748b',
                  border: 'none',
                  borderBottom: isCurrent ? '2px solid #2563eb' : '2px solid transparent',
                  backgroundColor: 'transparent',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <Icon size={15} color={isCurrent ? '#2563eb' : '#64748b'} />
                <span>{tab.title}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div style={{ padding: '1.5rem', flex: 1, overflowY: 'auto' }}>
          {/* TAB 1: GENERAL */}
          {activeTab === 1 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ACCOUNT NAME</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                  {account.name}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ACCOUNT CODE</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                  {account.code || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ALIAS / ABBREVIATION</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.alias || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ACCOUNT TYPE</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#2563eb', marginTop: 4 }}>
                  {account.accountType || 'General Ledger'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>UNDER GROUP</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#0f172a', marginTop: 4 }}>
                  {account.group?.name} ({account.group?.nature || '—'})
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>BRANCH</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.branch ? `${account.branch.name} (${account.branch.code || ''})` : 'Global / Head Office'}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: GROUP MAPPING */}
          {activeTab === 2 && (
            <div>
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 6,
                  padding: '1rem',
                  marginBottom: '1rem',
                }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '0.75rem' }}>
                  Featzsoft Consolidation & Alternate Heads
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>CREDIT GROUP</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                      {account.groupMapping?.creditGroup?.name || 'Default (Inherit Under Group)'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>DEBIT GROUP</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                      {account.groupMapping?.debitGroup?.name || 'Default (Inherit Under Group)'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>CONSOLIDATION DEBIT GROUP</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                      {account.groupMapping?.consolidationDebitGroup?.name || 'Default (Inherit Under Group)'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>CONSOLIDATION CREDIT GROUP</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                      {account.groupMapping?.consolidationCreditGroup?.name || 'Default (Inherit Under Group)'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: BALANCES & TERMS */}
          {activeTab === 3 && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem', marginBottom: '1.25rem' }}>
                <div className="info-block">
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>OPENING BALANCE</div>
                  <div style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a', marginTop: 4 }}>
                    {formatCurrency(account.openingBalance)}{' '}
                    <span style={{ fontSize: '0.8rem', color: account.openingBalanceType === 'Cr' ? '#dc2626' : '#2563eb' }}>
                      {account.openingBalanceType}
                    </span>
                  </div>
                </div>
                <div className="info-block">
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>CLOSING BALANCE</div>
                  <div style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a', marginTop: 4 }}>
                    {formatCurrency(account.closingBalance ?? account.openingBalance)}{' '}
                    <span style={{ fontSize: '0.8rem', color: account.closingBalanceType === 'Cr' ? '#dc2626' : '#2563eb' }}>
                      {account.closingBalanceType || account.openingBalanceType}
                    </span>
                  </div>
                </div>
                <div className="info-block">
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>CREDIT LIMIT</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                    {account.creditLimit ? formatCurrency(account.creditLimit) : 'No Limit'}
                  </div>
                </div>
                <div className="info-block">
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>CREDIT PERIOD</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                    {account.defaultCreditPeriod ? `${account.defaultCreditPeriod} Days` : 'Not Set'}
                  </div>
                </div>
                <div className="info-block">
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>PAYMENT TERMS</div>
                  <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                    {account.paymentTerms || '—'}
                  </div>
                </div>
                <div className="info-block">
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>BILL-BY-BILL ACCOUNTING</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 600, color: account.maintainBalancesBillByBill ? '#166534' : '#64748b', marginTop: 4 }}>
                    {account.maintainBalancesBillByBill ? 'Enabled' : 'Disabled'}
                  </div>
                </div>
                <div className="info-block">
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>COST CENTRES ALLOCATION</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 600, color: account.costCentresApplicable ? '#166534' : '#64748b', marginTop: 4 }}>
                    {account.costCentresApplicable ? 'Applicable' : 'Not Applicable'}
                  </div>
                </div>
                <div className="info-block">
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>DESCRIPTION / REMARKS</div>
                  <div style={{ fontSize: '0.92rem', color: '#475569', marginTop: 4 }}>
                    {account.description || '—'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: COMMUNICATION */}
          {activeTab === 4 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>CONTACT PERSON</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                  {account.mailingDetails?.contactPerson || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>MOBILE NUMBER</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.mailingDetails?.mobile || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ALTERNATE NUMBER</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.mailingDetails?.alternateNumber || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>EMAIL ADDRESS</div>
                <div style={{ fontSize: '0.92rem', color: '#2563eb', marginTop: 4 }}>
                  {account.mailingDetails?.email || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>WEBSITE</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.mailingDetails?.website || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>TELEPHONE</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.mailingDetails?.phone || '—'}
                </div>
              </div>
              <div className="info-block" style={{ gridColumn: 'span 2' }}>
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ADDRESS</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {[
                    account.mailingDetails?.address,
                    account.mailingDetails?.addressLine2,
                    account.mailingDetails?.city,
                    account.mailingDetails?.state,
                    account.mailingDetails?.pincode,
                    account.mailingDetails?.country,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: TAX & STATUTORY */}
          {activeTab === 5 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>GST REGISTRATION TYPE</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                  {account.taxDetails?.gstRegistrationType || 'Unregistered'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>GSTIN / UIN</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#2563eb', marginTop: 4 }}>
                  {account.taxDetails?.gstin || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>PAN NUMBER</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#1e293b', marginTop: 4 }}>
                  {account.taxDetails?.panNumber || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>LEGAL NAME</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.taxDetails?.legalName || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>TRADE NAME</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.taxDetails?.tradeName || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>TDS APPLICABILITY</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: account.taxDetails?.isTdsApplicable ? '#166534' : '#64748b', marginTop: 4 }}>
                  {account.taxDetails?.isTdsApplicable ? `Applicable (${account.taxDetails?.tdsSection || 'No Section'})` : 'Not Applicable'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>HSN / SAC CODE</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.hsnSacCode || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>TAX TYPE / RATE</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.taxDetails?.taxType && account.taxDetails?.taxType !== 'Not Applicable'
                    ? `${account.taxDetails?.taxType} (${account.taxDetails?.taxRate || 0}%)`
                    : 'Not Applicable'}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: BANKING */}
          {activeTab === 6 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>BANK NAME</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                  {account.bankingDetails?.bankName || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ACCOUNT HOLDER</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.bankingDetails?.accountHolderName || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ACCOUNT NUMBER</div>
                <div style={{ fontSize: '0.98rem', fontWeight: 700, color: '#0f172a', marginTop: 4 }}>
                  {account.bankingDetails?.accountNumber || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>IFSC CODE</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#2563eb', marginTop: 4 }}>
                  {account.bankingDetails?.ifscCode || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>BRANCH NAME</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.bankingDetails?.branchName || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ACCOUNT TYPE</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.bankingDetails?.bankAccountType || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>BSR CODE</div>
                <div style={{ fontSize: '0.92rem', color: '#1e293b', marginTop: 4 }}>
                  {account.bankingDetails?.bsrCode || '—'}
                </div>
              </div>
              <div className="info-block">
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>CHEQUE PRINTING</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: account.bankingDetails?.enableChequePrinting ? '#166534' : '#64748b', marginTop: 4 }}>
                  {account.bankingDetails?.enableChequePrinting ? 'Enabled' : 'Disabled'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>

          {onEdit && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onEdit(account);
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, backgroundColor: '#2563eb' }}
            >
              <Edit size={15} />
              Edit Account
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

