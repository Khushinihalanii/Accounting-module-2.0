import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  Calculator,
  AlertCircle,
  CheckCircle,
  BadgePercent,
  Layers,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import tdsConfigurationsApi from '../../api/tdsConfigurations.js';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { listLedgers } from '../../api/ledgers.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { todayInput } from '../../utils/localDate.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const TDS_STEPS = [
  { id: 'general', title: 'General', subtitle: 'Rule and account' },
  { id: 'threshold', title: 'Threshold', subtitle: 'Limits and basis' },
  { id: 'gst', title: 'GST', subtitle: 'Treatment' },
  { id: 'rules', title: 'Deduction', subtitle: 'When to deduct' },
  { id: 'mapping', title: 'Ledgers', subtitle: 'Posting accounts' },
  { id: 'grid', title: 'Tax Details', subtitle: 'Sub-rates' },
  { id: 'review', title: 'Review', subtitle: 'Check and save' },
];

export const TDS_NATURE_OPTIONS = [
  // Income-tax Act, 2025 (Effective 01-Apr-2026)
  { value: '393(1) Table Sl. No. 6(i)', label: 'Sec 393(1) Sl. 6(i) - Contractor Payments (IT Act 2025)', defaultRate: 2.0, defaultSingleThreshold: 30000, defaultThreshold: 100000, type: 'Contract', actFramework: 'IT_ACT_2025' },
  { value: '393(1) Table Sl. No. 6(iii)', label: 'Sec 393(1) Sl. 6(iii) - Professional / Technical Services (IT Act 2025)', defaultRate: 10.0, defaultSingleThreshold: 0, defaultThreshold: 50000, type: 'Professional Fees', actFramework: 'IT_ACT_2025' },
  { value: '393(1) Table Sl. No. 1(ii)', label: 'Sec 393(1) Sl. 1(ii) - Commission or Brokerage (IT Act 2025)', defaultRate: 2.0, defaultSingleThreshold: 0, defaultThreshold: 20000, type: 'Commission', actFramework: 'IT_ACT_2025' },
  { value: '393(1) Table Sl. No. 2', label: 'Sec 393(1) Sl. 2 - Rent (IT Act 2025)', defaultRate: 10.0, defaultSingleThreshold: 50000, defaultThreshold: 240000, type: 'Rent', actFramework: 'IT_ACT_2025' },
  { value: '393(1) Table Sl. No. 8(ii)', label: 'Sec 393(1) Sl. 8(ii) - Purchase of Goods (IT Act 2025)', defaultRate: 0.1, defaultSingleThreshold: 0, defaultThreshold: 5000000, type: 'Purchase', actFramework: 'IT_ACT_2025' },
  { value: '393(1) Table Sl. No. 5', label: 'Sec 393(1) Sl. 5 - Interest other than Securities (IT Act 2025)', defaultRate: 10.0, defaultSingleThreshold: 0, defaultThreshold: 40000, type: 'Interest', actFramework: 'IT_ACT_2025' },
  // Income-tax Act, 1961 (Pre-01-Apr-2026)
  { value: '194Q', label: '194Q - Purchase of Goods exceeding ₹50 Lakhs (IT Act 1961)', defaultRate: 0.1, defaultSingleThreshold: 0, defaultThreshold: 5000000, type: 'Purchase', actFramework: 'IT_ACT_1961' },
  { value: '194C', label: '194C - Contractor Payments (IT Act 1961)', defaultRate: 1.0, defaultSingleThreshold: 30000, defaultThreshold: 100000, type: 'Contract', actFramework: 'IT_ACT_1961' },
  { value: '194J', label: '194J - Professional & Technical Services (IT Act 1961)', defaultRate: 10.0, defaultSingleThreshold: 0, defaultThreshold: 30000, type: 'Professional Fees', actFramework: 'IT_ACT_1961' },
  { value: '194I', label: '194I - Rent of Land, Building or Furniture (IT Act 1961)', defaultRate: 10.0, defaultSingleThreshold: 0, defaultThreshold: 240000, type: 'Rent', actFramework: 'IT_ACT_1961' },
  { value: '194H', label: '194H - Commission or Brokerage (IT Act 1961)', defaultRate: 5.0, defaultSingleThreshold: 0, defaultThreshold: 15000, type: 'Commission', actFramework: 'IT_ACT_1961' },
  { value: '194A', label: '194A - Interest other than Securities (IT Act 1961)', defaultRate: 10.0, defaultSingleThreshold: 0, defaultThreshold: 40000, type: 'Interest', actFramework: 'IT_ACT_1961' },
  { value: '192', label: '192 - Salary Payments (IT Act 1961)', defaultRate: 10.0, defaultSingleThreshold: 0, defaultThreshold: 250000, type: 'Service', actFramework: 'IT_ACT_1961' },
  { value: '194R', label: '194R - Benefit or Perquisite in respect of Business', defaultRate: 10.0, defaultSingleThreshold: 0, defaultThreshold: 20000, type: 'Other', actFramework: 'IT_ACT_1961' },
  { value: '194S', label: '194S - Transfer of Virtual Digital Asset', defaultRate: 1.0, defaultSingleThreshold: 0, defaultThreshold: 50000, type: 'Purchase', actFramework: 'IT_ACT_1961' },
  { value: 'Other', label: 'Other TDS Section', defaultRate: 1.0, defaultSingleThreshold: 0, defaultThreshold: 0, type: 'Other', actFramework: 'BOTH' },
];

