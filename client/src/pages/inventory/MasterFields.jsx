import React from 'react';

/** Label, control and message of one field on an inventory master form. */
export function Field({ label, id, required, error, hint, wide, children }) {
  return (
    <div className={wide ? 'im-wide' : undefined}>
      <label className={`form-label ${required ? 'required' : ''}`} htmlFor={id}>{label}</label>
      {children}
      {(error || hint) && <div className={`im-hint ${error ? 'error' : ''}`} role={error ? 'alert' : undefined}>{error || hint}</div>}
    </div>
  );
}

/** Read-only label and value pairs of a saved record. */
export function Facts({ rows }) {
  return (
    <dl className="im-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value === '' || value === null || value === undefined ? '—' : value}</dd>
        </div>
      ))}
    </dl>
  );
}
