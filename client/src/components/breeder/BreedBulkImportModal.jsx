import React, { useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Upload,
  FileSpreadsheet,
  FileText,
  Download,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Check,
} from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { breederApi } from '../../api/breeder.js';
import { useNotification } from '../../context/NotificationContext.jsx';

const TEMPLATE_HEADERS = [
  'Breed Name',
  'Species Category',
  'Females per Male (1:N)',
  'Lay Start Week',
  'Peak Lay Week',
  'Depletion Week',
  'Status',
  'Description',
];

const SUPPORTED_SPECIES = [
  'Parent Stock - Broiler',
  'Parent Stock - Layer',
  'Grandparent Stock',
  'Commercial Layer',
  'Other',
];

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_ROWS = 500;

function parseUploadedWorkbook(arrayBuffer) {
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
  const firstSheetName = workbook.SheetNames?.[0];
  if (!firstSheetName) {
    throw new Error('The uploaded workbook has no worksheets.');
  }
  const worksheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw: true });
  if (!Array.isArray(matrix) || matrix.length === 0) {
    throw new Error('The uploaded file is empty.');
  }

  const headerRow = (matrix[0] || []).map((cell) => String(cell ?? '').trim());
  if (headerRow.every((h) => !h)) {
    throw new Error('Header row (Row 1) is missing or empty.');
  }

  const hasBreedCodeColumn = headerRow.some(
    (h) => h.toLowerCase().replace(/[^a-z0-9]/g, '') === 'breedcode'
  );

  const parsedRows = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const rawCells = matrix[i] || [];
    const hasAnyValue = rawCells.some((cell) => String(cell ?? '').trim() !== '');
    if (!hasAnyValue) continue;

    const rowObj = { _rowNumber: i + 1 };
    for (let colIdx = 0; colIdx < headerRow.length; colIdx += 1) {
      const colName = headerRow[colIdx];
      if (!colName) continue;
      rowObj[colName] = rawCells[colIdx] !== undefined && rawCells[colIdx] !== null ? rawCells[colIdx] : '';
    }
    parsedRows.push(rowObj);
  }

  if (parsedRows.length === 0) {
    throw new Error('No data rows found below the header row.');
  }
  if (parsedRows.length > MAX_IMPORT_ROWS) {
    throw new Error(`Upload contains ${parsedRows.length} rows. Maximum allowed per import is ${MAX_IMPORT_ROWS} rows.`);
  }

  return { rows: parsedRows, hasBreedCodeColumn };
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function BreedBulkImportModal({ isOpen, onClose, companyId, onImportSuccess }) {
  const { notify } = useNotification();
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [parsedRows, setParsedRows] = useState([]);
  const [hasBreedCodeColumn, setHasBreedCodeColumn] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [rowFilter, setRowFilter] = useState('all'); // 'all' | 'valid' | 'invalid' | 'duplicate'
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setSelectedFile(null);
      setParsedRows([]);
      setHasBreedCodeColumn(false);
      setPreviewData(null);
      setRowFilter('all');
      setValidating(false);
      setImporting(false);
      setModalError('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [isOpen]);

  const handleDownloadTemplate = (format) => {
    const worksheet = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Breed_Master_Template');

    if (format === 'csv') {
      const csvText = XLSX.utils.sheet_to_csv(worksheet);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'FIDS_Breed_Master_Template.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return;
    }

    XLSX.writeFile(workbook, 'FIDS_Breed_Master_Template.xlsx');
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    setModalError('');
    setPreviewData(null);
    setParsedRows([]);
    setHasBreedCodeColumn(false);
    setRowFilter('all');

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls') && !lowerName.endsWith('.csv')) {
      setSelectedFile(null);
      setModalError('Unsupported file format. Please upload an Excel (.xlsx / .xls) or CSV (.csv) file.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      setModalError('File size exceeds the 2 MB limit. Please split large imports into batches of up to 500 rows.');
      return;
    }

    setSelectedFile(file);
  };

  const handleUploadAndValidate = async () => {
    if (!companyId || validating || importing) return;
    if (!selectedFile) {
      setModalError('Please choose an Excel (.xlsx) or CSV (.csv) file first.');
      return;
    }

    setModalError('');
    setValidating(true);
    setPreviewData(null);
    try {
      const buffer = await selectedFile.arrayBuffer();
      const { rows, hasBreedCodeColumn: detectedCodeCol } = parseUploadedWorkbook(buffer);
      setParsedRows(rows);
      setHasBreedCodeColumn(detectedCodeCol);

      const res = await breederApi.previewBulkImportBreeds(companyId, {
        rows,
        hasBreedCodeColumn: detectedCodeCol,
      });
      const data = res?.data || res;
      setPreviewData(data);
      setRowFilter('all');
    } catch (err) {
      setModalError(err.message || 'Failed to validate uploaded file.');
    } finally {
      setValidating(false);
    }
  };

  const handleImport = async () => {
    if (!companyId || !previewData || importing || validating) return;
    if ((previewData.summary?.validRecords || 0) === 0) {
      setModalError('No valid records are available to import.');
      return;
    }

    setModalError('');
    setImporting(true);
    try {
      const res = await breederApi.bulkImportBreeds(companyId, {
        rows: parsedRows,
        hasBreedCodeColumn,
      });
      const result = res?.data || res;
      const count = result?.importedCount ?? previewData.summary.validRecords;
      notify.success(`Imported ${count} breed(s) successfully with auto-generated Breed Codes.`);
      if (onImportSuccess) {
        await onImportSuccess();
      }
      onClose();
    } catch (err) {
      setModalError(err.message || 'Failed to import breed records.');
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadErrorReport = () => {
    const errorRows = (previewData?.rows || []).filter((r) => r.status !== 'valid');
    if (errorRows.length === 0) return;

    const headers = ['Excel Row', 'Validation Status', 'Breed Name', 'Species Category', 'Error Details'];
    const lines = [headers.map(escapeCsvCell).join(',')];

    for (const row of errorRows) {
      lines.push(
        [
          row.rowNumber,
          row.status.toUpperCase(),
          row.raw?.breedName || '',
          row.raw?.speciesCategory || '',
          (row.errors || []).join(' | '),
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'FIDS_Breed_Import_Error_Report.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const summary = previewData?.summary || null;
  const visibleRows = (previewData?.rows || []).filter((r) => {
    if (rowFilter === 'all') return true;
    return r.status === rowFilter;
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={importing ? undefined : onClose}
      title="Bulk Import Breeder Breeds"
      maxWidth="940px"
      className="breeder-modal breeder-modal-lg"
    >
      <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {modalError && (
          <div role="alert" className="breeder-error-banner">
            {modalError}
          </div>
        )}

        {/* Step 1: Download Templates */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>
                1. Download Import Template
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                Fill in your breeds cleanly. <strong>Breed Code</strong> is generated automatically by the backend and must not be uploaded.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm btn-secondary breeder-modal-btn"
                onClick={() => handleDownloadTemplate('xlsx')}
                disabled={validating || importing}
              >
                <FileSpreadsheet size={14} aria-hidden="true" />
                <span>Download Excel Template</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-secondary breeder-modal-btn"
                onClick={() => handleDownloadTemplate('csv')}
                disabled={validating || importing}
              >
                <FileText size={14} aria-hidden="true" />
                <span>Download CSV Template</span>
              </button>
            </div>
          </div>
          <div style={{ fontSize: '0.75rem', color: '#475569', lineHeight: 1.5 }}>
            <strong>Supported Species Categories:</strong> {SUPPORTED_SPECIES.join(' · ')} &nbsp;|&nbsp;{' '}
            <strong>Status:</strong> active, inactive &nbsp;|&nbsp;{' '}
            <strong>Week Rules:</strong> Lay Start Week &lt; Peak Lay Week &lt; Depletion Week
          </div>
        </div>

        {/* Step 2: File Upload & Validate */}
        <div
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>
            2. Upload Excel (.xlsx) or CSV File
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              disabled={validating || importing}
              aria-label="Upload Breed Excel or CSV file"
              className="form-input"
              style={{ flex: '1 1 260px', padding: '7px 10px', height: 'auto' }}
            />
            <button
              type="button"
              className="btn btn-primary breeder-modal-btn"
              onClick={handleUploadAndValidate}
              disabled={!selectedFile || validating || importing}
            >
              <Upload size={15} aria-hidden="true" />
              <span>{validating ? 'Validating...' : 'Upload and Validate'}</span>
            </button>
          </div>
          {selectedFile && (
            <div style={{ fontSize: '0.78rem', color: '#475569' }}>
              Selected: <strong>{selectedFile.name}</strong> ({(selectedFile.size / 1024).toFixed(1)} KB, max {MAX_IMPORT_ROWS} rows)
            </div>
          )}
        </div>

        {/* Step 3: Import Preview & Row-wise Validation */}
        {summary && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {previewData.hasBreedCodeColumn && (
              <div
                style={{
                  background: '#fffbeb',
                  border: '1px solid #fcd34d',
                  color: '#92400e',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  fontSize: '0.8rem',
                }}
              >
                A <strong>Breed Code</strong> column was detected in the file. Backend auto-generates unique Breed Codes (e.g. BRD-001); any manually entered Breed Code rows are blocked.
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: '10px',
              }}
            >
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                  Total Records Found
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                  {summary.totalRecords}
                </div>
              </div>
              <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#047857', textTransform: 'uppercase' }}>
                  Valid Records
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#065f46', marginTop: 2 }}>
                  {summary.validRecords}
                </div>
              </div>
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#dc2626', textTransform: 'uppercase' }}>
                  Invalid Records
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#991b1b', marginTop: 2 }}>
                  {summary.invalidRecords}
                </div>
              </div>
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#b45309', textTransform: 'uppercase' }}>
                  Duplicate Records
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#92400e', marginTop: 2 }}>
                  {summary.duplicateRecords}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: `All (${summary.totalRecords})` },
                  { id: 'valid', label: `Valid (${summary.validRecords})` },
                  { id: 'invalid', label: `Invalid (${summary.invalidRecords - summary.duplicateRecords})` },
                  { id: 'duplicate', label: `Duplicates (${summary.duplicateRecords})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`btn btn-sm ${rowFilter === tab.id ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setRowFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {(summary.invalidRecords > 0 || summary.duplicateRecords > 0) && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary breeder-modal-btn"
                  onClick={handleDownloadErrorReport}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Download Error Report</span>
                </button>
              )}
            </div>

            <div className="breeder-table-card" style={{ maxHeight: 280, overflowY: 'auto' }}>
              <div className="breeder-table-scroll">
                <table className="data-table breeder-data-table" style={{ fontSize: '0.8rem' }}>
                  <thead>
                    <tr>
                      <th>Excel Row</th>
                      <th>Status</th>
                      <th>Breed Name</th>
                      <th>Species Category</th>
                      <th>M:F Ratio</th>
                      <th>Lay / Peak / Depl</th>
                      <th>Record Status</th>
                      <th>Validation Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '1.25rem', color: '#64748b' }}>
                          No rows match the selected filter.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>#{row.rowNumber}</td>
                          <td>
                            {row.status === 'valid' ? (
                              <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <CheckCircle2 size={12} aria-hidden="true" /> Valid
                              </span>
                            ) : row.status === 'duplicate' ? (
                              <span className="badge badge-warning" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <AlertTriangle size={12} aria-hidden="true" /> Duplicate
                              </span>
                            ) : (
                              <span className="badge badge-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <AlertCircle size={12} aria-hidden="true" /> Invalid
                              </span>
                            )}
                          </td>
                          <td style={{ fontWeight: 600 }}>{row.raw?.breedName || '-'}</td>
                          <td>{row.raw?.speciesCategory || '-'}</td>
                          <td>{row.raw?.maleFemaleRatio !== '' ? `1:${row.raw.maleFemaleRatio}` : '-'}</td>
                          <td>
                            {row.raw?.layStartWeek !== '' || row.raw?.peakLayWeek !== '' || row.raw?.depletionWeek !== ''
                              ? `${row.raw?.layStartWeek ?? '-'} / ${row.raw?.peakLayWeek ?? '-'} / ${row.raw?.depletionWeek ?? '-'}`
                              : '-'}
                          </td>
                          <td>{row.raw?.status || '-'}</td>
                          <td style={{ color: row.errors?.length ? '#b91c1c' : '#047857', maxWidth: 280 }}>
                            {row.errors?.length ? row.errors.join(' ') : 'Ready to import (auto Breed Code)'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {summary.invalidRecords > 0 && summary.validRecords > 0 && (
              <div style={{ fontSize: '0.78rem', color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '8px 12px' }}>
                Note: Invalid and duplicate records will <strong>not</strong> be imported. Only the{' '}
                <strong>{summary.validRecords}</strong> valid record(s) will be saved when you click Import.
              </div>
            )}
          </div>
        )}
      </div>

      <div className="modal-footer">
        <button
          type="button"
          className="btn btn-secondary breeder-modal-btn"
          onClick={onClose}
          disabled={importing}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary breeder-modal-btn"
          onClick={handleImport}
          disabled={!summary || (summary.validRecords || 0) === 0 || importing || validating}
        >
          <Check size={15} aria-hidden="true" />
          <span>
            {importing
              ? 'Importing...'
              : summary?.validRecords > 0
                ? `Import (${summary.validRecords})`
                : 'Import'}
          </span>
        </button>
      </div>
    </Modal>
  );
}