// Mounted only while open, so every opening starts with a clean form
export default function TdsConfigurationModal(props) {
  return props.isOpen ? <TdsConfigurationForm {...props} /> : null;
}

function TdsConfigurationForm({ isOpen, onClose, companyId, rule = null, onSuccess }) {
  const isEditing = Boolean(rule?._id);

  // Ledgers for dropdowns
  const [ledgers, setLedgers] = useState([]);
  const [loadingLedgers, setLoadingLedgers] = useState(false);

  // Form Fields - Section A: General Information
  const [documentNumber, setDocumentNumber] = useState('');
  const [documentDate, setDocumentDate] = useState(todayInput());
  const [ruleName, setRuleName] = useState('');
  const [tdsAccount, setTdsAccount] = useState('');
  const [tdsNature, setTdsNature] = useState('194Q');
  const [sectionDescription, setSectionDescription] = useState('Section 194Q - Purchase of Goods');
  const [transactionType, setTransactionType] = useState('Purchase');
  const [applicableTo, setApplicableTo] = useState('Vendor');
  const [tdsPercentage, setTdsPercentage] = useState('0.1');
  const [effectiveFrom, setEffectiveFrom] = useState(todayInput());
  const [effectiveTo, setEffectiveTo] = useState('');
  const [status, setStatus] = useState('active');
  const [description, setDescription] = useState('');

  // Section B: Threshold Configuration
  const [thresholdType, setThresholdType] = useState('Financial Year Aggregate');
  const [thresholdAmount, setThresholdAmount] = useState('5000000');
  const [singleTransactionThreshold, setSingleTransactionThreshold] = useState('0');
  const [nonPanTdsPercentage, setNonPanTdsPercentage] = useState('20');
  const [thresholdBasis, setThresholdBasis] = useState('Invoice Amount');
  const [deductionRule, setDeductionRule] = useState('Exceeding Threshold');
  const [vendorWiseTracking, setVendorWiseTracking] = useState(true);
  const [financialYearTracking, setFinancialYearTracking] = useState(true);
  const [cumulativeTracking, setCumulativeTracking] = useState(true);

  // Section C: GST Treatment
  const [gstApplicable, setGstApplicable] = useState(true);
  const [gstTreatment, setGstTreatment] = useState('Include GST in TDS Calculation');
  const [gstComponents, setGstComponents] = useState(['CGST', 'SGST', 'IGST']);
  const [gstSeparatelyIndicated, setGstSeparatelyIndicated] = useState(true);
  const [calculationBase, setCalculationBase] = useState('After GST');

  // Section D: TDS Deduction Rules
  const [automaticCalculation, setAutomaticCalculation] = useState(true);
  const [deductionTrigger, setDeductionTrigger] = useState('Earlier of Credit or Payment');
  const [applyVendorCumulativeThreshold, setApplyVendorCumulativeThreshold] = useState(true);
  const [recalculateOnSubsequent, setRecalculateOnSubsequent] = useState(true);
  const [generateAutomaticAccountingEntry, setGenerateAutomaticAccountingEntry] = useState(true);
  const [allowManualOverride, setAllowManualOverride] = useState(true);

  // Section E: Accounting Mapping
  const [tdsPayableLedger, setTdsPayableLedger] = useState('');
  const [expenseLedger, setExpenseLedger] = useState('');
  const [vendorLedger, setVendorLedger] = useState('');
  const [adjustmentLedger, setAdjustmentLedger] = useState('');

  // Tax Details Grid
  const [taxDetails, setTaxDetails] = useState([]);

  // Live TDS Calculation Simulator
  const [simPrevCumulative, setSimPrevCumulative] = useState('4800000'); // ₹48 Lakh
  const [simTaxable, setSimTaxable] = useState('700000'); // ₹7 Lakh
  const [simGst, setSimGst] = useState('0');
  const [simPanAvailable, setSimPanAvailable] = useState(true);
  const [simResult, setSimResult] = useState(null);

  // State management
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useSyncNotification(error, 'error', 'TDS Configuration Validation');

  // Fetch Ledgers and auto-generated Document Number
  useEffect(() => {
    if (!isOpen || !companyId) return;

    setLoadingLedgers(true);
    listLedgers(companyId, { limit: 1000, isActive: true })
      .then((res) => {
        if (res?.ledgers) {
          setLedgers(res.ledgers);
          // If no TDS account selected yet, look for TDS Payable ledger
          const foundTds = res.ledgers.find((l) => /TDS Payable/i.test(l.name));
          if (foundTds && !tdsAccount) {
            setTdsAccount(foundTds._id);
            setTdsPayableLedger(foundTds._id);
          }
        }
      })
      .catch((err) => console.warn('Failed to load ledgers:', err.message))
      .finally(() => setLoadingLedgers(false));

    if (!rule) {
      // Fetch Next Document Number for create mode
      tdsConfigurationsApi.getNextDocumentNumber(companyId)
        .then((res) => {
          if (res?.documentNumber) setDocumentNumber(res.documentNumber);
        })
        .catch((err) => console.warn('Failed to get next document number:', err.message));
    }
  }, [isOpen, companyId, rule]);

  // Initialize form state
  useEffect(() => {
    if (!isOpen) return;

    if (rule) {
      setDocumentNumber(rule.documentNumber || '');
      setDocumentDate(rule.documentDate ? new Date(rule.documentDate).toISOString().split('T')[0] : '');
      setRuleName(rule.ruleName || '');
      setTdsAccount(rule.tdsAccount?._id || rule.tdsAccount || '');
      setTdsNature(rule.tdsNature || '194Q');
      setSectionDescription(rule.sectionDescription || '');
      setTransactionType(rule.transactionType || 'Purchase');
      setApplicableTo(rule.applicableTo || 'Vendor');
      setTdsPercentage(String(rule.tdsPercentage ?? '0.1'));
      setEffectiveFrom(rule.effectiveFrom ? new Date(rule.effectiveFrom).toISOString().split('T')[0] : '');
      setEffectiveTo(rule.effectiveTo ? new Date(rule.effectiveTo).toISOString().split('T')[0] : '');
      setStatus(rule.status || 'active');
      setDescription(rule.description || '');

      setThresholdType(rule.thresholdType || 'Financial Year Aggregate');
      setThresholdAmount(String(rule.thresholdAmount ?? '5000000'));
      setSingleTransactionThreshold(String(rule.singleTransactionThreshold ?? '0'));
      setNonPanTdsPercentage(String(rule.nonPanTdsPercentage ?? '20'));
      setThresholdBasis(rule.thresholdBasis || 'Invoice Amount');
      setDeductionRule(rule.deductionRule || 'Exceeding Threshold');
      setVendorWiseTracking(rule.thresholdTracking?.vendorWise ?? true);
      setFinancialYearTracking(rule.thresholdTracking?.financialYearWise ?? true);
      setCumulativeTracking(rule.thresholdTracking?.cumulativeTransactionValue ?? true);

      setGstApplicable(rule.gstApplicable ?? true);
      setGstTreatment(rule.gstTreatment || 'Include GST in TDS Calculation');
      setGstComponents(rule.gstComponents || ['CGST', 'SGST', 'IGST']);
      setGstSeparatelyIndicated(rule.gstSeparatelyIndicated ?? true);
      setCalculationBase(rule.calculationBase || 'After GST');

      setAutomaticCalculation(rule.automaticCalculation ?? true);
      setDeductionTrigger(rule.deductionTrigger || 'Earlier of Credit or Payment');
      setApplyVendorCumulativeThreshold(rule.applyVendorCumulativeThreshold ?? true);
      setRecalculateOnSubsequent(rule.recalculateOnSubsequent ?? true);
      setGenerateAutomaticAccountingEntry(rule.generateAutomaticAccountingEntry ?? true);
      setAllowManualOverride(rule.allowManualOverride ?? true);

      setTdsPayableLedger(rule.tdsPayableLedger?._id || rule.tdsPayableLedger || '');
      setExpenseLedger(rule.expenseLedger?._id || rule.expenseLedger || '');
      setVendorLedger(rule.vendorLedger?._id || rule.vendorLedger || '');
      setAdjustmentLedger(rule.adjustmentLedger?._id || rule.adjustmentLedger || '');

      setTaxDetails(
        Array.isArray(rule.taxDetails)
          ? rule.taxDetails.map((t) => ({
              taxId: t.taxId || '',
              taxDescription: t.taxDescription || '',
              tdsPercentage: t.tdsPercentage ?? 0.1,
              thresholdAmount: t.thresholdAmount ?? 5000000,
              accountCode: t.accountCode || '',
              tdsAccount: t.tdsAccount?._id || t.tdsAccount || '',
              status: t.status || 'active',
            }))
          : []
      );
    } else {
      // Default new rule
      setRuleName('TDS on Purchase of Goods (Sec 194Q)');
      setTdsNature('194Q');
      setSectionDescription('Section 194Q - Purchase of Goods exceeding ₹50 Lakhs (incl. GST)');
      setTransactionType('Purchase');
      setApplicableTo('Vendor');
      setTdsPercentage('0.1');
      setEffectiveFrom(todayInput());
      setEffectiveTo('');
      setStatus('active');
      setDescription('0.1% TDS on cumulative purchases exceeding ₹50,00,000 in a Financial Year considering GST.');

      setThresholdType('Financial Year Aggregate');
      setThresholdAmount('5000000');
      setThresholdBasis('Invoice Amount');
      setDeductionRule('Exceeding Threshold');

      setGstApplicable(true);
      setGstTreatment('Include GST in TDS Calculation');
      setGstComponents(['CGST', 'SGST', 'IGST']);
      setGstSeparatelyIndicated(true);
      setCalculationBase('After GST');

      setAutomaticCalculation(true);
      setDeductionTrigger('Earlier of Credit or Payment');
      setApplyVendorCumulativeThreshold(true);
      setRecalculateOnSubsequent(true);
      setGenerateAutomaticAccountingEntry(true);
      setAllowManualOverride(true);

      setTaxDetails([
        {
          taxId: 'TAX-01',
          taxDescription: 'Standard Purchase Rate with PAN',
          tdsPercentage: 0.1,
          thresholdAmount: 5000000,
          accountCode: '',
          tdsAccount: '',
          status: 'active',
        },
        {
          taxId: 'TAX-NONPAN',
          taxDescription: 'Higher Rate for Inoperative or Non-PAN Vendors',
          tdsPercentage: 5.0,
          thresholdAmount: 5000000,
          accountCode: '',
          tdsAccount: '',
          status: 'active',
        },
      ]);
    }
  }, [isOpen, rule]);

  // Handle TDS Section Change (auto-fill recommended rate and threshold)
  const handleTdsNatureChange = (natureVal) => {
    setTdsNature(natureVal);
    const standard = TDS_NATURE_OPTIONS.find((o) => o.value === natureVal);
    if (standard && !isEditing) {
      setRuleName(standard.label);
      setTdsPercentage(String(standard.defaultRate));
      setThresholdAmount(String(standard.defaultThreshold));
      setTransactionType(standard.type);
      setSectionDescription(standard.label);
    }
  };

  // Tax Details Grid management
  const handleAddTaxRow = () => {
    setTaxDetails([
      ...taxDetails,
      {
        taxId: `TAX-0${taxDetails.length + 1}`,
        taxDescription: 'Standard TDS Component',
        tdsPercentage: parseFloat(tdsPercentage) || 0.1,
        thresholdAmount: parseFloat(thresholdAmount) || 5000000,
        accountCode: '',
        tdsAccount: tdsPayableLedger || tdsAccount || '',
        status: 'active',
      },
    ]);
  };

  const handleUpdateTaxRow = (index, field, value) => {
    const updated = [...taxDetails];
    updated[index][field] = value;
    setTaxDetails(updated);
  };

  const handleDeleteTaxRow = (index) => {
    setTaxDetails(taxDetails.filter((_, i) => i !== index));
  };

  // Run live calculation simulator
  const handleSimulateCalculation = () => {
    const prev = parseFloat(simPrevCumulative) || 0;
    const taxable = parseFloat(simTaxable) || 0;
    const gst = parseFloat(simGst) || 0;
    const threshold = parseFloat(thresholdAmount) || 5000000;
    const rate = simPanAvailable ? parseFloat(tdsPercentage) || 0.1 : 20;

    let eligible = taxable;
    if (gstTreatment === 'Include GST in TDS Calculation') {
      eligible = taxable + gst;
    }

    const total = prev + eligible;
    let excess = 0;

    if (deductionRule === 'Exceeding Threshold') {
      if (prev >= threshold) {
        excess = eligible;
      } else if (total > threshold) {
        excess = total - threshold;
      } else {
        excess = 0;
      }
    } else {
      excess = total >= threshold ? eligible : 0;
    }

    const tds = Math.round(excess * (rate / 100) * 100) / 100;
    const net = Math.round((eligible - tds) * 100) / 100;

    setSimResult({
      prevCumulative: prev,
      currentEligible: eligible,
      newCumulative: total,
      threshold,
      amountExceedingThreshold: excess,
      tdsRate: rate,
      tdsAmount: tds,
      netPayable: net,
    });
  };

  // Trigger initial calculation
  useEffect(() => {
    handleSimulateCalculation();
  }, [simPrevCumulative, simTaxable, simGst, simPanAvailable, thresholdAmount, tdsPercentage, gstTreatment, deductionRule]);

  // The rules of handleSubmit, tied to their fields
  const collectErrors = () => {
    const errs = {};
    if (!ruleName.trim()) errs.ruleName = 'Please enter a TDS Rule Name.';
    if (!tdsAccount) errs.tdsAccount = 'Please select a TDS Account from the accounts list.';
    if (!effectiveFrom) errs.effectiveFrom = 'Please provide an Effective From date.';
    if (!(parseFloat(tdsPercentage) >= 0)) errs.tdsPercentage = 'Please provide a valid non-negative TDS Percentage.';
    if (!(parseFloat(thresholdAmount) >= 0)) errs.thresholdAmount = 'Please provide a valid non-negative Threshold Amount.';
    return errs;
  };

  // Form Submit
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();

    if (!ruleName.trim()) {
      setError('Please enter a TDS Rule Name.');
      return;
    }
    if (!tdsAccount) {
      setError('Please select a TDS Account from the accounts list.');
      return;
    }
    if (!effectiveFrom) {
      setError('Please provide an Effective From date.');
      return;
    }

    const numPercentage = parseFloat(tdsPercentage);
    if (isNaN(numPercentage) || numPercentage < 0) {
      setError('Please provide a valid non-negative TDS Percentage.');
      return;
    }

    const numThreshold = parseFloat(thresholdAmount);
    if (isNaN(numThreshold) || numThreshold < 0) {
      setError('Please provide a valid non-negative Threshold Amount.');
      return;
    }

    setLoading(true);
    setError('');

    const payload = {
      documentDate,
      ruleName: ruleName.trim(),
      tdsAccount,
      ...(isEditing ? {} : { autoGenerateCode: true }),
      tdsNature,
      sectionDescription,
      transactionType,
      applicableTo,
      tdsPercentage: numPercentage,
      effectiveFrom,
      effectiveTo: effectiveTo || null,
      status,
      description,
      thresholdType,
      thresholdAmount: numThreshold,
      singleTransactionThreshold: parseFloat(singleTransactionThreshold) || 0,
      nonPanTdsPercentage: parseFloat(nonPanTdsPercentage) || 20,
      thresholdBasis,
      deductionRule,
      thresholdTracking: {
        vendorWise: vendorWiseTracking,
        financialYearWise: financialYearTracking,
        cumulativeTransactionValue: cumulativeTracking,
      },
      gstApplicable,
      gstTreatment,
      gstComponents,
      gstSeparatelyIndicated,
      calculationBase,
      automaticCalculation,
      deductionTrigger,
      applyVendorCumulativeThreshold,
      recalculateOnSubsequent,
      generateAutomaticAccountingEntry,
      allowManualOverride,
      tdsPayableLedger: tdsPayableLedger || tdsAccount,
      expenseLedger: expenseLedger || null,
      vendorLedger: vendorLedger || null,
      adjustmentLedger: adjustmentLedger || null,
      taxDetails: taxDetails.map((t) => ({
        ...t,
        tdsAccount: t.tdsAccount || tdsPayableLedger || tdsAccount || null,
      })),
    };

    try {
      if (isEditing) {
        await tdsConfigurationsApi.updateRule(companyId, rule._id, payload);
      } else {
        await tdsConfigurationsApi.createRule(companyId, payload);
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      const msg = err.details ? Object.values(err.details).join('; ') : (err.message || 'Failed to save TDS configuration.');
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amt) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(amt || 0);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        zIndex: 1050,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '920px',
          maxHeight: '94vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          animation: 'fadeIn 0.2s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <BadgePercent size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                {isEditing ? 'Edit TDS Configuration' : 'Create TDS Configuration'}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                Define Section 194Q/194C/194J rules, ₹50 Lakh statutory threshold, and GST inclusion rules.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: '#94a3b8',
              padding: 6,
              borderRadius: 6,
            }}
          >
            <X size={20} />
          </button>
        </div>

        <StepperForm
          steps={TDS_STEPS}
          native={false}
          getErrors={collectErrors}
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
        >
        {/* Error Alert */}
        {error && (
          <div
            style={{
              margin: '0.75rem 1.5rem 0',
              padding: '0.65rem 1rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 6,
              color: '#b91c1c',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Body content */}
        <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1 }}>
          {/* TAB 1: SECTION A - GENERAL INFORMATION */}
          <FormStep id="general">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
                <AutoCodeField
                  label="Document Number"
                  value={documentNumber}
                  isEditing={isEditing}
                  required={!isEditing}
                  hint="Auto-generated FY sequence (e.g. TDS-2026-0001)"
                />

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    Document Date <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="date"
                    className="form-input"
                    value={documentDate}
                    onChange={(e) => setDocumentDate(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Status</label>
                  <select
                    className="form-input"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    TDS Rule Name <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    data-field="ruleName"
                    value={ruleName}
                    onChange={(e) => setRuleName(e.target.value)}
                    placeholder="e.g. TDS on Purchase of Goods (Sec 194Q)"
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    TDS Nature / Section <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select
                    className="form-input"
                    value={tdsNature}
                    onChange={(e) => handleTdsNatureChange(e.target.value)}
                  >
                    {TDS_NATURE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    TDS Account (Ledger) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select
                    className="form-input"
                    data-field="tdsAccount"
                    value={tdsAccount}
                    onChange={(e) => {
                      setTdsAccount(e.target.value);
                      if (!tdsPayableLedger) setTdsPayableLedger(e.target.value);
                    }}
                  >
                    <option value="">-- Select TDS Ledger --</option>
                    {ledgers.map((l) => (
                      <option key={l._id} value={l._id}>
                        {l.name} [{l.code || 'NO-CODE'}]
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Transaction Type</label>
                  <select
                    className="form-input"
                    value={transactionType}
                    onChange={(e) => setTransactionType(e.target.value)}
                  >
                    <option value="Purchase">Purchase (Goods)</option>
                    <option value="Service">Service</option>
                    <option value="Contract">Contract (194C)</option>
                    <option value="Professional Fees">Professional Fees (194J)</option>
                    <option value="Rent">Rent (194I)</option>
                    <option value="Commission">Commission (194H)</option>
                    <option value="Interest">Interest (194A)</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Applicable To</label>
                  <select
                    className="form-input"
                    value={applicableTo}
                    onChange={(e) => setApplicableTo(e.target.value)}
                  >
                    <option value="Vendor">Vendor (Suppliers)</option>
                    <option value="Contractor">Contractor</option>
                    <option value="Professional">Professional</option>
                    <option value="Landlord">Landlord</option>
                    <option value="Company">Company</option>
                    <option value="Individual_HUF">Individual / HUF</option>
                    <option value="All">All Parties</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    TDS Percentage (%) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    className="form-input"
                    data-field="tdsPercentage"
                    value={tdsPercentage}
                    onChange={(e) => setTdsPercentage(e.target.value)}
                    placeholder="e.g. 0.1 for 194Q"
                    style={{ fontWeight: 700, color: '#2563eb' }}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    Effective From <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="date"
                    className="form-input"
                    data-field="effectiveFrom"
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Effective To (Optional)</label>
                  <input
                    type="date"
                    className="form-input"
                    value={effectiveTo}
                    onChange={(e) => setEffectiveTo(e.target.value)}
                    placeholder="Leave empty for perpetual"
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Description / Remarks</label>
                <textarea
                  className="form-input"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Notes regarding statutory compliance or circular references..."
                />
              </div>
            </div>
          </FormStep>

          {/* TAB 2: SECTION B - THRESHOLD CONFIGURATION */}
          <FormStep id="threshold">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Threshold Type</label>
                  <select
                    className="form-input"
                    value={thresholdType}
                    onChange={(e) => setThresholdType(e.target.value)}
                  >
                    <option value="Financial Year Aggregate">Financial Year Aggregate (Recommended for 194Q)</option>
                    <option value="Single Transaction">Single Transaction</option>
                    <option value="Both">Both Single Transaction & Aggregate</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    Threshold Amount (₹) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    className="form-input"
                    data-field="thresholdAmount"
                    value={thresholdAmount}
                    onChange={(e) => setThresholdAmount(e.target.value)}
                    placeholder="e.g. 5000000"
                    style={{ fontWeight: 700, fontSize: '1rem', color: '#15803d' }}
                  />
                  <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: 3 }}>
                    Configured: <strong>{formatCurrency(parseFloat(thresholdAmount) || 0)}</strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Single Transaction Threshold (₹)</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    className="form-input"
                    value={singleTransactionThreshold}
                    onChange={(e) => setSingleTransactionThreshold(e.target.value)}
                    placeholder="e.g. 30000 (Contractor single payment limit)"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Higher Non-PAN / Inoperative PAN Rate (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    className="form-input"
                    value={nonPanTdsPercentage}
                    onChange={(e) => setNonPanTdsPercentage(e.target.value)}
                    placeholder="20"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Threshold Calculation Basis</label>
                  <select
                    className="form-input"
                    value={thresholdBasis}
                    onChange={(e) => setThresholdBasis(e.target.value)}
                  >
                    <option value="Invoice Amount">Invoice Amount (Gross including GST)</option>
                    <option value="Taxable Amount">Taxable Amount (Excluding GST)</option>
                    <option value="Payment Amount">Payment Amount</option>
                    <option value="Configurable">Configurable / Conditional</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Deduction Rule</label>
                  <select
                    className="form-input"
                    value={deductionRule}
                    onChange={(e) => setDeductionRule(e.target.value)}
                  >
                    <option value="Exceeding Threshold">Deduct on amount exceeding threshold (e.g. ₹55L - ₹50L = ₹5L)</option>
                    <option value="Full Amount Once Crossed">Deduct on full transaction amount once threshold is crossed</option>
                  </select>
                </div>
              </div>

              {/* Threshold Tracking Checkboxes */}
              <div style={{ padding: '0.85rem 1rem', border: '1px solid #e2e8f0', borderRadius: 8, backgroundColor: '#f8fafc' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.5rem' }}>
                  Threshold Tracking Modes
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={vendorWiseTracking}
                      onChange={(e) => setVendorWiseTracking(e.target.checked)}
                      style={{ accentColor: '#2563eb' }}
                    />
                    <span>Vendor-wise Tracking</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={financialYearTracking}
                      onChange={(e) => setFinancialYearTracking(e.target.checked)}
                      style={{ accentColor: '#2563eb' }}
                    />
                    <span>Financial Year-wise Reset</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={cumulativeTracking}
                      onChange={(e) => setCumulativeTracking(e.target.checked)}
                      style={{ accentColor: '#2563eb' }}
                    />
                    <span>Cumulative Transaction Value</span>
                  </label>
                </div>
              </div>
            </div>
          </FormStep>

          {/* TAB 3: SECTION C - GST TREATMENT */}
          <FormStep id="gst">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">GST Applicable</label>
                  <select
                    className="form-input"
                    value={gstApplicable ? 'yes' : 'no'}
                    onChange={(e) => setGstApplicable(e.target.value === 'yes')}
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">GST Calculation Treatment</label>
                  <select
                    className="form-input"
                    value={gstTreatment}
                    onChange={(e) => setGstTreatment(e.target.value)}
                  >
                    <option value="Include GST in TDS Calculation">Include GST in TDS Calculation</option>
                    <option value="Exclude GST from TDS Calculation">Exclude GST from TDS Calculation (Standard Statutory)</option>
                    <option value="Conditional">Conditional Based on Transaction</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Calculation Base</label>
                  <select
                    className="form-input"
                    value={calculationBase}
                    onChange={(e) => setCalculationBase(e.target.value)}
                  >
                    <option value="After GST">After GST (Gross including tax)</option>
                    <option value="Before GST">Before GST (Base taxable value)</option>
                    <option value="Conditional">Conditional</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">GST Separately Indicated</label>
                  <select
                    className="form-input"
                    value={gstSeparatelyIndicated ? 'yes' : 'no'}
                    onChange={(e) => setGstSeparatelyIndicated(e.target.value === 'yes')}
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
              </div>

              {/* GST Components */}
              <div style={{ padding: '0.85rem 1rem', border: '1px solid #e2e8f0', borderRadius: 8, backgroundColor: '#f8fafc' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.5rem' }}>
                  Applicable GST Components
                </div>
                <div style={{ display: 'flex', gap: '1.5rem' }}>
                  {['CGST', 'SGST', 'IGST'].map((comp) => {
                    const isChecked = gstComponents.includes(comp);
                    return (
                      <label key={comp} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setGstComponents([...gstComponents, comp]);
                            } else {
                              setGstComponents(gstComponents.filter((c) => c !== comp));
                            }
                          }}
                          style={{ accentColor: '#2563eb' }}
                        />
                        <span style={{ fontWeight: 600 }}>{comp}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </FormStep>

          {/* TAB 4: SECTION D - TDS DEDUCTION RULES */}
          <FormStep id="rules">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Automatic TDS Calculation</label>
                  <select
                    className="form-input"
                    value={automaticCalculation ? 'yes' : 'no'}
                    onChange={(e) => setAutomaticCalculation(e.target.value === 'yes')}
                  >
                    <option value="yes">Enable (Calculate TDS Automatically)</option>
                    <option value="no">Disable (Manual Deduction Only)</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Deduction Trigger</label>
                  <select
                    className="form-input"
                    value={deductionTrigger}
                    onChange={(e) => setDeductionTrigger(e.target.value)}
                  >
                    <option value="Earlier of Credit or Payment">Earlier of Credit or Payment (Statutory Default)</option>
                    <option value="At Invoice / Credit Entry">At Invoice / Credit Entry Only</option>
                    <option value="At Payment Entry">At Payment Entry Only</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.75rem', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={applyVendorCumulativeThreshold}
                    onChange={(e) => setApplyVendorCumulativeThreshold(e.target.checked)}
                    style={{ accentColor: '#2563eb' }}
                  />
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#1e293b' }}>Apply Vendor Cumulative Threshold</div>
                    <div data-hint style={{ fontSize: '0.73rem', color: '#64748b' }}>Check vendor FY aggregate transactions before deducting</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.75rem', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={recalculateOnSubsequent}
                    onChange={(e) => setRecalculateOnSubsequent(e.target.checked)}
                    style={{ accentColor: '#2563eb' }}
                  />
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#1e293b' }}>Recalculate on Subsequent Transactions</div>
                    <div data-hint style={{ fontSize: '0.73rem', color: '#64748b' }}>Seamlessly re-evaluate threshold crossing on adjustments</div>
                  </div>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.75rem', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={generateAutomaticAccountingEntry}
                    onChange={(e) => setGenerateAutomaticAccountingEntry(e.target.checked)}
                    style={{ accentColor: '#2563eb' }}
                  />
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#1e293b' }}>Generate Automatic TDS Journal Entry</div>
                    <div data-hint style={{ fontSize: '0.73rem', color: '#64748b' }}>Auto-post Credit to TDS Payable & Debit to Expense</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.75rem', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={allowManualOverride}
                    onChange={(e) => setAllowManualOverride(e.target.checked)}
                    style={{ accentColor: '#2563eb' }}
                  />
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#1e293b' }}>Allow Manual Override</div>
                    <div data-hint style={{ fontSize: '0.73rem', color: '#64748b' }}>Permit authorized accountants to adjust calculated TDS</div>
                  </div>
                </label>
              </div>
            </div>
          </FormStep>

          {/* TAB 5: SECTION E - ACCOUNTING MAPPING */}
          <FormStep id="mapping">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                Map statutory ledgers from existing Accounts Master to automate journal posting upon TDS deduction.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    TDS Payable Ledger <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select
                    className="form-input"
                    value={tdsPayableLedger}
                    onChange={(e) => setTdsPayableLedger(e.target.value)}
                  >
                    <option value="">-- Select TDS Payable Ledger --</option>
                    {ledgers.map((l) => (
                      <option key={l._id} value={l._id}>
                        {l.name} [{l.code || 'NO-CODE'}]
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Expense / Purchase Ledger</label>
                  <select
                    className="form-input"
                    value={expenseLedger}
                    onChange={(e) => setExpenseLedger(e.target.value)}
                  >
                    <option value="">-- Dynamic / From Voucher Entry --</option>
                    {ledgers.map((l) => (
                      <option key={l._id} value={l._id}>
                        {l.name} [{l.code || 'NO-CODE'}]
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Vendor Ledger Mapping</label>
                  <select
                    className="form-input"
                    value={vendorLedger}
                    onChange={(e) => setVendorLedger(e.target.value)}
                  >
                    <option value="">-- Dynamic / From Voucher Party --</option>
                    {ledgers
                      .filter((l) => l.accountType === 'Vendor')
                      .map((l) => (
                        <option key={l._id} value={l._id}>
                          {l.name} [{l.code || 'NO-CODE'}]
                        </option>
                      ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Adjustment / Roundoff Ledger</label>
                  <select
                    className="form-input"
                    value={adjustmentLedger}
                    onChange={(e) => setAdjustmentLedger(e.target.value)}
                  >
                    <option value="">-- Optional Adjustment Ledger --</option>
                    {ledgers.map((l) => (
                      <option key={l._id} value={l._id}>
                        {l.name} [{l.code || 'NO-CODE'}]
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </FormStep>

          {/* TAB 6: TAX DETAILS GRID */}
          <FormStep id="grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
                    Tax Details Grid
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Define multiple sub-tax details, differential rates (e.g. Non-PAN higher rate 5% / 20%).
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleAddTaxRow}
                  style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px' }}
                >
                  <Plus size={14} /> Add Row
                </button>
              </div>

              <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflowX: 'auto' }}>
                <table aria-label="Tax Details" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                      <th style={{ padding: '6px 8px', width: '100px' }}>Tax ID</th>
                      <th style={{ padding: '6px 8px' }}>Tax Description</th>
                      <th style={{ padding: '6px 8px', width: '90px' }}>TDS %</th>
                      <th style={{ padding: '6px 8px', width: '120px' }}>Threshold (₹)</th>
                      <th style={{ padding: '6px 8px', width: '100px' }}>Account Code</th>
                      <th style={{ padding: '6px 8px', width: '85px' }}>Status</th>
                      <th style={{ padding: '6px 8px', width: '50px', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {taxDetails.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ padding: '1.5rem', textAlign: 'center', color: '#94a3b8' }}>
                          No sub-tax entries configured. Click "Add Row" to define tax components.
                        </td>
                      </tr>
                    ) : (
                      taxDetails.map((row, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '4px 8px' }}>
                            <input
                              type="text"
                              className="form-input"
                              value={row.taxId}
                              onChange={(e) => handleUpdateTaxRow(idx, 'taxId', e.target.value)}
                              style={{ padding: '3px 6px', fontSize: '0.78rem' }}
                            />
                          </td>
                          <td style={{ padding: '4px 8px' }}>
                            <input
                              type="text"
                              className="form-input"
                              value={row.taxDescription}
                              onChange={(e) => handleUpdateTaxRow(idx, 'taxDescription', e.target.value)}
                              style={{ padding: '3px 6px', fontSize: '0.78rem' }}
                            />
                          </td>
                          <td style={{ padding: '4px 8px' }}>
                            <input
                              type="number"
                              step="0.01"
                              className="form-input"
                              value={row.tdsPercentage}
                              onChange={(e) => handleUpdateTaxRow(idx, 'tdsPercentage', parseFloat(e.target.value) || 0)}
                              style={{ padding: '3px 6px', fontSize: '0.78rem', textAlign: 'right' }}
                            />
                          </td>
                          <td style={{ padding: '4px 8px' }}>
                            <input
                              type="number"
                              className="form-input"
                              value={row.thresholdAmount}
                              onChange={(e) => handleUpdateTaxRow(idx, 'thresholdAmount', parseFloat(e.target.value) || 0)}
                              style={{ padding: '3px 6px', fontSize: '0.78rem', textAlign: 'right' }}
                            />
                          </td>
                          <td style={{ padding: '4px 8px' }}>
                            <input
                              type="text"
                              className="form-input"
                              value={row.accountCode}
                              onChange={(e) => handleUpdateTaxRow(idx, 'accountCode', e.target.value)}
                              style={{ padding: '3px 6px', fontSize: '0.78rem' }}
                            />
                          </td>
                          <td style={{ padding: '4px 8px' }}>
                            <select
                              className="form-input"
                              value={row.status}
                              onChange={(e) => handleUpdateTaxRow(idx, 'status', e.target.value)}
                              style={{ padding: '3px 6px', fontSize: '0.78rem' }}
                            >
                              <option value="active">Active</option>
                              <option value="inactive">Inactive</option>
                            </select>
                          </td>
                          <td style={{ padding: '4px 8px', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleDeleteTaxRow(idx)}
                              style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: 2 }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </FormStep>

          {/* TAB 7: LIVE TDS CALCULATOR & ACCOUNTING ENTRY PREVIEW */}
          <FormStep id="review" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <FormReview />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ padding: '0.85rem 1rem', backgroundColor: '#eff6ff', borderRadius: 8, border: '1px solid #bfdbfe' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#1d4ed8', fontWeight: 700, fontSize: '0.88rem' }}>
                  <Calculator size={18} />
                  <span>Interactive TDS Calculation Engine (Live Simulator)</span>
                </div>
                <p style={{ margin: '4px 0 0 26px', fontSize: '0.78rem', color: '#1e40af' }}>
                  Test exact real-world voucher deductions against your configured ₹50,00,000 threshold and 0.1% rate.
                </p>
              </div>

              {/* Input Parameters */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.85rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Vendor Prior Cumulative (₹)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={simPrevCumulative}
                    onChange={(e) => setSimPrevCumulative(e.target.value)}
                    placeholder="e.g. 4800000"
                    style={{ fontWeight: 600 }}
                  />
                  <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Sample: ₹48,00,000</span>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Current Eligible Taxable (₹)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={simTaxable}
                    onChange={(e) => setSimTaxable(e.target.value)}
                    placeholder="e.g. 700000"
                    style={{ fontWeight: 600 }}
                  />
                  <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Sample: ₹7,00,000</span>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">GST Amount (₹)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={simGst}
                    onChange={(e) => setSimGst(e.target.value)}
                    placeholder="0"
                  />
                  <span style={{ fontSize: '0.7rem', color: '#64748b' }}>GST Treatment: {gstTreatment}</span>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Vendor PAN Available?</label>
                  <select
                    className="form-input"
                    value={simPanAvailable ? 'yes' : 'no'}
                    onChange={(e) => setSimPanAvailable(e.target.value === 'yes')}
                  >
                    <option value="yes">Yes (Standard {tdsPercentage}%)</option>
                    <option value="no">No (Higher 20% Rate)</option>
                  </select>
                </div>
              </div>

              {/* Simulation Result Card */}
              {simResult && (
                <div style={{ padding: '1rem', border: '1px solid #cbd5e1', borderRadius: 8, backgroundColor: '#ffffff' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Total Cumulative</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                        {formatCurrency(simResult.newCumulative)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Amount Exceeding ₹50L</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#d97706' }}>
                        {formatCurrency(simResult.amountExceedingThreshold)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Applicable TDS ({simResult.tdsRate}%)</div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#2563eb' }}>
                        {formatCurrency(simResult.tdsAmount)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Net Payable to Vendor</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#16a34a' }}>
                        {formatCurrency(simResult.netPayable)}
                      </div>
                    </div>
                  </div>

                  {/* Journal Entry Preview */}
                  <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.5rem' }}>
                      PREPARED ACCOUNTING JOURNAL ENTRY PREVIEW:
                    </div>
                    <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6, fontSize: '0.8rem', fontFamily: 'monospace' }}>
                      <div style={{ color: '#0f172a' }}>Dr. Purchase / Expense A/c &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ₹{simResult.currentEligible.toLocaleString('en-IN')}</div>
                      <div style={{ color: '#2563eb', paddingLeft: '24px' }}>To TDS Payable A/c (Sec {tdsNature}) &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ₹{simResult.tdsAmount.toLocaleString('en-IN')}</div>
                      <div style={{ color: '#16a34a', paddingLeft: '24px' }}>To Vendor Liability A/c &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ₹{simResult.netPayable.toLocaleString('en-IN')}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </FormStep>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '0.85rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={loading}
              style={{ padding: '6px 16px', fontSize: '0.85rem' }}
            >
              Cancel
            </button>
            <StepperActions disabled={loading}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading}
                style={{ padding: '6px 20px', fontSize: '0.85rem', fontWeight: 600 }}
              >
                {loading ? 'Saving Rule...' : isEditing ? 'Update Configuration' : 'Save TDS Configuration'}
              </button>
            </StepperActions>
          </div>
        </div>
        </StepperForm>
      </div>
    </div>
  );
}

