import React, { useMemo } from 'react';
import { AlertTriangle, Edit2, Eye, X } from 'lucide-react';
import {
  COA_COLUMNS,
  EMPTY_COA_FILTERS,
  MAIN_GROUPS,
  NO_VALUE,
  PRIMARY_GROUPS,
  expectedSign,
  filterGlRows,
  glFilterOptions,
  signDiffers,
  signText,
} from '../../utils/chartOfAccounts.js';
import './chartOfAccounts.css';

const PAGE_SIZE = 100;
const INHERITED = { mainGroup: 'mainGroupFrom', subGroupCode: 'subGroupCodeFrom', scheduleId: 'scheduleFrom' };

function Filter({ label, children }) {
  return (
    <label className="coa-filter">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** The GL list with the client's 17 columns. Filters and page live in the page, so they survive a reload. */
export default function GlAccountsTable({ rows, search, filters, onFilters, page, onPage, canManage, onDisplay, onAlter, formatCurrency }) {
  const options = useMemo(() => glFilterOptions(rows), [rows]);
  const filtered = useMemo(() => filterGlRows(rows, filters, search), [rows, filters, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const first = (current - 1) * PAGE_SIZE;
  const set = (field) => (event) => onFilters({ ...filters, [field]: event.target.value });
  const isFiltered = Object.values(filters).some(Boolean);

  return (
    <div className="coa-list">
      <div className="coa-filters">
        <Filter label="GL Code">
          <input className="form-input" value={filters.glCode} onChange={set('glCode')} placeholder="Any code" />
        </Filter>
        <Filter label="GL Account Name">
          <input className="form-input" value={filters.glName} onChange={set('glName')} placeholder="Any name" />
        </Filter>
        <Filter label="Primary Group">
          <select className="form-select" value={filters.primaryGroup} onChange={set('primaryGroup')}>
            <option value="">All</option>
            {PRIMARY_GROUPS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </Filter>
        <Filter label="Main Group">
          <select className="form-select" value={filters.mainGroup} onChange={set('mainGroup')}>
            <option value="">All</option>
            <option value="BS">Balance Sheet (BS)</option>
            <option value="P&L">Profit & Loss (P&L)</option>
            {MAIN_GROUPS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
            <option value={NO_VALUE}>Not set</option>
          </select>
        </Filter>
        <Filter label="Sub-Group">
          <select className="form-select" value={filters.subGroup} onChange={set('subGroup')}>
            <option value="">All</option>
            {options.subGroups.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Filter>
        <Filter label="Schedule/Note ID">
          <select className="form-select" value={filters.scheduleId} onChange={set('scheduleId')}>
            <option value="">All</option>
            {options.schedules.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
            <option value={NO_VALUE}>Not set</option>
          </select>
        </Filter>
        <button type="button" className="btn btn-secondary" disabled={!isFiltered} onClick={() => onFilters(EMPTY_COA_FILTERS)}>
          <X size={14} /> Clear
        </button>
      </div>

      <div className="coa-count">
        <span>
          {filtered.length === rows.length ? `${rows.length} GL accounts` : `${filtered.length} of ${rows.length} GL accounts`}
        </span>
        {pages > 1 && (
          <span className="coa-pages">
            <button type="button" className="btn btn-secondary" disabled={current === 1} onClick={() => onPage(current - 1)}>
              Previous
            </button>
            Page {current} of {pages}
            <button type="button" className="btn btn-secondary" disabled={current === pages} onClick={() => onPage(current + 1)}>
              Next
            </button>
          </span>
        )}
      </div>

      <div className="coa-scroll" tabIndex={0} role="region" aria-label="Chart of Accounts GL list">
        <table className="coa-table">
          <thead>
            <tr>
              {COA_COLUMNS.map((column) => (
                <th key={column.key} className={`coa-${column.key}`}>
                  {column.label}
                </th>
              ))}
              <th className="coa-amount">Closing Balance</th>
              <th>Status</th>
              <th className="coa-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={COA_COLUMNS.length + 3} className="coa-empty">
                  No GL accounts match these filters.
                </td>
              </tr>
            )}
            {filtered.slice(first, first + PAGE_SIZE).map((row, i) => {
              const { ledger } = row;
              const serial = first + i + 1;
              return (
                <tr key={ledger._id}>
                  {COA_COLUMNS.map((column) => {
                    const value = column.value(row, serial);
                    const from = INHERITED[column.key] && row[INHERITED[column.key]];
                    return (
                      <td key={column.key} className={`coa-${column.key}`} title={from ? `From ${from}` : undefined}>
                        {value || <span className="coa-none">-</span>}
                        {column.key === 'scheduleSign' && signDiffers(row) && (
                          <span
                            className="coa-sign-alert"
                            title={`The expected sign is ${signText(expectedSign(row.normalBalance, row.subGroupNormal))}, from the Normal Balance of this GL`}
                          >
                            <AlertTriangle size={12} aria-label="Differs from the expected sign" />
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="coa-amount">
                    {formatCurrency(ledger.closingBalance)} {ledger.closingBalanceType}
                  </td>
                  <td>
                    <span className={`coa-status${ledger.isActive ? '' : ' off'}`}>{ledger.isActive ? 'Active' : 'Inactive'}</span>
                  </td>
                  <td className="coa-actions">
                    <button type="button" onClick={() => onDisplay(row, serial)} title="View GL" aria-label={`View ${ledger.name}`}>
                      <Eye size={15} />
                    </button>
                    {canManage && (
                      <button type="button" onClick={() => onAlter(row, serial)} title="Edit GL" aria-label={`Edit ${ledger.name}`}>
                        <Edit2 size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
