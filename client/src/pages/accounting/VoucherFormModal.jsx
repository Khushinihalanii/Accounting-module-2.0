import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { AccountGroupSelect, LedgerSelect, isLedgerInGroupOrSubgroup } from '../../components/common/GroupLedgerCascadingSelect.jsx';
import { getNextVoucherNumber, createVoucher, updateVoucher } from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { listLedgers, getLedger } from '../../api/ledgers.js';
import { normalizeIndianState, determineGstSupplyType } from '../../utils/gstUtils.js';
import { branchesApi } from '../../api/branches.js';
import { useBranch } from '../../context/BranchContext.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { costCategoriesApi } from '../../api/costCategories.js';
import { costCentresApi } from '../../api/costCentres.js';
import { budgetsApi } from '../../api/budgets.js';
import { getVoucherDisplayLabel } from '../../utils/voucherUtils.js';
import {
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Save,
  Send,
  Calendar,
  Hash,
  FileText,
  Building,
  GitBranch,
  RefreshCw,
  Scale,
  AlignLeft,
  Sparkles,
  Target,
  ChevronDown,
  ChevronRight,
  Percent,
  Calculator,
} from 'lucide-react';

const VOUCHER_SHORTCUTS = [
  { key: 'F4', label: 'Contra', category: 'Contra', color: '#1d4ed8' },
  { key: 'F5', label: 'Payment', category: 'Payment', color: '#b91c1c' },
  { key: 'F6', label: 'Receipt', category: 'Receipt', color: '#047857' },
  { key: 'F7', label: 'Journal', category: 'Journal', color: '#6d28d9' },
  { key: 'F8', label: 'Sales', category: 'Sales', color: '#b45309' },
  { key: 'F9', label: 'Purchase', category: 'Purchase', color: '#0f766e' },
];

