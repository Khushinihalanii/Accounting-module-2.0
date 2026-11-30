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
        '9822334455',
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

  // Execution Results
  const [executionResult, setExecutionResult] = useState(null);

  useEffect(() => {
    const cid =
      localStorage.getItem('selectedCompanyId') ||
      localStorage.getItem('companyId') ||
      '';
    setCompanyId(cid);
  }, []);

  // Download Sample Template
  const handleDownloadTemplate = (type) => {
    const tmpl = IMPORT_TEMPLATES[type];
    if (!tmpl) return;

    const ws = XLSX.utils.aoa_to_sheet([tmpl.headers, ...tmpl.sampleData]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, `${type}_import_template.xlsx`);
  };

  // Handle File Upload & Parse
  const handleFileUpload = (e) => {
    const uploaded = e.target.files?.[0];
    if (!uploaded) return;

    setFile(uploaded);
    setFileName(uploaded.name);
    setError('');

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsName = wb.SheetNames[0];
        const ws = wb.Sheets[wsName];
        const data = XLSX.utils.sheet_to_json(ws, { defval: '' });

        if (!data || data.length === 0) {
          setError('The uploaded file contains no data rows.');
          return;
        }

        // Generate Preview
        generatePreview(data);
      } catch (err) {
        setError(`Failed to parse file: ${err.message}`);
      }
    };
    reader.readAsBinaryString(uploaded);
  };

  // Handle Pasted CSV Parse
  const handleParsePastedCsv = () => {
    if (!pastedCsv.trim()) {
      setError('Please paste CSV data rows.');
      return;
    }

    try {
      const wb = XLSX.read(pastedCsv, { type: 'string' });
      const wsName = wb.SheetNames[0];
      const ws = wb.Sheets[wsName];
      const data = XLSX.utils.sheet_to_json(ws, { defval: '' });

      if (!data || data.length === 0) {
        setError('Could not parse valid rows from pasted CSV text.');
        return;
      }

      generatePreview(data);
    } catch (err) {
      setError(`Failed to parse CSV text: ${err.message}`);
    }
  };

  // Call Backend Preview Endpoint
  const generatePreview = async (rows) => {
    if (!companyId) {
      setError('Please select an active company first.');
      return;
    }

    try {
      setLoading(true);
      setError('');

      // Normalize keys by matching with template header aliases
      const normalizedRows = rows.map((r) => {
        const norm = {};
        Object.entries(r).forEach(([k, v]) => {
          const cleanKey = k.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
          if (cleanKey.includes('customercode') || cleanKey.includes('vendorcode') || cleanKey === 'code') {
            norm.customerCode = v;
            norm.vendorCode = v;
            norm.code = v;
          } else if (cleanKey.includes('name') || cleanKey.includes('particulars')) {
            norm.name = v;
          } else if (cleanKey.includes('gstin') || cleanKey.includes('taxnumber')) {
            norm.gstin = v;
          } else if (cleanKey.includes('pan')) {
            norm.pan = v;
          } else if (cleanKey.includes('mainbuyer') && !cleanKey.includes('code')) {
            norm.isMainBuyer = v;
          } else if (cleanKey.includes('mainbuyercode') || cleanKey.includes('parent')) {
            norm.mainBuyerCode = v;
          } else if (cleanKey.includes('subbuyertype')) {
            norm.subBuyerType = v;
          } else if (cleanKey.includes('territory') || cleanKey.includes('region')) {
            norm.territory = v;
          } else if (cleanKey.includes('creditlimit')) {
            norm.creditLimit = v;
          } else if (cleanKey.includes('balance') || cleanKey.includes('amount')) {
            norm.openingBalance = v;
          } else if (cleanKey.includes('drcr') || cleanKey.includes('type')) {
            norm.openingBalanceType = v;
          } else if (cleanKey.includes('tdsapp')) {
            norm.tdsApplicable = v;
          } else if (cleanKey.includes('tdssec')) {
            norm.tdsSection = v;
          } else if (cleanKey.includes('tdsrate')) {
            norm.tdsRate = v;
          } else if (cleanKey.includes('mobile') || cleanKey.includes('phone')) {
            norm.mobile = v;
          } else if (cleanKey.includes('email')) {
            norm.email = v;
          } else if (cleanKey.includes('city')) {
            norm.city = v;
          } else if (cleanKey.includes('state')) {
            norm.state = v;
          } else {
            norm[k] = v;
          }
        });
        return norm;
      });

      const res = await clientDataImportsApi.preview(companyId, {
        importType,
        rows: normalizedRows,
        options: { updateExisting },
      });

      setPreviewData(res.data);
      setCurrentStep(3); // Go to Preview Step
    } catch (err) {
      setError(err.message || 'Validation error during preview');
    } finally {
      setLoading(false);
    }
  };

  // Execute Batch Import
  const handleExecuteImport = async () => {
    if (!previewData || !previewData.previewRows) return;

    try {
      setLoading(true);
      setError('');

      const res = await clientDataImportsApi.execute(companyId, {
        importType,
        validatedRows: previewData.previewRows,
        options: { updateExisting },
      });

      setExecutionResult(res.data);
      setCurrentStep(4); // Go to Results Step
    } catch (err) {
      setError(err.message || 'Failed to execute batch import');
    } finally {
      setLoading(false);
    }
  };

  // Filtered preview rows
  const displayedRows =
    previewData?.previewRows?.filter((r) => {
      if (previewFilter === 'all') return true;
      return r.status === previewFilter;
    }) || [];

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-xl">
            <Upload className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Client Data Migration & Master Import
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Bulk import legacy data: Customers with Buyer Hierarchy, Vendors with TDS, and Opening Balances
            </p>
          </div>
        </div>

        {/* Stepper Progress */}
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span
            className={`px-3 py-1.5 rounded-lg ${
              currentStep === 1
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            1. Master Type
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          <span
            className={`px-3 py-1.5 rounded-lg ${
              currentStep === 2
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            2. Upload & Parse
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          <span
            className={`px-3 py-1.5 rounded-lg ${
              currentStep === 3
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            3. Validation Preview
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          <span
            className={`px-3 py-1.5 rounded-lg ${
              currentStep === 4
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            4. Execution Summary
          </span>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl flex items-center gap-3 text-rose-700 dark:text-rose-300 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: Select Master Type */}
      {currentStep === 1 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {Object.entries(IMPORT_TEMPLATES).map(([key, item]) => {
              const isSelected = importType === key;
              return (
                <div
                  key={key}
                  onClick={() => setImportType(key)}
                  className={`p-6 rounded-2xl border-2 cursor-pointer transition-all ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/30 ring-2 ring-indigo-500/20 shadow-md'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-4">
                    <div
                      className={`p-3 rounded-xl ${
                        key === 'customers'
                          ? 'bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-400'
                          : key === 'vendors'
                          ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-400'
                          : 'bg-purple-100 text-purple-600 dark:bg-purple-900/50 dark:text-purple-400'
                      }`}
                    >
                      {key === 'customers' ? (
                        <Users className="w-6 h-6" />
                      ) : key === 'vendors' ? (
                        <Truck className="w-6 h-6" />
                      ) : (
                        <Database className="w-6 h-6" />
                      )}
                    </div>
                    {isSelected && (
                      <span className="p-1 rounded-full bg-indigo-600 text-white">
                        <Check className="w-4 h-4" />
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-white mb-2">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 leading-relaxed">
                    {item.description}
                  </p>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadTemplate(key);
                    }}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Sample Excel
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end pt-4">
            <button
              onClick={() => setCurrentStep(2)}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm shadow-sm flex items-center gap-2 transition-colors"
            >
              Next: Upload File <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Upload File / Paste Data */}
      {currentStep === 2 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Upload {IMPORT_TEMPLATES[importType]?.title}
              </h2>
              <p className="text-xs text-slate-500">
                Select an Excel (.xlsx, .xls) or CSV file, or paste raw tabular text
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleDownloadTemplate(importType)}
              className="px-3.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Sample Template
            </button>
          </div>

          {/* Mode Switcher */}
          <div className="flex gap-4 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setInputMode('file')}
              className={`px-4 py-2 rounded-lg border transition-colors ${
                inputMode === 'file'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                  : 'border-slate-200 text-slate-600 dark:border-slate-700'
              }`}
            >
              Upload Excel / CSV File
            </button>
            <button
              type="button"
              onClick={() => setInputMode('paste')}
              className={`px-4 py-2 rounded-lg border transition-colors ${
                inputMode === 'paste'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                  : 'border-slate-200 text-slate-600 dark:border-slate-700'
              }`}
            >
              Direct CSV Text Paste
            </button>
          </div>

          {inputMode === 'file' ? (
            <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center hover:border-indigo-500 transition-colors bg-slate-50/50 dark:bg-slate-800/30">
              <Upload className="w-12 h-12 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Drag and drop your spreadsheet here, or browse
              </p>
              <p className="text-xs text-slate-400 mt-1 mb-4">
                Supports .xlsx, .xls, and .csv files up to 10 MB
              </p>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileUpload}
                className="hidden"
                id="file-upload-input"
              />
              <label
                htmlFor="file-upload-input"
                className="inline-block px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg text-xs cursor-pointer shadow-sm transition-colors"
              >
                Choose File
              </label>
              {fileName && (
                <p className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-3">
                  Selected: {fileName}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={10}
                value={pastedCsv}
                onChange={(e) => setPastedCsv(e.target.value)}
                placeholder="Paste CSV rows with headers e.g.&#10;Customer Code,Customer Name,GSTIN,Is Main Buyer&#10;CUST-001,Apex Poultry,27AAACA1234A1Z5,Yes"
                className="w-full text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-xl p-3 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleParsePastedCsv}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg text-xs"
              >
                Parse & Validate Data
              </button>
            </div>
          )}

          {/* Options */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={updateExisting}
                onChange={(e) => setUpdateExisting(e.target.checked)}
                className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
              />
              <span>Update existing records if matching code is found in database</span>
            </label>
            <span className="text-slate-400 text-[11px]">
              If unchecked, existing duplicate codes will trigger validation errors.
            </span>
          </div>

          <div className="flex justify-between pt-2">
            <button
              onClick={() => setCurrentStep(1)}
              className="px-5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Validation Preview Table */}
      {currentStep === 3 && previewData && (
        <div className="space-y-6">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs text-slate-500 font-semibold">TOTAL ROWS</span>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {previewData.totalRows}
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs text-emerald-600 font-semibold">VALID ROWS</span>
              <p className="text-2xl font-bold text-emerald-600 mt-1">
                {previewData.validCount}
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs text-amber-600 font-semibold">WARNINGS</span>
              <p className="text-2xl font-bold text-amber-600 mt-1">
                {previewData.warningCount}
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs text-rose-600 font-semibold">ERRORS</span>
              <p className="text-2xl font-bold text-rose-600 mt-1">
                {previewData.errorCount}
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex items-center justify-between bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex gap-2">
              <button
                onClick={() => setPreviewFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  previewFilter === 'all'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800'
                }`}
              >
                All ({previewData.previewRows.length})
              </button>
              <button
                onClick={() => setPreviewFilter('valid')}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  previewFilter === 'valid'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                }`}
              >
                Valid ({previewData.validCount})
              </button>
              <button
                onClick={() => setPreviewFilter('warning')}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  previewFilter === 'warning'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                }`}
              >
                Warnings ({previewData.warningCount})
              </button>
              <button
                onClick={() => setPreviewFilter('error')}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  previewFilter === 'error'
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                }`}
              >
                Errors ({previewData.errorCount})
              </button>
            </div>

            <div className="text-xs text-slate-500">
              Only valid and warning rows will be imported. Error rows will be skipped.
            </div>
          </div>

          {/* Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <th className="p-3 w-12 text-center">#</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Code & Name</th>
                    {importType === 'customers' && <th className="p-3">Buyer Hierarchy</th>}
                    {importType === 'vendors' && <th className="p-3">TDS Rule</th>}
                    <th className="p-3">GSTIN / PAN</th>
                    <th className="p-3 text-right">Opening Balance</th>
                    <th className="p-3">Validation Findings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono">
                  {displayedRows.map((r) => {
                    const statusBadge = {
                      valid: 'bg-emerald-100 text-emerald-800 border-emerald-300',
                      warning: 'bg-amber-100 text-amber-800 border-amber-300',
                      error: 'bg-rose-100 text-rose-800 border-rose-300',
                    }[r.status];

                    return (
                      <tr
                        key={r.rowNumber}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                          r.status === 'error' ? 'bg-rose-50/30' : ''
                        }`}
                      >
                        <td className="p-3 text-center text-slate-400 font-sans">{r.rowNumber}</td>
                        <td className="p-3 font-sans">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${statusBadge}`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {r.data.customerCode || r.data.vendorCode || r.data.ledgerCode || '—'}
                          </div>
                          <div className="text-slate-600 dark:text-slate-300 font-sans font-medium">
                            {r.data.name || r.data.ledgerName}
                          </div>
                        </td>

                        {importType === 'customers' && (
                          <td className="p-3 font-sans">
                            {r.data.isMainBuyer ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-300">
                                MAIN BUYER
                              </span>
                            ) : r.data.mainBuyerCode ? (
                              <div>
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                                  Sub-Buyer
                                </span>
                                <span className="text-[10px] text-slate-400 block font-mono">
                                  Parent: {r.data.mainBuyerCode}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[11px]">Direct</span>
                            )}
                          </td>
                        )}

                        {importType === 'vendors' && (
                          <td className="p-3 font-sans">
                            {r.data.tdsApplicable ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                                {r.data.tdsSection} @ {r.data.tdsRate}%
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[11px]">No TDS</span>
                            )}
                          </td>
                        )}

                        <td className="p-3 text-slate-600 dark:text-slate-300 text-[11px]">
                          <div>{r.data.gstin || 'No GSTIN'}</div>
                          {r.data.pan && <div className="text-slate-400">PAN: {r.data.pan}</div>}
                        </td>

                        <td className="p-3 text-right">
                          <span className="font-bold text-slate-900 dark:text-white">
                            ₹{(r.data.openingBalance || 0).toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                            })}
                          </span>
                          <span className="text-slate-400 text-[10px] ml-1 font-sans">
                            {r.data.openingBalanceType || 'Dr'}
                          </span>
                        </td>

                        <td className="p-3 font-sans">
                          {r.issues?.length > 0 ? (
                            <div className="space-y-1">
                              {r.issues.map((iss, idx) => (
                                <div
                                  key={idx}
                                  className={`text-[11px] flex items-center gap-1 ${
                                    iss.severity === 'error' ? 'text-rose-600 font-semibold' : 'text-amber-600'
                                  }`}
                                >
                                  <span>•</span>
                                  <span>{iss.message}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-emerald-600 text-xs flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Ready for import
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex items-center justify-between bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <button
              onClick={() => setCurrentStep(2)}
              className="px-5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Upload
            </button>

            <button
              onClick={handleExecuteImport}
              disabled={loading || previewData.validCount + previewData.warningCount === 0}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow-md flex items-center gap-2 transition-colors"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Importing into Database...
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" /> Execute Import (
                  {previewData.validCount + previewData.warningCount} Records)
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Execution Results Summary */}
      {currentStep === 4 && executionResult && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 space-y-6 animate-in zoom-in-95 duration-200">
          <div className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="p-3 bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-400 rounded-xl">
              <CheckCircle className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Batch Import Completed Successfully
              </h2>
              <p className="text-xs text-slate-500">
                All valid records have been committed to the live MongoDB database
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 font-semibold">TOTAL PROCESSED</span>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {executionResult.totalEligible}
              </p>
            </div>

            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800/60">
              <span className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                NEW INSERTIONS
              </span>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {executionResult.insertedCount}
              </p>
            </div>

            <div className="p-4 bg-blue-50 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-800/60">
              <span className="text-xs text-blue-700 dark:text-blue-300 font-semibold">
                UPDATED RECORDS
              </span>
              <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                {executionResult.updatedCount}
              </p>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 font-semibold">SKIPPED</span>
              <p className="text-2xl font-bold text-slate-600 dark:text-slate-400 mt-1">
                {executionResult.skippedCount}
              </p>
            </div>
          </div>

          {executionResult.errors?.length > 0 && (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl space-y-2">
              <span className="text-xs font-bold text-rose-700 dark:text-rose-300 block">
                Exceptions encountered during batch save:
              </span>
              <div className="max-h-40 overflow-y-auto space-y-1 text-xs text-rose-600 font-mono">
                {executionResult.errors.map((e, i) => (
                  <div key={i}>
                    Row #{e.rowNumber}: {e.error}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              onClick={() => {
                setCurrentStep(1);
                setPreviewData(null);
                setExecutionResult(null);
                setFile(null);
                setFileName('');
              }}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-xs shadow-sm"
            >
              Start Another Import
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
