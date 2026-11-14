import React from 'react';

export const FINANCIAL_YEARS = [
  { value: '2020-21', label: 'FY 2020-21', from: '2020-04-01', to: '2021-03-31' },
  { value: '2021-22', label: 'FY 2021-22', from: '2021-04-01', to: '2022-03-31' },
  { value: '2022-23', label: 'FY 2022-23', from: '2022-04-01', to: '2023-03-31' },
  { value: '2023-24', label: 'FY 2023-24', from: '2023-04-01', to: '2024-03-31' },
  { value: '2024-25', label: 'FY 2024-25', from: '2024-04-01', to: '2025-03-31' },
  { value: '2025-26', label: 'FY 2025-26', from: '2025-04-01', to: '2026-03-31' },
  { value: '2026-27', label: 'FY 2026-27', from: '2026-04-01', to: '2027-03-31' },
];

export function formatDateLocal(date) {
  if (!date) return '';
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computePeriodDates(preset, selectedCompany) {
  const now = new Date();
  const year = now.getFullYear();
  const m = now.getMonth(); // 0 to 11

  if (preset === 'today') {
    const todayStr = formatDateLocal(now);
    return { from: todayStr, to: todayStr };
  }

  if (preset === 'this_week') {
    const day = now.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    return { from: formatDateLocal(monday), to: formatDateLocal(sunday) };
  }

  if (preset === 'this_month') {
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: formatDateLocal(firstDay), to: formatDateLocal(lastDay) };
  }

  if (preset === 'this_quarter') {
    let qStart, qEnd;
    if (m >= 3 && m <= 5) {
      // Q1: April – June
      qStart = new Date(year, 3, 1);
      qEnd = new Date(year, 6, 0); // 30 June
    } else if (m >= 6 && m <= 8) {
      // Q2: July – September
      qStart = new Date(year, 6, 1);
      qEnd = new Date(year, 9, 0); // 30 September
    } else if (m >= 9 && m <= 11) {
      // Q3: October – December
      qStart = new Date(year, 9, 1);
      qEnd = new Date(year, 12, 0); // 31 December
    } else {
      // Q4: January – March
      qStart = new Date(year, 0, 1);
      qEnd = new Date(year, 3, 0); // 31 March
    }
    return { from: formatDateLocal(qStart), to: formatDateLocal(qEnd) };
  }

  if (preset === 'current_fy') {
    if (selectedCompany?.financialYearFrom) {
      const fyStart = new Date(selectedCompany.financialYearFrom);
      const fyYear = fyStart.getFullYear();
      const fyEnd = new Date(fyYear + 1, 3, 0);
      return { from: formatDateLocal(fyStart), to: formatDateLocal(fyEnd) };
    }
    const fyYear = m >= 3 ? year : year - 1;
    const fyStart = new Date(fyYear, 3, 1);
    const fyEnd = new Date(fyYear + 1, 3, 0);
    return { from: formatDateLocal(fyStart), to: formatDateLocal(fyEnd) };
  }

  return { from: '', to: '' };
}

export default function PeriodQuickFilter({
  activePreset,
  selectedFY,
  onApplyPreset,
  onFYChange,
  label = 'Period:',
  style,
}) {
  const PRESETS = [
    { id: 'today', label: 'Today' },
    { id: 'this_week', label: 'This Week' },
    { id: 'this_month', label: 'This Month' },
    { id: 'this_quarter', label: 'This Quarter' },
    { id: 'current_fy', label: 'Current FY' },
  ];

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', ...style }}>
      {label && (
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginRight: '0.25rem' }}>
          {label}
        </span>
      )}
      {PRESETS.map((preset) => {
        const isActive = activePreset === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onApplyPreset(preset.id)}
            style={{
              padding: '0.3rem 0.65rem',
              borderRadius: '6px',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: isActive ? '1px solid #2563eb' : '1px solid #cbd5e1',
              background: isActive ? '#eff6ff' : '#ffffff',
              color: isActive ? '#1d4ed8' : '#475569',
              transition: 'all 0.15s ease',
            }}
          >
            {preset.label}
          </button>
        );
      })}

      {/* Financial Year Dropdown */}
      <select
        value={selectedFY || ''}
        onChange={(e) => onFYChange(e.target.value)}
        style={{
          padding: '0.3rem 0.65rem',
          borderRadius: '6px',
          fontSize: '0.78rem',
          fontWeight: 600,
          cursor: 'pointer',
          border: activePreset === 'fy_dropdown' ? '1px solid #2563eb' : '1px solid #cbd5e1',
          background: activePreset === 'fy_dropdown' ? '#eff6ff' : '#ffffff',
          color: activePreset === 'fy_dropdown' ? '#1d4ed8' : '#475569',
          transition: 'all 0.15s ease',
          outline: 'none',
        }}
        title="Select Financial Year"
      >
        <option value="">Select Financial Year</option>
        {FINANCIAL_YEARS.map((fy) => (
          <option key={fy.value} value={fy.value}>
            {fy.label}
          </option>
        ))}
      </select>
    </div>
  );
}
