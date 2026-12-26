import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { customersApi } from '../../api/customers.js';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../../utils/geoMaster.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Search,
  Trash2,
  Check,
  Edit3,
} from 'lucide-react';
import PartyLedgerField from './PartyLedgerField.jsx';
import { formatLedger, getOwnPartyLedger } from '../../utils/partyLedger.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const STEPS = [
  { id: 1, title: 'Account & Personal', subtitle: 'Codes, FPO & IDs' },
  { id: 2, title: 'Address & Contact', subtitle: 'Geo & contact' },
  { id: 3, title: 'Bank & Credit', subtitle: 'IFSC & credit limit' },
  { id: 4, title: 'Business & Cheque', subtitle: 'Agreement & cheques' },
  { id: 5, title: 'Tax & Mapping', subtitle: 'TDS/TCS & stock' },
  { id: 6, title: 'Review & Allocate', subtitle: 'Confirm & save' },
];

const ACCOUNT_SUB_TYPES = ['Regular', 'Main Buyer', 'Sub-Buyer', 'Wholesale', 'Retail', 'Distributor', 'Corporate'];
const MAPPING_TYPES = ['Trader', 'FPO', 'Both', 'Independent'];
const BILL_METHODS = ['New Ref', 'Agst Ref', 'Advance', 'On Account'];
const CHEQUE_STATUSES = ['Held', 'Deposited', 'Cleared', 'Returned', 'Cancelled'];

