import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, Download, CheckCircle2, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import { AlertBanner } from '../../components/common/Feedback.jsx';
import { validateVillageImport, commitVillageImport } from '../../api/villages.js';
import { useNotification } from '../../context/NotificationContext.jsx';

const TARGET_FIELDS = [
  { key: 'village_name', label: 'Village Name', required: true },
  { key: 'state', label: 'State', required: true },
  { key: 'district', label: 'District', required: true },
  { key: 'tehsil', label: 'Tehsil', required: true },
  { key: 'pincode', label: 'PIN Code', required: true },
  { key: 'fpo_code', label: 'FPO Code', required: true },
  { key: 'branch_code', label: 'Branch Code', required: true },
  { key: 'lgd_village_code', label: 'LGD Village Code (Optional)', required: false },
];

export default function VillageImportModal({ isOpen, onClose, onSuccess }) {
  const { notify } = useNotification();

  const [rawRows, setRawRows] = useState([]);
  const [columns, setColumns] = useState([]);
  const [columnMap, setColumnMap] = useState({});
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const resetState = () => {
    setRawRows([]);
    setColumns([]);
    setColumnMap({});
    setPreview(null);
    setResult(null);
    setError('');
  };

  const handleClose = () => {
    if (busy) return;
    resetState();
    onClose();
  };

  const handleDownloadTemplate = () => {
    const headers = [
      'village_name',
      'state',
      'district',
      'tehsil',
      'pincode',
      'fpo_code',
      'branch_code',
      'lgd_village_code',
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'VillagesTemplate');
    XLSX.writeFile(wb, 'village-migration-template.xlsx');
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setPreview(null);
    setResult(null);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) throw new Error('Uploaded workbook has no sheets.');
      const parsed = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
      if (!parsed.length) throw new Error('Uploaded file has no data rows.');

      const cols = Object.keys(parsed[0]);
      const autoMap = {};
      for (const field of TARGET_FIELDS) {
        const match = cols.find(
          (c) => c.trim().toLowerCase().replace(/[\s-]+/g, '_') === field.key
        );
        if (match) autoMap[field.key] = match;
      }

      setRawRows(parsed);
      setColumns(cols);
      setColumnMap(autoMap);
    } catch (err) {
      setError(err?.message || 'Unable to parse uploaded Excel/CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const buildMappedRows = () =>
    rawRows.map((row, idx) => {
      const mapped = { rowNumber: idx + 2 };
      for (const field of TARGET_FIELDS) {
        const srcCol = columnMap[field.key];
        mapped[field.key] = srcCol ? String(row[srcCol] ?? '').trim() : '';
      }
      return mapped;
    });

  const handleValidate = async () => {
    setError('');
    const missingRequired = TARGET_FIELDS.filter((f) => f.required && !columnMap[f.key]);
    if (missingRequired.length > 0) {
      setError(`Map all required columns first: ${missingRequired.map((f) => f.label).join(', ')}`);
      return;
    }

    setBusy(true);
    try {
      const data = await validateVillageImport(buildMappedRows());
      setPreview(data);
    } catch (err) {
      setError(err?.message || 'Validation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!preview || preview.summary?.validCount === 0) return;
    setBusy(true);
    setError('');
    try {
      const data = await commitVillageImport(buildMappedRows());
      setResult(data);
      notify.success(`Imported ${data.summary?.importedCount || 0} village(s) successfully.`);
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err?.message || 'Import commit failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadErrorReport = () => {
    const errRows = (result?.errors || preview?.errors || []).map((e) => ({
      RowNumber: e.rowNumber,
      VillageName: e.village_name,
      FPOCode: e.fpo_code || '',
      BranchCode: e.branch_code || '',
      Duplicate: e.isDuplicate ? 'Yes' : 'No',
      Errors: (e.messages || []).join('; '),
    }));
    if (!errRows.length) return;
    const ws = XLSX.utils.json_to_sheet(errRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'FailedRecords');
    XLSX.writeFile(wb, 'village-import-errors.xlsx');
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Excel / CSV Village Migration Tool" maxWidth="880px" width="95vw">
      <div style={{ padding: '1.25rem 1.5rem', maxHeight: '76vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
        {error && <AlertBanner error={error} showToast={false} />}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center', justifyContent: 'space-between', padding: '0.85rem 1rem', borderRadius: 8, background: '#f8fafc', border: '1px dashed #cbd5e1' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <FileSpreadsheet size={20} color="#059669" />
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#0f172a' }}>
                Upload Excel (.xlsx) or CSV File
              </div>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                Internal Village Codes (VIL-NNN) are auto-generated. Max 2,000 rows per batch.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={handleDownloadTemplate} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}>
              <Download size={14} /> Template (.xlsx)
            </button>
            <label className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', cursor: 'pointer', margin: 0 }}>
              <Upload size={14} /> Choose File
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} style={{ display: 'none' }} />
            </label>
          </div>
        </div>

        {columns.length > 0 && !result && (
          <section>
            <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
              Column Mapping ({rawRows.length} rows detected)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.7rem' }}>
              {TARGET_FIELDS.map((field) => (
                <div key={field.key} className="form-group" style={{ marginBottom: 0 }}>
                  <label className={`form-label${field.required ? ' required' : ''}`} style={{ fontSize: '0.78rem' }}>
                    {field.label}
                  </label>
                  <select
                    className="form-input"
                    value={columnMap[field.key] || ''}
                    onChange={(e) => setColumnMap((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  >
                    <option value="">— Ignore / Unmapped —</option>
                    {columns.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>
        )}

        {preview && !result && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.6rem' }}>
              <div className="card" style={{ padding: '0.7rem 0.9rem' }}>
                <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Total Rows</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{preview.summary.totalRows}</div>
              </div>
              <div className="card" style={{ padding: '0.7rem 0.9rem' }}>
                <div style={{ fontSize: '0.7rem', color: '#059669' }}>Valid Rows</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#059669' }}>{preview.summary.validCount}</div>
              </div>
              <div className="card" style={{ padding: '0.7rem 0.9rem' }}>
                <div style={{ fontSize: '0.7rem', color: '#dc2626' }}>Invalid Rows</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#dc2626' }}>{preview.summary.invalidCount}</div>
              </div>
              <div className="card" style={{ padding: '0.7rem 0.9rem' }}>
                <div style={{ fontSize: '0.7rem', color: '#d97706' }}>Duplicates</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#d97706' }}>{preview.summary.duplicateCount}</div>
              </div>
            </div>

            {preview.errors.length > 0 && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <AlertTriangle size={14} /> Validation & Duplicate Errors ({preview.errors.length})
                  </span>
                  <button type="button" className="btn btn-secondary" onClick={handleDownloadErrorReport} style={{ fontSize: '0.76rem', padding: '0.25rem 0.6rem' }}>
                    Download Error Report
                  </button>
                </div>
                <div style={{ maxHeight: 170, overflowY: 'auto', border: '1px solid #fecaca', borderRadius: 6, background: '#fef2f2', padding: '0.5rem 0.75rem', fontSize: '0.78rem' }}>
                  {preview.errors.slice(0, 50).map((er) => (
                    <div key={`${er.rowNumber}-${er.village_name}`} style={{ padding: '0.2rem 0', borderBottom: '1px solid #fee2e2' }}>
                      <strong>Row {er.rowNumber}</strong> ({er.village_name || 'Blank'}): {(er.messages || []).join(' | ')}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {result && (
          <div style={{ padding: '1rem', borderRadius: 8, background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', fontSize: '0.88rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, marginBottom: '0.35rem' }}>
              <CheckCircle2 size={18} /> Import Summary
            </div>
            <div>
              Imported: <strong>{result.summary.importedCount}</strong> &nbsp;|&nbsp; Skipped Invalid:{' '}
              <strong>{result.summary.skippedInvalidCount}</strong> &nbsp;|&nbsp; Duplicates:{' '}
              <strong>{result.summary.duplicateCount}</strong>
            </div>
            {(result.errors?.length || 0) > 0 && (
              <button type="button" className="btn btn-secondary" onClick={handleDownloadErrorReport} style={{ marginTop: '0.6rem', fontSize: '0.78rem' }}>
                Download Failed Records Report
              </button>
            )}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
        <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={busy}>
          {result ? 'Done' : 'Cancel'}
        </button>
        {!result && columns.length > 0 && (
          <button type="button" className="btn btn-secondary" onClick={handleValidate} disabled={busy}>
            {busy ? 'Validating...' : 'Upload & Validate'}
          </button>
        )}
        {!result && preview && preview.summary?.validCount > 0 && (
          <button type="button" className="btn btn-primary" onClick={handleCommit} disabled={busy}>
            {busy ? 'Importing...' : `Import ${preview.summary.validCount} Valid Row(s)`}
          </button>
        )}
      </div>
    </Modal>
  );
}
