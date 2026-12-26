import React, { useState, useEffect, useMemo, useRef } from 'react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import AmountInput from '../../components/common/AmountInput.jsx';
import CreditLimitRules from '../../components/common/CreditLimitRules.jsx';
import { createLedger, updateLedger, getNextLedgerCode } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { branchesApi } from '../../api/branches.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import { INDIAN_STATES, getCitiesForState } from '../../data/indiaLocations.js';
import { normalizeIndianState } from '../../utils/gstUtils.js';
import { partyAccountType } from '../../utils/partyLedger.js';
import { INVALID_AMOUNT_MESSAGE, hasInvalidAmount } from '../../utils/voucherEntry.js';
import {
  Shield,
  MapPin,
  FileText,
  CreditCard,
  Sliders,
  AlertCircle,
  AlertTriangle,
  Check,
  ArrowRight,
  ArrowLeft,
  Percent,
  Building,
  Info,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { text: '#1d4ed8', bg: '#eff6ff' },
  Liabilities: { text: '#4338ca', bg: '#eef2ff' },
  Income: { text: '#047857', bg: '#ecfdf5' },
  Expenses: { text: '#b45309', bg: '#fffbeb' },
};

/**
 * Determine the context type of ledger based on selected Accounting Group
 * Types:
 * - 'BANK': Bank Accounts, Bank OD A/c, Bank OCC A/c
 * - 'PARTY': Sundry Debtors, Sundry Creditors, or isSubLedger
 * - 'TAX': Duties & Taxes
 * - 'EXPENSE': Direct Expenses, Indirect Expenses (nature Expenses)
 * - 'INCOME': Sales Accounts, Direct/Indirect Incomes (nature Income)
 * - 'GENERAL': Fixed Assets, Current Assets, Capital, Loans, etc.
 */
function resolveLedgerContextType(groupDoc) {
  if (!groupDoc) return 'GENERAL';
  const name = (groupDoc.name || '').toLowerCase();
  const nature = groupDoc.nature || '';

  if (name.includes('bank') || name === 'bank accounts' || name === 'bank od a/c' || name === 'bank occ a/c') {
    return 'BANK';
  }
  if (name === 'sundry debtors' || name === 'sundry creditors' || groupDoc.isSubLedger) {
    return 'PARTY';
  }
  if (name.includes('duties') || name.includes('tax') || name === 'duties & taxes') {
    return 'TAX';
  }
  if (nature === 'Expenses') {
    return 'EXPENSE';
  }
  if (nature === 'Income') {
    return 'INCOME';
  }
  return 'GENERAL';
}

/**
 * Dynamic Context-Sensitive Stepper Configuration
 */
function getStepsForContext(contextType, isAsset = false) {
  switch (contextType) {
    case 'BANK':
      return [
        {
          id: 'basic',
          stepNumber: 1,
          title: 'Basic Details',
          shortTitle: 'Basic Details',
          description: 'Core ledger identity, group & opening balance',
          icon: FileText,
        },
        {
          id: 'banking',
          stepNumber: 2,
          title: 'Banking Configuration',
          shortTitle: 'Banking Particulars',
          description: 'Bank name, A/c number, IFSC & cheque settings',
          icon: CreditCard,
        },
        {
          id: 'controls',
          stepNumber: 3,
          title: 'Controls & Remarks',
          shortTitle: 'Controls & Remarks',
          description: 'Cost centres, remarks & active status',
          icon: Sliders,
        },
      ];

    case 'PARTY':
      return [
        {
          id: 'basic',
          stepNumber: 1,
          title: 'Basic Details',
          shortTitle: 'Basic Details',
          description: 'Party identity, group & opening balance',
          icon: FileText,
        },
        {
          id: 'mailing',
          stepNumber: 2,
          title: 'Mailing & Contact',
          shortTitle: 'Mailing & Contact',
          description: 'Official billing address, state, contact person & phone',
          icon: MapPin,
        },
        {
          id: 'statutory',
          stepNumber: 3,
          title: 'Statutory / GST',
          shortTitle: 'Statutory / GST',
          description: 'PAN/IT number, GST registration type & GSTIN/UIN',
          icon: Shield,
        },
        {
          id: 'party_controls',
          stepNumber: 4,
          title: 'Credit Terms & Banking',
          shortTitle: 'Credit & Controls',
          description: 'Bill-wise tracking, credit days/limit & payout banking',
          icon: Sliders,
        },
      ];

    case 'TAX':
      return [
        {
          id: 'basic',
          stepNumber: 1,
          title: 'Basic Details',
          shortTitle: 'Basic Details',
          description: 'Tax ledger identity, group & opening balance',
          icon: FileText,
        },
        {
          id: 'tax_config',
          stepNumber: 2,
          title: 'Tax & Rate Setup',
          shortTitle: 'Tax Setup',
          description: 'Duty type (GST/TDS/TCS), component, percentage & rounding',
          icon: Percent,
        },
        {
          id: 'controls',
          stepNumber: 3,
          title: 'Controls & Remarks',
          shortTitle: 'Controls & Remarks',
          description: 'Accounting controls, remarks & active status',
          icon: Sliders,
        },
      ];

    case 'EXPENSE':
    case 'INCOME':
      return [
        {
          id: 'basic',
          stepNumber: 1,
          title: 'Basic Details',
          shortTitle: 'Basic Details',
          description: 'Ledger identity, group & opening balance',
          icon: FileText,
        },
        {
          id: 'accounting_settings',
          stepNumber: 2,
          title: 'Accounting & Statutory',
          shortTitle: 'Accounting Settings',
          description: 'Gross profit impact, cost centres & HSN/SAC code',
          icon: Sliders,
        },
        {
          id: 'advanced',
          stepNumber: 3,
          title: 'Advanced & Remarks',
          shortTitle: 'Advanced & Remarks',
          description: 'Optional contact details, notes & active status',
          icon: Building,
        },
      ];

    case 'GENERAL':
    default:
      return [
        {
          id: 'basic',
          stepNumber: 1,
          title: 'Basic Details',
          shortTitle: 'Basic Details',
          description: 'Core ledger identity, group & opening balance',
          icon: FileText,
        },
        {
          id: 'settings',
          stepNumber: 2,
          title: isAsset ? 'Accounting & Statutory' : 'Accounting Settings',
          shortTitle: isAsset ? 'Settings & GST' : 'Settings & Controls',
          description: isAsset
            ? 'Cost centres, bill-by-bill & HSN/GST configuration'
            : 'Cost centres, bill-by-bill & accounting controls',
          icon: Sliders,
        },
        {
          id: 'advanced',
          stepNumber: 3,
          title: 'Advanced & Remarks',
          shortTitle: 'Advanced & Remarks',
          description: 'Optional mailing/banking details, notes & status',
          icon: Building,
        },
      ];
  }
}

