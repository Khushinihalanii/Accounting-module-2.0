import React, { useState, useEffect } from 'react';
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
  Check,
  Building2,
  Users,
  Truck,
  Database,
  CheckCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { clientDataImportsApi } from '../../api/clientDataImports.js';

export const IMPORT_TEMPLATES = {
  customers: {
    title: 'Customers with Buyer Hierarchy',
    description: 'Bulk import Main Buyers and Sub-Buyers with territory, credit limit, and opening balances.',
    headers: [
      'Customer Code',
      'Customer Name',
      'GSTIN',
      'PAN',
      'Is Main Buyer (Yes/No)',
      'Main Buyer Code (If Sub-Buyer)',
      'Sub-Buyer Type',
      'Territory',
      'Credit Limit',
      'Opening Balance',
      'Dr / Cr',
      'Mobile',
      'Email',
      'City',
      'State',
    ],
    sampleData: [
      [
        'CUST-MAIN-001',
        'Apex Poultry Distributors Central',
        '27AAACA1234A1Z5',
        'AAACA1234A',
        'Yes',
        '',
        'Direct',
        'Western Maharashtra',
        '500000',
        '75000',
        'Dr',
        '9876543210',
        'central@apex.com',
        'Pune',
        'Maharashtra',
      ],
      [
        'CUST-SUB-002',
        'Apex Poultry Nashik Branch',
        '27AAACA1234A1Z5',
        'AAACA1234A',
        'No',
        'CUST-MAIN-001',
        'Branch',
        'Nashik District',
        '200000',
        '25000',
        'Dr',
        '9876543211',
        'nashik@apex.com',
        'Nashik',
        'Maharashtra',
      ],
      [
        'CUST-DIR-003',
        'Kisan Agro Stores',
        '27BBBCB5678B1Z2',
        'BBBCB5678B',
        'No',
        '',
        'Direct',
        'Solapur',
        '100000',
        '12000',
        'Dr',
        '9876543212',
        'kisan@agro.com',
        'Solapur',
        'Maharashtra',
      ],
    ],
  },
  vendors: {
    title: 'Vendors / Suppliers with TDS',
    description: 'Bulk import suppliers, logistics vendors and contractors with GSTIN and TDS configuration.',
    headers: [
      'Vendor Code',
      'Vendor Name',
      'GSTIN',
      'PAN',
      'TDS Applicable (Yes/No)',
      'TDS Section',
      'TDS Rate (%)',
      'Opening Balance',
      'Dr / Cr',
      'Mobile',
      'Email',
      'City',
      'State',
    ],
    sampleData: [
      [
        'VEND-001',
        'Shree Ganesh Feed & Nutrition Pvt Ltd',
        '27CCCDC9012C1Z8',
        'CCCDC9012C',
        'Yes',
        '194Q',
        '0.1',
        '150000',
        'Cr',
        '9890123456',
        'accounts@shreeganesh.com',
        'Pune',
        'Maharashtra',
      ],
      [
        'CONT-002',
        'Patil Transport & Logistics',
        '27DDDDD3456D1Z1',
        'DDDDD3456D',
        'Yes',
        '194C',
        '2',
        '45000',
        'Cr',
        '9823456789',
        'patil@logistics.com',
        'Kolhapur',
        'Maharashtra',
      ],
    ],
  },
  opening_balances: {
    title: 'Opening Balances / Chart of Accounts',
    description: 'Bulk update debit/credit opening balances for all ledger accounts.',
    headers: ['Ledger Code', 'Ledger Name', 'Opening Balance (₹)', 'Dr / Cr'],
    sampleData: [
      ['BANK-SBI-01', 'State Bank of India - CA 123456', '540000', 'Dr'],
      ['CASH-MAIN-01', 'Main Cash Account', '35000', 'Dr'],
      ['EQUIP-001', 'Poultry Equipment & Machinery', '1250000', 'Dr'],
      ['CAP-PARTNER-01', 'Partner Capital Account', '1825000', 'Cr'],
    ],
  },
};