function toDateInput(val) {
  if (!val) return '';
  try {
    return new Date(val).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function toIdList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.map((x) => (x && typeof x === 'object' ? String(x._id || x.id) : String(x))).filter(Boolean);
}

const EMPTY_FORM = {
  accountType: 'Buyer',
  accountSubType: 'Regular',
  isMainBuyer: false,
  mainBuyerId: '',
  mappingType: 'Independent',
  mappedFpoIds: [],
  accountingCode: '',
  customerCode: '',
  customerName: '',
  fatherName: '',
  husbandName: '',
  dateOfBirth: '',
  pan: '',
  aadhaarNumber: '',
  gstin: '',
  address: '',
  country: 'India',
  state: '',
  district: '',
  pinCode: '',
  contactPerson: '',
  mobile: '',
  email: '',
  accountHolderName: '',
  accountNumber: '',
  ifscCode: '',
  bankName: '',
  bankBranch: '',
  creditLimitProvided: 'No',
  creditLimit: '',
  creditLimitSection: '',
  creditLimitApprovalStatus: 'Not Required',
  avgDailyListingKg: '',
  avgDailyTurnover: '',
  agreementSigned: 'No',
  agreementDate: '',
  agreementPeriodMonths: '',
  securityChequeCollected: 'No',
  securityCheques: [],
  tdsApplicable: 'No',
  tdsSection: '',
  tcsApplicable: 'No',
  tcsSection: '',
  mappedLedgerIds: [],
  linkedLedgerId: '',
  mappedStockCategoryIds: [],
  mappedStockItemIds: [],
  billAllocationMethod: '',
  branchId: '',
  remarks: '',
};

function ErrText({ msg }) {
  if (!msg) return null;
  return <div style={{ color: '#dc2626', fontSize: '0.73rem', marginTop: '0.2rem' }}>{msg}</div>;
}

function MultiCheckList({ items, selectedIds, onToggle, getLabel, emptyText }) {
  if (!items || items.length === 0) {
    return (
      <div style={{ padding: '0.65rem', border: '1px dashed #cbd5e1', borderRadius: 6, fontSize: '0.8rem', color: '#64748b' }}>
        {emptyText || 'No records available'}
      </div>
    );
  }
  return (
    <div style={{ maxHeight: 140, overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: 6, padding: '0.45rem', display: 'flex', flexDirection: 'column', gap: '0.25rem', backgroundColor: '#fff' }}>
      {items.map((item) => {
        const id = String(item._id || item.id);
        const checked = selectedIds.includes(id);
        return (
          <label key={id} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', cursor: 'pointer', padding: '0.2rem 0.35rem', borderRadius: 4, backgroundColor: checked ? '#eff6ff' : 'transparent' }}>
            <input type="checkbox" checked={checked} onChange={() => onToggle(id)} />
            <span>{getLabel(item)}</span>
          </label>
        );
      })}
    </div>
  );
}

export default function CustomerFormModal({
  isOpen,
  onClose,
  companyId,
  initialCustomer = null,
  customer = null,
  onSuccess,
}) {
  const { selectedCompany } = useCompany() || {};
  const activeBuyer = initialCustomer || customer;
  const isEditing = Boolean(activeBuyer?._id);
  const effectiveCompanyId = companyId || selectedCompany?._id || '';
  const ownLedger = getOwnPartyLedger(activeBuyer, 'Customer');

  const [step, setStep] = useState(1);
  const [form, setForm] = useState(EMPTY_FORM);
  const [options, setOptions] = useState({
    fpos: [],
    ledgers: [],
    partyLedgers: [],
    stockCategories: [],
    stockItems: [],
    tdsSections: [],
    tcsConfigAvailable: false,
    mainBuyers: [],
    branches: [],
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);

  const [showAcctNum, setShowAcctNum] = useState(false);
  const [ifscLoading, setIfscLoading] = useState(false);
  const [ifscMsg, setIfscMsg] = useState({ type: '', text: '' });

  useSyncNotification(submitError || null, 'error', 'Buyer Profile Validation');

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const stateOptions = useMemo(() => getStateOptions(form.country || 'India'), [form.country]);
  const districtOptions = useMemo(() => getDistrictOptions(form.country || 'India', form.state), [form.country, form.state]);

  // Dependent Stock Items filtered strictly by selected Stock Categories
  const availableStockItems = useMemo(() => {
    if (!form.mappedStockCategoryIds.length) return [];
    const allowed = new Set(form.mappedStockCategoryIds);
    return options.stockItems.filter((it) => it.category && allowed.has(String(it.category)));
  }, [options.stockItems, form.mappedStockCategoryIds]);

  const linkedLedgerText = formatLedger(ownLedger || options.partyLedgers.find((l) => l._id === form.linkedLedgerId)) || 'Automatic';

  const loadMeta = useCallback(async () => {
    if (!effectiveCompanyId) return;
    setLoadingOptions(true);
    try {
      const [optRes, codeRes] = await Promise.allSettled([
        customersApi.getBuyerProfileOptions(effectiveCompanyId),
        !isEditing ? customersApi.getNextAccountingCode(effectiveCompanyId) : Promise.resolve(null),
      ]);
      if (optRes.status === 'fulfilled') {
        const d = optRes.value?.data || optRes.value || {};
        setOptions({
          fpos: d.fpos || [],
          ledgers: d.ledgers || [],
          partyLedgers: d.partyLedgers || [],
          stockCategories: d.stockCategories || [],
          stockItems: d.stockItems || [],
          tdsSections: d.tdsSections || [],
          tcsConfigAvailable: Boolean(d.tcsConfigAvailable),
          mainBuyers: d.mainBuyers || [],
          branches: d.branches || [],
        });
      }
      if (!isEditing && codeRes.status === 'fulfilled' && codeRes.value) {
        const nextCode = codeRes.value?.nextAccountingCode || codeRes.value?.data?.nextAccountingCode || '';
        if (nextCode) setForm((prev) => ({ ...prev, accountingCode: nextCode }));
      }
    } finally {
      setLoadingOptions(false);
    }
  }, [effectiveCompanyId, isEditing]);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setErrors({});
    setSubmitError('');
    setIfscMsg({ type: '', text: '' });

    if (activeBuyer) {
      const ledgerIds = toIdList(activeBuyer.mappedLedgerIds);
      const fallbackLedger = activeBuyer.linkedLedgerId
        ? String(activeBuyer.linkedLedgerId?._id || activeBuyer.linkedLedgerId)
        : '';
      const mergedLedgers = ledgerIds.length ? ledgerIds : fallbackLedger ? [fallbackLedger] : [];

      setForm({
        accountType: 'Buyer',
        accountSubType: activeBuyer.accountSubType || (activeBuyer.isMainBuyer ? 'Main Buyer' : activeBuyer.customerType || 'Regular'),
        isMainBuyer: Boolean(activeBuyer.isMainBuyer),
        mainBuyerId: activeBuyer.mainBuyerId ? String(activeBuyer.mainBuyerId?._id || activeBuyer.mainBuyerId) : '',
        mappingType: activeBuyer.mappingType || 'Independent',
        mappedFpoIds: toIdList(activeBuyer.mappedFpoIds),
        accountingCode: activeBuyer.accountingCode || '',
        customerCode: activeBuyer.customerCode || '',
        customerName: activeBuyer.customerName || '',
        fatherName: activeBuyer.fatherName || '',
        husbandName: activeBuyer.husbandName || '',
        dateOfBirth: toDateInput(activeBuyer.dateOfBirth),
        pan: activeBuyer.pan || '',
        aadhaarNumber: activeBuyer.aadhaarNumber || '',
        gstin: activeBuyer.gstin || '',
        address: activeBuyer.address || '',
        country: activeBuyer.country || 'India',
        state: activeBuyer.state || '',
        district: activeBuyer.district || activeBuyer.city || '',
        pinCode: activeBuyer.pinCode || '',
        contactPerson: activeBuyer.contactPerson || '',
        mobile: activeBuyer.mobile || '',
        email: activeBuyer.email || '',
        accountHolderName: activeBuyer.accountHolderName || '',
        accountNumber: activeBuyer.accountNumber || '',
        ifscCode: activeBuyer.ifscCode || '',
        bankName: activeBuyer.bankName || '',
        bankBranch: activeBuyer.bankBranch || '',
        creditLimitProvided: activeBuyer.creditLimitProvided ? 'Yes' : 'No',
        creditLimit: activeBuyer.creditLimit ?? '',
        creditLimitSection: activeBuyer.creditLimitSection || '',
        creditLimitApprovalStatus: activeBuyer.creditLimitApprovalStatus || 'Not Required',
        avgDailyListingKg: activeBuyer.avgDailyListingKg ?? '',
        avgDailyTurnover: activeBuyer.avgDailyTurnover ?? '',
        agreementSigned: activeBuyer.agreementSigned ? 'Yes' : 'No',
        agreementDate: toDateInput(activeBuyer.agreementDate),
        agreementPeriodMonths: activeBuyer.agreementPeriodMonths ?? '',
        securityChequeCollected: activeBuyer.securityChequeCollected ? 'Yes' : 'No',
        securityCheques: Array.isArray(activeBuyer.securityCheques)
          ? activeBuyer.securityCheques.map((c) => ({
              chequeNumber: c.chequeNumber || '',
              bankName: c.bankName || '',
              branch: c.branch || '',
              chequeDate: toDateInput(c.chequeDate),
              amount: c.amount ?? '',
              status: c.status || 'Held',
            }))
          : [],
        tdsApplicable: activeBuyer.tdsApplicable ? 'Yes' : 'No',
        tdsSection: activeBuyer.tdsSection || '',
        tcsApplicable: activeBuyer.tcsApplicable ? 'Yes' : 'No',
        tcsSection: activeBuyer.tcsSection || '',
        mappedLedgerIds: mergedLedgers,
        linkedLedgerId: '',
        mappedStockCategoryIds: toIdList(activeBuyer.mappedStockCategoryIds),
        mappedStockItemIds: toIdList(activeBuyer.mappedStockItemIds),
        billAllocationMethod: activeBuyer.billAllocationMethod || '',
        branchId: activeBuyer.branchId ? String(activeBuyer.branchId?._id || activeBuyer.branchId) : '',
        remarks: activeBuyer.remarks || '',
      });
    } else {
      setForm(EMPTY_FORM);
    }

    loadMeta();
  }, [isOpen, activeBuyer, loadMeta]);

  const setField = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'accountSubType') {
        next.isMainBuyer = value === 'Main Buyer';
        if (value !== 'Sub-Buyer') next.mainBuyerId = '';
      }
      if (key === 'mappingType' && (value === 'Trader' || value === 'Independent')) {
        next.mappedFpoIds = [];
      }
      if (key === 'country') {
        next.state = '';
        next.district = '';
      }
      if (key === 'state') {
        next.district = '';
      }
      if (key === 'securityChequeCollected' && value === 'No') {
        next.securityCheques = [];
      }
      if (key === 'agreementSigned' && value === 'No') {
        next.agreementDate = '';
        next.agreementPeriodMonths = '';
      }
      if (key === 'tdsApplicable' && value === 'No') next.tdsSection = '';
      if (key === 'tcsApplicable' && value === 'No') next.tcsSection = '';
      return next;
    });
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const n = { ...prev };
      delete n[key];
      return n;
    });
    setSubmitError('');
  };

  const toggleMulti = (field, id) => {
    setForm((prev) => {
      const exists = prev[field].includes(id);
      const updated = exists ? prev[field].filter((x) => x !== id) : [...prev[field], id];
      const next = { ...prev, [field]: updated };
      if (field === 'mappedStockCategoryIds') {
        const allowedCats = new Set(updated);
        const validItemIds = new Set(
          options.stockItems.filter((it) => it.category && allowedCats.has(String(it.category))).map((it) => String(it._id))
        );
        next.mappedStockItemIds = prev.mappedStockItemIds.filter((iid) => validItemIds.has(iid));
      }
      return next;
    });
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const n = { ...prev };
      delete n[field];
      return n;
    });
  };

  const handleLookupIfsc = async () => {
    const code = form.ifscCode.trim().toUpperCase();
    if (!IFSC_REGEX.test(code)) {
      setIfscMsg({ type: 'error', text: 'Enter a valid 11-character IFSC code (e.g., SBIN0001234).' });
      return;
    }
    setIfscLoading(true);
    setIfscMsg({ type: '', text: '' });
    try {
      const res = await customersApi.lookupIfsc(effectiveCompanyId, code);
      const d = res?.data || res;
      setForm((prev) => ({
        ...prev,
        ifscCode: d?.ifsc || code,
        bankName: d?.bankName || prev.bankName,
        bankBranch: d?.bankBranch || prev.bankBranch,
      }));
      setIfscMsg({ type: 'success', text: `Verified: ${d?.bankName || 'Bank'} — ${d?.bankBranch || 'Branch'}` });
    } catch (err) {
      setIfscMsg({ type: 'warning', text: err?.message || 'IFSC lookup unavailable. Enter Bank Name and Branch manually.' });
    } finally {
      setIfscLoading(false);
    }
  };

  const addChequeRow = () => {
    setForm((prev) => ({
      ...prev,
      securityCheques: [
        ...prev.securityCheques,
        { chequeNumber: '', bankName: '', branch: '', chequeDate: '', amount: '', status: 'Held' },
      ],
    }));
  };

  const updateChequeRow = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      securityCheques: prev.securityCheques.map((row, i) => (i === idx ? { ...row, [key]: value } : row)),
    }));
  };

  const removeChequeRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      securityCheques: prev.securityCheques.filter((_, i) => i !== idx),
    }));
  };

  const validateStep = (s) => {
    const e = {};
    if (s === 1) {
      if (!form.accountSubType) e.accountSubType = 'Account Sub Type is required.';
      if (form.accountSubType === 'Sub-Buyer' && !form.mainBuyerId) e.mainBuyerId = 'Select Parent Main Buyer.';
      if (!form.mappingType) e.mappingType = 'Mapping Type is required.';
      if ((form.mappingType === 'FPO' || form.mappingType === 'Both') && !form.mappedFpoIds.length) {
        e.mappedFpoIds = 'Select at least one FPO.';
      }
      if (!form.customerName.trim()) e.customerName = 'Accounting Name is required.';
      if (!form.pan.trim()) e.pan = 'PAN Number is required.';
      else if (!PAN_REGEX.test(form.pan.trim().toUpperCase())) e.pan = 'PAN must follow ABCDE1234F format.';
      if (form.aadhaarNumber && !AADHAAR_REGEX.test(form.aadhaarNumber.trim())) e.aadhaarNumber = 'Aadhaar must be 12 digits.';
      if (form.gstin && !GSTIN_REGEX.test(form.gstin.trim().toUpperCase())) e.gstin = 'Invalid 15-character GSTIN.';
    }
    if (s === 2) {
      if (!form.address.trim()) e.address = 'Address is required.';
      if (!form.country.trim()) e.country = 'Country is required.';
      if (!form.state.trim()) e.state = 'State is required.';
      if (!form.district.trim()) e.district = 'District is required.';
      if (!form.pinCode.trim()) e.pinCode = 'PIN Code is required.';
      else if (form.country.toLowerCase() === 'india' && !INDIAN_PIN_REGEX.test(form.pinCode.trim())) e.pinCode = 'PIN must be 6 numeric digits.';
      if (!form.contactPerson.trim()) e.contactPerson = 'Contact Person Name is required.';
      if (!form.mobile.trim()) e.mobile = 'Mobile Number is required.';
      else if (!MOBILE_REGEX.test(form.mobile.trim())) e.mobile = 'Enter a valid 10-digit Indian mobile number.';
      if (form.email && !EMAIL_REGEX.test(form.email.trim())) e.email = 'Invalid email format.';
    }
    if (s === 3) {
      if (!form.accountHolderName.trim()) e.accountHolderName = 'Bank Account Name is required.';
      if (!form.accountNumber.trim()) e.accountNumber = 'Bank Account Number is required.';
      if (!form.ifscCode.trim()) e.ifscCode = 'Bank IFSC Code is required.';
      else if (!IFSC_REGEX.test(form.ifscCode.trim().toUpperCase())) e.ifscCode = 'Invalid IFSC format.';
      if (form.creditLimitProvided === 'Yes' && (form.creditLimit === '' || Number(form.creditLimit) < 0)) {
        e.creditLimit = 'Enter a valid non-negative credit limit.';
      }
    }
    if (s === 4) {
      if (form.avgDailyListingKg !== '' && Number(form.avgDailyListingKg) < 0) e.avgDailyListingKg = 'Cannot be negative.';
      if (form.avgDailyTurnover !== '' && Number(form.avgDailyTurnover) < 0) e.avgDailyTurnover = 'Cannot be negative.';
      if (form.agreementSigned === 'Yes') {
        if (!form.agreementDate) e.agreementDate = 'Agreement Date is required.';
        if (!form.agreementPeriodMonths || Number(form.agreementPeriodMonths) <= 0) e.agreementPeriodMonths = 'Enter positive months.';
      }
      if (form.securityChequeCollected === 'Yes') {
        if (!form.securityCheques.length) e.securityCheques = 'Add at least one cheque detail row.';
        else {
          for (let i = 0; i < form.securityCheques.length; i++) {
            const c = form.securityCheques[i];
            if (!c.chequeNumber.trim() || !c.bankName.trim() || !c.chequeDate || Number(c.amount) < 0) {
              e.securityCheques = `Complete row ${i + 1} (cheque number, bank, date, non-negative amount).`;
              break;
            }
          }
        }
      }
    }
    if (s === 5) {
      if (form.tdsApplicable === 'Yes' && !form.tdsSection) e.tdsSection = 'Select TDS section.';
      if (form.tcsApplicable === 'Yes' && !form.tcsSection) e.tcsSection = 'TCS master configuration is unavailable. Set TCS Applicable to No until TCS Master is configured.';
      if (!form.mappedLedgerIds.length) e.mappedLedgerIds = 'Select at least one Ledger / Channel.';
      if (!form.mappedStockCategoryIds.length) e.mappedStockCategoryIds = 'Select at least one Stock Category.';
      if (!form.mappedStockItemIds.length) e.mappedStockItemIds = 'Select at least one Stock Item.';
    }
    if (s === 6) {
      if (!form.billAllocationMethod) e.billAllocationMethod = 'Select Bill Allocation Method.';
    }

    setErrors((prev) => ({ ...prev, ...e }));
    if (Object.keys(e).length) {
      setSubmitError(Object.values(e)[0]);
      return false;
    }
    setSubmitError('');
    return true;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (submitting) return;
    for (let s = 1; s <= 6; s++) {
      if (!validateStep(s)) {
        setStep(s);
        return;
      }
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const payload = {
        ...form,
        branchId: form.branchId || null,
        mainBuyerId: form.accountSubType === 'Sub-Buyer' ? form.mainBuyerId || null : null,
        pan: form.pan.trim().toUpperCase(),
        gstin: form.gstin.trim().toUpperCase(),
        ifscCode: form.ifscCode.trim().toUpperCase(),
        creditLimitProvided: form.creditLimitProvided === 'Yes',
        creditLimit: form.creditLimitProvided === 'Yes' ? Number(form.creditLimit || 0) : 0,
        avgDailyListingKg: form.avgDailyListingKg === '' ? 0 : Number(form.avgDailyListingKg),
        avgDailyTurnover: form.avgDailyTurnover === '' ? 0 : Number(form.avgDailyTurnover),
        agreementSigned: form.agreementSigned === 'Yes',
        agreementDate: form.agreementSigned === 'Yes' ? form.agreementDate : null,
        agreementPeriodMonths: form.agreementSigned === 'Yes' ? Number(form.agreementPeriodMonths) : null,
        securityChequeCollected: form.securityChequeCollected === 'Yes',
        securityCheques: form.securityChequeCollected === 'Yes' ? form.securityCheques : [],
        tdsApplicable: form.tdsApplicable === 'Yes',
        tdsSection: form.tdsApplicable === 'Yes' ? form.tdsSection : '',
        tcsApplicable: form.tcsApplicable === 'Yes',
        tcsSection: form.tcsApplicable === 'Yes' ? form.tcsSection : '',
        linkedLedgerId: form.linkedLedgerId || null,
      };
      // Never submit approval status from form
      delete payload.creditLimitApprovalStatus;

      const res = isEditing
        ? await customersApi.updateBuyerProfile(effectiveCompanyId, activeBuyer._id, payload)
        : await customersApi.createBuyerProfile(effectiveCompanyId, payload);
      const saved = res?.data || res;
      onSuccess?.(saved);
      onClose();
    } catch (err) {
      const fe = err?.details?.fieldErrors;
      if (fe && typeof fe === 'object') setErrors(fe);
      setSubmitError(err?.message || 'Failed to save Buyer Profile.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={isEditing ? `Edit Buyer Profile — ${activeBuyer?.customerName || ''}` : 'Add Buyer Profile'}
      maxWidth="980px"
      style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(92vh, calc(100vh - 2rem))' }}
    >
      <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {/* Stepper Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', padding: '0.75rem 1.25rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', overflowX: 'auto', flexShrink: 0 }}>
          {STEPS.map((st, idx) => {
            const active = step === st.id;
            const done = step > st.id;
            return (
              <React.Fragment key={st.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (st.id <= step || validateStep(step)) setStep(st.id);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.32rem 0.55rem',
                    borderRadius: 8,
                    border: active ? '1px solid #bfdbfe' : '1px solid transparent',
                    backgroundColor: active ? '#eff6ff' : 'transparent',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ width: 22, height: 22, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 700, backgroundColor: active ? '#2563eb' : done ? '#dbeafe' : '#e2e8f0', color: active ? '#fff' : done ? '#1d4ed8' : '#475569' }}>
                    {done ? <Check size={12} /> : st.id}
                  </span>
                  <span style={{ textAlign: 'left' }}>
                    <span style={{ display: 'block', fontSize: '0.74rem', fontWeight: active ? 700 : 600, color: active ? '#1d4ed8' : '#334155' }}>{st.title}</span>
                    <span style={{ display: 'block', fontSize: '0.63rem', color: '#64748b' }}>{st.subtitle}</span>
                  </span>
                </button>
                {idx < STEPS.length - 1 && <span style={{ flex: 1, minWidth: 8, height: 2, backgroundColor: done ? '#60a5fa' : '#e2e8f0' }} />}
              </React.Fragment>
            );
          })}
        </div>

        {/* Step Content */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {submitError && (
            <div style={{ padding: '0.65rem 0.9rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#b91c1c', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <AlertCircle size={15} /> <span>{submitError}</span>
            </div>
          )}

          {step === 1 && (
            <>
              <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#0f172a' }}>A. Basic Account Details</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Account Type <Lock size={11} /></label>
                  <input className="form-input" value="Buyer" readOnly disabled style={{ backgroundColor: '#f1f5f9' }} />
                </div>
                <div>
                  <label className="form-label">Account Sub Type <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.accountSubType} onChange={(e) => setField('accountSubType', e.target.value)}>
                    {ACCOUNT_SUB_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <ErrText msg={errors.accountSubType} />
                </div>
                {form.accountSubType === 'Sub-Buyer' && (
                  <div>
                    <label className="form-label">Parent Main Buyer <span style={{ color: '#dc2626' }}>*</span></label>
                    <select className="form-input" value={form.mainBuyerId} onChange={(e) => setField('mainBuyerId', e.target.value)}>
                      <option value="">Select Main Buyer</option>
                      {options.mainBuyers.map((b) => <option key={b._id} value={b._id}>{b.customerName} ({b.accountingCode || b.customerCode})</option>)}
                    </select>
                    <ErrText msg={errors.mainBuyerId} />
                  </div>
                )}
                <div>
                  <label className="form-label">Trader / FPO Mapping Type <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.mappingType} onChange={(e) => setField('mappingType', e.target.value)}>
                    {MAPPING_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <ErrText msg={errors.mappingType} />
                </div>
                <div>
                  <label className="form-label">Accounting Code <Lock size={11} /></label>
                  <input className="form-input" value={loadingOptions && !isEditing ? 'Generating...' : form.accountingCode || 'Auto-generated'} readOnly disabled style={{ backgroundColor: '#f1f5f9', fontFamily: 'monospace', fontWeight: 600 }} />
                </div>
                <div>
                  <label className="form-label">Accounting Name (AC Name) <span style={{ color: '#dc2626' }}>*</span></label>
                  <input className="form-input" value={form.customerName} onChange={(e) => setField('customerName', e.target.value)} placeholder="Buyer / Account name" />
                  <ErrText msg={errors.customerName} />
                </div>
              </div>

              {(form.mappingType === 'FPO' || form.mappingType === 'Both') && (
                <div>
                  <label className="form-label">Mapped FPOs <span style={{ color: '#dc2626' }}>*</span></label>
                  <MultiCheckList
                    items={options.fpos}
                    selectedIds={form.mappedFpoIds}
                    onToggle={(id) => toggleMulti('mappedFpoIds', id)}
                    getLabel={(f) => `${f.fpoCode} — ${f.fpoName}`}
                    emptyText="No active FPO records found in FPO Master."
                  />
                  <ErrText msg={errors.mappedFpoIds} />
                </div>
              )}

              <h4 style={{ margin: '0.5rem 0 0', fontSize: '0.92rem', color: '#0f172a' }}>B. Personal Details</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Father&apos;s Name</label>
                  <input className="form-input" value={form.fatherName} onChange={(e) => setField('fatherName', e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label className="form-label">Husband&apos;s Name</label>
                  <input className="form-input" value={form.husbandName} onChange={(e) => setField('husbandName', e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label className="form-label">Date of Birth</label>
                  <input type="date" className="form-input" value={form.dateOfBirth} onChange={(e) => setField('dateOfBirth', e.target.value)} />
                </div>
                <div>
                  <label className="form-label">PAN Number <span style={{ color: '#dc2626' }}>*</span></label>
                  <input className="form-input" value={form.pan} onChange={(e) => setField('pan', e.target.value.toUpperCase().slice(0, 10))} placeholder="ABCDE1234F" style={{ fontFamily: 'monospace' }} />
                  <ErrText msg={errors.pan} />
                </div>
                <div>
                  <label className="form-label">Aadhaar Number</label>
                  <input className="form-input" inputMode="numeric" value={form.aadhaarNumber} onChange={(e) => setField('aadhaarNumber', e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="12-digit optional" style={{ fontFamily: 'monospace' }} />
                  <ErrText msg={errors.aadhaarNumber} />
                </div>
                <div>
                  <label className="form-label">GST Number</label>
                  <input className="form-input" value={form.gstin} onChange={(e) => setField('gstin', e.target.value.toUpperCase().slice(0, 15))} placeholder="15-char GSTIN optional" style={{ fontFamily: 'monospace' }} />
                  <ErrText msg={errors.gstin} />
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#0f172a' }}>C. Address Details</h4>
              <div>
                <label className="form-label">Address <span style={{ color: '#dc2626' }}>*</span></label>
                <textarea rows={2} className="form-input" value={form.address} onChange={(e) => setField('address', e.target.value)} placeholder="Complete billing address" />
                <ErrText msg={errors.address} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Country <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.country} onChange={(e) => setField('country', e.target.value)}>
                    {countryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <ErrText msg={errors.country} />
                </div>
                <div>
                  <label className="form-label">State <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.state} onChange={(e) => setField('state', e.target.value)}>
                    <option value="">Select State</option>
                    {stateOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <ErrText msg={errors.state} />
                </div>
                <div>
                  <label className="form-label">District <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="text" list="buyer-district-list" className="form-input" value={form.district} onChange={(e) => setField('district', e.target.value)} placeholder="Select or enter District" />
                  <datalist id="buyer-district-list">
                    {districtOptions.map((d) => <option key={d} value={d} />)}
                  </datalist>
                  <ErrText msg={errors.district} />
                </div>
                <div>
                  <label className="form-label">PIN Code <span style={{ color: '#dc2626' }}>*</span></label>
                  <input className="form-input" inputMode="numeric" value={form.pinCode} onChange={(e) => setField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit PIN" />
                  <ErrText msg={errors.pinCode} />
                </div>
              </div>

              <h4 style={{ margin: '0.5rem 0 0', fontSize: '0.92rem', color: '#0f172a' }}>D. Contact Details</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Contact Person Name <span style={{ color: '#dc2626' }}>*</span></label>
                  <input className="form-input" value={form.contactPerson} onChange={(e) => setField('contactPerson', e.target.value)} placeholder="Primary contact" />
                  <ErrText msg={errors.contactPerson} />
                </div>
                <div>
                  <label className="form-label">Mobile Number <span style={{ color: '#dc2626' }}>*</span></label>
                  <input className="form-input" inputMode="numeric" value={form.mobile} onChange={(e) => setField('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit mobile" />
                  <ErrText msg={errors.mobile} />
                </div>
                <div>
                  <label className="form-label">Email ID</label>
                  <input type="email" className="form-input" value={form.email} onChange={(e) => setField('email', e.target.value)} placeholder="Optional" />
                  <ErrText msg={errors.email} />
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#0f172a' }}>E. Bank Details</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Bank Account Name <span style={{ color: '#dc2626' }}>*</span></label>
                  <input className="form-input" value={form.accountHolderName} onChange={(e) => setField('accountHolderName', e.target.value)} placeholder="Account holder name" />
                  <ErrText msg={errors.accountHolderName} />
                </div>
                <div>
                  <label className="form-label">Bank Account Number <span style={{ color: '#dc2626' }}>*</span></label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input type={showAcctNum ? 'text' : 'password'} className="form-input" value={form.accountNumber} onChange={(e) => setField('accountNumber', e.target.value.replace(/\s+/g, ''))} placeholder="Account number" style={{ fontFamily: 'monospace', flex: 1 }} />
                    <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowAcctNum((v) => !v)}>
                      {showAcctNum ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <ErrText msg={errors.accountNumber} />
                </div>
                <div>
                  <label className="form-label">Bank IFSC Code <span style={{ color: '#dc2626' }}>*</span></label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input className="form-input" value={form.ifscCode} onChange={(e) => { setField('ifscCode', e.target.value.toUpperCase().slice(0, 11)); setIfscMsg({ type: '', text: '' }); }} placeholder="SBIN0001234" style={{ fontFamily: 'monospace', flex: 1 }} />
                    <button type="button" className="btn btn-secondary" onClick={handleLookupIfsc} disabled={ifscLoading} title="Verify IFSC / Lookup Bank" style={{ padding: '0 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', whiteSpace: 'nowrap' }}>
                      <Search size={13} /> {ifscLoading ? '...' : 'Verify'}
                    </button>
                  </div>
                  <ErrText msg={errors.ifscCode} />
                  {ifscMsg.text && <div style={{ fontSize: '0.72rem', marginTop: '0.2rem', color: ifscMsg.type === 'success' ? '#16a34a' : ifscMsg.type === 'error' ? '#dc2626' : '#b45309' }}>{ifscMsg.text}</div>}
                </div>
                <div>
                  <label className="form-label">Bank Name</label>
                  <input className="form-input" value={form.bankName} onChange={(e) => setField('bankName', e.target.value)} placeholder="Auto-filled or manual" />
                </div>
                <div>
                  <label className="form-label">Bank Branch</label>
                  <input className="form-input" value={form.bankBranch} onChange={(e) => setField('bankBranch', e.target.value)} placeholder="Auto-filled or manual" />
                </div>
              </div>

              <h4 style={{ margin: '0.5rem 0 0', fontSize: '0.92rem', color: '#0f172a' }}>F. Credit Limit Details</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Credit Limit Provide <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.creditLimitProvided} onChange={(e) => setField('creditLimitProvided', e.target.value)}>
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
                {form.creditLimitProvided === 'Yes' && (
                  <>
                    <div>
                      <label className="form-label">Current Limit Amount (₹) <span style={{ color: '#dc2626' }}>*</span></label>
                      <input type="number" min="0" className="form-input" value={form.creditLimit} onChange={(e) => setField('creditLimit', e.target.value)} placeholder="0" />
                      <ErrText msg={errors.creditLimit} />
                    </div>
                    <div>
                      <label className="form-label">Credit Limit Section</label>
                      <input className="form-input" value={form.creditLimitSection} onChange={(e) => setField('creditLimitSection', e.target.value)} placeholder="Policy / limit category" />
                    </div>
                    <div>
                      <label className="form-label">Credit Limit Approval <Lock size={11} /></label>
                      <input className="form-input" value={isEditing ? form.creditLimitApprovalStatus : 'Pending (Requires Approver)'} readOnly disabled style={{ backgroundColor: '#f1f5f9', fontWeight: 600 }} />
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#0f172a' }}>G. Buyer Business Details</h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Average Daily Listing in KG</label>
                  <input type="number" min="0" className="form-input" value={form.avgDailyListingKg} onChange={(e) => setField('avgDailyListingKg', e.target.value)} placeholder="0" />
                  <ErrText msg={errors.avgDailyListingKg} />
                </div>
                <div>
                  <label className="form-label">Average Daily Turnover (₹)</label>
                  <input type="number" min="0" className="form-input" value={form.avgDailyTurnover} onChange={(e) => setField('avgDailyTurnover', e.target.value)} placeholder="0" />
                  <ErrText msg={errors.avgDailyTurnover} />
                </div>
              </div>

              <h4 style={{ margin: '0.5rem 0 0', fontSize: '0.92rem', color: '#0f172a' }}>H. Buyer Agreement</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Buyer Agreement Signed <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.agreementSigned} onChange={(e) => setField('agreementSigned', e.target.value)}>
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
                {form.agreementSigned === 'Yes' && (
                  <>
                    <div>
                      <label className="form-label">Agreement Date <span style={{ color: '#dc2626' }}>*</span></label>
                      <input type="date" className="form-input" value={form.agreementDate} onChange={(e) => setField('agreementDate', e.target.value)} />
                      <ErrText msg={errors.agreementDate} />
                    </div>
                    <div>
                      <label className="form-label">Agreement Period (Months) <span style={{ color: '#dc2626' }}>*</span></label>
                      <input type="number" min="1" className="form-input" value={form.agreementPeriodMonths} onChange={(e) => setField('agreementPeriodMonths', e.target.value)} placeholder="12" />
                      <ErrText msg={errors.agreementPeriodMonths} />
                    </div>
                  </>
                )}
              </div>

              <h4 style={{ margin: '0.5rem 0 0', fontSize: '0.92rem', color: '#0f172a' }}>I. Security Cheque Details</h4>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ minWidth: 220 }}>
                  <label className="form-label">Security Cheque Collect <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.securityChequeCollected} onChange={(e) => setField('securityChequeCollected', e.target.value)}>
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
                {form.securityChequeCollected === 'Yes' && (
                  <button type="button" className="btn btn-secondary" onClick={addChequeRow} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', marginTop: '1.1rem' }}>
                    <Plus size={14} /> Add Cheque
                  </button>
                )}
              </div>
              <ErrText msg={errors.securityCheques} />
              {form.securityChequeCollected === 'Yes' && form.securityCheques.length > 0 && (
                <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                        <th style={{ padding: '0.45rem' }}>Cheque No.</th>
                        <th style={{ padding: '0.45rem' }}>Bank Name</th>
                        <th style={{ padding: '0.45rem' }}>Branch</th>
                        <th style={{ padding: '0.45rem' }}>Date</th>
                        <th style={{ padding: '0.45rem' }}>Amount (₹)</th>
                        <th style={{ padding: '0.45rem' }}>Status</th>
                        <th style={{ padding: '0.45rem' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {form.securityCheques.map((row, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.35rem' }}><input className="form-input" value={row.chequeNumber} onChange={(e) => updateChequeRow(idx, 'chequeNumber', e.target.value)} placeholder="CHQ-001" /></td>
                          <td style={{ padding: '0.35rem' }}><input className="form-input" value={row.bankName} onChange={(e) => updateChequeRow(idx, 'bankName', e.target.value)} placeholder="Bank" /></td>
                          <td style={{ padding: '0.35rem' }}><input className="form-input" value={row.branch} onChange={(e) => updateChequeRow(idx, 'branch', e.target.value)} placeholder="Branch" /></td>
                          <td style={{ padding: '0.35rem' }}><input type="date" className="form-input" value={row.chequeDate} onChange={(e) => updateChequeRow(idx, 'chequeDate', e.target.value)} /></td>
                          <td style={{ padding: '0.35rem' }}><input type="number" min="0" className="form-input" value={row.amount} onChange={(e) => updateChequeRow(idx, 'amount', e.target.value)} placeholder="0" /></td>
                          <td style={{ padding: '0.35rem' }}>
                            <select className="form-input" value={row.status} onChange={(e) => updateChequeRow(idx, 'status', e.target.value)}>
                              {CHEQUE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                          </td>
                          <td style={{ padding: '0.35rem' }}>
                            <button type="button" className="btn btn-secondary" style={{ color: '#dc2626', padding: '0.3rem 0.45rem' }} onClick={() => removeChequeRow(idx)} title="Remove Cheque">
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {step === 5 && (
            <>
              <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#0f172a' }}>J. TDS / TCS Configuration</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">TDS Applicable <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.tdsApplicable} onChange={(e) => setField('tdsApplicable', e.target.value)}>
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
                {form.tdsApplicable === 'Yes' && (
                  <div>
                    <label className="form-label">TDS Under Section <span style={{ color: '#dc2626' }}>*</span></label>
                    <select className="form-input" value={form.tdsSection} onChange={(e) => setField('tdsSection', e.target.value)}>
                      <option value="">Select TDS Section</option>
                      {options.tdsSections.map((t) => (
                        <option key={t._id} value={t.tdsNature}>{t.tdsNature} — {t.ruleName} ({t.tdsPercentage}%)</option>
                      ))}
                    </select>
                    <ErrText msg={errors.tdsSection} />
                  </div>
                )}
                <div>
                  <label className="form-label">TCS Applicable <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.tcsApplicable} onChange={(e) => setField('tcsApplicable', e.target.value)}>
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
                {form.tcsApplicable === 'Yes' && (
                  <div>
                    <label className="form-label">TCS Under Section</label>
                    {options.tcsConfigAvailable ? (
                      <input className="form-input" value={form.tcsSection} onChange={(e) => setField('tcsSection', e.target.value)} />
                    ) : (
                      <div style={{ padding: '0.5rem 0.65rem', borderRadius: 6, backgroundColor: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.75rem', color: '#92400e' }}>
                        No separate TCS Master is configured yet. Please select TCS Applicable = No until TCS Configuration is available.
                      </div>
                    )}
                    <ErrText msg={errors.tcsSection} />
                  </div>
                )}
                <PartyLedgerField ownLedger={ownLedger} ledgers={options.partyLedgers} groupName="Sundry Debtors" value={form.linkedLedgerId} onChange={(id) => setField('linkedLedgerId', id)} error={errors.linkedLedgerId} />
              </div>

              <h4 style={{ margin: '0.5rem 0 0', fontSize: '0.92rem', color: '#0f172a' }}>K. Profile Mapping</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Channels / Ledgers <span style={{ color: '#dc2626' }}>*</span></label>
                  <MultiCheckList
                    items={options.ledgers}
                    selectedIds={form.mappedLedgerIds}
                    onToggle={(id) => toggleMulti('mappedLedgerIds', id)}
                    getLabel={(l) => `${l.name}${l.code ? ` (${l.code})` : ''}`}
                    emptyText="No active Ledgers found for this company."
                  />
                  <ErrText msg={errors.mappedLedgerIds} />
                </div>
                <div>
                  <label className="form-label">Stock Categories <span style={{ color: '#dc2626' }}>*</span></label>
                  <MultiCheckList
                    items={options.stockCategories}
                    selectedIds={form.mappedStockCategoryIds}
                    onToggle={(id) => toggleMulti('mappedStockCategoryIds', id)}
                    getLabel={(c) => `${c.name}${c.code ? ` (${c.code})` : ''}`}
                    emptyText="No active Stock Categories found."
                  />
                  <ErrText msg={errors.mappedStockCategoryIds} />
                </div>
                <div>
                  <label className="form-label">Stock Items (Dependent) <span style={{ color: '#dc2626' }}>*</span></label>
                  <MultiCheckList
                    items={availableStockItems}
                    selectedIds={form.mappedStockItemIds}
                    onToggle={(id) => toggleMulti('mappedStockItemIds', id)}
                    getLabel={(i) => `${i.name}${i.code ? ` (${i.code})` : ''}`}
                    emptyText={form.mappedStockCategoryIds.length ? 'No active Stock Items in selected categories.' : 'Select at least one Stock Category first.'}
                  />
                  <ErrText msg={errors.mappedStockItemIds} />
                </div>
              </div>
            </>
          )}

          {step === 6 && (
            <>
              <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#0f172a' }}>L. Bill Allocation Method</h4>
              <div style={{ maxWidth: 320 }}>
                <label className="form-label">Bill Allocation Method <span style={{ color: '#dc2626' }}>*</span></label>
                <select className="form-input" value={form.billAllocationMethod} onChange={(e) => setField('billAllocationMethod', e.target.value)}>
                  <option value="">Select Method</option>
                  {BILL_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <ErrText msg={errors.billAllocationMethod} />
              </div>

              <h4 style={{ margin: '0.5rem 0 0', fontSize: '0.92rem', color: '#0f172a' }}>Final Review</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
                {[
                  { title: 'Account & Personal', target: 1, text: `${form.customerName || '—'} · ${form.accountSubType} · ${form.mappingType} · PAN: ${form.pan || '—'}` },
                  { title: 'Address & Contact', target: 2, text: `${form.district || '—'}, ${form.state || '—'} (${form.pinCode || '—'}) · ${form.contactPerson || '—'} · ${form.mobile || '—'}` },
                  { title: 'Bank & Credit Limit', target: 3, text: `${form.ifscCode || '—'} (${form.bankBranch || 'Manual'}) · Credit: ${form.creditLimitProvided === 'Yes' ? `₹${form.creditLimit || 0}` : 'No'}` },
                  { title: 'Business, Agreement & Cheque', target: 4, text: `Agreement: ${form.agreementSigned} · Cheques: ${form.securityChequeCollected === 'Yes' ? form.securityCheques.length : 'No'}` },
                  { title: 'TDS/TCS & Mapping', target: 5, text: `TDS: ${form.tdsApplicable} (${form.tdsSection || '—'}) · Accounting Ledger: ${linkedLedgerText} · Ledgers: ${form.mappedLedgerIds.length} · Categories: ${form.mappedStockCategoryIds.length} · Items: ${form.mappedStockItemIds.length}` },
                ].map((box) => (
                  <div key={box.title} style={{ padding: '0.75rem', borderRadius: 8, border: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                      <strong style={{ color: '#0f172a' }}>{box.title}</strong>
                      <button type="button" className="btn btn-secondary" style={{ fontSize: '0.7rem', padding: '0.15rem 0.45rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }} onClick={() => setStep(box.target)}>
                        <Edit3 size={11} /> Edit
                      </button>
                    </div>
                    <div style={{ color: '#475569' }}>{box.text}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', flexShrink: 0 }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Step {step} of {STEPS.length}</span>
          <div style={{ display: 'inline-flex', gap: '0.55rem' }}>
            <button type="button" className="btn btn-secondary" disabled={submitting} onClick={onClose}>Cancel</button>
            {step > 1 && <button type="button" className="btn btn-secondary" disabled={submitting} onClick={() => { setSubmitError(''); setStep((s) => s - 1); }}>Previous</button>}
            {step < STEPS.length ? (
              <button type="button" className="btn btn-primary" onClick={() => validateStep(step) && setStep((s) => s + 1)}>Next</button>
            ) : (
              <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : isEditing ? 'Update Buyer Profile' : 'Save Buyer Profile'}</button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
