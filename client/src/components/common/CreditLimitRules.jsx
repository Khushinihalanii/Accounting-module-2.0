import React from 'react';

/** What happens when a voucher takes the party above its credit limit. */
export default function CreditLimitRules({ action, onActionChange, allowOverride, onAllowOverrideChange }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '1rem', alignItems: 'end' }}>
      <div className="form-group" style={{ marginBottom: 0 }}>
        <label className="form-label" htmlFor="credit-limit-action" style={{ fontWeight: 600 }}>
          When the limit is exceeded
        </label>
        <select
          id="credit-limit-action"
          className="form-select"
          value={action}
          onChange={(e) => onActionChange(e.target.value)}
        >
          <option value="warning">Warn, but allow the voucher</option>
          <option value="block">Block the voucher</option>
          <option value="none">Do nothing</option>
        </select>
      </div>
      {action === 'block' && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.825rem', paddingBottom: 8 }}>
          <input
            type="checkbox"
            checked={allowOverride}
            onChange={(e) => onAllowOverrideChange(e.target.checked)}
            style={{ width: 16, height: 16 }}
          />
          <span>Authorised users may override with a reason</span>
        </label>
      )}
    </div>
  );
}
