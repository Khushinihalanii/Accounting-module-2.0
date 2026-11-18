import React from 'react';
import { Calendar } from 'lucide-react';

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
    <div style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-start', gap: '0.45rem', ...style }}>
      {label && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            fontSize: '0.75rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: '#64748b',
            marginRight: '0.2rem',
          }}
        >
          <Calendar size={13} color="#64748b" />
          {label}
        </span>
      )}

      {/* Segmented Button Group */}
      <div
        style={{
          display: 'inline-flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.35rem',
        }}
      >
        {PRESETS.map((preset) => {
          const isActive = activePreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset.id)}
              style={{
                height: '32px',
                padding: '0 0.75rem',
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontWeight: isActive ? 600 : 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: isActive ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                background: isActive ? '#2563eb' : '#ffffff',
                color: isActive ? '#ffffff' : '#334155',
                boxShadow: isActive ? '0 1px 3px rgba(37, 99, 235, 0.25)' : '0 1px 2px rgba(0, 0, 0, 0.02)',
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
            height: '32px',
            padding: '0 0.75rem',
            borderRadius: '6px',
            fontSize: '0.78rem',
            fontWeight: activePreset === 'fy_dropdown' ? 600 : 500,
            cursor: 'pointer',
            border: activePreset === 'fy_dropdown' ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
            background: activePreset === 'fy_dropdown' ? '#2563eb' : '#ffffff',
            color: activePreset === 'fy_dropdown' ? '#ffffff' : '#334155',
            boxShadow: activePreset === 'fy_dropdown' ? '0 1px 3px rgba(37, 99, 235, 0.25)' : '0 1px 2px rgba(0, 0, 0, 0.02)',
            transition: 'all 0.15s ease',
            outline: 'none',
          }}
          title="Select Financial Year"
        >
          <option value="" style={{ background: '#ffffff', color: '#334155' }}>
            Select Financial Year
          </option>
          {FINANCIAL_YEARS.map((fy) => (
            <option key={fy.value} value={fy.value} style={{ background: '#ffffff', color: '#334155' }}>
              {fy.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
