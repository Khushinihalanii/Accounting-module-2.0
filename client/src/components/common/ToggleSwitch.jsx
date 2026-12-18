import React from 'react';

/**
 * Accessible ON/OFF Toggle Switch for RBAC permission & module controls.
 * - Green track when checked (ON)
 * - Grey track when unchecked (OFF)
 * - Optional partial/indeterminate indicator for parent module/submodule nodes
 */
export default function ToggleSwitch({
  checked = false,
  partial = false,
  disabled = false,
  onChange,
  size = 'md',
  ariaLabel,
  title,
  showStateLabel = false,
}) {
  const isSmall = size === 'sm';
  const trackWidth = isSmall ? 34 : 42;
  const trackHeight = isSmall ? 19 : 23;
  const thumbSize = isSmall ? 13 : 17;
  const offset = isSmall ? 3 : 3;
  const translateX = checked ? trackWidth - thumbSize - offset * 2 : 0;

  const trackBg = disabled
    ? checked
      ? '#86efac'
      : '#e2e8f0'
    : checked
    ? '#16a34a'
    : partial
    ? '#64748b'
    : '#cbd5e1';

  const handleToggle = (e) => {
    e.stopPropagation();
    if (disabled || typeof onChange !== 'function') return;
    onChange(!checked);
  };

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.4rem',
        verticalAlign: 'middle',
        flexShrink: 0,
      }}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked ? 'true' : partial ? 'mixed' : 'false'}
        aria-label={ariaLabel || title || (checked ? 'Permission enabled' : 'Permission disabled')}
        title={title}
        disabled={disabled}
        onClick={handleToggle}
        className={`erp-toggle-switch ${checked ? 'is-on' : 'is-off'} ${disabled ? 'is-disabled' : ''}`}
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          width: `${trackWidth}px`,
          height: `${trackHeight}px`,
          padding: `${offset}px`,
          borderRadius: '999px',
          border: 'none',
          backgroundColor: trackBg,
          cursor: disabled ? 'not-allowed' : 'pointer',
          transition: 'background-color 0.2s ease, box-shadow 0.2s ease',
          flexShrink: 0,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: `${thumbSize}px`,
            height: `${thumbSize}px`,
            borderRadius: '50%',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.28)',
            transform: `translateX(${translateX}px)`,
            transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {partial && !checked && (
            <span
              style={{
                width: '6px',
                height: '2px',
                borderRadius: '2px',
                backgroundColor: '#64748b',
              }}
            />
          )}
        </span>
      </button>
      {showStateLabel && (
        <span
          style={{
            fontSize: isSmall ? '0.67rem' : '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.03em',
            minWidth: '24px',
            color: checked ? '#15803d' : partial ? '#b45309' : '#64748b',
            userSelect: 'none',
          }}
        >
          {checked ? 'ON' : partial ? 'PART' : 'OFF'}
        </span>
      )}
    </span>
  );
}
