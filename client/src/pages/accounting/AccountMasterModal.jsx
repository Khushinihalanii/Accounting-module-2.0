import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import AmountInput from '../../components/common/AmountInput.jsx';
import CreditLimitRules from '../../components/common/CreditLimitRules.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { createLedger, updateLedger, getNextLedgerCode } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { branchesApi } from '../../api/branches.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { INDIAN_STATES } from '../../data/indiaLocations.js';
import { normalizeIndianState } from '../../utils/gstUtils.js';
import { notify } from '../../utils/notificationStore.js';
import { partyAccountType } from '../../utils/partyLedger.js';
import { INVALID_AMOUNT_MESSAGE, hasInvalidAmount } from '../../utils/voucherEntry.js';
import {
  FileText,
  FolderTree,
  Coins,
  Mail,
  Receipt,
  Landmark,
  Sparkles,
  AlertTriangle,
  Check,
  ChevronRight,
  ChevronLeft,
  Shield,
  HelpCircle,
  Building,
  CreditCard,
  User,
  Info,
} from 'lucide-react';

const ACCOUNT_TYPES = [
  'General Ledger',
  'Customer',
  'Vendor',
  'Bank',
  'Cash',
  'Employee',
  'Other',
];

const GST_REG_TYPES = [
  'Regular',
  'Composition',
  'Consumer',
  'Unregistered',
  'Unknown',
];

const BANK_ACCOUNT_TYPES = [
  'Savings',
  'Current',
  'Cash Credit',
  'Overdraft',
  'Other',
];

const TABS = [
  { id: 1, key: 'general', title: 'General Info', icon: FileText, subtitle: 'Name, Type & Group' },
  { id: 2, key: 'mapping', title: 'Group Mapping', icon: FolderTree, subtitle: 'Consolidation & Rollups' },
  { id: 3, key: 'accounting', title: 'Balances & Terms', icon: Coins, subtitle: 'Limits & Balances' },
  { id: 4, key: 'communication', title: 'Communication', icon: Mail, subtitle: 'Contact & Addresses' },
  { id: 5, key: 'tax', title: 'Tax & Statutory', icon: Receipt, subtitle: 'GST, PAN & TDS' },
  { id: 6, key: 'banking', title: 'Banking Details', icon: Landmark, subtitle: 'Account & Cheques' },
];

