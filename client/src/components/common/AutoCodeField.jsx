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
}) {
  const displayValue = loading ? 'Generating...' : (value || (isEditing ? '—' : 'Auto-generated on save'));

  return (
    <div className="form-group" style={{ marginBottom: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4, gap: 6 }}>
        <label className={`form-label${required ? ' required' : ''}`} style={{ marginBottom: 0, fontWeight: 600 }}>
          {label}
        </label>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: '0.66rem',
            fontWeight: 700,
            color: isEditing ? '#475569' : '#1e40af',
            backgroundColor: isEditing ? '#e2e8f0' : '#dbeafe',
            padding: '2px 6px',
            borderRadius: 4,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap',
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
      <div style={{ fontSize: '0.71rem', color: '#64748b', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
        <Info size={11} style={{ flexShrink: 0 }} />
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
