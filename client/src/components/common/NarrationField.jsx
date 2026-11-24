import React, { useState } from 'react';
import { MAX_NARRATION_LENGTH, validateNarration } from '../../utils/narrationValidator.js';
import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';

/**
 * Enterprise Reusable Narration & Remarks Input Component
 *
 * Features:
 * - Supports all standard punctuation, quotes, brackets, Indian Rupee (₹), and Unicode characters.
 * - Live character counter: "Narration: X / 1000 characters (Y remaining)".
 * - Warning & feedback state when approaching or hitting the 1,000 character limit.
 * - Safe pasting without silent truncation crashes.
 * - Optional Quick-Fill template chips.
 */
export default function NarrationField({
  value = '',
  onChange,
  maxLength = MAX_NARRATION_LENGTH,
  label = 'Narration / Remarks',
  placeholder = 'Enter transaction remarks or detailed narration...',
  rows = 2,
  required = false,
  disabled = false,
  readOnly = false,
  quickTemplates = [],
  onTemplateSelect,
  helperText,
  showTemplates = true,
  showCharCounter = true,
  id,
  className = '',
  style = {},
}) {
  const [warningMessage, setWarningMessage] = useState(null);

  const currentText = typeof value === 'string' ? value : String(value || '');
  const validation = validateNarration(currentText, maxLength);
  const currentLength = validation.length;
  const remaining = validation.remaining;
  const isNearLimit = currentLength >= maxLength * 0.9 && currentLength < maxLength;
  const isAtLimit = currentLength >= maxLength;

  const handleChange = (e) => {
    let nextVal = e.target.value;

    // If pasted or typed content exceeds limit, clamp to maxLength and notify user
    if (nextVal.length > maxLength) {
      nextVal = nextVal.slice(0, maxLength);
      setWarningMessage(`Maximum limit of ${maxLength.toLocaleString()} characters reached. Content was fitted.`);
    } else {
      if (warningMessage) setWarningMessage(null);
    }

    if (onChange) {
      onChange(nextVal);
    }
  };

  const handleTemplateClick = (templateText) => {
    if (disabled || readOnly) return;
    if (onTemplateSelect) {
      onTemplateSelect(templateText);
    } else if (onChange) {
      // Append or replace based on existing content
      const separator = currentText && !currentText.endsWith(' ') ? ' ' : '';
      const combined = currentText ? `${currentText}${separator}${templateText}` : templateText;
      const finalVal = combined.slice(0, maxLength);
      onChange(finalVal);
    }
  };

  // Badge color based on character usage
  let counterColor = '#64748b';
  let counterBg = '#f1f5f9';
  if (isNearLimit) {
    counterColor = '#b45309';
    counterBg = '#fef3c7';
  } else if (isAtLimit) {
    counterColor = '#b91c1c';
    counterBg = '#fee2e2';
  }

  return (
    <div className={`narration-field-container ${className}`} style={{ width: '100%', ...style }}>
      {/* Top Header: Label & Live Character Counter */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '0.35rem',
          flexWrap: 'wrap',
          gap: '0.4rem',
        }}
      >
        <label
          htmlFor={id}
          className={`form-label ${required ? 'required' : ''}`}
          style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155', margin: 0 }}
        >
          {label}
        </label>

        {showCharCounter && (
          <div
            style={{
              fontSize: '0.73rem',
              fontWeight: 600,
              padding: '0.15rem 0.5rem',
              borderRadius: '999px',
              backgroundColor: counterBg,
              color: counterColor,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              transition: 'all 0.2s ease',
            }}
            title={`${remaining.toLocaleString()} characters remaining`}
          >
            <span>
              {currentLength.toLocaleString()} / {maxLength.toLocaleString()} characters
            </span>
            {isAtLimit ? (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase' }}>
                (Limit Reached)
              </span>
            ) : (
              <span style={{ fontSize: '0.68rem', opacity: 0.85 }}>({remaining.toLocaleString()} remaining)</span>
            )}
          </div>
        )}
      </div>

      {/* Multiline Textarea */}
      <div style={{ position: 'relative' }}>
        <textarea
          id={id}
          className="form-input"
          rows={rows}
          value={currentText}
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          style={{
            width: '100%',
            fontSize: '0.84rem',
            lineHeight: 1.5,
            padding: '0.6rem 0.75rem',
            resize: 'vertical',
            fontFamily: 'inherit',
            borderColor: isAtLimit ? '#fca5a5' : undefined,
            backgroundColor: disabled ? '#f8fafc' : '#ffffff',
            color: '#0f172a',
          }}
        />
      </div>

      {/* Warning Message Banner if pasted text was clamped */}
      {warningMessage && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            fontSize: '0.75rem',
            color: '#b45309',
            marginTop: '0.3rem',
          }}
        >
          <AlertCircle size={13} />
          <span>{warningMessage}</span>
        </div>
      )}

      {/* Helper text if provided */}
      {helperText && !warningMessage && (
        <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '0.25rem' }}>
          {helperText}
        </div>
      )}

      {/* Quick-Fill Template Chips */}
      {showTemplates && Array.isArray(quickTemplates) && quickTemplates.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            marginTop: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontSize: '0.73rem',
              fontWeight: 600,
              color: '#64748b',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.2rem',
            }}
          >
            <Sparkles size={12} color="#0284c7" />
            <span>Quick Fill:</span>
          </span>

          {quickTemplates.map((template, idx) => (
            <button
              key={idx}
              type="button"
              disabled={disabled || readOnly}
              onClick={() => handleTemplateClick(template)}
              style={{
                fontSize: '0.72rem',
                padding: '0.18rem 0.55rem',
                borderRadius: '999px',
                backgroundColor: '#f1f5f9',
                border: '1px solid #cbd5e1',
                color: '#334155',
                cursor: disabled || readOnly ? 'default' : 'pointer',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                if (!disabled && !readOnly) {
                  e.currentTarget.style.backgroundColor = '#e2e8f0';
                  e.currentTarget.style.borderColor = '#94a3b8';
                }
              }}
              onMouseLeave={(e) => {
                if (!disabled && !readOnly) {
                  e.currentTarget.style.backgroundColor = '#f1f5f9';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                }
              }}
            >
              {template}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