export default function AccountMasterModal({
  isOpen,
  onClose,
  companyId: propCompanyId,
  account = null,
  existingGroups = [],
  existingBranches = [],
  onSuccess,
}) {
  const { selectedCompany } = useCompany();
  const companyId = propCompanyId || selectedCompany?._id;

  const isEditing = !!account;

  const [activeTab, setActiveTab] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingCode, setLoadingCode] = useState(false);
  const [error, setError] = useState('');

  useSyncNotification(error, 'error', 'Account Master Validation');

  // Dropdown lists
  const [groups, setGroups] = useState([]);
  const [branches, setBranches] = useState([]);

  // ----------------------------------------------------
  // TAB 1: GENERAL INFORMATION
  // ----------------------------------------------------
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [accountType, setAccountType] = useState('General Ledger');
  const [group, setGroup] = useState('');
  const [branch, setBranch] = useState('');
  const [isActive, setIsActive] = useState(true);

  // ----------------------------------------------------
  // TAB 2: GROUP MAPPING
  // ----------------------------------------------------
  const [creditGroup, setCreditGroup] = useState('');
  const [debitGroup, setDebitGroup] = useState('');
  const [consolidationDebitGroup, setConsolidationDebitGroup] = useState('');
  const [consolidationCreditGroup, setConsolidationCreditGroup] = useState('');

  // ----------------------------------------------------
  // TAB 3: ACCOUNT INFORMATION (BALANCES & TERMS)
  // ----------------------------------------------------
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingBalanceType, setOpeningBalanceType] = useState('Dr');
  const [maintainBalancesBillByBill, setMaintainBalancesBillByBill] = useState(false);
  const [creditLimit, setCreditLimit] = useState('0');
  const [creditLimitAction, setCreditLimitAction] = useState('warning');
  const [allowCreditOverride, setAllowCreditOverride] = useState(true);
  const [defaultCreditPeriod, setDefaultCreditPeriod] = useState('0');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [costCentresApplicable, setCostCentresApplicable] = useState(false);
  const [description, setDescription] = useState('');

  // ----------------------------------------------------
  // TAB 4: COMMUNICATION DETAILS
  // ----------------------------------------------------
  const [contactPerson, setContactPerson] = useState('');
  const [mobile, setMobile] = useState('');
  const [alternateNumber, setAlternateNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [country, setCountry] = useState('India');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');

  // ----------------------------------------------------
  // TAB 5: TAX & STATUTORY
  // ----------------------------------------------------
  const [gstRegistrationType, setGstRegistrationType] = useState('Unregistered');
  const [gstin, setGstin] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [isTdsApplicable, setIsTdsApplicable] = useState(false);
  const [tdsSection, setTdsSection] = useState('');
  const [hsnSacCode, setHsnSacCode] = useState('');
  const [taxType, setTaxType] = useState('Not Applicable');
  const [taxSubtype, setTaxSubtype] = useState('');
  const [taxRate, setTaxRate] = useState('0');
  const [gstApplicable, setGstApplicable] = useState('Not Applicable');
  const [supplyType, setSupplyType] = useState('Goods');

  // ----------------------------------------------------
  // TAB 6: BANKING DETAILS
  // ----------------------------------------------------
  const [bankName, setBankName] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [bsrCode, setBsrCode] = useState('');
  const [bankAccountType, setBankAccountType] = useState('');
  const [enableChequePrinting, setEnableChequePrinting] = useState(false);
  const [chequeBookName, setChequeBookName] = useState('');
  const [chequeFrom, setChequeFrom] = useState('');
  const [chequeTo, setChequeTo] = useState('');

  // Load Groups and Branches
  useEffect(() => {
    if (existingGroups && existingGroups.length > 0) {
      setGroups(existingGroups);
    }
    if (existingBranches && existingBranches.length > 0) {
      setBranches(existingBranches);
    }

    if (!companyId || !isOpen) return;

    if (!existingGroups || existingGroups.length === 0) {
      accountingGroupsApi.list(companyId, { limit: 1000 })
        .then((res) => {
          if (res?.groups) setGroups(res.groups);
          else if (Array.isArray(res)) setGroups(res);
        })
        .catch((err) => console.warn('Failed to load accounting groups:', err.message));
    }

    if (!existingBranches || existingBranches.length === 0) {
      branchesApi.listByCompany(companyId)
        .then((res) => {
          if (res?.branches) setBranches(res.branches);
          else if (Array.isArray(res)) setBranches(res);
        })
        .catch((err) => console.warn('Failed to load branches:', err.message));
    }
  }, [companyId, isOpen, existingGroups, existingBranches]);

  // Auto fetch next sequential code
  const fetchNextCode = async (targetType = accountType) => {
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await getNextLedgerCode(companyId, { accountType: targetType });
      if (res?.nextCode) {
        setCode(res.nextCode);
      }
    } catch (err) {
      console.warn('Could not auto-fetch ledger code:', err.message);
    } finally {
      setLoadingCode(false);
    }
  };

  // Populate or reset form state
  useEffect(() => {
    if (!isOpen) return;

    setActiveTab(1);
    setError('');

    if (account) {
      setCode(account.code || '');
      setName(account.name || '');
      setAlias(account.alias || '');
      setAccountType(account.accountType || 'General Ledger');
      setGroup(account.group?._id || account.group || '');
      setBranch(account.branch?._id || account.branch || '');
      setIsActive(account.isActive !== false);

      // Group Mapping
      setCreditGroup(account.groupMapping?.creditGroup?._id || account.groupMapping?.creditGroup || '');
      setDebitGroup(account.groupMapping?.debitGroup?._id || account.groupMapping?.debitGroup || '');
      setConsolidationDebitGroup(account.groupMapping?.consolidationDebitGroup?._id || account.groupMapping?.consolidationDebitGroup || '');
      setConsolidationCreditGroup(account.groupMapping?.consolidationCreditGroup?._id || account.groupMapping?.consolidationCreditGroup || '');

      // Account Info
      setOpeningBalance(String(account.openingBalance ?? 0));
      setOpeningBalanceType(account.openingBalanceType || 'Dr');
      setMaintainBalancesBillByBill(Boolean(account.maintainBalancesBillByBill));
      setCreditLimit(String(account.creditLimit ?? 0));
      setCreditLimitAction(account.creditLimitAction || 'warning');
      setAllowCreditOverride(account.allowCreditOverride !== false);
      setDefaultCreditPeriod(String(account.defaultCreditPeriod ?? 0));
      setPaymentTerms(account.paymentTerms || '');
      setCostCentresApplicable(Boolean(account.costCentresApplicable));
      setDescription(account.description || '');

      // Communication
      setContactPerson(account.mailingDetails?.contactPerson || '');
      setMobile(account.mailingDetails?.mobile || '');
      setAlternateNumber(account.mailingDetails?.alternateNumber || '');
      setPhone(account.mailingDetails?.phone || '');
      setEmail(account.mailingDetails?.email || '');
      setWebsite(account.mailingDetails?.website || '');
      setAddress(account.mailingDetails?.address || '');
      setAddressLine2(account.mailingDetails?.addressLine2 || '');
      setCountry(account.mailingDetails?.country || 'India');
      const normState = normalizeIndianState(account.mailingDetails?.state || '', account.taxDetails?.gstin || '');
      setState(normState.name || account.mailingDetails?.state || '');
      setCity(account.mailingDetails?.city || '');
      setPincode(account.mailingDetails?.pincode || '');

      // Tax
      setGstRegistrationType(account.taxDetails?.gstRegistrationType || 'Unregistered');
      setGstin(account.taxDetails?.gstin || '');
      setPanNumber(account.taxDetails?.panNumber || '');
      setLegalName(account.taxDetails?.legalName || '');
      setTradeName(account.taxDetails?.tradeName || '');
      setIsTdsApplicable(Boolean(account.taxDetails?.isTdsApplicable));
      setTdsSection(account.taxDetails?.tdsSection || '');
      setHsnSacCode(account.hsnSacCode || '');
      setTaxType(account.taxDetails?.taxType || 'Not Applicable');
      setTaxSubtype(account.taxDetails?.taxSubtype || '');
      setTaxRate(String(account.taxDetails?.taxRate ?? 0));
      const existingTaxSub = (account.taxDetails?.taxSubtype || '').toLowerCase();
      const hasSupplyGst = Boolean(
        account.hsnSacCode ||
        (account.taxDetails?.taxType === 'GST' && !['cgst', 'sgst', 'igst', 'cess'].includes(existingTaxSub)) ||
        (parseFloat(account.taxDetails?.taxRate) > 0 && !['cgst', 'sgst', 'igst', 'cess'].includes(existingTaxSub))
      );
      setGstApplicable(hasSupplyGst ? 'Applicable' : 'Not Applicable');
      setSupplyType(existingTaxSub === 'services' ? 'Services' : 'Goods');

      // Banking
      setBankName(account.bankingDetails?.bankName || '');
      setAccountHolderName(account.bankingDetails?.accountHolderName || '');
      setAccountNumber(account.bankingDetails?.accountNumber || '');
      setIfscCode(account.bankingDetails?.ifscCode || '');
      setBranchName(account.bankingDetails?.branchName || '');
      setBsrCode(account.bankingDetails?.bsrCode || '');
      setBankAccountType(account.bankingDetails?.bankAccountType || '');
      setEnableChequePrinting(Boolean(account.bankingDetails?.enableChequePrinting));
      setChequeBookName(account.bankingDetails?.chequeBookName || '');
      setChequeFrom(account.bankingDetails?.chequeFrom || '');
      setChequeTo(account.bankingDetails?.chequeTo || '');
    } else {
      // New account form default
      setCode('');
      setName('');
      setAlias('');
      setAccountType('General Ledger');
      setGroup('');
      setBranch('');
      setIsActive(true);

      setCreditGroup('');
      setDebitGroup('');
      setConsolidationDebitGroup('');
      setConsolidationCreditGroup('');

      setOpeningBalance('0');
      setOpeningBalanceType('Dr');
      setMaintainBalancesBillByBill(false);
      setCreditLimit('0');
      setCreditLimitAction('warning');
      setAllowCreditOverride(true);
      setDefaultCreditPeriod('0');
      setPaymentTerms('');
      setCostCentresApplicable(false);
      setDescription('');

      setContactPerson('');
      setMobile('');
      setAlternateNumber('');
      setPhone('');
      setEmail('');
      setWebsite('');
      setAddress('');
      setAddressLine2('');
      setCountry('India');
      setState('');
      setCity('');
      setPincode('');

      setGstRegistrationType('Unregistered');
      setGstin('');
      setPanNumber('');
      setLegalName('');
      setTradeName('');
      setIsTdsApplicable(false);
      setTdsSection('');
      setHsnSacCode('');
      setTaxType('Not Applicable');
      setTaxSubtype('');
      setTaxRate('0');
      setGstApplicable('Not Applicable');
      setSupplyType('Goods');

      setBankName('');
      setAccountHolderName('');
      setAccountNumber('');
      setIfscCode('');
      setBranchName('');
      setBsrCode('');
      setBankAccountType('');
      setEnableChequePrinting(false);
      setChequeBookName('');
      setChequeFrom('');
      setChequeTo('');

      // Auto generate code for new account
      fetchNextCode('General Ledger');
    }
  }, [isOpen, account, companyId]);

  // Suggest Default Group based on Account Type
  const handleAccountTypeChange = (newType) => {
    setAccountType(newType);
    if (!isEditing) {
      fetchNextCode(newType);
    }

    // Default group heuristic if not already chosen
    if (!group && groups.length > 0) {
      if (newType === 'Customer') {
        const debtorsGroup = groups.find((g) => g.name.toLowerCase().includes('debtor'));
        if (debtorsGroup) setGroup(debtorsGroup._id);
      } else if (newType === 'Vendor') {
        const creditorsGroup = groups.find((g) => g.name.toLowerCase().includes('creditor'));
        if (creditorsGroup) setGroup(creditorsGroup._id);
      } else if (newType === 'Bank') {
        const bankGroup = groups.find((g) => g.name.toLowerCase().includes('bank accounts'));
        if (bankGroup) setGroup(bankGroup._id);
      } else if (newType === 'Cash') {
        const cashGroup = groups.find((g) => g.name.toLowerCase().includes('cash-in-hand'));
        if (cashGroup) setGroup(cashGroup._id);
      }
    }

    if (newType === 'Customer' || newType === 'Vendor') {
      setMaintainBalancesBillByBill(true);
    }
  };

  const handleGroupChange = (newGroupId) => {
    setGroup(newGroupId);
    const partyType = partyAccountType(groups, newGroupId);
    if (partyType && accountType === 'General Ledger') handleAccountTypeChange(partyType);
  };

  // Auto extract PAN and State from GSTIN if applicable
  const handleGstinChange = (val) => {
    const formatted = val.toUpperCase().trim();
    setGstin(formatted);
    if (formatted.length >= 2 && !state) {
      const inferred = normalizeIndianState('', formatted);
      if (inferred.name) {
        setState(inferred.name);
      }
    }
    if (formatted.length >= 12 && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}/.test(formatted)) {
      const extractedPan = formatted.substring(2, 12);
      if (!panNumber || panNumber === formatted.substring(2, 12)) {
        setPanNumber(extractedPan);
      }
    }
  };

  // Options for SearchableSelect
  const groupSelectOptions = useMemo(() => {
    return groups.map((g) => ({
      value: g._id,
      label: `${g.name} (${g.nature || 'Group'})`,
    }));
  }, [groups]);

  const branchSelectOptions = useMemo(() => {
    return [
      { value: '', label: 'Head Office / Global (All Branches)' },
      ...branches.map((b) => ({
        value: b._id,
        label: `${b.name} (${b.code || 'BR'})`,
      })),
    ];
  }, [branches]);

  // Determine if selected parent group is tax-related
  const isTaxGroup = useMemo(() => {
    if (!group || groups.length === 0) return false;
    const grp = groups.find((g) => g._id === group || g._id?.toString() === group?.toString());
    if (!grp) return false;
    const gName = (grp.name || '').toLowerCase();
    const gNature = (grp.nature || '').toLowerCase();
    return (
      gName.includes('tax') ||
      gName.includes('dut') ||
      gName.includes('gst') ||
      gName.includes('tds') ||
      gName.includes('tcs') ||
      gName.includes('cess') ||
      gName.includes('vat') ||
      gNature.includes('tax') ||
      Boolean(grp.isTaxLedger)
    );
  }, [group, groups]);

  // Determine if selected parent group is eligible for Purchase/Sales/Expense/Asset GST & HSN setup
  const isTradeOrExpenseOrAssetGroup = useMemo(() => {
    if (!group || groups.length === 0 || isTaxGroup) return false;
    const grp = groups.find((g) => g._id === group || g._id?.toString() === group?.toString());
    if (!grp) return false;
    const gName = (grp.name || '').toLowerCase();
    const gNature = (grp.nature || '').toLowerCase();
    if (gName.includes('cash') || gName.includes('bank') || gName.includes('debtor') || gName.includes('creditor')) {
      return false;
    }
    return (
      gNature === 'expenses' ||
      gNature === 'income' ||
      gNature === 'assets' ||
      gName.includes('purchase') ||
      gName.includes('sales') ||
      gName.includes('expense') ||
      gName.includes('income') ||
      gName.includes('asset')
    );
  }, [group, groups, isTaxGroup]);

  // Compute visible tabs dynamically according to Account Classification
  const visibleTabs = useMemo(() => {
    return [
      { id: 1, key: 'general', title: 'General Info', icon: FileText, subtitle: 'Name, Type & Group' },
      { id: 3, key: 'accounting', title: 'Balances & Terms', icon: Coins, subtitle: 'Limits & Balances' },
      ...(
        // Communication: Customer, Vendor, Employee, Other (or if existing data saved)
        ['Customer', 'Vendor', 'Employee', 'Other'].includes(accountType) ||
        (isEditing && Boolean(contactPerson || mobile || email || address || city || state || pincode))
          ? [{ id: 4, key: 'communication', title: 'Communication', icon: Mail, subtitle: 'Contact & Addresses' }]
          : []
      ),
      ...(
        // Tax & Statutory: Customer, Vendor, Employee, Other; or General Ledger (Duties & Taxes or Purchase/Sales/Expense/Asset)
        ['Customer', 'Vendor', 'Employee', 'Other'].includes(accountType) ||
        (accountType === 'General Ledger' && (isTaxGroup || isTradeOrExpenseOrAssetGroup)) ||
        (isEditing && Boolean(gstin || panNumber || hsnSacCode || (taxType && taxType !== 'Not Applicable') || parseFloat(taxRate) > 0 || tdsSection))
          ? [{ id: 5, key: 'tax', title: 'Tax & Statutory', icon: Receipt, subtitle: 'GST, PAN & HSN' }]
          : []
      ),
      ...(
        // Banking Details: Bank, Customer, Vendor, Employee (or if existing data saved)
        ['Bank', 'Customer', 'Vendor', 'Employee'].includes(accountType) ||
        (isEditing && Boolean(bankName || accountNumber || ifscCode))
          ? [{
              id: 6,
              key: 'banking',
              title: accountType === 'Bank' ? 'Banking Details' : ['Customer', 'Vendor'].includes(accountType) ? 'Party Bank Details' : 'Salary Bank Details',
              icon: Landmark,
              subtitle: accountType === 'Bank' ? 'Account & Cheques' : 'Remittance & Payouts',
            }]
          : []
      ),
      { id: 2, key: 'mapping', title: 'Advanced Settings', icon: FolderTree, subtitle: 'Consolidation & Mapping' },
    ];
  }, [
    accountType,
    isTaxGroup,
    isTradeOrExpenseOrAssetGroup,
    isEditing,
    contactPerson,
    mobile,
    email,
    address,
    city,
    state,
    pincode,
    gstin,
    panNumber,
    hsnSacCode,
    taxType,
    taxRate,
    tdsSection,
    bankName,
    accountNumber,
    ifscCode,
  ]);

  // Keep activeTab aligned with visibleTabs
  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [visibleTabs, activeTab]);

  const currentTabIndex = visibleTabs.findIndex((t) => t.id === activeTab);
  const prevTab = currentTabIndex > 0 ? visibleTabs[currentTabIndex - 1] : null;
  const nextTab = currentTabIndex >= 0 && currentTabIndex < visibleTabs.length - 1 ? visibleTabs[currentTabIndex + 1] : null;

  // Validation
  const validateCurrent = () => {
    if (!name.trim()) {
      setActiveTab(1);
      setError('Account Name is required.');
      return false;
    }
    if (!group) {
      setActiveTab(1);
      setError('Under Group is required. Please select an accounting group.');
      return false;
    }
    if (hasInvalidAmount()) {
      setError(INVALID_AMOUNT_MESSAGE);
      return false;
    }
    if (creditLimit === '') {
      setActiveTab(3);
      setError('Enter a valid credit limit, or 0 for no limit.');
      return false;
    }
    const bal = parseFloat(openingBalance);
    if (isNaN(bal) || bal < 0) {
      setActiveTab(3);
      setError('Opening balance must be a non-negative number.');
      return false;
    }
    setError('');
    return true;
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!validateCurrent()) return;

    setLoading(true);
    setError('');

    const isGeneralSupplyGst = accountType === 'General Ledger' && !isTaxGroup && isTradeOrExpenseOrAssetGroup;
    const effectiveTaxType = isGeneralSupplyGst
      ? (gstApplicable === 'Applicable' ? 'GST' : 'Not Applicable')
      : taxType;
    const effectiveTaxSubtype = isGeneralSupplyGst
      ? (gstApplicable === 'Applicable' ? supplyType : '')
      : taxSubtype.trim();
    const effectiveTaxRate = isGeneralSupplyGst
      ? (gstApplicable === 'Applicable' ? Math.max(0, parseFloat(taxRate) || 0) : 0)
      : Math.max(0, parseFloat(taxRate) || 0);
    const effectiveHsnSac = isGeneralSupplyGst && gstApplicable !== 'Applicable' ? '' : hsnSacCode.trim();

    const payload = {
      name: name.trim(),
      alias: alias.trim(),
      accountType,
      branch: branch || null,
      group,
      openingBalance: parseFloat(openingBalance) || 0,
      ...(isEditing ? {} : { autoGenerateCode: true }),
      openingBalanceType,
      maintainBalancesBillByBill: Boolean(maintainBalancesBillByBill),
      creditLimit: parseFloat(creditLimit) || 0,
      creditLimitAction,
      allowCreditOverride,
      defaultCreditPeriod: parseInt(defaultCreditPeriod, 10) || 0,
      paymentTerms: paymentTerms.trim(),
      costCentresApplicable: Boolean(costCentresApplicable),
      description: description.trim(),
      isActive: Boolean(isActive),
      groupMapping: {
        creditGroup: creditGroup || null,
        debitGroup: debitGroup || null,
        consolidationDebitGroup: consolidationDebitGroup || null,
        consolidationCreditGroup: consolidationCreditGroup || null,
      },
      mailingDetails: {
        name: name.trim(),
        contactPerson: contactPerson.trim(),
        mobile: mobile.trim(),
        alternateNumber: alternateNumber.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        website: website.trim(),
        address: address.trim(),
        addressLine2: addressLine2.trim(),
        country: country.trim() || 'India',
        state: state.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
      },
      taxDetails: {
        legalName: legalName.trim(),
        tradeName: tradeName.trim(),
        gstRegistrationType,
        gstin: gstRegistrationType === 'Unregistered' ? '' : gstin.trim().toUpperCase(),
        panNumber: panNumber.trim().toUpperCase(),
        isTdsApplicable: Boolean(isTdsApplicable),
        tdsSection: tdsSection.trim(),
        taxType: effectiveTaxType,
        taxSubtype: effectiveTaxSubtype,
        taxRate: effectiveTaxRate,
      },
      bankingDetails: {
        bankName: bankName.trim(),
        accountHolderName: accountHolderName.trim(),
        accountNumber: accountNumber.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
        branchName: branchName.trim(),
        bsrCode: bsrCode.trim(),
        bankAccountType,
        enableChequePrinting: Boolean(enableChequePrinting),
        chequeBookName: chequeBookName.trim(),
        chequeFrom: chequeFrom.trim(),
        chequeTo: chequeTo.trim(),
      },
      hsnSacCode: effectiveHsnSac,
    };

    try {
      if (isEditing) {
        const res = await updateLedger(companyId, account._id, payload);
        if (res?.warnings?.length > 0) notify.warning(res.warnings.join(' '), { duration: 12000 });
      } else {
        await createLedger(companyId, payload);
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save account master.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Account: ${account?.name || ''}` : 'Create Account Master'}
      maxWidth="840px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '520px' }}>
        {/* ======================================================== */}
        {/* TAB NAVIGATION BAR */}
        {/* ======================================================== */}
        <div
          style={{
            display: 'flex',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            overflowX: 'auto',
            padding: '0 0.5rem',
          }}
        >
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isCurrent = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setError('');
                  setActiveTab(tab.id);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0.75rem 1rem',
                  fontSize: '0.82rem',
                  fontWeight: isCurrent ? 700 : 500,
                  color: isCurrent ? '#2563eb' : '#64748b',
                  border: 'none',
                  borderBottom: isCurrent ? '2px solid #2563eb' : '2px solid transparent',
                  backgroundColor: isCurrent ? '#ffffff' : 'transparent',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease',
                }}
              >
                <Icon size={15} color={isCurrent ? '#2563eb' : '#64748b'} />
                <span>{tab.title}</span>
              </button>
            );
          })}
        </div>

        {/* ======================================================== */}
        {/* MODAL BODY */}
        {/* ======================================================== */}
        <div style={{ padding: '1.25rem 1.5rem', flex: 1, overflowY: 'auto' }}>
          {error && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '0.65rem 0.85rem',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.84rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* ---------------------------------------------------- */}
          {/* TAB 1: GENERAL INFORMATION */}
          {/* ---------------------------------------------------- */}
          {activeTab === 1 && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 2fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <AutoCodeField
                  label="Account Code"
                  value={code}
                  loading={loadingCode}
                  isEditing={isEditing}
                  required={!isEditing}
                  hint="Shared company-level ledger code"
                />

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label required">Account Name *</label>
                  <input
                    type="text"
                    className="form-input"
                    required
                    placeholder="e.g. Acme Corporation Pvt Ltd"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.5fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Alias / Abbreviation</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. ACME"
                    value={alias}
                    onChange={(e) => setAlias(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label required">Account Classification *</label>
                  <select
                    className="form-input"
                    value={accountType}
                    onChange={(e) => handleAccountTypeChange(e.target.value)}
                  >
                    {ACCOUNT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1.2fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label required">Under Group (Parent) *</label>
                  <SearchableSelect
                    options={groupSelectOptions}
                    value={group}
                    onChange={handleGroupChange}
                    placeholder="Search Accounting Group..."
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Branch Mapping</label>
                  <select
                    className="form-input"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  >
                    {branchSelectOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginTop: '1rem', padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                  />
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                    Active Account Status
                  </span>
                </label>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem', marginLeft: 24 }}>
                  Inactive accounts cannot be selected in new voucher postings but preserve all historic records.
                </div>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------- */}
          {/* TAB 2: ADVANCED SETTINGS / GROUP MAPPING */}
          {/* ---------------------------------------------------- */}
          {activeTab === 2 && (
            <div>
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  padding: '0.75rem 1rem',
                  borderRadius: 6,
                  color: '#334155',
                  fontSize: '0.82rem',
                  marginBottom: '1.25rem',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <FolderTree size={16} style={{ flexShrink: 0, marginTop: 2, color: '#475569' }} />
                <div>
                  <strong>Advanced Consolidation & Dual-Group Mapping (Optional):</strong> Configure advanced ledger mappings for multi-branch balance sheet consolidation and dual-balance position routing. All fields are completely optional; blank values will automatically inherit directly from the primary <strong>Under Group</strong>.
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Credit Group</label>
                  <SearchableSelect
                    options={groupSelectOptions}
                    value={creditGroup}
                    onChange={setCreditGroup}
                    placeholder="Select Credit Group (Optional)..."
                  />
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>
                    Routes balance when account position is on the Credit side.
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Debit Group</label>
                  <SearchableSelect
                    options={groupSelectOptions}
                    value={debitGroup}
                    onChange={setDebitGroup}
                    placeholder="Select Debit Group (Optional)..."
                  />
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>
                    Routes balance when account position is on the Debit side.
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Consolidation Debit Group</label>
                  <SearchableSelect
                    options={groupSelectOptions}
                    value={consolidationDebitGroup}
                    onChange={setConsolidationDebitGroup}
                    placeholder="Select Consolidation Debit Group (Optional)..."
                  />
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>
                    Used during multi-entity balance sheet consolidation.
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Consolidation Credit Group</label>
                  <SearchableSelect
                    options={groupSelectOptions}
                    value={consolidationCreditGroup}
                    onChange={setConsolidationCreditGroup}
                    placeholder="Select Consolidation Credit Group (Optional)..."
                  />
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>
                    Used during multi-entity balance sheet consolidation.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------- */}
          {/* TAB 3: ACCOUNT INFORMATION (BALANCES & TERMS) */}
          {/* ---------------------------------------------------- */}
          {activeTab === 3 && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Opening Balance</label>
                  <AmountInput
                    className="form-input"
                    placeholder="0.00"
                    value={openingBalance}
                    onChange={setOpeningBalance}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Balance Type</label>
                  <select
                    className="form-input"
                    value={openingBalanceType}
                    onChange={(e) => setOpeningBalanceType(e.target.value)}
                  >
                    <option value="Dr">Dr (Debit)</option>
                    <option value="Cr">Cr (Credit)</option>
                  </select>
                </div>
              </div>

              {/* Show Credit Limit, Credit Period, Payment Terms & Bill-by-Bill for Customer, Vendor, and Other */}
              {(['Customer', 'Vendor', 'Other'].includes(accountType) ||
                (isEditing && (parseFloat(creditLimit) > 0 || parseInt(defaultCreditPeriod, 10) > 0 || paymentTerms || maintainBalancesBillByBill))) && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1.5fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Credit Limit (₹)</label>
                      <AmountInput
                        className="form-input"
                        placeholder="e.g. 100000"
                        value={creditLimit}
                        onChange={setCreditLimit}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Credit Period (Days)</label>
                      <input
                        type="number"
                        min="0"
                        className="form-input"
                        placeholder="e.g. 30"
                        value={defaultCreditPeriod}
                        onChange={(e) => setDefaultCreditPeriod(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Payment Terms</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Net 30 Days, 50% Advance"
                        value={paymentTerms}
                        onChange={(e) => setPaymentTerms(e.target.value)}
                      />
                    </div>
                  </div>

                  {Number(creditLimit) > 0 && (
                    <div style={{ marginBottom: '0.85rem' }}>
                      <CreditLimitRules
                        action={creditLimitAction}
                        onActionChange={setCreditLimitAction}
                        allowOverride={allowCreditOverride}
                        onAllowOverrideChange={setAllowCreditOverride}
                      />
                    </div>
                  )}

                  <div style={{ marginBottom: '0.85rem' }}>
                    <div style={{ padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={maintainBalancesBillByBill}
                          onChange={(e) => setMaintainBalancesBillByBill(e.target.checked)}
                          style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                        />
                        <span style={{ fontSize: '0.83rem', fontWeight: 600, color: '#1e293b' }}>
                          Maintain Balances Bill-by-Bill?
                        </span>
                      </label>
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem', marginLeft: 24 }}>
                        Tracks bill references, overdue aging, and payment reconciliation.
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Show Cost Centres for Customer, Vendor, Employee, General Ledger, Other (hidden for Bank and Cash) */}
              {(!['Bank', 'Cash'].includes(accountType) || (isEditing && costCentresApplicable)) && (
                <div style={{ marginBottom: '0.85rem' }}>
                  <div style={{ padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={costCentresApplicable}
                        onChange={(e) => setCostCentresApplicable(e.target.checked)}
                        style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                      />
                      <span style={{ fontSize: '0.83rem', fontWeight: 600, color: '#1e293b' }}>
                        Cost Centres Applicable?
                      </span>
                    </label>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem', marginLeft: 24 }}>
                      Enables dynamic cost centre breakdown in vouchers.
                    </div>
                  </div>
                </div>
              )}

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Account Description / Notes</label>
                <textarea
                  className="form-input"
                  rows={2}
                  placeholder="Optional operational notes or remarks..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* ---------------------------------------------------- */}
          {/* TAB 4: COMMUNICATION DETAILS */}
          {/* ---------------------------------------------------- */}
          {activeTab === 4 && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Contact Person</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Rajesh Kumar"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Mobile Number</label>
                  <input
                    type="tel"
                    className="form-input"
                    placeholder="e.g. 9876543210"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Alternate Number</label>
                  <input
                    type="tel"
                    className="form-input"
                    placeholder="e.g. 9876500000"
                    value={alternateNumber}
                    onChange={(e) => setAlternateNumber(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Email Address</label>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="e.g. accounts@acme.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Website</label>
                  <input
                    type="url"
                    className="form-input"
                    placeholder="e.g. https://www.acme.com"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Telephone</label>
                  <input
                    type="tel"
                    className="form-input"
                    placeholder="e.g. 022-2839281"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                <label className="form-label">Address Line 1</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Plot/Building No, Industrial Area"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                <label className="form-label">Address Line 2</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Street, Landmark"
                  value={addressLine2}
                  onChange={(e) => setAddressLine2(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.2fr 1fr 1fr', gap: '0.75rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">City</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Mumbai"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">State / UT</label>
                  <SearchableSelect
                    options={INDIAN_STATES}
                    value={state}
                    onChange={setState}
                    placeholder="Select State / UT..."
                    searchPlaceholder="Search Indian states..."
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Pincode</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. 400001"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Country</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="India"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------- */}
          {/* TAB 5: TAX & STATUTORY INFORMATION */}
          {/* ---------------------------------------------------- */}
          {activeTab === 5 && (
            <div>
              {/* Employee Statutory Fields */}
              {accountType === 'Employee' ? (
                <div>
                  <div
                    style={{
                      backgroundColor: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 6,
                      color: '#1e40af',
                      fontSize: '0.8rem',
                      marginBottom: '1rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Info size={16} style={{ flexShrink: 0, color: '#2563eb' }} />
                    <div>
                      <strong>Employee Statutory Identification:</strong> PAN is essential for payroll TDS computation and Form 16 annual reporting. GST registration is not applicable for individual employee salary ledgers.
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">PAN Number</label>
                      <input
                        type="text"
                        maxLength={10}
                        className="form-input"
                        placeholder="e.g. ABCDE1234F"
                        value={panNumber}
                        onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      />
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>
                        10-digit Permanent Account Number for payroll tax.
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <div style={{ padding: '0.65rem 0.85rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={isTdsApplicable}
                        onChange={(e) => setIsTdsApplicable(e.target.checked)}
                        style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                      />
                      <div>
                        <span style={{ fontSize: '0.83rem', fontWeight: 600, color: '#1e293b' }}>
                          Is TDS Applicable on Salary?
                        </span>
                      </div>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">TDS Section Code</label>
                      <input
                        type="text"
                        disabled={!isTdsApplicable}
                        className="form-input"
                        placeholder="e.g. 192 (Salary TDS)"
                        value={tdsSection}
                        onChange={(e) => setTdsSection(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              ) : accountType === 'General Ledger' ? (
                isTaxGroup ? (
                /* General Ledger: Duties & Taxes Configuration */
                <div>
                  <div
                    style={{
                      backgroundColor: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 6,
                      color: '#1e40af',
                      fontSize: '0.8rem',
                      marginBottom: '1rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Info size={16} style={{ flexShrink: 0, color: '#2563eb' }} />
                    <div>
                      <strong>Duties & Taxes Configuration:</strong> Configure statutory tax computation rules for this tax ledger head. Party GST registrations are managed under customer and vendor party masters.
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div>
                      <label className="form-label">Tax Type</label>
                      <select
                        className="form-input"
                        value={taxType}
                        onChange={(e) => setTaxType(e.target.value)}
                      >
                        <option value="Not Applicable">Not Applicable</option>
                        <option value="GST">GST</option>
                        <option value="TDS">TDS</option>
                        <option value="TCS">TCS</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Tax Subtype</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. CGST, SGST, IGST, Cess"
                        value={taxSubtype}
                        onChange={(e) => setTaxSubtype(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="form-label">Tax Rate (%)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="form-input"
                        placeholder="0.00"
                        value={taxRate}
                        onChange={(e) => setTaxRate(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">HSN / SAC Code</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 998311"
                        value={hsnSacCode}
                        onChange={(e) => setHsnSacCode(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
                ) : (
                /* General Ledger: Purchase / Sales / Expense / Asset GST & HSN/SAC Configuration */
                <div>
                  <div
                    style={{
                      backgroundColor: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 6,
                      color: '#1e40af',
                      fontSize: '0.8rem',
                      marginBottom: '1rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Info size={16} style={{ flexShrink: 0, color: '#2563eb' }} />
                    <div>
                      <strong>GST Rate &amp; HSN/SAC Setup:</strong> Configure whether GST applies to this Purchase, Sales, Expense, or Asset account so voucher entry automatically computes Input/Output GST.
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                    <label className="form-label">Is GST Applicable?</label>
                    <select
                      className="form-input"
                      value={gstApplicable}
                      onChange={(e) => setGstApplicable(e.target.value)}
                    >
                      <option value="Not Applicable">Not Applicable (No GST / HSN required)</option>
                      <option value="Applicable">Applicable (Configure GST Rate &amp; HSN/SAC)</option>
                    </select>
                  </div>

                  {gstApplicable === 'Applicable' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Applicable GST Rate (%)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          className="form-input"
                          placeholder="e.g. 5, 12, 18, 28"
                          value={taxRate}
                          onChange={(e) => setTaxRate(e.target.value)}
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Type of Supply</label>
                        <select
                          className="form-input"
                          value={supplyType}
                          onChange={(e) => setSupplyType(e.target.value)}
                        >
                          <option value="Goods">Goods</option>
                          <option value="Services">Services</option>
                        </select>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">HSN / SAC Code</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. 3004, 998311"
                          value={hsnSacCode}
                          onChange={(e) => setHsnSacCode(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>
                )
              ) : (
                /* Customer, Vendor, and Other */
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">GST Registration Applicability</label>
                      <select
                        className="form-input"
                        value={gstRegistrationType === 'Unregistered' ? 'Not Applicable' : 'Applicable'}
                        onChange={(e) => {
                          if (e.target.value === 'Not Applicable') {
                            setGstRegistrationType('Unregistered');
                            setGstin('');
                          } else if (gstRegistrationType === 'Unregistered') {
                            setGstRegistrationType('Regular');
                          }
                        }}
                      >
                        <option value="Applicable">Applicable (GST Registered / Liable)</option>
                        <option value="Not Applicable">Not Applicable (Unregistered)</option>
                      </select>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Party State (Place of Supply)</label>
                      <SearchableSelect
                        options={INDIAN_STATES}
                        value={state}
                        onChange={setState}
                        placeholder="Select State / UT..."
                        searchPlaceholder="Search Indian states..."
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.5fr 1.3fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">GST Registration Type</label>
                      <select
                        className="form-input"
                        value={gstRegistrationType}
                        onChange={(e) => {
                          const nextReg = e.target.value;
                          setGstRegistrationType(nextReg);
                          if (nextReg === 'Unregistered') setGstin('');
                        }}
                      >
                        {GST_REG_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">GSTIN / UIN</label>
                      <input
                        type="text"
                        maxLength={15}
                        disabled={gstRegistrationType === 'Unregistered'}
                        className="form-input"
                        placeholder={gstRegistrationType === 'Unregistered' ? 'Unregistered (Not applicable)' : 'e.g. 24AAAAA0000A1Z5'}
                        value={gstin}
                        onChange={(e) => handleGstinChange(e.target.value)}
                        style={gstRegistrationType === 'Unregistered' ? { backgroundColor: '#f1f5f9' } : {}}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">PAN Number</label>
                      <input
                        type="text"
                        maxLength={10}
                        className="form-input"
                        placeholder="e.g. AAAAA0000A"
                        value={panNumber}
                        onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Legal Name (as per GST)</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Registered business entity name"
                        value={legalName}
                        onChange={(e) => setLegalName(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Trade Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="DBA or brand name"
                        value={tradeName}
                        onChange={(e) => setTradeName(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Vendor & Other: TDS applicability */}
                  {(accountType === 'Vendor' || accountType === 'Other' || (isEditing && isTdsApplicable)) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                      <div style={{ padding: '0.65rem 0.85rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={isTdsApplicable}
                          onChange={(e) => setIsTdsApplicable(e.target.checked)}
                          style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                        />
                        <div>
                          <span style={{ fontSize: '0.83rem', fontWeight: 600, color: '#1e293b' }}>
                            Is TDS Applicable?
                          </span>
                        </div>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">TDS Section Code</label>
                        <input
                          type="text"
                          disabled={!isTdsApplicable}
                          className="form-input"
                          placeholder="e.g. 194C, 194J"
                          value={tdsSection}
                          onChange={(e) => setTdsSection(e.target.value)}
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">HSN / SAC Code</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. 998311"
                          value={hsnSacCode}
                          onChange={(e) => setHsnSacCode(e.target.value)}
                        />
                      </div>
                    </div>
                  )}

                  {/* Customer: HSN/SAC code without TDS */}
                  {accountType === 'Customer' && !isTdsApplicable && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">HSN / SAC Code</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g. 998311"
                          value={hsnSacCode}
                          onChange={(e) => setHsnSacCode(e.target.value)}
                        />
                      </div>
                    </div>
                  )}

                  {/* Duties & Taxes configuration shown only for Other or if already configured */}
                  {(accountType === 'Other' || (isEditing && taxType !== 'Not Applicable')) && (
                    <div style={{ padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', marginTop: '0.75rem' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '0.5rem' }}>
                        Duties & Taxes Configuration (Applicable for Tax Ledgers)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '0.75rem' }}>
                        <div>
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Tax Type</label>
                          <select
                            className="form-input"
                            value={taxType}
                            onChange={(e) => setTaxType(e.target.value)}
                          >
                            <option value="Not Applicable">Not Applicable</option>
                            <option value="GST">GST</option>
                            <option value="TDS">TDS</option>
                            <option value="TCS">TCS</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Tax Subtype</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. CGST, SGST, IGST"
                            value={taxSubtype}
                            onChange={(e) => setTaxSubtype(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Tax Rate (%)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="form-input"
                            placeholder="0.00"
                            value={taxRate}
                            onChange={(e) => setTaxRate(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ---------------------------------------------------- */}
          {/* TAB 6: BANKING DETAILS */}
          {/* ---------------------------------------------------- */}
          {activeTab === 6 && (
            <div>
              {accountType === 'Employee' ? (
                /* Employee Salary Bank Details */
                <div>
                  <div
                    style={{
                      backgroundColor: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 6,
                      color: '#1e40af',
                      fontSize: '0.8rem',
                      marginBottom: '1rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Info size={16} style={{ flexShrink: 0, color: '#2563eb' }} />
                    <div>
                      <strong>Employee Salary Bank Details:</strong> Used for direct electronic payroll remittances and bank transfer advices.
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.5fr 1.2fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Bank Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. State Bank of India"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Beneficiary / Account Holder Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Rajesh Kumar"
                        value={accountHolderName}
                        onChange={(e) => setAccountHolderName(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Account Type</label>
                      <select
                        className="form-input"
                        value={bankAccountType}
                        onChange={(e) => setBankAccountType(e.target.value)}
                      >
                        <option value="">Select Account Type...</option>
                        {BANK_ACCOUNT_TYPES.map((bt) => (
                          <option key={bt} value={bt}>
                            {bt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.2fr 1.3fr', gap: '0.75rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Account Number</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 20019283741"
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">IFSC Code</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. SBIN0001234"
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Branch Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Connaught Place"
                        value={branchName}
                        onChange={(e) => setBranchName(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              ) : accountType === 'Customer' || accountType === 'Vendor' ? (
                /* Customer / Vendor: Party Bank Details */
                <div>
                  <div
                    style={{
                      backgroundColor: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 6,
                      color: '#166534',
                      fontSize: '0.8rem',
                      marginBottom: '1rem',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                    }}
                  >
                    <Info size={16} style={{ flexShrink: 0, marginTop: 2, color: '#15803d' }} />
                    <div>
                      <strong>Party Bank Details ({accountType} Remittance):</strong> Enter the party's beneficiary banking information for electronic payouts, NEFT/RTGS settlement, and voucher reconciliation. This records the third-party account and does not affect the company's internal bank ledger.
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.5fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Party Bank Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. HDFC Bank"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Account Holder / Beneficiary Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Acme Corporation Pvt Ltd"
                        value={accountHolderName}
                        onChange={(e) => setAccountHolderName(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.2fr 1.3fr', gap: '0.75rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Account Number</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 50200012345678"
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">IFSC Code</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. HDFC0000123"
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Branch Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Nariman Point"
                        value={branchName}
                        onChange={(e) => setBranchName(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                /* Bank Ledger & Other */
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.5fr 1.2fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Bank Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. HDFC Bank"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Account Holder Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Acme Corporation Pvt Ltd"
                        value={accountHolderName}
                        onChange={(e) => setAccountHolderName(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Account Type</label>
                      <select
                        className="form-input"
                        value={bankAccountType}
                        onChange={(e) => setBankAccountType(e.target.value)}
                      >
                        <option value="">Select Account Type...</option>
                        {BANK_ACCOUNT_TYPES.map((bt) => (
                          <option key={bt} value={bt}>
                            {bt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.2fr 1.3fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Account Number</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 50200012345678"
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">IFSC Code</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. HDFC0000123"
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Branch Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Nariman Point"
                        value={branchName}
                        onChange={(e) => setBranchName(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">BSR Code</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. 0210001"
                        value={bsrCode}
                        onChange={(e) => setBsrCode(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ marginTop: '1rem', padding: '0.85rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0, marginBottom: '0.75rem' }}>
                      <input
                        type="checkbox"
                        checked={enableChequePrinting}
                        onChange={(e) => setEnableChequePrinting(e.target.checked)}
                        style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                      />
                      <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                        Enable Cheque Printing & Cheque Book Management
                      </span>
                    </label>

                    {enableChequePrinting && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr', gap: '0.75rem', marginTop: '0.5rem' }}>
                        <div>
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Cheque Book Name</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. Chq Book #1"
                            value={chequeBookName}
                            onChange={(e) => setChequeBookName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Cheque Number From</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. 000101"
                            value={chequeFrom}
                            onChange={(e) => setChequeFrom(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Cheque Number To</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. 000150"
                            value={chequeTo}
                            onChange={(e) => setChequeTo(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* MODAL FOOTER */}
        {/* ======================================================== */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            {prevTab ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setError('');
                  setActiveTab(prevTab.id);
                }}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <ChevronLeft size={16} />
                Previous: {prevTab.title}
              </button>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {nextTab && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  if (activeTab === 1 && !validateCurrent()) return;
                  setError('');
                  setActiveTab(nextTab.id);
                }}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                Next: {nextTab.title}
                <ChevronRight size={16} />
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSubmit}
              disabled={loading}
              style={{
                backgroundColor: '#2563eb',
                borderColor: '#2563eb',
                fontWeight: 600,
                minWidth: '130px',
              }}
            >
              {loading ? 'Saving...' : isEditing ? 'Update Account' : 'Create Account'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

