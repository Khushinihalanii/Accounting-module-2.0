import React from 'react';

export default function Badge({ status, label }) {
  const normalized = (status || '').toLowerCase();
  let type = 'neutral';

  if (['active', 'posted', 'connected', 'healthy'].includes(normalized)) {
    type = 'active';
  } else if (['archived', 'disabled', 'cancelled', 'inactive', 'disconnected'].includes(normalized)) {
    type = 'archived';
  } else if (['draft', 'connecting'].includes(normalized)) {
    type = 'warning';
  }

  return <span className={`badge badge-${type}`}>{label || status}</span>;
}
