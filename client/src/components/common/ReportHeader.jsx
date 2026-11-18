import React from 'react';

/**
 * Standard Report Header Component for FIDS Accounting ERP
 * Provides consistent icon container, gap, typography, subtitle, and right-aligned action buttons.
 */
export default function ReportHeader({
  icon: Icon,
  title,
  subtitle,
  badge,
  actions,
  iconBg = '#eff6ff',
  iconColor = '#2563eb',
  style,
  className = '',
}) {
  return (
    <div
      className={`page-header report-header ${className}`}
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        flexWrap: 'wrap',
        gap: '1rem',
        marginBottom: '1.25rem',
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        {Icon && (
          <div
            className="report-header-icon-box"
            style={{
              backgroundColor: iconBg,
              color: iconColor,
              width: '42px',
              height: '42px',
              borderRadius: '8px',
              border: `1px solid ${iconBg === '#eff6ff' ? '#dbeafe' : 'transparent'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon size={22} />
          </div>
        )}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h1
              className="report-header-title"
              style={{
                fontSize: '1.45rem',
                fontWeight: 700,
                color: '#0f172a',
                margin: 0,
                letterSpacing: '-0.02em',
                lineHeight: 1.25,
              }}
            >
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p
              className="report-header-subtitle"
              style={{
                fontSize: '0.85rem',
                color: '#64748b',
                margin: '0.2rem 0 0 0',
              }}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div
          className="report-header-actions no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
