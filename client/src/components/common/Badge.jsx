import React from 'react';

const VARIANT_TYPES = { success: 'active', danger: 'archived', warning: 'warning', secondary: 'neutral' };

export default function Badge({ status, label, variant, children }) {
  const normalized = (status || '').toLowerCase();
  let type = VARIANT_TYPES[variant] || 'neutral';

  if (['active', 'posted', 'connected', 'healthy'].includes(normalized)) {
    type = 'active';
  } else if (['archived', 'disabled', 'cancelled', 'inactive', 'disconnected'].includes(normalized)) {
    type = 'archived';
  } else if (['draft', 'connecting'].includes(normalized)) {
    type = 'warning';
  }

  return <span className={`badge badge-${type}`}>{children || label || status}</span>;
}
