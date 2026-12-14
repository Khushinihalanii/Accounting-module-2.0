import React from 'react';
import { Lock, Sparkles, Info } from 'lucide-react';

/**
 * Shared read-only Code field for all master creation and edit modals.
 * Clearly indicates auto-generation on create and permanent lock on edit.
 */
export default function AutoCodeField({
  label = 'Code',
  value = '',
  loading = false,
  isEditing = false,
  required = true,
  placeholder = 'Auto-generated',
  hint = '',
  compactBadge = false,
}) {
  const displayValue = loading ? 'Generating...' : (value || (isEditing ? '—' : 'Auto-generated on save'));

  return (
    <div className="form-group" style={{ marginBottom: 0 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: compactBadge ? 22 : undefined,
          marginBottom: compactBadge ? 6 : 4,
          gap: 6,
        }}
      >
        <label className={`form-label${required ? ' required' : ''}`} style={{ marginBottom: 0, fontWeight: 600 }}>
          {label}
        </label>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: compactBadge ? 3 : 4,
            fontSize: compactBadge ? '0.62rem' : '0.66rem',
            fontWeight: 700,
            lineHeight: compactBadge ? 1.25 : undefined,
            color: isEditing ? '#475569' : '#1e40af',
            backgroundColor: isEditing ? '#e2e8f0' : '#dbeafe',
            padding: compactBadge ? '1px 6px' : '2px 6px',
            borderRadius: 4,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {isEditing ? <Lock size={10} /> : <Sparkles size={10} />}
          {isEditing ? 'Locked' : 'Auto-Generated'}
        </span>
      </div>
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={displayValue}
          readOnly
          disabled
          placeholder={placeholder}
          className="form-input"
          style={{
            textTransform: 'uppercase',
            fontFamily: 'monospace',
            fontWeight: 700,
            backgroundColor: '#f1f5f9',
            borderColor: '#cbd5e1',
            color: '#1e293b',
            cursor: 'not-allowed',
            paddingRight: '2rem',
            height: 40,
            boxSizing: 'border-box',
          }}
        />
        <Lock
          size={14}
          color="#94a3b8"
          style={{
            position: 'absolute',
            right: '10px',
            top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none',
          }}
        />
      </div>
      <div
        style={{
          fontSize: '0.72rem',
          lineHeight: 1.35,
          color: '#64748b',
          marginTop: 6,
          display: 'flex',
          alignItems: 'flex-start',
          gap: 5,
        }}
      >
        <Info size={12} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          {hint ||
            (isEditing
              ? 'Code is permanently locked and cannot be edited or regenerated.'
              : 'Auto-generated sequence preview. Locked permanently upon saving.')}
        </span>
      </div>
    </div>
  );
}