export default function VoucherFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialVoucher = null,
  onSuccess,
}) {
  const [voucherTypes, setVoucherTypes] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [accountingGroups, setAccountingGroups] = useState([]);
  const [costCategories, setCostCategories] = useState([]);
  const [costCentres, setCostCentres] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [budgetWarnings, setBudgetWarnings] = useState([]);
  const [creditLimitWarnings, setCreditLimitWarnings] = useState([]);
  const [creditLimitBlock, setCreditLimitBlock] = useState(null);
  const [overrideReasonInput, setOverrideReasonInput] = useState('');
  const [checkingBudget, setCheckingBudget] = useState(false);
  const [error, setError] = useState(null);

  const {
    selectedBranch,
    isConsolidated,
    authorizedBranches = [],
  } = useBranch() || {};

  // Form fields
  const [voucherTypeId, setVoucherTypeId] = useState('');
  const [voucherNumber, setVoucherNumber] = useState('');
  const [isManualNumberOverride, setIsManualNumberOverride] = useState(false);
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [referenceDate, setReferenceDate] = useState('');
  const [narration, setNarration] = useState('');
  const [branchId, setBranchId] = useState('');

  // Numbering metadata
  const [numberingMeta, setNumberingMeta] = useState({
    method: 'Automatic',
    prefix: '',
    suffix: '',
    preventDuplicates: true,
  });

  // Entry rows
  const [gstSupplyType, setGstSupplyType] = useState('auto'); // 'auto' | 'intra' | 'inter'
  const [entries, setEntries] = useState([
    { id: '1', type: 'Dr', ledger: '', debit: '', credit: '', narration: '', costCentreAllocations: [], isAllocationsExpanded: true },
    { id: '2', type: 'Cr', ledger: '', debit: '', credit: '', narration: '', costCentreAllocations: [], isAllocationsExpanded: true },
  ]);

  // Load masters on open
  useEffect(() => {
    if (!isOpen || !companyId) return;

    let isMounted = true;
    setLoadingData(true);
    setError(null);

    Promise.all([
      listVoucherTypes(companyId, { limit: 100 }),
      listLedgers(companyId, { limit: 1000 }),
      accountingGroupsApi.list(companyId, { limit: 500 }).catch(() => ({ groups: [] })),
      branchesApi.listByCompany(companyId).catch(() => ({ branches: [] })),
      costCategoriesApi.list(companyId, { status: 'active' }).catch(() => ({ categories: [] })),
      costCentresApi.list(companyId, { status: 'active' }).catch(() => ({ centres: [] })),
    ])
      .then(([vtRes, lRes, gRes, bRes, catRes, centreRes]) => {
        if (!isMounted) return;
        const vtList = (vtRes.data?.voucherTypes || vtRes.voucherTypes || []).filter((v) => v.isActive);
        const lList = (lRes.data?.ledgers || lRes.ledgers || []).filter((l) => l.isActive);
        const gList = gRes.data?.groups || gRes.groups || [];
        const bList = bRes.branches || bRes.data?.branches || [];
        const catList = catRes.categories || catRes.data?.categories || [];
        const cList = centreRes.centres || centreRes.data?.centres || [];

        setVoucherTypes(vtList);
        setLedgers(lList);
        setAccountingGroups(gList);
        setBranches(bList);
        setCostCategories(catList);
        setCostCentres(cList);

        if (initialVoucher) {
          // Edit mode
          setVoucherTypeId(initialVoucher.voucherType?._id || initialVoucher.voucherType || '');
          setVoucherNumber(initialVoucher.voucherNumber || '');
          setDate(initialVoucher.date ? new Date(initialVoucher.date).toISOString().split('T')[0] : '');
          setReferenceNumber(initialVoucher.referenceNumber || '');
          setReferenceDate(
            initialVoucher.referenceDate ? new Date(initialVoucher.referenceDate).toISOString().split('T')[0] : ''
          );
          setNarration(initialVoucher.narration || '');
          setBranchId(initialVoucher.branch?._id || initialVoucher.branch || '');

          if (Array.isArray(initialVoucher.entries) && initialVoucher.entries.length > 0) {
            setEntries(
              initialVoucher.entries.map((e, idx) => ({
                id: String(idx + 1),
                type: e.type,
                ledger: typeof e.ledger === 'object' ? e.ledger?._id : e.ledger,
                debit: e.type === 'Dr' ? String(e.amount) : '',
                credit: e.type === 'Cr' ? String(e.amount) : '',
                narration: e.narration || '',
                costCentreAllocations: Array.isArray(e.costCentreAllocations)
                  ? e.costCentreAllocations.map((a, aIdx) => ({
                      id: a._id || String(aIdx + 1),
                      costCategory: typeof a.costCategory === 'object' ? a.costCategory?._id : a.costCategory,
                      costCentre: typeof a.costCentre === 'object' ? a.costCentre?._id : a.costCentre,
                      amount: a.amount !== undefined ? String(a.amount) : '',
                      percentage: a.percentage !== undefined ? String(a.percentage) : '',
                      narration: a.narration || '',
                    }))
                  : [],
                isAllocationsExpanded:
                  Array.isArray(e.costCentreAllocations) && e.costCentreAllocations.length > 0,
              }))
            );
          }
        } else {
          // Create mode: select Payment or first available voucher type
          const defaultType = vtList.find((v) => v.category === 'Payment') || vtList[0];
          if (defaultType) {
            setVoucherTypeId(defaultType._id);
          }
          const today = new Date().toISOString().split('T')[0];
          setDate(today);
          setReferenceNumber('');
          setReferenceDate('');
          setNarration('');
          let initialBranchId = '';
          if (selectedBranch?._id) {
            initialBranchId = selectedBranch._id;
          } else if (!isConsolidated && authorizedBranches && authorizedBranches.length > 0) {
            initialBranchId = authorizedBranches[0]._id;
          } else if (!isConsolidated && bList.length > 0) {
            initialBranchId = bList[0]._id;
          }
          setBranchId(initialBranchId);
          setEntries([
            { id: '1', type: 'Dr', ledger: '', debit: '', credit: '', narration: '', costCentreAllocations: [], isAllocationsExpanded: true },
            { id: '2', type: 'Cr', ledger: '', debit: '', credit: '', narration: '', costCentreAllocations: [], isAllocationsExpanded: true },
          ]);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.response?.data?.error?.message || err.message || 'Failed to load master records');
        }
      })
      .finally(() => {
        if (isMounted) setLoadingData(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, companyId, initialVoucher, selectedBranch, isConsolidated, authorizedBranches]);

  // Fetch next voucher number
  const fetchNextNumber = useCallback(
    async (typeId, vDate, bId) => {
      if (!companyId || !typeId) {
        return;
      }
      const targetBranchId = bId !== undefined ? bId : branchId;
      if (isConsolidated && !targetBranchId) {
        setVoucherNumber('');
        return;
      }
      try {
        const res = await getNextVoucherNumber(companyId, typeId, vDate, targetBranchId || null);
        const data = res.data || res;
        if (data.nextNumber !== undefined) {
          setVoucherNumber(data.nextNumber);
          setNumberingMeta({
            method: data.numberingMethod || 'Automatic',
            prefix: data.prefix || '',
            suffix: data.suffix || '',
            preventDuplicates: !!data.preventDuplicates,
          });
        }
      } catch (err) {
        console.warn('Could not auto-fetch next voucher number:', err.message);
      }
    },
    [companyId, branchId, isConsolidated]
  );

  useEffect(() => {
    if (voucherTypeId && date && !initialVoucher) {
      fetchNextNumber(voucherTypeId, date, branchId);
    }
  }, [voucherTypeId, date, branchId, fetchNextNumber, initialVoucher]);

  // Selected voucher type object
  const currentVoucherType = useMemo(() => {
    return voucherTypes.find((vt) => vt._id === voucherTypeId) || null;
  }, [voucherTypes, voucherTypeId]);

  // Ancestry-aware group map
  const groupMap = useMemo(() => {
    const map = new Map();
    accountingGroups.forEach((g) => {
      map.set(g._id, g);
    });
    return map;
  }, [accountingGroups]);

  // Check if ledger is Cash or Bank
  const isCashOrBankLedger = useCallback(
    (ledger) => {
      if (!ledger) return false;
      if (ledger.isSystem && (ledger.name || '').trim().toLowerCase() === 'cash') {
        return true;
      }
      if (ledger.bankingDetails?.accountNumber && ledger.bankingDetails.accountNumber.trim().length > 0) {
        return true;
      }

      const groupId = typeof ledger.group === 'object' ? ledger.group?._id : ledger.group;
      let currId = groupId;
      const visited = new Set();
      while (currId && groupMap.has(currId) && !visited.has(currId)) {
        visited.add(currId);
        const grp = groupMap.get(currId);
        const name = (grp.name || '').trim().toLowerCase();
        if (
          name === 'cash-in-hand' ||
          name === 'cash in hand' ||
          name === 'bank accounts' ||
          name === 'bank account' ||
          name === 'bank od a/c' ||
          name === 'bank od' ||
          name === 'bank occ a/c' ||
          name === 'bank occ'
        ) {
          return true;
        }
        currId = grp.parent ? (typeof grp.parent === 'object' ? grp.parent._id : grp.parent) : null;
      }

      if (typeof ledger.group === 'object' && ledger.group) {
        const gName = (ledger.group.name || '').trim().toLowerCase();
        const pName = (ledger.group.parent?.name || '').trim().toLowerCase();
        if (
          gName === 'cash-in-hand' ||
          gName === 'cash in hand' ||
          gName === 'bank accounts' ||
          gName === 'bank account' ||
          gName === 'bank od a/c' ||
          gName === 'bank od' ||
          gName === 'bank occ a/c' ||
          gName === 'bank occ' ||
          pName === 'cash-in-hand' ||
          pName === 'cash in hand' ||
          pName === 'bank accounts' ||
          pName === 'bank account' ||
          pName === 'bank od a/c' ||
          pName === 'bank od' ||
          pName === 'bank occ a/c' ||
          pName === 'bank occ'
        ) {
          return true;
        }
      }

      return false;
    },
    [groupMap]
  );

  // Validate ledger compatibility for a specific row type & voucher category
  const isLedgerAllowedForRow = useCallback(
    (ledgerId, rowType, category) => {
      if (!ledgerId) return true;
      if (!category) return true;
      const cat = category.toLowerCase();
      if (!['payment', 'receipt', 'contra'].includes(cat)) return true;

      const ledgerDoc = ledgers.find((l) => l._id === ledgerId);
      if (!ledgerDoc) return true;

      const isCashOrBank = isCashOrBankLedger(ledgerDoc);
      if (cat === 'payment') {
        return rowType === 'Dr' ? !isCashOrBank : isCashOrBank;
      }
      if (cat === 'receipt') {
        return rowType === 'Dr' ? isCashOrBank : !isCashOrBank;
      }
      if (cat === 'contra') {
        return isCashOrBank;
      }
      return true;
    },
    [ledgers, isCashOrBankLedger]
  );

  // Keyboard shortcuts listener (F4 - F9)
  const handleSelectShortcut = useCallback(
    (categoryName) => {
      const matched = voucherTypes.find((vt) => vt.category === categoryName);
      if (matched) {
        setVoucherTypeId(matched._id);
        setIsManualNumberOverride(false);
        fetchNextNumber(matched._id, date);
        setEntries((prev) =>
          prev.map((row) => {
            if (!row.ledger) return row;
            const allowed = isLedgerAllowedForRow(row.ledger, row.type, categoryName);
            return allowed ? row : { ...row, ledger: '' };
          })
        );
      }
    },
    [voucherTypes, date, fetchNextNumber, isLedgerAllowedForRow]
  );

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      const shortcutMap = {
        F4: 'Contra',
        F5: 'Payment',
        F6: 'Receipt',
        F7: 'Journal',
        F8: 'Sales',
        F9: 'Purchase',
      };

      if (shortcutMap[e.key]) {
        // Prevent default browser behavior (e.g. F5 page refresh, F6 address bar)
        e.preventDefault();
        e.stopPropagation();
        handleSelectShortcut(shortcutMap[e.key]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleSelectShortcut]);

  // Format ledger options for SearchableSelect
  const ledgerOptions = useMemo(() => {
    return ledgers.map((l) => {
      const groupName = l.group?.name || 'Primary';
      const codeStr = l.code ? ` [${l.code}]` : '';
      return {
        value: l._id,
        label: `${l.name}${codeStr} (${groupName})`,
        ledgerName: l.name,
        groupName,
      };
    });
  }, [ledgers]);

  // Options filtered by voucher type and row type
  const getOptionsForRow = useCallback(
    (rowType, currentSelectedLedgerId) => {
      const category = currentVoucherType?.category?.toLowerCase();
      if (!category || !['payment', 'receipt', 'contra'].includes(category)) {
        return ledgerOptions;
      }

      const filtered = ledgers.filter((l) => {
        if (currentSelectedLedgerId && l._id === currentSelectedLedgerId) {
          return true;
        }

        const isCashOrBank = isCashOrBankLedger(l);
        if (category === 'payment') {
          return rowType === 'Dr' ? !isCashOrBank : isCashOrBank;
        }
        if (category === 'receipt') {
          return rowType === 'Dr' ? isCashOrBank : !isCashOrBank;
        }
        if (category === 'contra') {
          return isCashOrBank;
        }
        return true;
      });

      return filtered.map((l) => {
        const groupName = l.group?.name || 'Primary';
        const codeStr = l.code ? ' [' + l.code + ']' : '';
        return {
          value: l._id,
          label: l.name + codeStr + ' (' + groupName + ')',
          ledgerName: l.name,
          groupName,
        };
      });
    },
    [currentVoucherType, ledgerOptions, ledgers, isCashOrBankLedger]
  );

  // Dynamic placeholder for ledger SearchableSelect
  const getPlaceholderForRow = useCallback(
    (rowType) => {
      const category = currentVoucherType?.category?.toLowerCase();
      if (category === 'payment') {
        return rowType === 'Dr'
          ? 'Search & Select Expense / Party / Account...'
          : 'Search & Select Cash or Bank Account...';
      }
      if (category === 'receipt') {
        return rowType === 'Dr'
          ? 'Search & Select Cash or Bank Account...'
          : 'Search & Select Income / Party / Account...';
      }
      if (category === 'contra') {
        return 'Search & Select Cash or Bank Account...';
      }
      return 'Search & Select Ledger Account...';
    },
    [currentVoucherType]
  );

  // Real-time calculations: Total Debit, Total Credit, Difference
  const { totalDebit, totalCredit, difference, isBalanced } = useMemo(() => {
    let dr = 0;
    let cr = 0;
    entries.forEach((row) => {
      if (row.type === 'Dr') {
        const val = parseFloat(row.debit);
        if (!isNaN(val) && val > 0) dr += val;
      } else {
        const val = parseFloat(row.credit);
        if (!isNaN(val) && val > 0) cr += val;
      }
    });

    dr = Math.round(dr * 100) / 100;
    cr = Math.round(cr * 100) / 100;
    const diff = Math.round(Math.abs(dr - cr) * 100) / 100;

    return {
      totalDebit: dr,
      totalCredit: cr,
      difference: diff,
      isBalanced: diff === 0 && dr > 0,
    };
  }, [entries]);

  // GST Integration: Purchase & Sales categories
  const isPurchase = currentVoucherType?.category?.toLowerCase() === 'purchase';
  const isSales = currentVoucherType?.category?.toLowerCase() === 'sales';
  const isGstApplicableVoucher = isPurchase || isSales;

  // Check if a ledger is a dedicated Duties & Taxes / GST Tax ledger
  const isTaxLedger = useCallback((ledgerDoc) => {
    if (!ledgerDoc) return false;
    const name = (ledgerDoc.name || '').trim().toLowerCase();
    const taxType = (ledgerDoc.taxDetails?.taxType || '').trim().toLowerCase();
    const taxSubtype = (ledgerDoc.taxDetails?.taxSubtype || '').trim().toLowerCase();

    if (taxType === 'gst' && ['cgst', 'sgst', 'igst', 'cess'].includes(taxSubtype)) {
      return true;
    }
    if (
      ['input cgst', 'input sgst', 'input igst', 'output cgst', 'output sgst', 'output igst'].some((k) =>
        name.includes(k)
      )
    ) {
      return true;
    }
    if (name.includes('cgst') || name.includes('sgst') || name.includes('igst')) {
      return true;
    }
    return false;
  }, []);

  // Check if an expense / item / sales ledger has GST configuration
  const getLedgerGstInfo = useCallback(
    (ledgerDoc) => {
      if (!ledgerDoc) return null;
      if (isTaxLedger(ledgerDoc)) return null;

      const taxDetails = ledgerDoc.taxDetails || {};
      const taxType = (taxDetails.taxType || '').trim().toLowerCase();
      const rate = parseFloat(taxDetails.taxRate) || 0;
      const hsn = (ledgerDoc.hsnSacCode || '').trim();
      const subtype = (taxDetails.taxSubtype || '').trim();

      const isApplicable = taxType === 'gst' || rate > 0 || hsn.length > 0;
      if (!isApplicable) return null;

      return {
        rate,
        hsn,
        supplyType: subtype || 'Goods',
        taxType: taxDetails.taxType || 'GST',
      };
    },
    [isTaxLedger]
  );

  // Match standard GST tax ledger
  const findGstLedger = useCallback(
    (subtype, purchaseMode) => {
      const prefix = purchaseMode ? 'input' : 'output';
      const st = subtype.toLowerCase();

      let match = ledgers.find((l) => {
        const name = (l.name || '').toLowerCase();
        const docSt = (l.taxDetails?.taxSubtype || '').toLowerCase();
        return docSt === st && name.includes(prefix);
      });
      if (match) return match;

      match = ledgers.find((l) => {
        const name = (l.name || '').toLowerCase();
        return name.includes(prefix) && name.includes(st);
      });
      if (match) return match;

      match = ledgers.find((l) => {
        const docSt = (l.taxDetails?.taxSubtype || '').toLowerCase();
        return docSt === st;
      });
      if (match) return match;

      match = ledgers.find((l) => {
        const name = (l.name || '').toLowerCase();
        return name.includes(st);
      });
      return match;
    },
    [ledgers]
  );

  // Identify party / supplier ledger
  const partyLedgerDoc = useMemo(() => {
    const partySide = isPurchase ? 'Cr' : 'Dr';
    const oppositeSide = isPurchase ? 'Dr' : 'Cr';

    // Helper to evaluate party suitability
    const isPartyCandidate = (doc) => {
      if (!doc) return false;
      if (isCashOrBankLedger(doc)) return false;
      if (isTaxLedger(doc)) return false;
      return true;
    };

    // Priority 1: Check primary partySide for explicit party characteristics
    let matchedRow = entries.find((r) => {
      if (r.type !== partySide || !r.ledger) return false;
      const doc = ledgers.find((l) => String(l._id) === String(r.ledger));
      if (!isPartyCandidate(doc)) return false;
      const grpName = (doc.group?.name || '').toLowerCase();
      const parentName = (doc.group?.parent?.name || '').toLowerCase();
      return (
        doc.accountType === 'Vendor' ||
        doc.accountType === 'Customer' ||
        grpName.includes('creditor') ||
        grpName.includes('debtor') ||
        parentName.includes('creditor') ||
        parentName.includes('debtor') ||
        Boolean(doc.mailingDetails?.state)
      );
    });

    // Priority 2: Any valid non-cash, non-tax ledger on partySide
    if (!matchedRow) {
      matchedRow = entries.find((r) => {
        if (r.type !== partySide || !r.ledger) return false;
        const doc = ledgers.find((l) => String(l._id) === String(r.ledger));
        return isPartyCandidate(doc);
      });
    }

    // Priority 3: Fallback check on opposite side (if user entered party on Dr for Purchase or Cr for Sales)
    if (!matchedRow) {
      matchedRow = entries.find((r) => {
        if (r.type !== oppositeSide || !r.ledger) return false;
        const doc = ledgers.find((l) => String(l._id) === String(r.ledger));
        if (!isPartyCandidate(doc)) return false;
        const grpName = (doc.group?.name || '').toLowerCase();
        const parentName = (doc.group?.parent?.name || '').toLowerCase();
        return (
          doc.accountType === 'Vendor' ||
          doc.accountType === 'Customer' ||
          grpName.includes('creditor') ||
          grpName.includes('debtor') ||
          parentName.includes('creditor') ||
          parentName.includes('debtor') ||
          Boolean(doc.mailingDetails?.state)
        );
      });
    }

    // Priority 4: Fallback to any row on partySide that has a ledger
    if (!matchedRow) {
      matchedRow = entries.find((r) => r.type === partySide && r.ledger);
    }

    return matchedRow ? ledgers.find((l) => String(l._id) === String(matchedRow.ledger)) || null : null;
  }, [entries, isPurchase, ledgers, isCashOrBankLedger, isTaxLedger]);

  const companyState = useMemo(() => {
    return (
      selectedCompany?.state ||
      selectedCompany?.mailingDetails?.state ||
      selectedCompany?.address?.state ||
      ''
    ).trim();
  }, [selectedCompany]);

  const companyGstin = useMemo(() => {
    return (
      selectedCompany?.gstin ||
      selectedCompany?.taxDetails?.gstin ||
      ''
    ).trim();
  }, [selectedCompany]);

  const partyState = useMemo(() => {
    return (
      partyLedgerDoc?.mailingDetails?.state ||
      partyLedgerDoc?.state ||
      ''
    ).trim();
  }, [partyLedgerDoc]);

  const partyGstin = useMemo(() => {
    return (
      partyLedgerDoc?.taxDetails?.gstin ||
      partyLedgerDoc?.gstin ||
      ''
    ).trim();
  }, [partyLedgerDoc]);

  // Auto-detected Intra vs Inter using canonical Indian state & GST code normalization
  const autoDetectedSupplyType = useMemo(() => {
    return determineGstSupplyType(companyState, partyState, companyGstin, partyGstin);
  }, [companyState, partyState, companyGstin, partyGstin]);

  const effectiveSupplyType = gstSupplyType === 'auto' ? autoDetectedSupplyType : gstSupplyType;

  const partyLocationSummary = useMemo(() => {
    if (!partyLedgerDoc) return '';
    const norm = normalizeIndianState(partyState, partyGstin);
    const stateDisplay = norm.name || partyState || 'State not set';
    const regType = partyLedgerDoc.taxDetails?.gstRegistrationType || (partyGstin ? 'Registered' : 'Unregistered');
    const nature = effectiveSupplyType === 'inter' ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)';
    return `${partyLedgerDoc.name} (${stateDisplay} — ${nature}${regType ? `, ${regType}` : ''})`;
  }, [partyLedgerDoc, partyState, partyGstin, effectiveSupplyType]);

  // Real-time GST calculation across all rows
  const gstComputation = useMemo(() => {
    if (!isGstApplicableVoucher) return null;

    const itemSide = isPurchase ? 'Dr' : 'Cr';
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    const taxableItems = [];

    entries.forEach((row) => {
      if (row.type !== itemSide || !row.ledger) return;
      const ledgerDoc = ledgers.find((l) => l._id === row.ledger);
      const gstInfo = getLedgerGstInfo(ledgerDoc);
      if (!gstInfo || gstInfo.rate <= 0) return;

      const rowAmount = parseFloat(itemSide === 'Dr' ? row.debit : row.credit) || 0;
      if (rowAmount <= 0) return;

      totalTaxable += rowAmount;
      if (effectiveSupplyType === 'intra') {
        const halfRate = gstInfo.rate / 2;
        const cgstVal = Math.round(((rowAmount * halfRate) / 100) * 100) / 100;
        const sgstVal = Math.round(((rowAmount * halfRate) / 100) * 100) / 100;
        totalCgst += cgstVal;
        totalSgst += sgstVal;
        taxableItems.push({
          rowId: row.id,
          ledgerName: ledgerDoc.name,
          taxable: rowAmount,
          rate: gstInfo.rate,
          cgst: cgstVal,
          sgst: sgstVal,
          hsn: gstInfo.hsn,
        });
      } else {
        const igstVal = Math.round(((rowAmount * gstInfo.rate) / 100) * 100) / 100;
        totalIgst += igstVal;
        taxableItems.push({
          rowId: row.id,
          ledgerName: ledgerDoc.name,
          taxable: rowAmount,
          rate: gstInfo.rate,
          igst: igstVal,
          hsn: gstInfo.hsn,
        });
      }
    });

    totalTaxable = Math.round(totalTaxable * 100) / 100;
    totalCgst = Math.round(totalCgst * 100) / 100;
    totalSgst = Math.round(totalSgst * 100) / 100;
    totalIgst = Math.round(totalIgst * 100) / 100;
    const totalTax =
      effectiveSupplyType === 'intra' ? Math.round((totalCgst + totalSgst) * 100) / 100 : totalIgst;
    const grossTotal = Math.round((totalTaxable + totalTax) * 100) / 100;

    return {
      hasTaxable: taxableItems.length > 0,
      totalTaxable,
      totalCgst,
      totalSgst,
      totalIgst,
      totalTax,
      grossTotal,
      taxableItems,
      effectiveSupplyType,
    };
  }, [entries, isGstApplicableVoucher, isPurchase, ledgers, getLedgerGstInfo, effectiveSupplyType]);

  const hasAnyGstLedgerInVoucher = useMemo(() => {
    return entries.some((r) => {
      const doc = ledgers.find((l) => l._id === r.ledger);
      return isTaxLedger(doc);
    });
  }, [entries, ledgers, isTaxLedger]);

  // Apply GST Taxes automatically to entries
  const handleApplyGst = () => {
    if (!gstComputation || !gstComputation.hasTaxable) {
      return;
    }

    const { effectiveSupplyType: effType, totalCgst, totalSgst, totalIgst, grossTotal } = gstComputation;
    const itemSide = isPurchase ? 'Dr' : 'Cr';
    const taxSide = itemSide;
    const partySide = isPurchase ? 'Cr' : 'Dr';

    const cgstLedger = findGstLedger('CGST', isPurchase);
    const sgstLedger = findGstLedger('SGST', isPurchase);
    const igstLedger = findGstLedger('IGST', isPurchase);

    if (effType === 'intra' && (!cgstLedger || !sgstLedger)) {
      setError(
        'Could not locate standard CGST or SGST tax ledgers under Duties & Taxes. Please create or verify CGST and SGST ledgers.'
      );
      return;
    }
    if (effType === 'inter' && !igstLedger) {
      setError(
        'Could not locate standard IGST tax ledger under Duties & Taxes. Please create or verify IGST ledger.'
      );
      return;
    }

    setEntries((prev) => {
      // Remove any existing tax rows to prevent duplication
      const nonTaxRows = prev.filter((r) => {
        const doc = ledgers.find((l) => l._id === r.ledger);
        return !isTaxLedger(doc);
      });

      const newRows = [...nonTaxRows];

      // Add tax rows
      if (effType === 'intra') {
        if (totalCgst > 0 && cgstLedger) {
          newRows.push({
            id: String(Date.now() + 1),
            type: taxSide,
            ledger: cgstLedger._id,
            debit: taxSide === 'Dr' ? totalCgst.toFixed(2) : '',
            credit: taxSide === 'Cr' ? totalCgst.toFixed(2) : '',
            narration: `${isPurchase ? 'Input' : 'Output'} CGST`,
            costCentreAllocations: [],
            isAllocationsExpanded: false,
          });
        }
        if (totalSgst > 0 && sgstLedger) {
          newRows.push({
            id: String(Date.now() + 2),
            type: taxSide,
            ledger: sgstLedger._id,
            debit: taxSide === 'Dr' ? totalSgst.toFixed(2) : '',
            credit: taxSide === 'Cr' ? totalSgst.toFixed(2) : '',
            narration: `${isPurchase ? 'Input' : 'Output'} SGST`,
            costCentreAllocations: [],
            isAllocationsExpanded: false,
          });
        }
      } else {
        if (totalIgst > 0 && igstLedger) {
          newRows.push({
            id: String(Date.now() + 3),
            type: taxSide,
            ledger: igstLedger._id,
            debit: taxSide === 'Dr' ? totalIgst.toFixed(2) : '',
            credit: taxSide === 'Cr' ? totalIgst.toFixed(2) : '',
            narration: `${isPurchase ? 'Input' : 'Output'} IGST`,
            costCentreAllocations: [],
            isAllocationsExpanded: false,
          });
        }
      }

      // Update or create party row with Gross Total
      const partyRowIdx = newRows.findIndex((r) => r.type === partySide);
      if (partyRowIdx >= 0) {
        newRows[partyRowIdx] = {
          ...newRows[partyRowIdx],
          debit: partySide === 'Dr' ? grossTotal.toFixed(2) : '',
          credit: partySide === 'Cr' ? grossTotal.toFixed(2) : '',
        };
      } else {
        newRows.push({
          id: String(Date.now() + 4),
          type: partySide,
          ledger: '',
          debit: partySide === 'Dr' ? grossTotal.toFixed(2) : '',
          credit: partySide === 'Cr' ? grossTotal.toFixed(2) : '',
          narration: '',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }

      return newRows;
    });
  };

  const handleRemoveGstRows = () => {
    setEntries((prev) =>
      prev.filter((r) => {
        const doc = ledgers.find((l) => l._id === r.ledger);
        return !isTaxLedger(doc);
      })
    );
  };

  // Handle row changes
  const handleVoucherTypeChange = (newTypeId) => {
    setVoucherTypeId(newTypeId);
    setIsManualNumberOverride(false);
    const newType = voucherTypes.find((vt) => vt._id === newTypeId);
    const category = newType?.category;
    if (category) {
      setEntries((prev) =>
        prev.map((row) => {
          if (!row.ledger) return row;
          const allowed = isLedgerAllowedForRow(row.ledger, row.type, category);
          return allowed ? row : { ...row, ledger: '' };
        })
      );
    }
  };

  const handleBranchChange = (e) => {
    const newBranchId = e.target.value;
    setBranchId(newBranchId);
    if (!initialVoucher && voucherTypeId && date) {
      fetchNextNumber(voucherTypeId, date, newBranchId);
    }
  };

  const handleRowTypeChange = (id, newType) => {
    const category = currentVoucherType?.category;
    setEntries((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const currentAmount = row.type === 'Dr' ? row.debit : row.credit;
        const keepLedger = isLedgerAllowedForRow(row.ledger, newType, category);
        return {
          ...row,
          type: newType,
          ledger: keepLedger ? row.ledger : '',
          debit: newType === 'Dr' ? currentAmount : '',
          credit: newType === 'Cr' ? currentAmount : '',
        };
      })
    );
  };

  const handleRowLedgerChange = (id, ledgerId) => {
    setEntries((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ledger: ledgerId } : row))
    );

    // Concurrently fetch latest ledger details so mailingDetails, state and tax details are never stale
    if (ledgerId && companyId) {
      getLedger(companyId, ledgerId)
        .then((res) => {
          const freshDoc = res.data?.ledger || res.ledger;
          if (freshDoc && freshDoc._id) {
            setLedgers((prev) => {
              const idx = prev.findIndex((l) => String(l._id) === String(freshDoc._id));
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = { ...next[idx], ...freshDoc };
                return next;
              }
              return [...prev, freshDoc];
            });
          }
        })
        .catch(() => {});
    }
  };

  const handleRowAmountChange = (id, type, amountStr) => {
    if (amountStr !== '' && !/^\d*\.?\d*$/.test(amountStr)) return;

    setEntries((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        return {
          ...row,
          debit: type === 'Dr' ? amountStr : '',
          credit: type === 'Cr' ? amountStr : '',
        };
      })
    );
  };

  const handleRowNarrationChange = (id, val) => {
    setEntries((prev) =>
      prev.map((row) => (row.id === id ? { ...row, narration: val } : row))
    );
  };

  // Add row with smart auto-balancing
  const handleAddRow = () => {
    setEntries((prev) => {
      let currentDr = 0;
      let currentCr = 0;
      prev.forEach((r) => {
        if (r.type === 'Dr') currentDr += parseFloat(r.debit) || 0;
        else currentCr += parseFloat(r.credit) || 0;
      });

      let nextType = 'Cr';
      let suggestedAmount = '';
      if (currentDr > currentCr) {
        nextType = 'Cr';
        suggestedAmount = (Math.round((currentDr - currentCr) * 100) / 100).toFixed(2);
      } else if (currentCr > currentDr) {
        nextType = 'Dr';
        suggestedAmount = (Math.round((currentCr - currentDr) * 100) / 100).toFixed(2);
      } else {
        const lastRow = prev[prev.length - 1];
        nextType = lastRow?.type === 'Dr' ? 'Cr' : 'Dr';
      }

      return [
        ...prev,
        {
          id: String(Date.now() + Math.random()),
          type: nextType,
          ledger: '',
          debit: nextType === 'Dr' ? suggestedAmount : '',
          credit: nextType === 'Cr' ? suggestedAmount : '',
          narration: '',
          costCentreAllocations: [],
          isAllocationsExpanded: true,
        },
      ];
    });
  };

  const handleRemoveRow = (id) => {
    if (entries.length <= 1) return;
    setEntries((prev) => prev.filter((r) => r.id !== id));
  };

  // Cost Centre Allocation Handlers
  const handleToggleAllocationExpand = (rowId) => {
    setEntries((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, isAllocationsExpanded: !r.isAllocationsExpanded } : r))
    );
  };

  const handleAddAllocation = (rowId) => {
    setEntries((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const currentAllocations = row.costCentreAllocations || [];
        const isDr = row.type === 'Dr';
        const rowAmount = parseFloat(isDr ? row.debit : row.credit) || 0;

        let currentAllocated = 0;
        currentAllocations.forEach((a) => {
          currentAllocated += parseFloat(a.amount) || 0;
        });

        const remainingAmount = Math.max(0, Math.round((rowAmount - currentAllocated) * 100) / 100);
        const remainingPercent =
          rowAmount > 0 && remainingAmount > 0 ? ((remainingAmount / rowAmount) * 100).toFixed(1) : '';

        // Default to first active category if available
        const defaultCat = costCategories.length > 0 ? costCategories[0]._id : '';

        const newAlloc = {
          id: String(Date.now() + Math.random()),
          costCategory: defaultCat,
          costCentre: '',
          amount: remainingAmount > 0 ? String(remainingAmount) : '',
          percentage: remainingPercent ? String(remainingPercent) : '',
          narration: '',
        };

        return {
          ...row,
          isAllocationsExpanded: true,
          costCentreAllocations: [...currentAllocations, newAlloc],
        };
      })
    );
  };

  const handleRemoveAllocation = (rowId, allocId) => {
    setEntries((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        return {
          ...row,
          costCentreAllocations: (row.costCentreAllocations || []).filter((a) => a.id !== allocId),
        };
      })
    );
  };

  const handleAllocationChange = (rowId, allocId, field, value) => {
    setEntries((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const isDr = row.type === 'Dr';
        const rowAmount = parseFloat(isDr ? row.debit : row.credit) || 0;

        const updatedAllocations = (row.costCentreAllocations || []).map((alloc) => {
          if (alloc.id !== allocId) return alloc;

          const updated = { ...alloc, [field]: value };

          // If costCategory changes, reset costCentre if it does not belong to the new category
          if (field === 'costCategory') {
            const currentCentreDoc = costCentres.find((c) => c._id === alloc.costCentre);
            const centreCatId = currentCentreDoc?.category?._id || currentCentreDoc?.category;
            if (centreCatId !== value) {
              updated.costCentre = '';
            }
          }

          // If amount changes, recompute percentage
          if (field === 'amount') {
            if (value === '') {
              updated.percentage = '';
            } else {
              const numVal = parseFloat(value);
              if (!isNaN(numVal) && rowAmount > 0) {
                updated.percentage = ((numVal / rowAmount) * 100).toFixed(1);
              }
            }
          }

          // If percentage changes, recompute amount
          if (field === 'percentage') {
            if (value === '') {
              updated.amount = '';
            } else {
              const pctVal = parseFloat(value);
              if (!isNaN(pctVal) && rowAmount > 0) {
                updated.amount = ((pctVal / 100) * rowAmount).toFixed(2);
              }
            }
          }

          return updated;
        });

        return {
          ...row,
          costCentreAllocations: updatedAllocations,
        };
      })
    );
  };

  // Submit handler (Draft or Posted)
  const handleCheckBudget = async () => {
    try {
      setCheckingBudget(true);
      const rowsForCheck = entries
        .filter((e) => e.ledger && ((parseFloat(e.debit) || 0) > 0 || (parseFloat(e.credit) || 0) > 0))
        .map((e) => ({
          ledger: e.ledger,
          type: e.type,
          amount: parseFloat(e.type === 'Dr' ? e.debit : e.credit) || 0,
          costCentreAllocations: e.costCentreAllocations,
        }));

      if (rowsForCheck.length === 0) {
        setBudgetWarnings([]);
        return;
      }

      const res = await budgetsApi.checkVoucherBudget(companyId, {
        date,
        entries: rowsForCheck,
      });

      const warnings = res.data?.warnings || res.warnings || [];
      setBudgetWarnings(warnings);
    } catch {
      // Non-blocking
    } finally {
      setCheckingBudget(false);
    }
  };

  const handleSubmit = async (targetStatus, overrideParam = null) => {
    setError(null);

    if (isConsolidated && !branchId) {
      setError('Voucher creation is not allowed in consolidated view. Please select an operational branch.');
      return;
    }

    if (!voucherTypeId) {
      setError('Please select a voucher type.');
      return;
    }

    if (!date) {
      setError('Please provide a valid voucher date.');
      return;
    }

    if (selectedCompany?.booksBeginningFrom) {
      const booksDate = new Date(selectedCompany.booksBeginningFrom);
      booksDate.setHours(0, 0, 0, 0);
      const vDate = new Date(date);
      vDate.setHours(0, 0, 0, 0);
      if (vDate < booksDate) {
        setError(`Voucher date cannot precede Company books beginning date (${booksDate.toISOString().split('T')[0]}).`);
        return;
      }
    }

    const isContra = currentVoucherType?.category?.toLowerCase() === 'contra';

    const cleanedEntries = entries.map((r, i) => {
      const amountVal = parseFloat(r.type === 'Dr' ? r.debit : r.credit) || 0;
      const ledgerDoc = ledgers.find((l) => l._id === r.ledger);
      const isCCApplicable = ledgerDoc?.costCentresApplicable === true && !isContra;

      const validAllocations =
        isCCApplicable && Array.isArray(r.costCentreAllocations)
          ? r.costCentreAllocations
              .filter((a) => a.costCategory && a.costCentre && parseFloat(a.amount) > 0)
              .map((a) => ({
                costCategory: a.costCategory,
                costCentre: a.costCentre,
                amount: Math.round(parseFloat(a.amount) * 100) / 100,
                percentage: parseFloat(a.percentage) || 0,
                narration: (a.narration || '').trim(),
              }))
          : [];

      return {
        ledger: r.ledger,
        type: r.type,
        amount: Math.round(amountVal * 100) / 100,
        narration: r.narration || '',
        costCentreAllocations: validAllocations,
        rowNumber: i + 1,
      };
    });

    if (targetStatus === 'posted') {
      if (cleanedEntries.length < 2) {
        setError('At least 2 ledger entry rows are required to post a double-entry voucher.');
        return;
      }

      for (const item of cleanedEntries) {
        if (!item.ledger) {
          setError('Row #' + item.rowNumber + ': Please select a ledger account.');
          return;
        }
        if (item.amount <= 0 && !currentVoucherType?.allowZeroValuedTransactions) {
          setError('Row #' + item.rowNumber + ': Amount must be greater than zero.');
          return;
        }

        // Voucher-type specific ledger selection validation
        const category = currentVoucherType?.category?.toLowerCase();
        if (category && ['payment', 'receipt', 'contra'].includes(category)) {
          const ledgerDoc = ledgers.find((l) => l._id === item.ledger);
          if (ledgerDoc) {
            const isCashOrBank = isCashOrBankLedger(ledgerDoc);
            if (category === 'payment') {
              if (item.type === 'Dr' && isCashOrBank) {
                setError(
                  'Row #' + item.rowNumber + ': Debit entry in a Payment voucher cannot be a Cash or Bank ledger ("' + ledgerDoc.name + '"). Payment voucher must be debited to an expense, party, or non-Cash/Bank account.'
                );
                return;
              }
              if (item.type === 'Cr' && !isCashOrBank) {
                setError(
                  'Row #' + item.rowNumber + ': Credit entry in a Payment voucher must be a Cash or Bank ledger. Ledger "' + ledgerDoc.name + '" is not a Cash or Bank account.'
                );
                return;
              }
            } else if (category === 'receipt') {
              if (item.type === 'Dr' && !isCashOrBank) {
                setError(
                  'Row #' + item.rowNumber + ': Debit entry in a Receipt voucher must be a Cash or Bank ledger. Ledger "' + ledgerDoc.name + '" is not a Cash or Bank account.'
                );
                return;
              }
              if (item.type === 'Cr' && isCashOrBank) {
                setError(
                  'Row #' + item.rowNumber + ': Credit entry in a Receipt voucher cannot be a Cash or Bank ledger ("' + ledgerDoc.name + '"). Receipt voucher must be credited to an income, party, or non-Cash/Bank account.'
                );
                return;
              }
            } else if (category === 'contra') {
              if (!isCashOrBank) {
                const side = item.type === 'Dr' ? 'Debit' : 'Credit';
                setError(
                  'Row #' + item.rowNumber + ': Contra voucher only allows Cash or Bank accounts. ' + side + ' ledger "' + ledgerDoc.name + '" is not a Cash or Bank account.'
                );
                return;
              }
            }
          }
        }

        // Cost Centre Allocation validation for applicable rows
        const ledgerDoc = ledgers.find((l) => l._id === item.ledger);
        const isCCApplicable = ledgerDoc?.costCentresApplicable === true && !isContra;

        if (isCCApplicable && item.amount > 0) {
          if (item.costCentreAllocations.length === 0) {
            setError(
              `Row #${item.rowNumber} ("${ledgerDoc.name}"): Cost Centre Allocation is required for this ledger. Please add at least one cost centre allocation.`
            );
            return;
          }

          let allocatedTotal = 0;
          for (const a of item.costCentreAllocations) {
            allocatedTotal += a.amount;
          }
          allocatedTotal = Math.round(allocatedTotal * 100) / 100;

          const diff = Math.round(Math.abs(allocatedTotal - item.amount) * 100) / 100;
          if (diff > 0.01) {
            setError(
              `Row #${item.rowNumber} ("${ledgerDoc.name}"): Total Cost Centre allocation (₹${allocatedTotal.toFixed(
                2
              )}) must match the ledger amount (₹${item.amount.toFixed(2)}). Difference: ₹${diff.toFixed(2)}.`
            );
            return;
          }
        }
      }

      if (!isBalanced) {
        setError(
          `Cannot post unbalanced voucher! Total Debit (₹${totalDebit.toFixed(
            2
          )}) must equal Total Credit (₹${totalCredit.toFixed(2)}). Difference: ₹${difference.toFixed(2)}.`
        );
        return;
      }

      if (totalDebit <= 0 && !currentVoucherType?.allowZeroValuedTransactions) {
        setError('Voucher amount must be greater than zero.');
        return;
      }
    } else {
      const hasAnyLedger = cleanedEntries.some((e) => e.ledger);
      if (!hasAnyLedger) {
        setError('Please select at least one ledger account to save as draft.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        voucherType: voucherTypeId,
        voucherNumber: voucherNumber.trim(),
        date,
        referenceNumber: referenceNumber.trim(),
        referenceDate: referenceDate || null,
        branch: branchId || null,
        narration: narration.trim(),
        status: targetStatus,
        entries: cleanedEntries.filter((e) => e.ledger),
      };

      let result;
      if (initialVoucher) {
        result = await updateVoucher(companyId, initialVoucher._id, payload);
      } else {
        result = await createVoucher(companyId, payload);
      }

      const warnings = result.data?.budgetWarnings || result.budgetWarnings || result.data?.voucher?.budgetWarnings || [];
      const clWarnings = result.data?.creditLimitWarnings || result.creditLimitWarnings || result.data?.voucher?.creditLimitWarnings || [];
      if (clWarnings.length > 0) {
        setCreditLimitWarnings(clWarnings);
      }
      if (onSuccess) {
        onSuccess(result.data?.voucher || result.voucher, warnings);
      }
      onClose();
    } catch (err) {
      const errData = err.response?.data?.error || err.response?.data || {};
      if (errData.code === 'CREDIT_LIMIT_EXCEEDED' || err.code === 'CREDIT_LIMIT_EXCEEDED') {
        setCreditLimitBlock(errData.creditLimitDetails || { message: errData.message || err.message });
        setOverrideReasonInput('');
      }
      setError(err.response?.data?.error?.message || err.message || 'Failed to save voucher');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="voucher-modal-dialog"
      title={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
              }}
            >
              <FileText size={20} />
            </div>
            <div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#0f172a', lineHeight: 1.2 }}>
                {initialVoucher ? `Edit Voucher (${initialVoucher.voucherNumber})` : 'Voucher Entry'}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                {selectedCompany?.name || 'Company'} • Standard Double-Entry Accounting
              </div>
            </div>
          </div>

          {currentVoucherType && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  padding: '0.3rem 0.75rem',
                  borderRadius: '6px',
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  border: '1px solid #bfdbfe',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <span>{getVoucherDisplayLabel(currentVoucherType, { showCategory: true })}</span>
              </span>
            </div>
          )}
        </div>
      }
    >
      {/* Voucher-Type Shortcuts Horizontal Toolbar */}
      {!initialVoucher && (
        <div className="voucher-modal-header-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: '#64748b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Voucher Type:
            </span>
            <div className="voucher-shortcuts-container">
              {VOUCHER_SHORTCUTS.map((item) => {
                const isSelected = currentVoucherType?.category === item.category;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectShortcut(item.category)}
                    className={`voucher-shortcut-btn ${isSelected ? 'active' : ''}`}
                    title={`Switch to ${item.label} (${item.key})`}
                  >
                    <span className="voucher-shortcut-badge">{item.key}</span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
            Press <kbd style={{ background: '#e2e8f0', padding: '1px 4px', borderRadius: '3px' }}>F4</kbd> -{' '}
            <kbd style={{ background: '#e2e8f0', padding: '1px 4px', borderRadius: '3px' }}>F9</kbd> to quick-switch
          </div>
        </div>
      )}

      {/* Independently Scrollable Modal Body */}
      <div className="voucher-modal-scrollable-body">
        {/* Error Alert Message */}
        {/* Credit Limit Exceeded Blocking / Override Prompt */}
        {creditLimitBlock && (
          <div
            style={{
              padding: '1rem 1.25rem',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '8px',
              color: '#991b1b',
              fontSize: '0.86rem',
              marginBottom: '1rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.5rem' }}>
              <AlertCircle size={20} style={{ color: '#dc2626' }} />
              Credit Limit Exceeded - Authorization Required
            </div>
            <p style={{ margin: '0 0 0.75rem 0', color: '#7f1d1d' }}>
              Party <b>{creditLimitBlock.ledgerName || 'Customer'}</b> has breached their credit limit.
              {creditLimitBlock.creditLimit > 0 && (
                <span> (Limit: ₹{Number(creditLimitBlock.creditLimit).toLocaleString('en-IN')}, Current: ₹{Number(creditLimitBlock.currentOutstanding || 0).toLocaleString('en-IN')}, Exceeded by: ₹{Number(creditLimitBlock.exceededAmount || 0).toLocaleString('en-IN')})</span>
              )}
            </p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Enter mandatory override reason (e.g. Approved by Management)..."
                value={overrideReasonInput}
                onChange={(e) => setOverrideReasonInput(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 260,
                  padding: '0.45rem 0.75rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #fca5a5',
                  backgroundColor: '#ffffff',
                }}
              />
              <button
                type="button"
                disabled={!overrideReasonInput.trim()}
                onClick={() => {
                  setError(null);
                  setCreditLimitBlock(null);
                  handleSubmit('posted', { override: true, reason: overrideReasonInput.trim() });
                }}
                className="btn btn-primary"
                style={{
                  backgroundColor: overrideReasonInput.trim() ? '#dc2626' : '#9ca3af',
                  color: '#ffffff',
                  border: 'none',
                  padding: '0.45rem 1rem',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  borderRadius: 6,
                  cursor: overrideReasonInput.trim() ? 'pointer' : 'not-allowed',
                }}
              >
                Authorize & Post Voucher
              </button>
              <button
                type="button"
                onClick={() => setCreditLimitBlock(null)}
                style={{
                  background: 'transparent',
                  border: '1px solid #cbd5e1',
                  padding: '0.45rem 0.75rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  cursor: 'pointer',
                  color: '#475569',
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Credit Limit Warnings Notice */}
        {creditLimitWarnings && creditLimitWarnings.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.75rem',
              padding: '0.85rem 1.15rem',
              background: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '8px',
              color: '#92400e',
              fontSize: '0.86rem',
              marginBottom: '1rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px', color: '#d97706' }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, color: '#b45309', marginBottom: '0.25rem' }}>
                Credit Limit Notice (Advisory):
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', listStyleType: 'disc' }}>
                {creditLimitWarnings.map((w, wIdx) => (
                  <li key={wIdx} style={{ marginTop: '0.15rem' }}>
                    Party <b>{w.ledgerName}</b> has exceeded configured limit of ₹{Number(w.creditLimit).toLocaleString('en-IN')} by ₹{Number(w.exceededAmount).toLocaleString('en-IN')}.
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setCreditLimitWarnings([])}
              style={{ background: 'none', border: 'none', color: '#b45309', cursor: 'pointer', padding: '0 0.25rem' }}
            >
              ✕
            </button>
          </div>
        )}

        {budgetWarnings && budgetWarnings.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.75rem',
              padding: '0.85rem 1.15rem',
              background: '#fffbeb',
              border: '1px solid #fef3c7',
              borderRadius: '8px',
              color: '#92400e',
              fontSize: '0.86rem',
              lineHeight: 1.4,
              marginBottom: '1rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px', color: '#d97706' }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, color: '#b45309', marginBottom: '0.25rem' }}>
                Budget Notice (Advisory Only):
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', listStyleType: 'disc' }}>
                {budgetWarnings.map((w, wIdx) => (
                  <li key={wIdx} style={{ marginTop: '0.15rem' }}>{w.message}</li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setBudgetWarnings([])}
              style={{ background: 'none', border: 'none', color: '#b45309', cursor: 'pointer', padding: '0 0.25rem' }}
              title="Dismiss warning"
            >
              ✕
            </button>
          </div>
        )}

        {error && (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.75rem',
              padding: '0.85rem 1.15rem',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '8px',
              color: '#991b1b',
              fontSize: '0.86rem',
              lineHeight: 1.4,
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Validation Notice:</strong> {error}
            </div>
          </div>
        )}

        {/* Consolidated View Warning Banner */}
        {isConsolidated && !branchId && (
          <div
            style={{
              marginBottom: '1.25rem',
              padding: '0.85rem 1.15rem',
              borderRadius: '8px',
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.75rem',
              color: '#92400e',
              fontSize: '0.86rem',
              lineHeight: 1.4,
            }}
          >
            <AlertCircle size={18} color="#d97706" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong style={{ display: 'block', marginBottom: '2px' }}>Consolidated View Active</strong>
              Vouchers cannot be recorded in consolidated mode. Please select an operational branch below to generate numbers and post this voucher.
            </div>
          </div>
        )}

        {/* Section 1: Voucher Details */}
        <div className="voucher-card-section">
          <div className="voucher-card-title-bar">
            <div className="voucher-card-title">
              <Calendar size={18} color="#2563eb" />
              <span>Voucher Details</span>
            </div>
            {numberingMeta.method && (
              <span
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  color: '#64748b',
                  background: '#f1f5f9',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '4px',
                }}
              >
                Numbering: {numberingMeta.method}
              </span>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '1.25rem',
            }}
          >
            {/* Voucher Type Select */}
            <div>
              <label className="voucher-field-label">
                Voucher Type <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select
                className="voucher-input-styled"
                value={voucherTypeId}
                onChange={(e) => {
                  handleVoucherTypeChange(e.target.value);
                }}
                disabled={submitting}
              >
                {voucherTypes.map((vt) => (
                  <option key={vt._id} value={vt._id}>
                    {getVoucherDisplayLabel(vt, { showCategory: true })}
                  </option>
                ))}
              </select>
            </div>

            {/* Voucher Number */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="voucher-field-label">
                  Voucher Number <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <button
                  type="button"
                  onClick={() => fetchNextNumber(voucherTypeId, date, branchId)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#2563eb',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '3px',
                    padding: 0,
                  }}
                  title="Recalculate next sequential number"
                >
                  <RefreshCw size={11} />
                  <span>Auto</span>
                </button>
              </div>
              <input
                type="text"
                className="voucher-input-styled"
                value={voucherNumber}
                onChange={(e) => {
                  setVoucherNumber(e.target.value);
                  setIsManualNumberOverride(true);
                }}
                placeholder={isConsolidated && !branchId ? 'Select branch first' : 'Auto-generated'}
                disabled={submitting}
                style={{ fontWeight: 600, color: '#0f172a' }}
              />
            </div>

            {/* Voucher Date */}
            <div>
              <label className="voucher-field-label">
                Voucher Date <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                type="date"
                className="voucher-input-styled"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={submitting}
              />
            </div>

            {/* Reference / Bill Number */}
            <div>
              <label className="voucher-field-label">Reference / Bill No.</label>
              <input
                type="text"
                className="voucher-input-styled"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="e.g. INV-2026/04, Cheque No."
                disabled={submitting}
              />
            </div>

            {/* Branch (if branches configured) */}
            {(branches.length > 0 || (authorizedBranches && authorizedBranches.length > 0)) && (
              <div>
                <label className="voucher-field-label">
                  Operational Branch {isConsolidated && <span style={{ color: '#ef4444' }}>*</span>}
                </label>
                <select
                  className="voucher-input-styled"
                  value={branchId}
                  onChange={handleBranchChange}
                  disabled={submitting}
                  style={isConsolidated && !branchId ? { borderColor: '#f59e0b', backgroundColor: '#fffbeb' } : {}}
                >
                  <option value="">{isConsolidated ? '-- Select Operational Branch --' : 'Main Branch / Head Office'}</option>
                  {(branches.length > 0 ? branches : authorizedBranches).map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code || 'Branch'})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Section 2: Accounting Entries (Double Entry Table) */}
        <div className="voucher-card-section">
          <div className="voucher-card-title-bar">
            <div className="voucher-card-title">
              <Scale size={18} color="#2563eb" />
              <span>Accounting Entries</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleAddRow}
              style={{
                padding: '0.4rem 0.85rem',
                fontSize: '0.8rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <Plus size={15} />
              <span>Add Ledger Row</span>
            </button>
          </div>

          <div className="voucher-entries-table-wrapper">
            <table className="voucher-entries-table">
              <thead>
                <tr>
                  <th style={{ width: '45px', textAlign: 'center' }}>#</th>
                  <th style={{ width: '105px' }}>By / To</th>
                  <th>Ledger Account <span style={{ color: '#ef4444' }}>*</span></th>
                  <th style={{ width: '200px', textAlign: 'right' }}>Debit Amount (₹)</th>
                  <th style={{ width: '200px', textAlign: 'right' }}>Credit Amount (₹)</th>
                  <th style={{ width: '50px', textAlign: 'center' }}></th>
                </tr>
              </thead>
              <tbody>
                {entries.map((row, idx) => {
                  const isDr = row.type === 'Dr';
                  const selectedLedger = ledgers.find((l) => l._id === row.ledger);
                  const isContra = currentVoucherType?.category?.toLowerCase() === 'contra';
                  const isCCApplicable = selectedLedger?.costCentresApplicable === true && !isContra;
                  const rowGstInfo = getLedgerGstInfo(selectedLedger);
                  const rowIsTaxLedger = isTaxLedger(selectedLedger);
                  const rowAmount = parseFloat(isDr ? row.debit : row.credit) || 0;

                  const currentAllocations = row.costCentreAllocations || [];
                  let allocatedTotal = 0;
                  currentAllocations.forEach((a) => {
                    allocatedTotal += parseFloat(a.amount) || 0;
                  });
                  allocatedTotal = Math.round(allocatedTotal * 100) / 100;
                  const allocationDiff = Math.round((rowAmount - allocatedTotal) * 100) / 100;
                  const isAllocationBalanced = rowAmount > 0 && Math.abs(allocationDiff) < 0.01;

                  return (
                    <React.Fragment key={row.id}>
                      <tr>
                        {/* Row Index */}
                        <td
                          style={{
                            textAlign: 'center',
                            fontSize: '0.82rem',
                            color: '#94a3b8',
                            fontWeight: 700,
                          }}
                        >
                          {idx + 1}
                        </td>

                        {/* By / To (Dr / Cr) Selector */}
                        <td>
                          <select
                            value={row.type}
                            onChange={(e) => handleRowTypeChange(row.id, e.target.value)}
                            style={{
                              width: '100%',
                              height: '38px',
                              padding: '0.35rem 0.5rem',
                              borderRadius: '6px',
                              border: isDr ? '1px solid #bfdbfe' : '1px solid #fed7aa',
                              background: isDr ? '#eff6ff' : '#fff7ed',
                              color: isDr ? '#1d4ed8' : '#c2410c',
                              fontWeight: 700,
                              fontSize: '0.84rem',
                              cursor: 'pointer',
                            }}
                          >
                            <option value="Dr">Dr (By)</option>
                            <option value="Cr">Cr (To)</option>
                          </select>
                        </td>

                        {/* Ledger Account Selection */}
                        <td>
                          <SearchableSelect
                            options={getOptionsForRow(row.type, row.ledger)}
                            value={row.ledger}
                            onChange={(val) => handleRowLedgerChange(row.id, val)}
                            placeholder={getPlaceholderForRow(row.type)}
                          />

                          {/* Dynamic GST Details & Tax Breakdown */}
                          {rowGstInfo && (
                            <div
                              style={{
                                marginTop: '0.35rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.45rem',
                                flexWrap: 'wrap',
                              }}
                            >
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  backgroundColor: '#ecfdf5',
                                  color: '#065f46',
                                  border: '1px solid #a7f3d0',
                                  padding: '0.15rem 0.45rem',
                                  borderRadius: '4px',
                                }}
                              >
                                <Percent size={11} color="#059669" />
                                GST: {rowGstInfo.rate}% {rowGstInfo.hsn ? `| HSN: ${rowGstInfo.hsn}` : ''} ({rowGstInfo.supplyType})
                              </span>

                              {rowAmount > 0 && isGstApplicableVoucher && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.2rem',
                                    fontSize: '0.72rem',
                                    fontWeight: 600,
                                    backgroundColor: '#f0fdf4',
                                    color: '#15803d',
                                    border: '1px solid #bbf7d0',
                                    padding: '0.15rem 0.45rem',
                                    borderRadius: '4px',
                                  }}
                                >
                                  {effectiveSupplyType === 'intra'
                                    ? `Tax: CGST ${(rowGstInfo.rate / 2)}% (₹${((rowAmount * rowGstInfo.rate) / 200).toFixed(2)}) + SGST ${(rowGstInfo.rate / 2)}% (₹${((rowAmount * rowGstInfo.rate) / 200).toFixed(2)})`
                                    : `Tax: IGST ${rowGstInfo.rate}% (₹${((rowAmount * rowGstInfo.rate) / 100).toFixed(2)})`}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Dynamic Tax Ledger Badge */}
                          {rowIsTaxLedger && (
                            <div style={{ marginTop: '0.35rem' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  backgroundColor: '#f5f3ff',
                                  color: '#6d28d9',
                                  border: '1px solid #ddd6fe',
                                  padding: '0.15rem 0.45rem',
                                  borderRadius: '4px',
                                }}
                              >
                                <Scale size={11} color="#7c3aed" />
                                Statutory Duties & Taxes
                              </span>
                            </div>
                          )}

                          {/* Dynamic Cost Centre Indicator and Toggle */}
                          {isCCApplicable && (
                            <div
                              style={{
                                marginTop: '0.35rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.45rem',
                                flexWrap: 'wrap',
                              }}
                            >
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  backgroundColor: '#eef2ff',
                                  color: '#4338ca',
                                  border: '1px solid #c7d2fe',
                                  padding: '0.15rem 0.45rem',
                                  borderRadius: '4px',
                                }}
                              >
                                <Target size={11} color="#4f46e5" />
                                Cost Centres Applicable
                              </span>

                              <button
                                type="button"
                                onClick={() => handleToggleAllocationExpand(row.id)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  color: isAllocationBalanced
                                    ? '#16a34a'
                                    : allocationDiff > 0
                                    ? '#b45309'
                                    : '#dc2626',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.2rem',
                                  padding: '0.1rem 0.35rem',
                                  borderRadius: '4px',
                                  backgroundColor: isAllocationBalanced
                                    ? '#f0fdf4'
                                    : allocationDiff > 0
                                    ? '#fffbeb'
                                    : '#fef2f2',
                                }}
                              >
                                {row.isAllocationsExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                <span>
                                  {isAllocationBalanced
                                    ? `Allocated: ₹${allocatedTotal.toLocaleString('en-IN', {
                                        minimumFractionDigits: 2,
                                      })} (100%)`
                                    : allocationDiff > 0
                                    ? `Remaining: ₹${allocationDiff.toLocaleString('en-IN', {
                                        minimumFractionDigits: 2,
                                      })}`
                                    : `Exceeded by: ₹${Math.abs(allocationDiff).toLocaleString('en-IN', {
                                        minimumFractionDigits: 2,
                                      })}`}
                                </span>
                              </button>
                            </div>
                          )}

                          {currentVoucherType?.allowNarrationPerLedger && (
                            <input
                              type="text"
                              placeholder="Line item remarks / narration..."
                              value={row.narration}
                              onChange={(e) => handleRowNarrationChange(row.id, e.target.value)}
                              style={{
                                width: '100%',
                                marginTop: '0.35rem',
                                padding: '0.3rem 0.55rem',
                                fontSize: '0.75rem',
                                border: '1px solid #e2e8f0',
                                borderRadius: '4px',
                                color: '#64748b',
                              }}
                            />
                          )}
                        </td>

                        {/* Debit Amount */}
                        <td>
                          <input
                            type="text"
                            disabled={!isDr}
                            value={isDr ? row.debit : ''}
                            onChange={(e) => handleRowAmountChange(row.id, 'Dr', e.target.value)}
                            placeholder={isDr ? '0.00' : '—'}
                            className="voucher-amount-input debit"
                          />
                        </td>

                        {/* Credit Amount */}
                        <td>
                          <input
                            type="text"
                            disabled={isDr}
                            value={!isDr ? row.credit : ''}
                            onChange={(e) => handleRowAmountChange(row.id, 'Cr', e.target.value)}
                            placeholder={!isDr ? '0.00' : '—'}
                            className="voucher-amount-input credit"
                          />
                        </td>

                        {/* Remove Row Button */}
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.id)}
                            disabled={entries.length <= 1}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: entries.length <= 1 ? '#cbd5e1' : '#ef4444',
                              cursor: entries.length <= 1 ? 'not-allowed' : 'pointer',
                              padding: '0.4rem',
                              borderRadius: '4px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              margin: '0 auto',
                            }}
                            title="Remove entry line"
                            aria-label={`Remove row ${idx + 1}`}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>

                      {/* Expandable Cost Centre Allocation Sub-row */}
                      {isCCApplicable && row.isAllocationsExpanded && (
                        <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                          <td colSpan={7} style={{ padding: '0.75rem 1.25rem 1rem 2rem' }}>
                            <div
                              style={{
                                backgroundColor: '#ffffff',
                                border: '1px solid #e2e8f0',
                                borderRadius: '8px',
                                padding: '0.85rem 1rem',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                              }}
                            >
                              {/* Header Bar */}
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  paddingBottom: '0.65rem',
                                  borderBottom: '1px solid #f1f5f9',
                                  marginBottom: '0.75rem',
                                  flexWrap: 'wrap',
                                  gap: '0.5rem',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                  <div
                                    style={{
                                      width: '26px',
                                      height: '26px',
                                      borderRadius: '6px',
                                      backgroundColor: '#e0f2fe',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      color: '#0284c7',
                                    }}
                                  >
                                    <Target size={14} />
                                  </div>
                                  <div>
                                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>
                                      Cost Centre Allocation: {selectedLedger.name}
                                    </span>
                                    <span style={{ fontSize: '0.74rem', color: '#64748b', marginLeft: '0.5rem' }}>
                                      (Ledger Amount: ₹{rowAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
                                    </span>
                                  </div>
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                  <span
                                    style={{
                                      fontSize: '0.74rem',
                                      fontWeight: 600,
                                      padding: '0.2rem 0.55rem',
                                      borderRadius: '12px',
                                      backgroundColor: isAllocationBalanced
                                        ? '#dcfce7'
                                        : allocationDiff > 0
                                        ? '#fef3c7'
                                        : '#fee2e2',
                                      color: isAllocationBalanced
                                        ? '#15803d'
                                        : allocationDiff > 0
                                        ? '#b45309'
                                        : '#b91c1c',
                                      border: `1px solid ${
                                        isAllocationBalanced
                                          ? '#bbf7d0'
                                          : allocationDiff > 0
                                          ? '#fde68a'
                                          : '#fecaca'
                                      }`,
                                    }}
                                  >
                                    {isAllocationBalanced
                                      ? '✓ Fully Allocated'
                                      : allocationDiff > 0
                                      ? `Unallocated: ₹${allocationDiff.toLocaleString('en-IN', {
                                          minimumFractionDigits: 2,
                                        })}`
                                      : `Exceeded by: ₹${Math.abs(allocationDiff).toLocaleString('en-IN', {
                                          minimumFractionDigits: 2,
                                        })}`}
                                  </span>

                                  <button
                                    type="button"
                                    onClick={() => handleAddAllocation(row.id)}
                                    className="btn btn-secondary"
                                    style={{
                                      padding: '0.3rem 0.65rem',
                                      fontSize: '0.74rem',
                                      fontWeight: 600,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.3rem',
                                      color: '#4f46e5',
                                      borderColor: '#c7d2fe',
                                      backgroundColor: '#eef2ff',
                                    }}
                                  >
                                    <Plus size={13} /> Add Allocation
                                  </button>
                                </div>
                              </div>

                              {/* Allocation List */}
                              {currentAllocations.length === 0 ? (
                                <div
                                  style={{
                                    padding: '0.85rem',
                                    textAlign: 'center',
                                    backgroundColor: '#fafafa',
                                    border: '1px dashed #cbd5e1',
                                    borderRadius: '6px',
                                    color: '#64748b',
                                    fontSize: '0.78rem',
                                  }}
                                >
                                  Cost Centre allocation is enabled for this ledger. Click{' '}
                                  <strong>"+ Add Allocation"</strong> to distribute this ledger's ₹
                                  {rowAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} across
                                  departments or projects.
                                </div>
                              ) : (
                                <div style={{ overflowX: 'auto' }}>
                                  <table
                                    style={{
                                      width: '100%',
                                      borderCollapse: 'collapse',
                                      textAlign: 'left',
                                      fontSize: '0.78rem',
                                    }}
                                  >
                                    <thead>
                                      <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                                        <th style={{ padding: '0.4rem 0.5rem', width: '28%' }}>Cost Category *</th>
                                        <th style={{ padding: '0.4rem 0.5rem', width: '32%' }}>Cost Centre *</th>
                                        <th style={{ padding: '0.4rem 0.5rem', width: '20%', textAlign: 'right' }}>
                                          Amount (₹) *
                                        </th>
                                        <th style={{ padding: '0.4rem 0.5rem', width: '14%', textAlign: 'right' }}>
                                          Share (%)
                                        </th>
                                        <th style={{ padding: '0.4rem 0.5rem', width: '6%', textAlign: 'center' }}></th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {currentAllocations.map((alloc, aIdx) => {
                                        const availableCentresForCat = costCentres.filter((c) => {
                                          const cCatId = c.category?._id || c.category;
                                          return !alloc.costCategory || cCatId === alloc.costCategory;
                                        });

                                        return (
                                          <tr key={alloc.id || aIdx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                            {/* Cost Category */}
                                            <td style={{ padding: '0.4rem 0.5rem' }}>
                                              <select
                                                className="form-select"
                                                value={alloc.costCategory}
                                                onChange={(e) =>
                                                  handleAllocationChange(
                                                    row.id,
                                                    alloc.id,
                                                    'costCategory',
                                                    e.target.value
                                                  )
                                                }
                                                style={{
                                                  height: '32px',
                                                  fontSize: '0.78rem',
                                                  padding: '0.2rem 0.45rem',
                                                }}
                                              >
                                                <option value="">-- Select Category --</option>
                                                {costCategories.map((cat) => (
                                                  <option key={cat._id} value={cat._id}>
                                                    {cat.name} ({cat.code})
                                                  </option>
                                                ))}
                                              </select>
                                            </td>

                                            {/* Cost Centre */}
                                            <td style={{ padding: '0.4rem 0.5rem' }}>
                                              <select
                                                className="form-select"
                                                value={alloc.costCentre}
                                                onChange={(e) =>
                                                  handleAllocationChange(
                                                    row.id,
                                                    alloc.id,
                                                    'costCentre',
                                                    e.target.value
                                                  )
                                                }
                                                style={{
                                                  height: '32px',
                                                  fontSize: '0.78rem',
                                                  padding: '0.2rem 0.45rem',
                                                }}
                                              >
                                                <option value="">-- Select Cost Centre --</option>
                                                {availableCentresForCat.map((c) => (
                                                  <option key={c._id} value={c._id}>
                                                    {c.name} ({c.code})
                                                  </option>
                                                ))}
                                              </select>
                                            </td>

                                            {/* Amount */}
                                            <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right' }}>
                                              <input
                                                type="text"
                                                className="form-input"
                                                placeholder="0.00"
                                                value={alloc.amount}
                                                onChange={(e) => {
                                                  const val = e.target.value;
                                                  if (val === '' || /^\d*\.?\d*$/.test(val)) {
                                                    handleAllocationChange(row.id, alloc.id, 'amount', val);
                                                  }
                                                }}
                                                style={{
                                                  height: '32px',
                                                  fontSize: '0.78rem',
                                                  textAlign: 'right',
                                                  fontWeight: 600,
                                                  color: '#0f172a',
                                                  padding: '0.2rem 0.45rem',
                                                }}
                                              />
                                            </td>

                                            {/* Percentage */}
                                            <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right' }}>
                                              <input
                                                type="text"
                                                className="form-input"
                                                placeholder="%"
                                                value={alloc.percentage}
                                                onChange={(e) => {
                                                  const val = e.target.value;
                                                  if (val === '' || /^\d*\.?\d*$/.test(val)) {
                                                    handleAllocationChange(row.id, alloc.id, 'percentage', val);
                                                  }
                                                }}
                                                style={{
                                                  height: '32px',
                                                  fontSize: '0.78rem',
                                                  textAlign: 'right',
                                                  padding: '0.2rem 0.45rem',
                                                  color: '#475569',
                                                }}
                                              />
                                            </td>

                                            {/* Remove button */}
                                            <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                                              <button
                                                type="button"
                                                onClick={() => handleRemoveAllocation(row.id, alloc.id)}
                                                style={{
                                                  border: 'none',
                                                  background: 'transparent',
                                                  color: '#ef4444',
                                                  cursor: 'pointer',
                                                  padding: '0.25rem',
                                                  borderRadius: '4px',
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  justifyContent: 'center',
                                                  margin: '0 auto',
                                                }}
                                                title="Remove allocation"
                                              >
                                                <Trash2 size={14} />
                                              </button>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                    <tfoot>
                                      <tr style={{ borderTop: '2px solid #e2e8f0', fontWeight: 700, color: '#1e293b' }}>
                                        <td colSpan={2} style={{ padding: '0.5rem 0.5rem', textAlign: 'right' }}>
                                          Total Allocated:
                                        </td>
                                        <td
                                          style={{
                                            padding: '0.5rem 0.5rem',
                                            textAlign: 'right',
                                            color: isAllocationBalanced ? '#16a34a' : '#dc2626',
                                            fontSize: '0.85rem',
                                          }}
                                        >
                                          ₹{allocatedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.5rem', textAlign: 'right', color: '#64748b' }}>
                                          {rowAmount > 0 ? ((allocatedTotal / rowAmount) * 100).toFixed(1) : '0.0'}%
                                        </td>
                                        <td></td>
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Add Row Button at bottom of table */}
          <div style={{ marginTop: '0.85rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleAddRow}
              style={{
                padding: '0.4rem 0.85rem',
                fontSize: '0.78rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                color: '#2563eb',
              }}
            >
              <Plus size={14} />
              <span>Add another line item</span>
            </button>
          </div>
        </div>

        {/* Section 2B: GST Tax Computation & Auto-Balancing (Purchase & Sales) */}
        {isGstApplicableVoucher && (gstComputation?.hasTaxable || hasAnyGstLedgerInVoucher) && (
          <div
            className="voucher-card-section"
            style={{
              background: '#f0fdfa',
              border: '1px solid #99f6e4',
              borderRadius: '8px',
              padding: '0.85rem 1rem',
              marginBottom: '1rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '6px',
                    background: '#ccfbf1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#0f766e',
                  }}
                >
                  <Percent size={16} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#134e4a' }}>
                    GST Tax Computation ({isPurchase ? 'Input Tax Credit' : 'Output Tax Liability'})
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#0f766e' }}>
                    {companyState ? `Company State: ${companyState}` : 'Company State not set'}
                    {partyLocationSummary ? ` | Party: ${partyLocationSummary}` : ''}
                  </div>
                </div>
              </div>

              {/* Supply Type Selector: Intra-State vs Inter-State */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#134e4a' }}>Supply Type:</span>
                <button
                  type="button"
                  onClick={() => setGstSupplyType('intra')}
                  style={{
                    padding: '0.25rem 0.6rem',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    cursor: 'pointer',
                    border: effectiveSupplyType === 'intra' ? '1px solid #0d9488' : '1px solid #cbd5e1',
                    background: effectiveSupplyType === 'intra' ? '#0d9488' : '#ffffff',
                    color: effectiveSupplyType === 'intra' ? '#ffffff' : '#475569',
                  }}
                >
                  Intra-State (CGST + SGST)
                </button>
                <button
                  type="button"
                  onClick={() => setGstSupplyType('inter')}
                  style={{
                    padding: '0.25rem 0.6rem',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    cursor: 'pointer',
                    border: effectiveSupplyType === 'inter' ? '1px solid #0d9488' : '1px solid #cbd5e1',
                    background: effectiveSupplyType === 'inter' ? '#0d9488' : '#ffffff',
                    color: effectiveSupplyType === 'inter' ? '#ffffff' : '#475569',
                  }}
                >
                  Inter-State (IGST)
                </button>
                {gstSupplyType !== 'auto' && (
                  <button
                    type="button"
                    onClick={() => {
                      setGstSupplyType('auto');
                      if (partyLedgerDoc?._id && companyId) {
                        getLedger(companyId, partyLedgerDoc._id)
                          .then((res) => {
                            const fresh = res.data?.ledger || res.ledger;
                            if (fresh?._id) {
                              setLedgers((prev) =>
                                prev.map((l) => (String(l._id) === String(fresh._id) ? { ...l, ...fresh } : l))
                              );
                            }
                          })
                          .catch(() => {});
                      }
                    }}
                    style={{
                      padding: '0.2rem 0.45rem',
                      fontSize: '0.7rem',
                      color: '#0f766e',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                    }}
                  >
                    Reset to Auto
                  </button>
                )}
              </div>
            </div>

            {/* Computation details and Apply action */}
            {gstComputation && gstComputation.hasTaxable ? (
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '6px',
                  border: '1px solid #ccfbf1',
                  padding: '0.75rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Taxable Amount
                    </div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>
                      ₹{gstComputation.totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>

                  {effectiveSupplyType === 'intra' ? (
                    <>
                      <div>
                        <div style={{ fontSize: '0.7rem', color: '#0d9488', textTransform: 'uppercase', fontWeight: 600 }}>
                          CGST (Central)
                        </div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f766e' }}>
                          ₹{gstComputation.totalCgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.7rem', color: '#0d9488', textTransform: 'uppercase', fontWeight: 600 }}>
                          SGST (State)
                        </div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f766e' }}>
                          ₹{gstComputation.totalSgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div>
                      <div style={{ fontSize: '0.7rem', color: '#0d9488', textTransform: 'uppercase', fontWeight: 600 }}>
                        IGST (Integrated)
                      </div>
                      <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f766e' }}>
                        ₹{gstComputation.totalIgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  )}

                  <div>
                    <div style={{ fontSize: '0.7rem', color: '#0d9488', textTransform: 'uppercase', fontWeight: 600 }}>
                      Total Tax
                    </div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0d9488' }}>
                      ₹{gstComputation.totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>

                  <div style={{ borderLeft: '2px solid #e2e8f0', paddingLeft: '1.25rem' }}>
                    <div style={{ fontSize: '0.7rem', color: '#1e293b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Invoice Gross Total
                    </div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f766e' }}>
                      ₹{gstComputation.grossTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {hasAnyGstLedgerInVoucher && (
                    <button
                      type="button"
                      onClick={handleRemoveGstRows}
                      className="btn btn-secondary"
                      style={{
                        padding: '0.45rem 0.75rem',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        color: '#64748b',
                      }}
                    >
                      Clear Tax Rows
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleApplyGst}
                    className="btn btn-primary"
                    style={{
                      padding: '0.45rem 0.95rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      backgroundColor: '#0d9488',
                      borderColor: '#0f766e',
                    }}
                  >
                    <Sparkles size={14} />
                    <span>Apply GST Taxes to Voucher</span>
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: '#0f766e' }}>
                Select a GST-applicable ledger (e.g. <em>Testing office supplies</em>) and enter the taxable amount above to calculate and apply GST taxes automatically.
              </div>
            )}
          </div>
        )}

        {/* Section 3: Totals & Balance Validation Bar */}
        <div className="voucher-card-section" style={{ background: '#f8fafc' }}>
          <div className="voucher-summary-grid">
            {/* Balance Status Banner */}
            <div>
              {isBalanced ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    background: '#ecfdf5',
                    color: '#065f46',
                    border: '1px solid #a7f3d0',
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                  }}
                >
                  <CheckCircle2 size={20} color="#059669" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>Balanced Double-Entry</div>
                    <div style={{ fontSize: '0.75rem', color: '#047857' }}>
                      Total Debit equals Total Credit. Voucher is balanced and ready for posting.
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    background: '#fffbeb',
                    color: '#92400e',
                    border: '1px solid #fde68a',
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                  }}
                >
                  <AlertCircle size={20} color="#d97706" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>
                      Unbalanced by ₹
                      {difference.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      ({totalDebit > totalCredit ? 'Debit is higher' : 'Credit is higher'})
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#b45309' }}>
                      Double-entry principle requires Total Debit to equal Total Credit before posting.
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Amount Summary Cards */}
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
              {/* Debit Card */}
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '8px',
                  padding: '0.65rem 1.15rem',
                  minWidth: '150px',
                  textAlign: 'right',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                  Total Debit (Dr)
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#1d4ed8', marginTop: '2px' }}>
                  ₹{totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>

              {/* Credit Card */}
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #fed7aa',
                  borderRadius: '8px',
                  padding: '0.65rem 1.15rem',
                  minWidth: '150px',
                  textAlign: 'right',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                  Total Credit (Cr)
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#c2410c', marginTop: '2px' }}>
                  ₹{totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>

              {/* Difference Card */}
              <div
                style={{
                  background: '#ffffff',
                  border: isBalanced ? '1px solid #a7f3d0' : '1px solid #fecaca',
                  borderRadius: '8px',
                  padding: '0.65rem 1.15rem',
                  minWidth: '130px',
                  textAlign: 'right',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                  Difference
                </div>
                <div
                  style={{
                    fontSize: '1.15rem',
                    fontWeight: 800,
                    color: isBalanced ? '#047857' : '#dc2626',
                    marginTop: '2px',
                  }}
                >
                  ₹{difference.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 4: Narration */}
        <div className="voucher-card-section">
          <div className="voucher-card-title-bar">
            <div className="voucher-card-title">
              <AlignLeft size={18} color="#2563eb" />
              <span>Narration & Remarks</span>
            </div>
          </div>

          <textarea
            rows={3}
            value={narration}
            onChange={(e) => setNarration(e.target.value)}
            placeholder="Enter common voucher narration (e.g. Being payment made towards rent for the month of May 2026 via HDFC Bank cheque #98124)..."
            disabled={submitting}
            style={{
              width: '100%',
              padding: '0.65rem 0.85rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.88rem',
              color: '#0f172a',
              fontFamily: 'inherit',
              lineHeight: 1.5,
              resize: 'vertical',
              outline: 'none',
            }}
          />
        </div>
      </div>

      {/* Fixed Modal Action Footer */}
      <div className="voucher-modal-footer-bar">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onClose}
          disabled={submitting}
          style={{ padding: '0.6rem 1.35rem', fontWeight: 600 }}
        >
          Cancel
        </button>

        <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center' }}>
          {/* Check Budget Button */}
          <button
            type="button"
            onClick={handleCheckBudget}
            disabled={submitting || checkingBudget}
            className="btn btn-secondary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.6rem 1rem',
              fontSize: '0.82rem',
              fontWeight: 600,
              color: '#475569',
            }}
            title="Pre-check whether entries exceed any active budget allocations"
          >
            <Calculator size={16} />
            <span>{checkingBudget ? 'Checking...' : 'Check Budget'}</span>
          </button>

{initialVoucher ? (
            <>
              {initialVoucher.status === 'draft' && (
                <button
                  type="button"
                  onClick={() => handleSubmit('draft')}
                  disabled={submitting}
                  className="btn btn-secondary"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0.6rem 1.25rem',
                    fontWeight: 600,
                  }}
                >
                  <Save size={16} />
                  <span>{submitting ? 'Saving...' : 'Save Draft Changes'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSubmit(initialVoucher.status === 'draft' ? 'posted' : initialVoucher.status)}
                disabled={submitting || !isBalanced}
                className="btn btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.6rem 1.5rem',
                  fontWeight: 700,
                  opacity: !isBalanced ? 0.6 : 1,
                  cursor: !isBalanced ? 'not-allowed' : 'pointer',
                  background: '#2563eb',
                }}
                title={!isBalanced ? 'Voucher must be balanced (Debit = Credit) to save changes' : 'Save Changes'}
              >
                <Save size={16} />
                <span>{submitting ? 'Saving Changes...' : 'Save Changes'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleSubmit('draft')}
                disabled={submitting}
                className="btn btn-secondary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.6rem 1.25rem',
                  fontWeight: 600,
                }}
              >
                <Save size={16} />
                <span>{submitting ? 'Saving...' : 'Save as Draft'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSubmit('posted')}
                disabled={submitting || !isBalanced}
                className="btn btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.6rem 1.5rem',
                  fontWeight: 700,
                  opacity: !isBalanced ? 0.6 : 1,
                  cursor: !isBalanced ? 'not-allowed' : 'pointer',
                  background: '#2563eb',
                }}
                title={!isBalanced ? 'Voucher must be balanced (Debit = Credit) to post' : 'Post Voucher to books'}
              >
                <Send size={16} />
                <span>{submitting ? 'Posting Voucher...' : 'Post Voucher'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
