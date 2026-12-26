import React from 'react';
import { Lock } from 'lucide-react';
import { formatLedger } from '../../utils/partyLedger.js';

/**
 * "Linked Accounting Ledger" of a supplier or buyer.
 * Once a ledger is linked it holds the party's entries, so it is only shown.
 */
export default function PartyLedgerField({ ownLedger, ledgers = [], groupName, value, onChange, error }) {
  if (ownLedger) {
    return (
      <div>
        <label className="form-label" htmlFor="party-linked-ledger">Linked Accounting Ledger <Lock size={11} /></label>
        <input id="party-linked-ledger" className="form-input" value={formatLedger(ownLedger) || 'Linked'} readOnly disabled style={{ backgroundColor: '#f1f5f9' }} />
      </div>
    );
  }
  return (
    <div>
      <label className="form-label" htmlFor="party-linked-ledger">Linked Accounting Ledger</label>
      <select id="party-linked-ledger" className="form-input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Automatic (under {groupName})</option>
        {ledgers.map((l) => <option key={l._id} value={l._id}>{formatLedger(l)}</option>)}
      </select>
      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem' }}>
        Automatic links the matching ledger, or creates one if there is none.
      </div>
      {error && <div style={{ color: '#dc2626', fontSize: '0.73rem', marginTop: '0.2rem' }}>{error}</div>}
    </div>
  );
}