export default function LedgerFormModal({
  isOpen,
  onClose,
  companyId,
  ledger = null,
  onSaved,
  initialGroupId = null,
  existingBranches = null,
  initialBranchId = '',
}) {
  const isEditing = Boolean(ledger);

  // Stepper state
  const [currentStep, setCurrentStep] = useState(0);

  // Step 1: Basic Details
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [code, setCode] = useState('');
  const [codeLoading, setCodeLoading] = useState(false);
  const [groupId, setGroupId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingBalanceType, setOpeningBalanceType] = useState('Dr');

  // Step 2: Mailing & Contact Details
  const [mailingName, setMailingName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('India');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [phone, setPhone] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');

  // Step 3: Tax Details
  const [panNumber, setPanNumber] = useState('');
  const [gstin, setGstin] = useState('');
  const [gstRegistrationType, setGstRegistrationType] = useState('Unregistered');
  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');

  // Tax Ledger Specific Configuration (Duties & Taxes)
  const [taxType, setTaxType] = useState('GST');
  const [taxSubtype, setTaxSubtype] = useState('CGST');
  const [taxRate, setTaxRate] = useState('0');
  const [roundingMethod, setRoundingMethod] = useState('Normal Rounding');
  const [roundingLimit, setRoundingLimit] = useState('1');

  // Banking Details
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [bsrCode, setBsrCode] = useState('');
  const [enableChequePrinting, setEnableChequePrinting] = useState(false);
  const [chequeBookName, setChequeBookName] = useState('');
  const [chequeFrom, setChequeFrom] = useState('');
  const [chequeTo, setChequeTo] = useState('');

  // Controls & Accounting Features
  const [maintainBalancesBillByBill, setMaintainBalancesBillByBill] = useState(false);
  const [defaultCreditPeriod, setDefaultCreditPeriod] = useState('0');
  const [creditLimit, setCreditLimit] = useState('0');
  const [creditLimitAction, setCreditLimitAction] = useState('warning');
  const [creditLimitEffectiveDate, setCreditLimitEffectiveDate] = useState('');
  const [allowCreditOverride, setAllowCreditOverride] = useState(true);
  const [costCentresApplicable, setCostCentresApplicable] = useState(false);
  const [hsnSacCode, setHsnSacCode] = useState('');
  const [gstApplicable, setGstApplicable] = useState('Not Applicable');
  const [supplyType, setSupplyType] = useState('Services');
  const [isActive, setIsActive] = useState(true);
  const [description, setDescription] = useState('');

  // Advanced section collapse toggle
  const [showOptionalMailing, setShowOptionalMailing] = useState(false);
  const [showOptionalBanking, setShowOptionalBanking] = useState(false);

  // Group change warning
  const [groupChangeNotice, setGroupChangeNotice] = useState(null);

  // Data sources & UI states
  const [groups, setGroups] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Ledger Validation');

  const prevGroupIdRef = useRef(null);
  const isSubmittingRef = useRef(false);

  // Available cities dependent on selected state
  const availableCities = useMemo(() => {
    return state ? getCitiesForState(state) : [];
  }, [state]);

  // Fetch groups on mount or company change
  useEffect(() => {
    if (!isOpen || !companyId) return;

    setLoadingGroups(true);
    accountingGroupsApi
      .list(companyId)
      .then((res) => {
        setGroups(res.groups || []);
      })
      .catch((err) => {
        setError('Failed to load accounting groups: ' + err.message);
      })
      .finally(() => setLoadingGroups(false));

    if (Array.isArray(existingBranches)) {
      setBranches(existingBranches);
    } else {
      branchesApi
        .listByCompany(companyId)
        .then((res) => {
          setBranches(res?.branches || []);
        })
        .catch(() => {});
    }
  }, [isOpen, companyId, existingBranches]);

  // Selected Group Document and Derived Context Type
  const selectedGroupDoc = useMemo(() => {
    return groups.find((g) => g._id === groupId || (g._id && g._id.toString() === String(groupId)));
  }, [groups, groupId]);

  const partyType = useMemo(() => partyAccountType(groups, groupId), [groups, groupId]);

  const ledgerContextType = useMemo(() => {
    return partyType ? 'PARTY' : resolveLedgerContextType(selectedGroupDoc);
  }, [partyType, selectedGroupDoc]);

  const isAssetLedger = useMemo(() => {
    if (!selectedGroupDoc) return false;
    const nature = selectedGroupDoc.nature || '';
    const name = (selectedGroupDoc.name || '').toLowerCase();
    const isAsset =
      nature === 'Assets' ||
      name.includes('asset') ||
      name.includes('equipment') ||
      name.includes('machinery') ||
      name.includes('furniture') ||
      name.includes('vehicle') ||
      name.includes('computer');
    return isAsset && ledgerContextType !== 'BANK' && ledgerContextType !== 'PARTY' && ledgerContextType !== 'TAX';
  }, [selectedGroupDoc, ledgerContextType]);

  const isGstEligible = useMemo(() => {
    const gName = (selectedGroupDoc?.name || '').toLowerCase();
    return (
      ledgerContextType === 'EXPENSE' ||
      ledgerContextType === 'INCOME' ||
      isAssetLedger ||
      gName.includes('purchase') ||
      gName.includes('sales')
    );
  }, [ledgerContextType, isAssetLedger, selectedGroupDoc]);

  // Active steps dynamically resolved from ledger type
  const activeSteps = useMemo(() => {
    return getStepsForContext(ledgerContextType, isAssetLedger);
  }, [ledgerContextType, isAssetLedger]);

  // Ensure currentStep stays within bounds if steps change
  useEffect(() => {
    if (currentStep >= activeSteps.length) {
      setCurrentStep(Math.max(0, activeSteps.length - 1));
    }
  }, [activeSteps, currentStep]);

  // Pre-fill fields when opening in create or alter mode
  useEffect(() => {
    if (!isOpen) return;

    setCurrentStep(0);
    setError(null);
    setGroupChangeNotice(null);

    if (ledger) {
      setName(ledger.name || '');
      setAlias(ledger.alias || '');
      setCode(ledger.code || '');
      const gId = ledger.group?._id ? ledger.group._id.toString() : (ledger.group ? ledger.group.toString() : '');
      setGroupId(gId);
      prevGroupIdRef.current = gId;
      const bId = ledger.branch?._id ? ledger.branch._id.toString() : (ledger.branch ? ledger.branch.toString() : '');
      setBranchId(bId);

      setOpeningBalance(String(ledger.openingBalance ?? '0'));
      setOpeningBalanceType(ledger.openingBalanceType || 'Dr');
      setDescription(ledger.description || '');
      setIsActive(ledger.isActive !== false);

      // Mailing
      setMailingName(ledger.mailingDetails?.name || ledger.name || '');
      setContactPerson(ledger.mailingDetails?.contactPerson || '');
      setAddress(ledger.mailingDetails?.address || '');
      setCountry(ledger.mailingDetails?.country || 'India');
      setState(ledger.mailingDetails?.state || '');
      setCity(ledger.mailingDetails?.city || '');
      setPincode(ledger.mailingDetails?.pincode || '');
      setPhone(ledger.mailingDetails?.phone || '');
      setMobile(ledger.mailingDetails?.mobile || '');
      setEmail(ledger.mailingDetails?.email || '');
      setWebsite(ledger.mailingDetails?.website || '');

      // Tax
      setPanNumber(ledger.taxDetails?.panNumber || '');
      setGstin(ledger.taxDetails?.gstin || '');
      setGstRegistrationType(ledger.taxDetails?.gstRegistrationType || 'Unregistered');
      setLegalName(ledger.taxDetails?.legalName || '');
      setTradeName(ledger.taxDetails?.tradeName || '');
      const normPartyState = normalizeIndianState(ledger.mailingDetails?.state || '', ledger.taxDetails?.gstin || '');
      if (normPartyState.name) {
        setState(normPartyState.name);
      }
      setTaxType(ledger.taxDetails?.taxType && ledger.taxDetails.taxType !== 'Not Applicable' ? ledger.taxDetails.taxType : 'GST');
      setTaxSubtype(ledger.taxDetails?.taxSubtype || 'CGST');
      setTaxRate(String(ledger.taxDetails?.taxRate ?? '0'));
      setRoundingMethod(ledger.taxDetails?.roundingMethod || 'Normal Rounding');
      setRoundingLimit(String(ledger.taxDetails?.roundingLimit ?? '1'));

      // Banking
      setAccountHolderName(ledger.bankingDetails?.accountHolderName || '');
      setAccountNumber(ledger.bankingDetails?.accountNumber || '');
      setIfscCode(ledger.bankingDetails?.ifscCode || '');
      setBankName(ledger.bankingDetails?.bankName || '');
      setBranchName(ledger.bankingDetails?.branchName || '');
      setBsrCode(ledger.bankingDetails?.bsrCode || '');
      setEnableChequePrinting(Boolean(ledger.bankingDetails?.enableChequePrinting));
      setChequeBookName(ledger.bankingDetails?.chequeBookName || '');
      setChequeFrom(ledger.bankingDetails?.chequeFrom || '');
      setChequeTo(ledger.bankingDetails?.chequeTo || '');

      // Controls
      setMaintainBalancesBillByBill(Boolean(ledger.maintainBalancesBillByBill));
      setDefaultCreditPeriod(String(ledger.defaultCreditPeriod ?? '0'));
      setCreditLimit(String(ledger.creditLimit ?? '0'));
      setCreditLimitAction(ledger.creditLimitAction || 'warning');
      setCreditLimitEffectiveDate(ledger.creditLimitEffectiveDate ? ledger.creditLimitEffectiveDate.slice(0, 10) : '');
      setAllowCreditOverride(ledger.allowCreditOverride !== false);
      setCostCentresApplicable(Boolean(ledger.costCentresApplicable));
      setHsnSacCode(ledger.hsnSacCode || '');

      const hasGstConfiguration = Boolean(
        ledger.hsnSacCode ||
        (ledger.taxDetails?.taxRate && ledger.taxDetails.taxRate > 0) ||
        (ledger.taxDetails?.taxType && ledger.taxDetails.taxType !== 'Not Applicable' && ledger.taxDetails.taxType !== 'NONE')
      );
      setGstApplicable(hasGstConfiguration ? 'Applicable' : 'Not Applicable');
      const isAsset = ledger.group?.nature === 'Assets';
      setSupplyType(
        ledger.taxDetails?.taxSubtype
          ? (ledger.taxDetails.taxSubtype.toLowerCase().includes('good') ? 'Goods' : 'Services')
          : (isAsset ? 'Goods' : 'Services')
      );

      // Expand optional sections if data already present
      if (ledger.mailingDetails?.address || ledger.mailingDetails?.state) {
        setShowOptionalMailing(true);
      }
      if (ledger.bankingDetails?.accountNumber || ledger.bankingDetails?.bankName) {
        setShowOptionalBanking(true);
      }
    } else {
      // Create defaults
      setName('');
      setAlias('');
      setCode('');
      const defaultGId = initialGroupId ? String(initialGroupId) : '';
      setGroupId(defaultGId);
      prevGroupIdRef.current = defaultGId;
      setBranchId(initialBranchId ? String(initialBranchId) : '');

      setOpeningBalance('0');
      setOpeningBalanceType('Dr');
      setDescription('');
      setIsActive(true);

      setMailingName('');
      setContactPerson('');
      setAddress('');
      setCountry('India');
      setState('');
      setCity('');
      setPincode('');
      setPhone('');
      setMobile('');
      setEmail('');
      setWebsite('');

      setPanNumber('');
      setGstin('');
      setGstRegistrationType('Unregistered');
      setLegalName('');
      setTradeName('');
      setTaxType('GST');
      setTaxSubtype('CGST');
      setTaxRate('0');
      setRoundingMethod('Normal Rounding');
      setRoundingLimit('1');

      setAccountHolderName('');
      setAccountNumber('');
      setIfscCode('');
      setBankName('');
      setBranchName('');
      setBsrCode('');
      setEnableChequePrinting(false);
      setChequeBookName('');
      setChequeFrom('');
      setChequeTo('');

      setMaintainBalancesBillByBill(false);
      setDefaultCreditPeriod('0');
      setCreditLimit('0');
      setCreditLimitAction('warning');
      setCreditLimitEffectiveDate('');
      setAllowCreditOverride(true);
      setCostCentresApplicable(false);
      setHsnSacCode('');
      setGstApplicable('Not Applicable');
      setSupplyType('Services');
      setShowOptionalMailing(false);
      setShowOptionalBanking(false);
    }
  }, [isOpen, ledger?._id, initialGroupId, initialBranchId]);

  useEffect(() => {
    let active = true;
    if (isOpen && companyId && !ledger) {
      setCodeLoading(true);
      getNextLedgerCode(companyId, { accountType: partyType || 'General Ledger' })
        .then((res) => {
          const next = res?.nextCode || res?.data?.nextCode;
          if (active && next) setCode(next);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setCodeLoading(false);
        });
    } else {
      setCodeLoading(false);
    }
    return () => {
      active = false;
    };
  }, [isOpen, companyId, ledger?._id, partyType]);

  // When group selection changes, auto-suggest Dr/Cr type and defaults safely
  const handleGroupChange = (newGroupId) => {
    const oldGroupDoc = groups.find((g) => g._id === groupId);
    const newGroupDoc = groups.find((g) => g._id === newGroupId);

    setGroupId(newGroupId);

    if (newGroupDoc) {
      // Inform user if group nature or classification changes
      if (oldGroupDoc && oldGroupDoc.nature !== newGroupDoc.nature) {
        setGroupChangeNotice(
          `Accounting group changed from "${oldGroupDoc.name}" (${oldGroupDoc.nature}) to "${newGroupDoc.name}" (${newGroupDoc.nature}). Form fields have adapted accordingly.`
        );
      } else {
        setGroupChangeNotice(null);
      }

      // In create mode (or if opening balance was untouched default), suggest Dr/Cr
      if (!isEditing || openingBalance === '0') {
        if (newGroupDoc.nature === 'Assets' || newGroupDoc.nature === 'Expenses') {
          setOpeningBalanceType('Dr');
        } else {
          setOpeningBalanceType('Cr');
        }

        // Default Bill-by-bill for Sundry Debtors and Creditors
        if (
          partyAccountType(groups, newGroupId) ||
          newGroupDoc.isSubLedger
        ) {
          setMaintainBalancesBillByBill(true);
        }
      }

      // Suggest appropriate supplyType default: 'Goods' for Assets, 'Services' for Expenses/Income
      if (!isEditing || !ledger?.taxDetails?.taxSubtype) {
        if (newGroupDoc.nature === 'Assets') {
          setSupplyType('Goods');
        } else if (newGroupDoc.nature === 'Expenses' || newGroupDoc.nature === 'Income') {
          setSupplyType('Services');
        }
      }
    }
  };

  const handleStateChange = (selectedState) => {
    setState(selectedState);
    setCity('');
  };

  const handlePartyGstinChange = (rawVal) => {
    const formatted = rawVal.toUpperCase().trim();
    setGstin(formatted);
    if (formatted.length >= 2 && !state) {
      const inferred = normalizeIndianState('', formatted);
      if (inferred.name) {
        setState(inferred.name);
      }
    }
    if (formatted.length >= 12 && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}/.test(formatted)) {
      const extractedPan = formatted.substring(2, 12);
      if (!panNumber) {
        setPanNumber(extractedPan);
      }
    }
  };

  // Safe Step Validation - Does NOT cause unmounting or erratic page jumps
  const validateStep = (stepIndex) => {
    setError(null);

    // Step 0: Basic Details is always validated first
    if (stepIndex === 0) {
      if (!name.trim()) {
        setError('Ledger name is required.');
        return false;
      }

      if (!groupId) {
        setError('Please select an Accounting Group.');
        return false;
      }

      if (hasInvalidAmount()) {
        setError(INVALID_AMOUNT_MESSAGE);
        return false;
      }

      const numBalance = parseFloat(openingBalance);
      if (isNaN(numBalance) || numBalance < 0) {
        setError('Opening balance must be zero or a positive amount.');
        return false;
      }

      return true;
    }

    return true;
  };

  const handleNext = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (isSubmittingRef.current || submitting) return;
    if (currentStep < activeSteps.length - 1) {
      if (validateStep(currentStep)) {
        setError(null);
        setCurrentStep((prev) => Math.min(prev + 1, activeSteps.length - 1));
      }
    }
  };

  const handlePrev = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setError(null);
    setCurrentStep((prev) => Math.max(prev - 1, 0));
  };

  const handleStepClick = (targetIndex) => {
    if (isSubmittingRef.current || submitting) return;
    if (targetIndex === currentStep) return;

    if (targetIndex < currentStep) {
      setError(null);
      setCurrentStep(targetIndex);
      return;
    }

    // Moving forward: validate current step
    for (let i = currentStep; i < targetIndex; i++) {
      if (!validateStep(i)) {
        return;
      }
    }
    setError(null);
    setCurrentStep(targetIndex);
  };

  const handleSubmit = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    // Guard against duplicate submissions
    if (isSubmittingRef.current || submitting) return;
    setError(null);

    // Validate step 0
    if (!validateStep(0)) {
      setCurrentStep(0);
      return;
    }

    if (creditLimit === '') {
      setError('Enter a valid credit limit, or 0 for no limit.');
      return;
    }

    isSubmittingRef.current = true;
    setSubmitting(true);

    try {
      const numBalance = parseFloat(openingBalance) || 0;
      const isGstEnabled = isGstEligible ? gstApplicable === 'Applicable' : true;
      const finalHsnSac = (isGstEligible && isGstEnabled) || ledgerContextType === 'TAX' ? hsnSacCode.trim() : '';

      const isUntypedLedger = !isEditing || !ledger.accountType || ledger.accountType === 'General Ledger';

      const payload = {
        name: name.trim(),
        alias: alias.trim(),
        group: groupId,
        branch: branchId || null,
        openingBalance: numBalance,
        ...(isEditing ? {} : { autoGenerateCode: true }),
        ...(partyType && isUntypedLedger ? { accountType: partyType } : {}),
        openingBalanceType,
        description: description.trim(),
        isActive,
        mailingDetails: {
          name: mailingName.trim() || name.trim(),
          contactPerson: contactPerson.trim(),
          address: address.trim(),
          country: country.trim() || 'India',
          state: state.trim(),
          city: city.trim(),
          pincode: pincode.trim(),
          phone: phone.trim(),
          mobile: mobile.trim(),
          email: email.trim().toLowerCase(),
          website: website.trim(),
        },
        taxDetails: {
          legalName: legalName.trim(),
          tradeName: tradeName.trim(),
          panNumber: panNumber.trim().toUpperCase(),
          gstin: gstRegistrationType === 'Unregistered' ? '' : gstin.trim().toUpperCase(),
          gstRegistrationType,
          taxType: ledgerContextType === 'TAX'
            ? taxType
            : (isGstEligible && isGstEnabled ? 'GST' : 'Not Applicable'),
          taxSubtype: ledgerContextType === 'TAX'
            ? taxSubtype.trim()
            : (isGstEligible && isGstEnabled ? supplyType : ''),
          taxRate: ledgerContextType === 'TAX'
            ? Math.max(0, parseFloat(taxRate) || 0)
            : (isGstEligible && isGstEnabled ? Math.max(0, parseFloat(taxRate) || 0) : 0),
          roundingMethod: ledgerContextType === 'TAX' ? roundingMethod : 'Not Applicable',
          roundingLimit: ledgerContextType === 'TAX' ? Math.max(0, parseInt(roundingLimit, 10) || 1) : 1,
        },
        bankingDetails: {
          accountHolderName: accountHolderName.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: ifscCode.trim().toUpperCase(),
          bankName: bankName.trim(),
          branchName: branchName.trim(),
          bsrCode: bsrCode.trim(),
          enableChequePrinting,
          chequeBookName: chequeBookName.trim(),
          chequeFrom: chequeFrom.trim(),
          chequeTo: chequeTo.trim(),
        },
        maintainBalancesBillByBill,
        defaultCreditPeriod: Math.max(0, parseInt(defaultCreditPeriod, 10) || 0),
        creditLimit: parseFloat(creditLimit) || 0,
        creditLimitAction,
        allowCreditOverride,
        costCentresApplicable,
        hsnSacCode: finalHsnSac,
      };

      let savedLedger;
      let warnings = [];
      if (isEditing) {
        const res = await updateLedger(companyId, ledger._id, payload);
        warnings = res.warnings || [];
        savedLedger = res.data?.ledger || res.ledger;
      } else {
        const res = await createLedger(companyId, payload);
        savedLedger = res.data?.ledger || res.ledger;
      }

      notify.success(
        `Ledger "${savedLedger?.name || name.trim()}" ${isEditing ? 'updated' : 'created'} successfully.`,
        { title: isEditing ? 'Ledger Updated' : 'Ledger Created' }
      );
      if (warnings.length > 0) notify.warning(warnings.join(' '), { duration: 12000 });
      if (onSaved) onSaved(savedLedger);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Operation failed');
    } finally {
      setSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (currentStep < activeSteps.length - 1) {
      handleNext(e);
    } else {
      handleSubmit(e);
    }
  };

  const renderGstDetailsCard = (categoryLabel = 'expense') => {
    const isAsset = categoryLabel === 'asset';
    return (
      <div
        style={{
          padding: '1.25rem',
          backgroundColor: '#ffffff',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e3a8a', fontWeight: 600, fontSize: '0.9rem' }}>
            <Shield size={18} />
            <span>Statutory / GST Details</span>
          </div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Statutory Details</span>
        </div>

        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
            Is GST Applicable?
          </label>
          <select
            className="form-select"
            value={gstApplicable}
            onChange={(e) => setGstApplicable(e.target.value)}
            style={{ height: '40px' }}
          >
            <option value="Not Applicable">
              {isAsset
                ? 'Not Applicable (Standard asset — No GST/HSN required)'
                : 'Not Applicable (Standard expense — No GST/HSN required)'}
            </option>
            <option value="Applicable">Applicable (Configure HSN/SAC & GST Rates)</option>
          </select>
        </div>

        {gstApplicable === 'Not Applicable' ? (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#f8fafc',
              borderRadius: 6,
              border: '1px solid #e2e8f0',
              fontSize: '0.8rem',
              color: '#64748b',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Info size={16} style={{ color: '#3b82f6', flexShrink: 0 }} />
            <span>
              {isAsset
                ? 'GST and HSN/SAC codes are not tracked for this asset ledger. Standard accounting journal and voucher entries will apply.'
                : 'GST and HSN/SAC codes are not tracked for this expense ledger. Standard accounting journal and voucher entries will apply.'}
            </span>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              columnGap: '1rem',
              rowGap: '0.85rem',
              padding: '1rem',
              backgroundColor: '#f8fafc',
              borderRadius: 6,
              border: '1px solid #e2e8f0',
            }}
          >
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                HSN / SAC Code
              </label>
              <input
                type="text"
                className="form-input"
                placeholder={isAsset ? 'e.g., 8471 for Computers / Equipment' : 'e.g., 998311 for Services, 8471 for Goods'}
                value={hsnSacCode}
                onChange={(e) => setHsnSacCode(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                Type of Supply
              </label>
              <select
                className="form-select"
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value)}
                style={{ height: '38px' }}
              >
                <option value="Goods">Goods</option>
                <option value="Services">Services</option>
              </select>
            </div>

            <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                Applicable GST Rate (%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                className="form-input"
                placeholder="e.g., 18, 12, 5"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
              />
              <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                {isAsset
                  ? 'Auto-applied when recording capital asset purchases with input tax credit (CGST+SGST or IGST).'
                  : 'Auto-applied when recording expenses or purchasing services with input tax credit.'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  };

  if (!isOpen) return null;

  // Format group options for SearchableSelect
  const groupOptions = groups.map((g) => ({
    label: `${g.name} (${g.nature}${g.parent ? ` — under ${g.parent.name || ''}` : ''})`,
    value: g._id,
  }));

  const activeStepConfig = activeSteps[currentStep] || activeSteps[0];
  const ActiveStepIcon = activeStepConfig?.icon || FileText;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Alter Ledger — ${ledger.name}` : 'Create Ledger'}
      maxWidth="780px"
    >
      <form
        onSubmit={handleFormSubmit}
        style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}
      >
        {/* Stepper Header (Pinned at top of modal content) */}
        <div
          style={{
            padding: '1rem 1.5rem 0.85rem',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            flexShrink: 0,
          }}
        >
          {/* Stepper Steps Row */}
          <div style={{ display: 'flex', alignItems: 'center', width: '100%', position: 'relative' }}>
            {activeSteps.map((s, idx) => {
              const isCompleted = idx < currentStep;
              const isActiveStep = idx === currentStep;
              const isUpcoming = idx > currentStep;

              return (
                <React.Fragment key={s.id}>
                  <div
                    onClick={() => handleStepClick(idx)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      cursor: idx <= currentStep || !error ? 'pointer' : 'default',
                      userSelect: 'none',
                      zIndex: 2,
                    }}
                    title={isCompleted ? `Go back to ${s.title}` : s.title}
                  >
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        transition: 'all 0.2s ease',
                        backgroundColor: isCompleted ? '#10b981' : isActiveStep ? '#2563eb' : '#f8fafc',
                        color: isCompleted || isActiveStep ? '#ffffff' : '#64748b',
                        border: isUpcoming ? '1.5px solid #cbd5e1' : 'none',
                        boxShadow: isActiveStep ? '0 0 0 3px rgba(37, 99, 235, 0.2)' : 'none',
                      }}
                    >
                      {isCompleted ? <Check size={16} strokeWidth={2.5} /> : idx + 1}
                    </div>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        marginTop: 6,
                        fontWeight: isActiveStep ? 700 : isCompleted ? 600 : 500,
                        color: isActiveStep ? '#1d4ed8' : isCompleted ? '#059669' : '#64748b',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {s.shortTitle}
                    </span>
                  </div>

                  {idx < activeSteps.length - 1 && (
                    <div
                      style={{
                        flex: 1,
                        height: 2,
                        margin: '0 8px',
                        marginBottom: 20,
                        backgroundColor: idx < currentStep ? '#10b981' : '#e2e8f0',
                        transition: 'background-color 0.3s ease',
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Active Step Title & Description with Ledger Context Badge */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: '0.85rem',
              paddingTop: '0.75rem',
              borderTop: '1px solid #f1f5f9',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  backgroundColor: '#eff6ff',
                  color: '#2563eb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ActiveStepIcon size={16} />
              </div>
              <div>
                <h4 style={{ margin: 0, fontSize: '0.925rem', fontWeight: 700, color: '#1e293b' }}>
                  Step {currentStep + 1}: {activeStepConfig.title}
                </h4>
                <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                  {activeStepConfig.description}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {selectedGroupDoc && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                    backgroundColor: NATURE_COLORS[selectedGroupDoc.nature]?.bg || '#f1f5f9',
                    color: NATURE_COLORS[selectedGroupDoc.nature]?.text || '#475569',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  {ledgerContextType === 'PARTY'
                    ? 'Party Ledger'
                    : ledgerContextType === 'BANK'
                    ? 'Bank Account'
                    : ledgerContextType === 'TAX'
                    ? 'Duties & Taxes'
                    : selectedGroupDoc.nature}
                </span>
              )}
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: '#2563eb',
                  backgroundColor: '#eff6ff',
                  padding: '2px 8px',
                  borderRadius: 12,
                  border: '1px solid #dbeafe',
                  whiteSpace: 'nowrap',
                }}
              >
                Step {currentStep + 1} of {activeSteps.length}
              </span>
            </div>
          </div>
        </div>

        {/* Modal Body with Step Content */}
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

          {groupChangeNotice && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0.65rem 1rem',
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 6,
                color: '#1d4ed8',
                fontSize: '0.825rem',
                marginBottom: '1rem',
              }}
            >
              <Info size={15} />
              <span>{groupChangeNotice}</span>
            </div>
          )}

          {/* ======================================================== */}
          {/* STEP 1 (ALL TYPES): BASIC DETAILS                        */}
          {/* ======================================================== */}
          {currentStep === 0 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
                padding: '1.25rem',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              {/* Ledger Name - Spans full width */}
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Ledger Name <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., Raw Material Purchases, SBI Current A/c, HDFC Bank"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!mailingName || mailingName === name) {
                      setMailingName(e.target.value);
                    }
                  }}
                  required
                  autoFocus
                />
              </div>

              {/* Alias */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Alias</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Short name or abbreviation"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                />
              </div>

              {/* Code */}
              <AutoCodeField
                label="Ledger Code"
                value={code}
                loading={codeLoading}
                isEditing={isEditing}
                required={false}
                hint="Company-level shared ledger code (e.g. ACC-001)"
              />

              {/* Accounting Group (Under) - Spans full width */}
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Under (Accounting Group) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <SearchableSelect
                  options={groupOptions}
                  value={groupId}
                  onChange={handleGroupChange}
                  placeholder={loadingGroups ? 'Loading groups...' : 'Select or search accounting group...'}
                  searchPlaceholder="Search group by name, nature..."
                  disabled={loadingGroups}
                />
                {selectedGroupDoc && (
                  <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', flexWrap: 'wrap' }}>
                    <span style={{ color: '#64748b' }}>Nature:</span>
                    <span
                      style={{
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 4,
                        backgroundColor: NATURE_COLORS[selectedGroupDoc.nature]?.bg,
                        color: NATURE_COLORS[selectedGroupDoc.nature]?.text,
                      }}
                    >
                      {selectedGroupDoc.nature}
                    </span>
                    {selectedGroupDoc.affectsGrossProfit && (
                      <span style={{ color: '#b91c1c', fontWeight: 600 }}>• Affects Gross Profit</span>
                    )}
                    {selectedGroupDoc.isSubLedger && (
                      <span style={{ color: '#047857', fontWeight: 600 }}>• Sub-Ledger Behavior</span>
                    )}
                  </div>
                )}
              </div>

              {branches.length > 0 && (
                <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                    Branch Mapping
                  </label>
                  <select
                    className="form-select"
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    style={{ height: '38px' }}
                  >
                    <option value="">Head Office / Global (All Branches)</option>
                    {branches.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name} ({b.code || 'BR'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Opening Balance with Dr/Cr toggle */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Opening Balance Amount (₹)
                </label>
                <AmountInput
                  className="form-input"
                  placeholder="0.00"
                  value={openingBalance}
                  onChange={setOpeningBalance}
                />
              </div>

              {/* Dr/Cr Selector */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Balance Nature (Dr / Cr)
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', height: '40px' }}>
                  <button
                    type="button"
                    onClick={() => setOpeningBalanceType('Dr')}
                    style={{
                      flex: 1,
                      height: '40px',
                      borderRadius: 6,
                      border: openingBalanceType === 'Dr' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                      backgroundColor: openingBalanceType === 'Dr' ? '#eff6ff' : '#ffffff',
                      color: openingBalanceType === 'Dr' ? '#1d4ed8' : '#64748b',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.875rem',
                    }}
                  >
                    Dr (Debit)
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpeningBalanceType('Cr')}
                    style={{
                      flex: 1,
                      height: '40px',
                      borderRadius: 6,
                      border: openingBalanceType === 'Cr' ? '2px solid #059669' : '1px solid #cbd5e1',
                      backgroundColor: openingBalanceType === 'Cr' ? '#ecfdf5' : '#ffffff',
                      color: openingBalanceType === 'Cr' ? '#047857' : '#64748b',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.875rem',
                    }}
                  >
                    Cr (Credit)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* BANK CONTEXT: STEP 2 (BANKING CONFIGURATION)             */}
          {/* ======================================================== */}
          {ledgerContextType === 'BANK' && currentStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#f8fafc',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '1rem', color: '#1e3a8a', fontWeight: 600, fontSize: '0.9rem' }}>
                  <CreditCard size={18} />
                  <span>Bank Account Particulars</span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    columnGap: '1rem',
                    rowGap: '1rem',
                  }}
                >
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Account Holder Name</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., Acme Corp Ltd"
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Bank Name</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., State Bank of India, HDFC"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Account Number</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Full account number"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>IFSC Code</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., SBIN0001234"
                      maxLength={11}
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Branch Name</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., Nariman Point, Mumbai"
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>BSR Code</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="7-digit Basic Statistical Return code"
                      maxLength={7}
                      value={bsrCode}
                      onChange={(e) => setBsrCode(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Cheque Book Configuration Card */}
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#0f172a', fontWeight: 600, fontSize: '0.875rem' }}>
                    <FileText size={16} style={{ color: '#2563eb' }} />
                    <span>Cheque Book & Cheque Printing Configuration</span>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={enableChequePrinting}
                      onChange={(e) => setEnableChequePrinting(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Enable Cheque Printing</span>
                  </label>
                </div>

                {enableChequePrinting && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                      columnGap: '1rem',
                      rowGap: '0.75rem',
                      padding: '0.85rem',
                      backgroundColor: '#f8fafc',
                      borderRadius: 6,
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>Cheque Book Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g., Book 1"
                        value={chequeBookName}
                        onChange={(e) => setChequeBookName(e.target.value)}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>From Number</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g., 000101"
                        value={chequeFrom}
                        onChange={(e) => setChequeFrom(e.target.value)}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>To Number</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g., 000200"
                        value={chequeTo}
                        onChange={(e) => setChequeTo(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* PARTY CONTEXT: STEP 2 (MAILING & CONTACT)                */}
          {/* ======================================================== */}
          {ledgerContextType === 'PARTY' && currentStep === 1 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
                padding: '1.25rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Mailing Name</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Official party name for invoices and letters"
                  value={mailingName}
                  onChange={(e) => setMailingName(e.target.value)}
                />
                <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                  Defaults to ledger name if left blank
                </span>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Contact Person</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Name of primary contact"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Email Address</label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="e.g., accounts@party.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Mobile / Phone</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="10-digit mobile number"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Landline / Phone</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Phone with STD code"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Premises / Building & Street Address</label>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder="Plot / Office No, Building, Street, Area"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  style={{ minHeight: '64px' }}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Country</label>
                <input
                  type="text"
                  className="form-input"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>State / Region</label>
                <SearchableSelect
                  options={INDIAN_STATES}
                  value={state}
                  onChange={handleStateChange}
                  placeholder="Select State / UT..."
                  searchPlaceholder="Search 28 states & 8 UTs..."
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>City</label>
                <SearchableSelect
                  options={availableCities}
                  value={city}
                  onChange={setCity}
                  placeholder={state ? 'Select City...' : 'Select state first'}
                  disabledPlaceholder="Select state first"
                  disabled={!state}
                  searchPlaceholder="Search city..."
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>PIN / Postal Code</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="6-digit pincode"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* PARTY CONTEXT: STEP 3 (STATUTORY / GST)                  */}
          {/* ======================================================== */}
          {ledgerContextType === 'PARTY' && currentStep === 2 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
                padding: '1.25rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  GST Registration Applicability
                </label>
                <select
                  className="form-select"
                  value={gstRegistrationType === 'Unregistered' ? 'Not Applicable' : 'Applicable'}
                  onChange={(e) => {
                    if (e.target.value === 'Not Applicable') {
                      setGstRegistrationType('Unregistered');
                      setGstin('');
                    } else if (gstRegistrationType === 'Unregistered') {
                      setGstRegistrationType('Regular');
                    }
                  }}
                  style={{ height: '40px' }}
                >
                  <option value="Applicable">Applicable (GST Registered / Liable)</option>
                  <option value="Not Applicable">Not Applicable (Unregistered)</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>GST Registration Type</label>
                <select
                  className="form-select"
                  value={gstRegistrationType}
                  onChange={(e) => {
                    const nextReg = e.target.value;
                    setGstRegistrationType(nextReg);
                    if (nextReg === 'Unregistered') setGstin('');
                  }}
                  style={{ height: '40px' }}
                >
                  <option value="Regular">Regular</option>
                  <option value="Composition">Composition</option>
                  <option value="Consumer">Consumer</option>
                  <option value="Unregistered">Unregistered</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>GSTIN / UIN</label>
                <input
                  type="text"
                  className="form-input"
                  disabled={gstRegistrationType === 'Unregistered'}
                  placeholder={gstRegistrationType === 'Unregistered' ? 'Unregistered (Not applicable)' : 'e.g., 24AAAAA0000A1Z5'}
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => handlePartyGstinChange(e.target.value)}
                  style={gstRegistrationType === 'Unregistered' ? { backgroundColor: '#f1f5f9' } : {}}
                />
                <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: 4 }}>
                  Format: 2 state digits + 10 PAN chars + entity code + &lsquo;Z&rsquo; + checksum
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Party State (Place of Supply)</label>
                <SearchableSelect
                  options={INDIAN_STATES}
                  value={state}
                  onChange={handleStateChange}
                  placeholder="Select State / UT..."
                  searchPlaceholder="Search 28 states & 8 UTs..."
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>PAN / IT No.</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., ABCDE1234F"
                  maxLength={10}
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Legal Name (as per GST)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Registered business entity name"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Trade Name</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Optional trade / brand name"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* PARTY CONTEXT: STEP 4 (CREDIT TERMS & BILL-BY-BILL)      */}
          {/* ======================================================== */}
          {ledgerContextType === 'PARTY' && currentStep === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e3a8a', fontWeight: 600, fontSize: '0.9rem' }}>
                  <Sliders size={18} />
                  <span>Bill-by-Bill Settlement & Credit Controls</span>
                </div>

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={maintainBalancesBillByBill}
                      onChange={(e) => setMaintainBalancesBillByBill(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Maintain Balances Bill-by-Bill (Bill-wise Accounting)</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 4 }}>
                    Tracks invoice-by-invoice receivables / payables, aging, and bill settlement references.
                  </div>
                </div>

                {maintainBalancesBillByBill && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '1rem', rowGap: '1rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                        Default Credit Period (Days)
                      </label>
                      <input
                        type="number"
                        min="0"
                        className="form-input"
                        placeholder="e.g., 30"
                        value={defaultCreditPeriod}
                        onChange={(e) => setDefaultCreditPeriod(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                        Credit Limit Amount (₹)
                      </label>
                      <AmountInput
                        className="form-input"
                        placeholder="e.g., 500000 (0 for no limit)"
                        value={creditLimit}
                        onChange={setCreditLimit}
                      />
                    </div>
                  </div>
                )}

                {maintainBalancesBillByBill && Number(creditLimit) > 0 && (
                  <CreditLimitRules
                    action={creditLimitAction}
                    onActionChange={setCreditLimitAction}
                    allowOverride={allowCreditOverride}
                    onAllowOverrideChange={setAllowCreditOverride}
                  />
                )}

                {/* Optional Vendor/Customer Payout Banking Particulars */}
                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem' }}>
                  <button
                    type="button"
                    onClick={() => setShowOptionalBanking(!showOptionalBanking)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.825rem',
                      fontWeight: 600,
                      color: '#2563eb',
                      padding: 0,
                    }}
                  >
                    <CreditCard size={15} />
                    <span>{showOptionalBanking ? 'Hide Payout Bank Details' : 'Add Optional Payout Bank Details (For Direct Settlements)'}</span>
                    {showOptionalBanking ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>

                  {showOptionalBanking && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        columnGap: '1rem',
                        rowGap: '0.75rem',
                        marginTop: '0.85rem',
                        padding: '0.85rem',
                        backgroundColor: '#f8fafc',
                        borderRadius: 6,
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>Bank Name</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g., HDFC Bank"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>Bank A/c Number</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Account number"
                          value={accountNumber}
                          onChange={(e) => setAccountNumber(e.target.value)}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>IFSC Code</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g., HDFC0001234"
                          maxLength={11}
                          value={ifscCode}
                          onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>Branch Name</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g., Fort Branch"
                          value={branchName}
                          onChange={(e) => setBranchName(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Active Ledger</span>
                  </label>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                    Notes / Description
                  </label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    placeholder="Optional remarks or credit rating notes"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    style={{ minHeight: '64px' }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* TAX CONTEXT: STEP 2 (TAX & RATE SETUP)                   */}
          {/* ======================================================== */}
          {ledgerContextType === 'TAX' && currentStep === 1 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
                padding: '1.25rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Type of Duty / Tax <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select
                  className="form-select"
                  value={taxType}
                  onChange={(e) => setTaxType(e.target.value)}
                  style={{ height: '40px' }}
                >
                  <option value="GST">GST (Goods & Services Tax)</option>
                  <option value="TDS">TDS (Tax Deducted at Source)</option>
                  <option value="TCS">TCS (Tax Collected at Source)</option>
                  <option value="Other">Others</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Tax Component / Subtype
                </label>
                <select
                  className="form-select"
                  value={taxSubtype}
                  onChange={(e) => setTaxSubtype(e.target.value)}
                  style={{ height: '40px' }}
                >
                  <option value="CGST">Central Tax (CGST)</option>
                  <option value="SGST">State / UT Tax (SGST / UTGST)</option>
                  <option value="IGST">Integrated Tax (IGST)</option>
                  <option value="Cess">GST Cess</option>
                  <option value="TDS">TDS Deduction</option>
                  <option value="Other">Other Duty</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Percentage of Calculation / Rate (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  className="form-input"
                  placeholder="e.g., 9, 18, 28"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                />
                <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                  Used for auto-calculation in sales and purchase invoices
                </span>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Rounding Method
                </label>
                <select
                  className="form-select"
                  value={roundingMethod}
                  onChange={(e) => setRoundingMethod(e.target.value)}
                  style={{ height: '40px' }}
                >
                  <option value="Normal Rounding">Normal Rounding (to nearest limit)</option>
                  <option value="Upward Rounding">Upward Rounding (Ceil)</option>
                  <option value="Downward Rounding">Downward Rounding (Floor)</option>
                  <option value="Not Applicable">Not Applicable</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Rounding Limit (₹)
                </label>
                <input
                  type="number"
                  min="1"
                  className="form-input"
                  value={roundingLimit}
                  onChange={(e) => setRoundingLimit(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  HSN / SAC Code (Optional)
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., 998311"
                  value={hsnSacCode}
                  onChange={(e) => setHsnSacCode(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* EXPENSE / INCOME CONTEXT: STEP 2 (ACCOUNTING SETTINGS)   */}
          {/* ======================================================== */}
          {(ledgerContextType === 'EXPENSE' || ledgerContextType === 'INCOME') && currentStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Card 1: Revenue & Accounting Controls */}
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e3a8a', fontWeight: 600, fontSize: '0.9rem' }}>
                  <Sliders size={18} />
                  <span>Revenue & Accounting Controls</span>
                </div>

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={costCentresApplicable}
                      onChange={(e) => setCostCentresApplicable(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Cost Centres are Applicable</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 4 }}>
                    Enables allocating voucher amounts to cost centres or revenue departments.
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                    Financial Statement Rollup
                  </label>
                  <div style={{ fontSize: '0.825rem', padding: '0.55rem 0.75rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', color: '#334155' }}>
                    {selectedGroupDoc?.affectsGrossProfit ? 'Affects Gross Profit (Trading A/c)' : 'Affects Net Profit (Profit & Loss A/c)'}
                  </div>
                </div>
              </div>

              {/* Card 2: Statutory & GST Details */}
              {renderGstDetailsCard(ledgerContextType === 'INCOME' ? 'income' : 'expense')}
            </div>
          )}

          {/* ======================================================== */}
          {/* GENERAL CONTEXT: STEP 2 (ACCOUNTING SETTINGS)            */}
          {/* ======================================================== */}
          {ledgerContextType === 'GENERAL' && currentStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e3a8a', fontWeight: 600, fontSize: '0.9rem' }}>
                  <Sliders size={18} />
                  <span>General Accounting Controls</span>
                </div>

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={costCentresApplicable}
                      onChange={(e) => setCostCentresApplicable(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Cost Centres are Applicable</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 4 }}>
                    Allows allocation of voucher items to cost categories and cost centres.
                  </div>
                </div>

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={maintainBalancesBillByBill}
                      onChange={(e) => setMaintainBalancesBillByBill(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Maintain Balances Bill-by-Bill</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 4 }}>
                    Applicable for loans, deposits, and referenced liability tracking.
                  </div>
                </div>
              </div>

              {/* Card 2: Statutory & GST Details (Enabled for Fixed Assets / Asset Ledgers) */}
              {isAssetLedger && renderGstDetailsCard('asset')}
            </div>
          )}

          {/* ======================================================== */}
          {/* FINAL STEP (FOR BANK, TAX, EXPENSE, INCOME, GENERAL)     */}
          {/* ======================================================== */}
          {currentStep === activeSteps.length - 1 && ledgerContextType !== 'PARTY' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e3a8a', fontWeight: 600, fontSize: '0.9rem' }}>
                  <Sliders size={18} />
                  <span>Ledger Status & Narration</span>
                </div>

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Active Ledger</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 4 }}>
                    Inactive ledgers are excluded from voucher entry selectors while preserving historical accounting records.
                  </div>
                </div>

                {/* Optional Mailing Section for Non-Party Ledgers */}
                {(ledgerContextType === 'EXPENSE' || ledgerContextType === 'INCOME' || ledgerContextType === 'GENERAL') && (
                  <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem' }}>
                    <button
                      type="button"
                      onClick={() => setShowOptionalMailing(!showOptionalMailing)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.825rem',
                        fontWeight: 600,
                        color: '#2563eb',
                        padding: 0,
                      }}
                    >
                      <MapPin size={15} />
                      <span>{showOptionalMailing ? 'Hide Optional Mailing Address' : 'Add Optional Address Details (e.g. Branch / Property Location)'}</span>
                      {showOptionalMailing ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>

                    {showOptionalMailing && (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                          columnGap: '1rem',
                          rowGap: '0.75rem',
                          marginTop: '0.85rem',
                          padding: '0.85rem',
                          backgroundColor: '#f8fafc',
                          borderRadius: 6,
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                          <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>Address</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="Premises / Location"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                          />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>State</label>
                          <SearchableSelect
                            options={INDIAN_STATES}
                            value={state}
                            onChange={handleStateChange}
                            placeholder="Select State..."
                          />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 600 }}>City</label>
                          <SearchableSelect
                            options={availableCities}
                            value={city}
                            onChange={setCity}
                            placeholder={state ? 'Select City...' : 'Select state first'}
                            disabled={!state}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                    Notes / Description
                  </label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    placeholder="Optional internal remarks or accounting notes"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    style={{ minHeight: '64px' }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer (Pinned with navigation buttons) */}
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
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {currentStep > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePrev}
                disabled={submitting}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <ArrowLeft size={15} /> Previous
              </button>
            )}
            {currentStep < activeSteps.length - 1 ? (
              <button
                key="btn-next"
                type="button"
                className="btn btn-primary"
                onClick={handleNext}
                disabled={submitting}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                Next <ArrowRight size={15} />
              </button>
            ) : (
              <button
                key="btn-save"
                type="button"
                className="btn btn-primary"
                onClick={handleSubmit}
                disabled={submitting}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Ledger'}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