export default function ClientDataImportPage() {
  const [companyId, setCompanyId] = useState('');
  const [currentStep, setCurrentStep] = useState(1); // 1: Select Type, 2: Upload, 3: Preview, 4: Results
  const [importType, setImportType] = useState('customers');
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [pastedCsv, setPastedCsv] = useState('');
  const [inputMode, setInputMode] = useState('file'); // 'file' | 'paste'

  // Options
  const [updateExisting, setUpdateExisting] = useState(true);

  // Preview data
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previewData, setPreviewData] = useState(null);
  const [previewFilter, setPreviewFilter] = useState('all'); // 'all' | 'valid' | 'warning' | 'error'

  // Execution result
  const [executionResult, setExecutionResult] = useState(null);

  // Sync active company
  useEffect(() => {
    const raw = localStorage.getItem('currentCompany');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        setCompanyId(parsed._id || parsed.id || '');
      } catch {
        setCompanyId(raw);
      }
    }
  }, []);

  // Download template as Excel
  const handleDownloadTemplate = (type) => {
    const tmpl = IMPORT_TEMPLATES[type];
    if (!tmpl) return;

    const wsData = [tmpl.headers, ...tmpl.sampleData];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, `${type}_import_template.xlsx`);
  };

  // Handle file select
  const handleFileUpload = (e) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    setFileName(uploadedFile.name);
    parseUploadedFile(uploadedFile);
  };

  // Parse Excel or CSV
  const parseUploadedFile = (uploadedFile) => {
    setError('');
    setLoading(true);

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

        if (rows.length < 2) {
          setError('The uploaded file does not contain any data rows.');
          setLoading(false);
          return;
        }

        const headers = rows[0].map((h) => String(h || '').trim());
        const dataRows = rows.slice(1).filter((r) => r.some((c) => c !== undefined && c !== ''));

        // Validate via backend
        await runBackendValidation(headers, dataRows);
      } catch (err) {
        setError(`Failed to read spreadsheet: ${err.message}`);
        setLoading(false);
      }
    };
    reader.readAsBinaryString(uploadedFile);
  };

  // Parse pasted CSV
  const handleParsePastedCsv = async () => {
    setError('');
    if (!pastedCsv.trim()) {
      setError('Please paste CSV text before proceeding.');
      return;
    }

    setLoading(true);
    try {
      const lines = pastedCsv
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        setError('At least one header row and one data row are required.');
        setLoading(false);
        return;
      }

      const headers = lines[0].split(',').map((h) => h.trim().replace(/^["']|["']$/g, ''));
      const dataRows = lines.slice(1).map((line) => {
        return line.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
      });

      await runBackendValidation(headers, dataRows);
    } catch (err) {
      setError(`Parsing error: ${err.message}`);
      setLoading(false);
    }
  };

  // Send raw tabular data to backend validator
  const runBackendValidation = async (headers, rows) => {
    try {
      const res = await clientDataImportsApi.validatePreview(companyId, {
        importType,
        headers,
        rows,
        updateExisting,
      });

      setPreviewData(res.data);
      setCurrentStep(3); // Go to Preview Step
    } catch (err) {
      setError(err.message || 'Validation request failed');
    } finally {
      setLoading(false);
    }
  };

  // Execute Import
  const handleExecuteImport = async () => {
    if (!previewData?.validCount && !previewData?.warningCount) {
      setError('No valid rows found to import.');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const res = await clientDataImportsApi.executeImport(companyId, {
        importType,
        updateExisting,
        previewRows: previewData.previewRows,
      });

      setExecutionResult(res.data);
      setCurrentStep(4); // Go to Results Step
    } catch (err) {
      setError(err.message || 'Failed to execute batch import');
    } finally {
      setLoading(false);
    }
  };

  const displayedRows =
    previewData?.previewRows?.filter((r) => {
      if (previewFilter === 'all') return true;
      return r.status === previewFilter;
    }) || [];

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          padding: '1.25rem 1.5rem',
          border: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div
            style={{
              padding: '0.75rem',
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Upload size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#1e293b', margin: 0 }}>
              Client Data Migration & Master Import
            </h1>
            <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '0.2rem 0 0 0' }}>
              Bulk import legacy data: Customers with Buyer Hierarchy, Vendors with TDS, and Opening Balances
            </p>
          </div>
        </div>

        {/* Stepper Progress */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem', fontWeight: 600 }}>
          <span
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '6px',
              backgroundColor: currentStep === 1 ? '#2563eb' : '#f1f5f9',
              color: currentStep === 1 ? '#ffffff' : '#64748b',
            }}
          >
            1. Master Type
          </span>
          <ArrowRight size={14} color="#94a3b8" />
          <span
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '6px',
              backgroundColor: currentStep === 2 ? '#2563eb' : '#f1f5f9',
              color: currentStep === 2 ? '#ffffff' : '#64748b',
            }}
          >
            2. Upload & Parse
          </span>
          <ArrowRight size={14} color="#94a3b8" />
          <span
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '6px',
              backgroundColor: currentStep === 3 ? '#2563eb' : '#f1f5f9',
              color: currentStep === 3 ? '#ffffff' : '#64748b',
            }}
          >
            3. Validation Preview
          </span>
          <ArrowRight size={14} color="#94a3b8" />
          <span
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '6px',
              backgroundColor: currentStep === 4 ? '#16a34a' : '#f1f5f9',
              color: currentStep === 4 ? '#ffffff' : '#64748b',
            }}
          >
            4. Execution Summary
          </span>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '8px',
            color: '#991b1b',
            fontSize: '0.875rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: Select Master Type */}
      {currentStep === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.25rem' }}>
            {Object.entries(IMPORT_TEMPLATES).map(([key, item]) => {
              const isSelected = importType === key;
              return (
                <div
                  key={key}
                  onClick={() => setImportType(key)}
                  style={{
                    padding: '1.5rem',
                    borderRadius: '10px',
                    border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                    backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: isSelected ? '0 4px 6px -1px rgba(37, 99, 235, 0.1)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                      <div
                        style={{
                          padding: '0.6rem',
                          borderRadius: '8px',
                          backgroundColor:
                            key === 'customers' ? '#dbeafe' : key === 'vendors' ? '#dcfce7' : '#f3e8ff',
                          color:
                            key === 'customers' ? '#2563eb' : key === 'vendors' ? '#16a34a' : '#9333ea',
                        }}
                      >
                        {key === 'customers' ? (
                          <Users size={22} />
                        ) : key === 'vendors' ? (
                          <Truck size={22} />
                        ) : (
                          <Database size={22} />
                        )}
                      </div>
                      {isSelected && (
                        <div
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            backgroundColor: '#2563eb',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Check size={14} />
                        </div>
                      )}
                    </div>

                    <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.5rem' }}>
                      {item.title}
                    </h3>
                    <p style={{ fontSize: '0.8125rem', color: '#64748b', lineHeight: 1.5, marginBottom: '1rem' }}>
                      {item.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadTemplate(key);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#2563eb',
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: 0,
                    }}
                  >
                    <Download size={14} />
                    Download Sample Excel
                  </button>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem' }}>
            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              Next: Upload File <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Upload File / Paste Data */}
      {currentStep === 2 && (
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#1e293b', margin: 0 }}>
                Upload {IMPORT_TEMPLATES[importType]?.title}
              </h2>
              <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '0.25rem 0 0 0' }}>
                Select an Excel (.xlsx, .xls) or CSV file, or paste raw tabular text
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleDownloadTemplate(importType)}
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8125rem' }}
            >
              <Download size={14} /> Sample Template
            </button>
          </div>

          {/* Mode Switcher */}
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={() => setInputMode('file')}
              style={{
                padding: '0.5rem 1rem',
                borderRadius: '6px',
                border: inputMode === 'file' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                backgroundColor: inputMode === 'file' ? '#eff6ff' : '#ffffff',
                color: inputMode === 'file' ? '#2563eb' : '#475569',
                fontWeight: 600,
                fontSize: '0.8125rem',
                cursor: 'pointer',
              }}
            >
              Upload Excel / CSV File
            </button>
            <button
              type="button"
              onClick={() => setInputMode('paste')}
              style={{
                padding: '0.5rem 1rem',
                borderRadius: '6px',
                border: inputMode === 'paste' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                backgroundColor: inputMode === 'paste' ? '#eff6ff' : '#ffffff',
                color: inputMode === 'paste' ? '#2563eb' : '#475569',
                fontWeight: 600,
                fontSize: '0.8125rem',
                cursor: 'pointer',
              }}
            >
              Direct CSV Text Paste
            </button>
          </div>

          {inputMode === 'file' ? (
            <div
              style={{
                border: '2px dashed #cbd5e1',
                borderRadius: '10px',
                padding: '2.5rem',
                textAlign: 'center',
                backgroundColor: '#f8fafc',
              }}
            >
              <Upload size={40} color="#94a3b8" style={{ margin: '0 auto 0.75rem auto' }} />
              <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: '#1e293b' }}>
                Drag and drop your spreadsheet here, or browse
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem', marginBottom: '1rem' }}>
                Supports .xlsx, .xls, and .csv files up to 10 MB
              </div>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileUpload}
                style={{ display: 'none' }}
                id="file-upload-input"
              />
              <label
                htmlFor="file-upload-input"
                className="btn btn-primary"
                style={{ display: 'inline-block', cursor: 'pointer', fontSize: '0.8125rem' }}
              >
                Choose File
              </label>
              {fileName && (
                <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#16a34a', marginTop: '0.75rem', fontFamily: 'monospace' }}>
                  Selected: {fileName}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <textarea
                rows={10}
                value={pastedCsv}
                onChange={(e) => setPastedCsv(e.target.value)}
                placeholder="Paste CSV rows with headers e.g.&#10;Customer Code,Customer Name,GSTIN,Is Main Buyer&#10;CUST-001,Apex Poultry,27AAACA1234A1Z5,Yes"
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontFamily: 'monospace',
                  fontSize: '0.8125rem',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="button"
                onClick={handleParsePastedCsv}
                className="btn btn-primary"
                style={{ alignSelf: 'flex-start', fontSize: '0.8125rem' }}
              >
                Parse & Validate Data
              </button>
            </div>
          )}

          {/* Options */}
          <div
            style={{
              padding: '0.875rem 1rem',
              backgroundColor: '#f8fafc',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.8125rem',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={updateExisting}
                onChange={(e) => setUpdateExisting(e.target.checked)}
              />
              <span>Update existing records if matching code is found in database</span>
            </label>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
              If unchecked, existing duplicate codes will trigger validation errors.
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.5rem' }}>
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <ArrowLeft size={16} /> Back
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Validation Preview Table */}
      {currentStep === 3 && previewData && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* KPI Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem' }}>
            <div style={{ backgroundColor: '#ffffff', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>TOTAL ROWS</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#1e293b', marginTop: '0.25rem' }}>
                {previewData.totalRows}
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#16a34a' }}>VALID ROWS</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#16a34a', marginTop: '0.25rem' }}>
                {previewData.validCount}
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#d97706' }}>WARNINGS</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#d97706', marginTop: '0.25rem' }}>
                {previewData.warningCount}
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#dc2626' }}>ERRORS</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#dc2626', marginTop: '0.25rem' }}>
                {previewData.errorCount}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div
            style={{
              backgroundColor: '#ffffff',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setPreviewFilter('all')}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: previewFilter === 'all' ? '#1e293b' : '#f1f5f9',
                  color: previewFilter === 'all' ? '#ffffff' : '#475569',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                All ({previewData.previewRows.length})
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('valid')}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: previewFilter === 'valid' ? '#16a34a' : '#dcfce7',
                  color: previewFilter === 'valid' ? '#ffffff' : '#15803d',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                Valid ({previewData.validCount})
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('warning')}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: previewFilter === 'warning' ? '#d97706' : '#fef3c7',
                  color: previewFilter === 'warning' ? '#ffffff' : '#b45309',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                Warnings ({previewData.warningCount})
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('error')}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: previewFilter === 'error' ? '#dc2626' : '#fee2e2',
                  color: previewFilter === 'error' ? '#ffffff' : '#b91c1c',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                Errors ({previewData.errorCount})
              </button>
            </div>

            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              Only valid and warning rows will be imported. Error rows will be skipped.
            </div>
          </div>

          {/* Table */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
            <table className="erp-table">
              <thead>
                <tr>
                  <th style={{ width: '40px', textAlign: 'center' }}>#</th>
                  <th>Status</th>
                  <th>Code & Name</th>
                  {importType === 'customers' && <th>Buyer Hierarchy</th>}
                  {importType === 'vendors' && <th>TDS Rule</th>}
                  <th>GSTIN / PAN</th>
                  <th style={{ textAlign: 'right' }}>Opening Balance</th>
                  <th>Validation Findings</th>
                </tr>
              </thead>
              <tbody>
                {displayedRows.map((r) => {
                  const statusColor =
                    r.status === 'valid' ? '#16a34a' : r.status === 'warning' ? '#d97706' : '#dc2626';
                  const statusBg =
                    r.status === 'valid' ? '#dcfce7' : r.status === 'warning' ? '#fef3c7' : '#fee2e2';

                  return (
                    <tr key={r.rowNumber}>
                      <td style={{ textAlign: 'center', color: '#94a3b8' }}>{r.rowNumber}</td>
                      <td>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            fontSize: '0.6875rem',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            backgroundColor: statusBg,
                            color: statusColor,
                          }}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, color: '#1e293b', fontFamily: 'monospace' }}>
                          {r.data.customerCode || r.data.vendorCode || r.data.ledgerCode || '—'}
                        </div>
                        <div style={{ color: '#475569', fontSize: '0.8125rem' }}>
                          {r.data.name || r.data.ledgerName}
                        </div>
                      </td>

                      {importType === 'customers' && (
                        <td>
                          {r.data.isMainBuyer ? (
                            <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', backgroundColor: '#e0e7ff', color: '#4338ca', fontSize: '0.6875rem', fontWeight: 700 }}>
                              MAIN BUYER
                            </span>
                          ) : r.data.mainBuyerCode ? (
                            <div>
                              <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', backgroundColor: '#eff6ff', color: '#1e40af', fontSize: '0.6875rem', fontWeight: 600 }}>
                                Sub-Buyer
                              </span>
                              <div style={{ fontSize: '0.6875rem', color: '#94a3b8', fontFamily: 'monospace', marginTop: '0.15rem' }}>
                                Parent: {r.data.mainBuyerCode}
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Direct</span>
                          )}
                        </td>
                      )}

                      {importType === 'vendors' && (
                        <td>
                          {r.data.tdsApplicable ? (
                            <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', backgroundColor: '#f3e8ff', color: '#7e22ce', fontSize: '0.6875rem', fontWeight: 700 }}>
                              {r.data.tdsSection} @ {r.data.tdsRate}%
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>No TDS</span>
                          )}
                        </td>
                      )}

                      <td style={{ fontSize: '0.75rem', fontFamily: 'monospace' }}>
                        <div>{r.data.gstin || 'No GSTIN'}</div>
                        {r.data.pan && <div style={{ color: '#94a3b8' }}>PAN: {r.data.pan}</div>}
                      </td>

                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                        <strong>
                          ₹{(r.data.openingBalance || 0).toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                          })}
                        </strong>
                        <span style={{ color: '#94a3b8', fontSize: '0.6875rem', marginLeft: '0.25rem' }}>
                          {r.data.openingBalanceType || 'Dr'}
                        </span>
                      </td>

                      <td>
                        {r.issues?.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                            {r.issues.map((iss, idx) => (
                              <div
                                key={idx}
                                style={{
                                  fontSize: '0.75rem',
                                  color: iss.severity === 'error' ? '#dc2626' : '#d97706',
                                  fontWeight: iss.severity === 'error' ? 600 : 400,
                                }}
                              >
                                • {iss.message}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: '#16a34a', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <CheckCircle2 size={14} /> Ready for import
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Action Bar */}
          <div
            style={{
              backgroundColor: '#ffffff',
              padding: '1rem',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <ArrowLeft size={16} /> Back to Upload
            </button>

            <button
              type="button"
              onClick={handleExecuteImport}
              disabled={loading || previewData.validCount + previewData.warningCount === 0}
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', backgroundColor: '#16a34a', borderColor: '#16a34a' }}
            >
              {loading ? (
                <>
                  <RefreshCw size={16} className="animate-spin" /> Importing into Database...
                </>
              ) : (
                <>
                  <CheckCircle size={16} /> Execute Import (
                  {previewData.validCount + previewData.warningCount} Records)
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Execution Results Summary */}
      {currentStep === 4 && executionResult && (
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '1rem' }}>
            <div
              style={{
                padding: '0.75rem',
                backgroundColor: '#dcfce7',
                color: '#16a34a',
                borderRadius: '10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CheckCircle size={32} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#1e293b', margin: 0 }}>
                Batch Import Completed Successfully
              </h2>
              <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '0.25rem 0 0 0' }}>
                All valid records have been committed to the live MongoDB database
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem' }}>
            <div style={{ backgroundColor: '#f8fafc', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>TOTAL PROCESSED</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#1e293b', marginTop: '0.25rem' }}>
                {executionResult.totalEligible}
              </div>
            </div>

            <div style={{ backgroundColor: '#f0fdf4', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#16a34a' }}>NEW INSERTIONS</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#16a34a', marginTop: '0.25rem' }}>
                {executionResult.insertedCount}
              </div>
            </div>

            <div style={{ backgroundColor: '#eff6ff', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid #bfdbfe' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2563eb' }}>UPDATED RECORDS</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#2563eb', marginTop: '0.25rem' }}>
                {executionResult.updatedCount}
              </div>
            </div>

            <div style={{ backgroundColor: '#f8fafc', padding: '1rem 1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>SKIPPED</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#64748b', marginTop: '0.25rem' }}>
                {executionResult.skippedCount}
              </div>
            </div>
          </div>

          {executionResult.errors?.length > 0 && (
            <div
              style={{
                padding: '1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#991b1b' }}>
                Exceptions encountered during batch save:
              </div>
              <div style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem', fontFamily: 'monospace', fontSize: '0.75rem', color: '#b91c1c' }}>
                {executionResult.errors.map((e, i) => (
                  <div key={i}>
                    Row #{e.rowNumber}: {e.error}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '1rem', borderTop: '1px solid #e2e8f0' }}>
            <button
              type="button"
              onClick={() => {
                setCurrentStep(1);
                setPreviewData(null);
                setExecutionResult(null);
                setFile(null);
                setFileName('');
              }}
              className="btn btn-primary"
            >
              Start Another Import
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
