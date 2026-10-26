import React, { useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { previewImportLedgers, executeImportLedgers } from '../../api/ledgers.js';
import * as XLSX from 'xlsx';
import {
  Upload,
  FileSpreadsheet,
  Download,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  FileText,
  Layers,
  HelpCircle,
  RefreshCw,
  Sliders,
} from 'lucide-react';

// Standard FIDS Ledger Master Fields for Column Mapping
const FIDS_FIELDS = [
  { key: 'name', label: 'Ledger Name', required: true, aliases: ['ledger name', 'name', 'account name', 'particulars'] },
  { key: 'group', label: 'Under / Accounting Group', required: true, aliases: ['under', 'group', 'accounting group', 'parent group'] },
  { key: 'alias', label: 'Alias', required: false, aliases: ['alias', 'short name'] },
  { key: 'code', label: 'Ledger Code', required: false, aliases: ['code', 'ledger code', 'account code'] },
  { key: 'openingBalance', label: 'Opening Balance (₹)', required: false, aliases: ['opening balance', 'balance', 'opening amount', 'amount'] },
  { key: 'openingBalanceType', label: 'Dr / Cr Direction', required: false, aliases: ['dr/cr', 'type', 'balance type', 'nature'] },
  { key: 'mailingName', label: 'Mailing Name', required: false, aliases: ['mailing name', 'official name'] },
  { key: 'contactPerson', label: 'Contact Person', required: false, aliases: ['contact person', 'contact', 'attn'] },
  { key: 'address', label: 'Address', required: false, aliases: ['address', 'street', 'location'] },
  { key: 'state', label: 'State / Region', required: false, aliases: ['state', 'province', 'region'] },
  { key: 'city', label: 'City', required: false, aliases: ['city', 'town'] },
  { key: 'pincode', label: 'PIN / Postal Code', required: false, aliases: ['pincode', 'pin', 'postal code', 'zip'] },
  { key: 'phone', label: 'Phone', required: false, aliases: ['phone', 'telephone', 'landline'] },
  { key: 'mobile', label: 'Mobile Number', required: false, aliases: ['mobile', 'cell', 'phone number'] },
  { key: 'email', label: 'Email Address', required: false, aliases: ['email', 'email address'] },
  { key: 'panNumber', label: 'PAN / IT Number', required: false, aliases: ['pan', 'pan number', 'pan/it no'] },
  { key: 'gstRegistrationType', label: 'GST Registration Type', required: false, aliases: ['gst type', 'gst registration', 'registration type'] },
  { key: 'gstin', label: 'GSTIN / UIN', required: false, aliases: ['gstin', 'gstin/uin', 'gst number'] },
  { key: 'taxType', label: 'Tax Type (GST/TDS/TCS)', required: false, aliases: ['tax type', 'duty type', 'type of duty'] },
  { key: 'taxSubtype', label: 'Tax Subtype (CGST/SGST/IGST)', required: false, aliases: ['tax subtype', 'tax component', 'duty head'] },
  { key: 'taxRate', label: 'Tax Rate (%)', required: false, aliases: ['tax rate', 'rate', 'percentage', 'tax %'] },
  { key: 'bankName', label: 'Bank Name', required: false, aliases: ['bank name', 'bank'] },
  { key: 'accountNumber', label: 'Bank Account Number', required: false, aliases: ['account number', 'a/c no', 'bank a/c no'] },
  { key: 'ifscCode', label: 'IFSC Code', required: false, aliases: ['ifsc', 'ifsc code'] },
  { key: 'branchName', label: 'Branch Name', required: false, aliases: ['branch', 'branch name'] },
  { key: 'maintainBalancesBillByBill', label: 'Bill-by-Bill Tracking (Yes/No)', required: false, aliases: ['bill by bill', 'maintain balances bill-by-bill', 'bill-wise'] },
  { key: 'defaultCreditPeriod', label: 'Credit Period (Days)', required: false, aliases: ['credit period', 'credit days', 'terms'] },
];

export default function ImportAccountsModal({ isOpen, onClose, companyId, onImportSuccess }) {
  const [currentStep, setCurrentStep] = useState(1); // 1: Upload, 2: Mapping, 3: Preview, 4: Results
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [rawHeaders, setRawHeaders] = useState([]);
  const [rawRows, setRawRows] = useState([]);
  const [columnMapping, setColumnMapping] = useState({});

  // Preview & Validation State
  const [previewResult, setPreviewResult] = useState(null);
  const [previewFilter, setPreviewFilter] = useState('ALL'); // 'ALL' | 'VALID' | 'ERROR' | 'CONFLICT'
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Policy options
  const [conflictPolicy, setConflictPolicy] = useState('skip'); // 'skip' | 'update'
  const [errorPolicy, setErrorPolicy] = useState('import_valid'); // 'import_valid' | 'reject_all'
  const [confirmed, setConfirmed] = useState(false);

  // Execution state
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  // Handle Download FIDS Template
  const handleDownloadTemplate = (format = 'xlsx') => {
    const templateData = [
      {
        'Ledger Name': 'HDFC Bank Current A/c',
        'Accounting Group': 'Bank Accounts',
        'Alias': 'HDFC Curr',
        'Ledger Code': 'BK-001',
        'Opening Balance': 250000.0,
        'Dr/Cr': 'Dr',
        'Mailing Name': 'HDFC Bank Ltd',
        'Address': 'Senapati Bapat Marg, Lower Parel',
        'State': 'Maharashtra',
        'City': 'Mumbai',
        'PIN Code': '400013',
        'Bank Name': 'HDFC Bank',
        'Account Number': '50200012345678',
        'IFSC Code': 'HDFC0000001',
        'Branch Name': 'Lower Parel',
        'Bill-by-Bill': 'No',
        'Credit Period': 0,
      },
      {
        'Ledger Name': 'Acme Technologies Pvt Ltd',
        'Accounting Group': 'Sundry Debtors',
        'Alias': 'Acme Tech',
        'Ledger Code': 'CUST-001',
        'Opening Balance': 85400.0,
        'Dr/Cr': 'Dr',
        'Mailing Name': 'Acme Technologies Private Limited',
        'Contact Person': 'Rajesh Sharma',
        'Address': 'Plot 45, MIDC Industrial Area',
        'State': 'Maharashtra',
        'City': 'Pune',
        'PIN Code': '411018',
        'Phone': '020-27471234',
        'Email': 'accounts@acmetech.com',
        'PAN': 'AABCA1234F',
        'GST Registration Type': 'Regular',
        'GSTIN/UIN': '27AABCA1234F1Z5',
        'Bill-by-Bill': 'Yes',
        'Credit Period': 30,
      },
      {
        'Ledger Name': 'Apex Industrial Supplies',
        'Accounting Group': 'Sundry Creditors',
        'Alias': 'Apex Supplies',
        'Ledger Code': 'SUPP-001',
        'Opening Balance': 120500.0,
        'Dr/Cr': 'Cr',
        'Mailing Name': 'Apex Industrial Supplies Ltd',
        'Contact Person': 'Vikram Mehta',
        'Address': 'G-12, GIDC Estate',
        'State': 'Gujarat',
        'City': 'Ahmedabad',
        'PIN Code': '380015',
        'PAN': 'AACCA5678G',
        'GST Registration Type': 'Regular',
        'GSTIN/UIN': '24AACCA5678G1Z9',
        'Bank Name': 'State Bank of India',
        'Account Number': '30012345678',
        'IFSC Code': 'SBIN0001234',
        'Branch Name': 'GIDC Branch',
        'Bill-by-Bill': 'Yes',
        'Credit Period': 45,
      },
      {
        'Ledger Name': 'Raw Material Purchases',
        'Accounting Group': 'Direct Expenses',
        'Alias': 'RM Purchases',
        'Ledger Code': 'EXP-001',
        'Opening Balance': 0,
        'Dr/Cr': 'Dr',
        'Bill-by-Bill': 'No',
        'Credit Period': 0,
      },
      {
        'Ledger Name': 'Output CGST 9%',
        'Accounting Group': 'Duties & Taxes',
        'Alias': 'CGST 9%',
        'Ledger Code': 'TAX-001',
        'Opening Balance': 0,
        'Dr/Cr': 'Cr',
        'Tax Type': 'GST',
        'Tax Subtype': 'CGST',
        'Tax Rate %': 9.0,
      },
      {
        'Ledger Name': 'Factory Machinery A/c',
        'Accounting Group': 'Fixed Assets',
        'Alias': 'Machinery',
        'Ledger Code': 'FA-001',
        'Opening Balance': 450000.0,
        'Dr/Cr': 'Dr',
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(templateData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Ledger Accounts');

    if (format === 'csv') {
      const csvOutput = XLSX.utils.sheet_to_csv(worksheet);
      const blob = new Blob([csvOutput], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'FIDS_Ledger_Accounts_Template.csv';
      link.click();
      URL.revokeObjectURL(url);
    } else {
      XLSX.writeFile(workbook, 'FIDS_Ledger_Accounts_Template.xlsx');
    }
  };

  // Handle File Upload and Parse
  const handleFileUpload = (e) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;

    setError(null);
    setFileName(uploadedFile.name);
    setFile(uploadedFile);

    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const data = evt.target.result;
        const workbook = XLSX.read(data, { type: 'binary', cellDates: true });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const json = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!json || json.length === 0) {
          setError('The uploaded file does not contain any data rows.');
          return;
        }

        const headers = Object.keys(json[0] || {});
        setRawHeaders(headers);
        setRawRows(json);

        // Auto-map columns using aliases
        const initialMapping = {};
        for (const fidsField of FIDS_FIELDS) {
          // Check for exact or alias match
          const matchedHeader = headers.find((h) => {
            const hClean = h.trim().toLowerCase();
            return (
              hClean === fidsField.key.toLowerCase() ||
              hClean === fidsField.label.toLowerCase() ||
              fidsField.aliases.some((a) => hClean === a.toLowerCase())
            );
          });
          if (matchedHeader) {
            initialMapping[fidsField.key] = matchedHeader;
          }
        }
        setColumnMapping(initialMapping);
        setCurrentStep(2); // Advance to Column Mapping
      } catch (err) {
        setError('Failed to parse uploaded file. Please ensure it is a valid CSV or Excel file: ' + err.message);
      }
    };

    reader.readAsBinaryString(uploadedFile);
  };

  // Build mapped rows and trigger validation
  const handleProceedToPreview = async () => {
    setError(null);

    // Validate required mappings
    if (!columnMapping.name) {
      setError('Please map the required field: "Ledger Name".');
      return;
    }
    if (!columnMapping.group) {
      setError('Please map the required field: "Under / Accounting Group".');
      return;
    }

    // Convert raw rows using mapping
    const mappedRows = rawRows.map((r) => {
      const obj = {};
      for (const [fidsKey, headerCol] of Object.entries(columnMapping)) {
        if (headerCol && r[headerCol] !== undefined) {
          obj[fidsKey] = r[headerCol];
        }
      }
      return obj;
    });

    setLoadingPreview(true);
    try {
      const res = await previewImportLedgers(companyId, mappedRows);
      const data = res.data || res;
      setPreviewResult(data);
      setCurrentStep(3); // Advance to Preview & Validation
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Validation failed');
    } finally {
      setLoadingPreview(false);
    }
  };

  // Execute Import
  const handleExecuteImport = async () => {
    if (!previewResult) return;
    setError(null);
    setImporting(true);

    try {
      const res = await executeImportLedgers(companyId, previewResult, {
        conflictPolicy,
        errorPolicy,
      });
      const data = res.data || res;
      setImportResult(data);
      setCurrentStep(4); // Advance to Results
      if (onImportSuccess) {
        onImportSuccess(data);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Import execution failed');
    } finally {
      setImporting(false);
    }
  };

  // Download Error Report CSV
  const handleDownloadErrorReport = () => {
    if (!previewResult || !previewResult.rows) return;
    const errorRows = previewResult.rows
      .filter((r) => r.status === 'ERROR' || r.status === 'CONFLICT')
      .map((r) => ({
        'Row Number': r.rowIndex,
        'Ledger Name': r.parsedData?.name || '',
        'Under Group': r.parsedData?.groupName || '',
        'Status': r.status,
        'Validation Errors': (r.errors || []).join('; '),
        'Warnings': (r.warnings || []).join('; '),
      }));

    const worksheet = XLSX.utils.json_to_sheet(errorRows);
    const csvOutput = XLSX.utils.sheet_to_csv(worksheet);
    const blob = new Blob([csvOutput], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Import_Errors_${fileName || 'accounts'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Filtered rows for Preview Table
  const filteredPreviewRows = (previewResult?.rows || []).filter((r) => {
    if (previewFilter === 'VALID') return r.status === 'VALID';
    if (previewFilter === 'ERROR') return r.status === 'ERROR';
    if (previewFilter === 'CONFLICT') return r.status === 'CONFLICT';
    return true;
  });

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Import Accounts & Ledgers (Tally-Style)" maxWidth="880px">
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Stepper Header */}
        <div
          style={{
            padding: '0.85rem 1.5rem',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
            {[
              { num: 1, label: 'Upload File' },
              { num: 2, label: 'Column Mapping' },
              { num: 3, label: 'Preview & Validate' },
              { num: 4, label: 'Import Results' },
            ].map((st) => (
              <div
                key={st.num}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  color: currentStep === st.num ? '#2563eb' : currentStep > st.num ? '#059669' : '#64748b',
                  fontWeight: currentStep === st.num ? 700 : 500,
                  fontSize: '0.825rem',
                }}
              >
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.725rem',
                    fontWeight: 700,
                    backgroundColor: currentStep === st.num ? '#2563eb' : currentStep > st.num ? '#10b981' : '#f1f5f9',
                    color: currentStep === st.num || currentStep > st.num ? '#ffffff' : '#64748b',
                  }}
                >
                  {currentStep > st.num ? '✓' : st.num}
                </div>
                <span>{st.label}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleDownloadTemplate('xlsx')}
              style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', display: 'flex', alignItems: 'center', gap: 4 }}
              title="Download structured template with sample accounts"
            >
              <Download size={13} /> Excel Template
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleDownloadTemplate('csv')}
              style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', display: 'flex', alignItems: 'center', gap: 4 }}
              title="Download standard CSV template"
            >
              <Download size={13} /> CSV Template
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="modal-body" style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1, minHeight: 0 }}>
          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.85rem',
                marginBottom: '1rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: FILE SELECTION */}
          {currentStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  border: '2px dashed #cbd5e1',
                  borderRadius: 10,
                  padding: '2.5rem 1.5rem',
                  textAlign: 'center',
                  backgroundColor: '#f8fafc',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'border-color 0.2s',
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    handleFileUpload({ target: { files: e.dataTransfer.files } });
                  }
                }}
              >
                <input
                  type="file"
                  accept=".csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel"
                  onChange={handleFileUpload}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    cursor: 'pointer',
                    width: '100%',
                    height: '100%',
                  }}
                />
                <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 56, height: 56, borderRadius: '50%', backgroundColor: '#eff6ff', color: '#2563eb', marginBottom: '1rem' }}>
                  <Upload size={28} />
                </div>
                <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                  Choose CSV or Excel File to Import
                </h3>
                <p style={{ margin: '0 0 1rem', fontSize: '0.825rem', color: '#64748b' }}>
                  Drag and drop your spreadsheet here or click to browse from your device
                </p>
                <div style={{ display: 'inline-flex', gap: '0.75rem', fontSize: '0.75rem', color: '#64748b' }}>
                  <span style={{ backgroundColor: '#ffffff', padding: '3px 10px', borderRadius: 4, border: '1px solid #e2e8f0' }}>Supported: .CSV, .XLSX, .XLS</span>
                  <span style={{ backgroundColor: '#ffffff', padding: '3px 10px', borderRadius: 4, border: '1px solid #e2e8f0' }}>Max Size: 10 MB</span>
                </div>
              </div>

              {/* Instructions Callout */}
              <div style={{ padding: '1rem', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.875rem', fontWeight: 700, color: '#1e293b' }}>
                  FIDS Chart of Accounts Import Guidelines
                </h4>
                <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.8rem', color: '#475569', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <li><strong>Ledger Name</strong> and <strong>Accounting Group ("Under")</strong> are the only mandatory columns.</li>
                  <li>Accounting Groups are verified against your company's existing groups (system or custom).</li>
                  <li>Opening Balance defaults to 0 with Dr/Cr automatically derived from the group nature if omitted.</li>
                  <li>Party ledgers under <em>Sundry Debtors</em> or <em>Sundry Creditors</em> can include GSTIN, PAN, and credit terms.</li>
                  <li>Existing ledger records are protected; conflicts are flagged for review before any changes are made.</li>
                </ul>
              </div>
            </div>
          )}

          {/* STEP 2: COLUMN MAPPING */}
          {currentStep === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.65rem 1rem', backgroundColor: '#eff6ff', borderRadius: 6, border: '1px solid #bfdbfe' }}>
                <div style={{ fontSize: '0.825rem', color: '#1d4ed8' }}>
                  File: <strong>{fileName}</strong> ({rawRows.length} rows detected)
                </div>
                <div style={{ fontSize: '0.75rem', color: '#2563eb' }}>
                  Map each FIDS field to your spreadsheet columns
                </div>
              </div>

              <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc' }}>
                      <th style={{ padding: '0.65rem 1rem', textAlign: 'left', width: '35%' }}>FIDS Account Field</th>
                      <th style={{ padding: '0.65rem 1rem', textAlign: 'left', width: '40%' }}>Uploaded Spreadsheet Column</th>
                      <th style={{ padding: '0.65rem 1rem', textAlign: 'left', width: '25%' }}>Sample Value (Row 1)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {FIDS_FIELDS.map((fld) => {
                      const selectedHeader = columnMapping[fld.key] || '';
                      const sampleVal = selectedHeader && rawRows[0] ? String(rawRows[0][selectedHeader] || '') : '—';

                      return (
                        <tr key={fld.key}>
                          <td style={{ padding: '0.55rem 1rem', fontWeight: 600 }}>
                            {fld.label}
                            {fld.required && <span style={{ color: '#ef4444' }}> *</span>}
                          </td>
                          <td style={{ padding: '0.55rem 1rem' }}>
                            <select
                              className="form-select"
                              value={selectedHeader}
                              onChange={(e) => {
                                const val = e.target.value;
                                setColumnMapping((prev) => ({ ...prev, [fld.key]: val }));
                              }}
                              style={{ height: '34px', fontSize: '0.825rem' }}
                            >
                              <option value="">— Skip / Not Mapped —</option>
                              {rawHeaders.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td style={{ padding: '0.55rem 1rem', color: '#64748b', fontStyle: selectedHeader ? 'normal' : 'italic' }}>
                            {sampleVal}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 3: PREVIEW & VALIDATION */}
          {currentStep === 3 && previewResult && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Metric Badges */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
                <div style={{ padding: '0.75rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>TOTAL ROWS</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>{previewResult.totalRows}</div>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 6 }}>
                  <div style={{ fontSize: '0.7rem', color: '#047857', fontWeight: 600 }}>VALID ROWS</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#059669' }}>{previewResult.validCount}</div>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6 }}>
                  <div style={{ fontSize: '0.7rem', color: '#b91c1c', fontWeight: 600 }}>ROWS WITH ERRORS</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#dc2626' }}>{previewResult.errorCount}</div>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6 }}>
                  <div style={{ fontSize: '0.7rem', color: '#b45309', fontWeight: 600 }}>CONFLICTS (EXISTING)</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#d97706' }}>{previewResult.conflictCount}</div>
                </div>
              </div>

              {/* Filter bar and Download Error Report */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[
                    { id: 'ALL', label: `All (${previewResult.totalRows})` },
                    { id: 'VALID', label: `Valid (${previewResult.validCount})` },
                    { id: 'ERROR', label: `Errors (${previewResult.errorCount})` },
                    { id: 'CONFLICT', label: `Conflicts (${previewResult.conflictCount})` },
                  ].map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setPreviewFilter(btn.id)}
                      style={{
                        padding: '0.35rem 0.75rem',
                        fontSize: '0.75rem',
                        fontWeight: previewFilter === btn.id ? 700 : 500,
                        backgroundColor: previewFilter === btn.id ? '#2563eb' : '#ffffff',
                        color: previewFilter === btn.id ? '#ffffff' : '#475569',
                        border: '1px solid #cbd5e1',
                        borderRadius: 4,
                        cursor: 'pointer',
                      }}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                {previewResult.errorCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleDownloadErrorReport}
                    style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <Download size={13} /> Download Error Report
                  </button>
                )}
              </div>

              {/* Preview Table */}
              <div style={{ maxHeight: '280px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc', position: 'sticky', top: 0, zIndex: 1 }}>
                      <th style={{ padding: '0.55rem 0.75rem', textAlign: 'center', width: 50 }}>#</th>
                      <th style={{ padding: '0.55rem 0.75rem', textAlign: 'left' }}>Ledger Name</th>
                      <th style={{ padding: '0.55rem 0.75rem', textAlign: 'left' }}>Accounting Group</th>
                      <th style={{ padding: '0.55rem 0.75rem', textAlign: 'right' }}>Opening Balance</th>
                      <th style={{ padding: '0.55rem 0.75rem', textAlign: 'center', width: 90 }}>Status</th>
                      <th style={{ padding: '0.55rem 0.75rem', textAlign: 'left' }}>Notes & Validation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPreviewRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b' }}>
                          No rows match the selected filter.
                        </td>
                      </tr>
                    ) : (
                      filteredPreviewRows.map((r) => (
                        <tr key={r.rowIndex} style={{ backgroundColor: r.status === 'ERROR' ? '#fff5f5' : r.status === 'CONFLICT' ? '#fffbeb' : '#ffffff' }}>
                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center', color: '#64748b' }}>{r.rowIndex}</td>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>{r.parsedData?.name || '—'}</td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            {r.parsedData?.groupName || '—'}
                            {r.parsedData?.groupNature && (
                              <span style={{ fontSize: '0.7rem', color: '#64748b', marginLeft: 4 }}>({r.parsedData.groupNature})</span>
                            )}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>
                            ₹{(r.parsedData?.openingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} {r.parsedData?.openingBalanceType}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: 12,
                                backgroundColor: r.status === 'VALID' ? '#ecfdf5' : r.status === 'CONFLICT' ? '#fffbeb' : '#fef2f2',
                                color: r.status === 'VALID' ? '#047857' : r.status === 'CONFLICT' ? '#b45309' : '#b91c1c',
                                border: `1px solid ${r.status === 'VALID' ? '#a7f3d0' : r.status === 'CONFLICT' ? '#fde68a' : '#fecaca'}`,
                              }}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', fontSize: '0.75rem' }}>
                            {r.errors && r.errors.length > 0 && (
                              <div style={{ color: '#dc2626' }}>{r.errors.join('; ')}</div>
                            )}
                            {r.warnings && r.warnings.length > 0 && (
                              <div style={{ color: '#d97706' }}>{r.warnings.join('; ')}</div>
                            )}
                            {r.status === 'VALID' && (
                              <span style={{ color: '#059669' }}>Ready for import</span>
                            )}
                            {r.isConflict && (
                              <span style={{ color: '#d97706' }}>Existing ledger in company</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Import Policy Settings */}
              <div style={{ padding: '1rem', backgroundColor: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a' }}>Import Policy & Rules</div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                  <div>
                    <label style={{ fontSize: '0.775rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                      Existing Ledger Conflicts:
                    </label>
                    <select
                      className="form-select"
                      value={conflictPolicy}
                      onChange={(e) => setConflictPolicy(e.target.value)}
                      style={{ height: '36px', fontSize: '0.8rem' }}
                    >
                      <option value="skip">Skip duplicates (leave existing ledgers intact)</option>
                      <option value="update">Update existing custom ledgers with file data</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.775rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                      File Error Policy:
                    </label>
                    <select
                      className="form-select"
                      value={errorPolicy}
                      onChange={(e) => setErrorPolicy(e.target.value)}
                      style={{ height: '36px', fontSize: '0.8rem' }}
                    >
                      <option value="import_valid">Import valid rows (skip rows with errors)</option>
                      <option value="reject_all">Reject entire import if any row has errors</option>
                    </select>
                  </div>
                </div>

                <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.825rem', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>
                      I verify that the accounts will be imported into the currently selected company.
                    </span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: IMPORT RESULTS */}
          {currentStep === 4 && importResult && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', textAlign: 'center', padding: '1.5rem 0' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 64, height: 64, borderRadius: '50%', backgroundColor: '#ecfdf5', color: '#059669', margin: '0 auto' }}>
                <CheckCircle2 size={36} />
              </div>
              <div>
                <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
                  Accounts Imported Successfully!
                </h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                  The company's Chart of Accounts and General Ledger masters have been updated.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', maxWidth: 640, margin: '0.5rem auto', width: '100%' }}>
                <div style={{ padding: '0.85rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>CREATED</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#059669' }}>{importResult.createdCount || 0}</div>
                </div>
                <div style={{ padding: '0.85rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>UPDATED</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#2563eb' }}>{importResult.updatedCount || 0}</div>
                </div>
                <div style={{ padding: '0.85rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>SKIPPED</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#64748b' }}>{importResult.skippedCount || 0}</div>
                </div>
                <div style={{ padding: '0.85rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>FAILED</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: importResult.failedCount ? '#dc2626' : '#64748b' }}>
                    {importResult.failedCount || 0}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          className="modal-footer"
          style={{
            padding: '0.85rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            flexShrink: 0,
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={importing || loadingPreview}>
            {currentStep === 4 ? 'Close' : 'Cancel'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {currentStep > 1 && currentStep < 4 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCurrentStep((prev) => prev - 1)}
                disabled={importing || loadingPreview}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <ArrowLeft size={15} /> Back
              </button>
            )}

            {currentStep === 2 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleProceedToPreview}
                disabled={loadingPreview}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                {loadingPreview ? 'Validating...' : 'Preview & Validate'} <ArrowRight size={15} />
              </button>
            )}

            {currentStep === 3 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleExecuteImport}
                disabled={!confirmed || importing || (errorPolicy === 'reject_all' && previewResult.errorCount > 0)}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                {importing ? 'Importing Ledgers...' : `Confirm & Import (${previewResult?.validCount || 0} Ledgers)`}
              </button>
            )}

            {currentStep === 4 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onClose}
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
