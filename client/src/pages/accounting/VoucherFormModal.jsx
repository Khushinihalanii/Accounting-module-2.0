import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { getNextVoucherNumber, createVoucher, updateVoucher } from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { listLedgers } from '../../api/ledgers.js';
import { branchesApi } from '../../api/branches.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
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
} from 'lucide-react';

const TALLY_SHORTCUTS = [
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
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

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
  const [entries, setEntries] = useState([
    { id: '1', type: 'Dr', ledger: '', debit: '', credit: '', narration: '' },
    { id: '2', type: 'Cr', ledger: '', debit: '', credit: '', narration: '' },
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
    ])
      .then(([vtRes, lRes, gRes, bRes]) => {
        if (!isMounted) return;
        const vtList = (vtRes.data?.voucherTypes || vtRes.voucherTypes || []).filter((v) => v.isActive);
        const lList = (lRes.data?.ledgers || lRes.ledgers || []).filter((l) => l.isActive);
        const gList = gRes.data?.groups || gRes.groups || [];
        const bList = bRes.branches || bRes.data?.branches || [];

        setVoucherTypes(vtList);
        setLedgers(lList);
        setAccountingGroups(gList);
        setBranches(bList);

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
          setBranchId(initialVoucher.branch || '');

          if (Array.isArray(initialVoucher.entries) && initialVoucher.entries.length > 0) {
            setEntries(
              initialVoucher.entries.map((e, idx) => ({
                id: String(idx + 1),
                type: e.type,
                ledger: typeof e.ledger === 'object' ? e.ledger?._id : e.ledger,
                debit: e.type === 'Dr' ? String(e.amount) : '',
                credit: e.type === 'Cr' ? String(e.amount) : '',
                narration: e.narration || '',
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
          setBranchId(bList.length > 0 ? bList[0]._id : '');
          setEntries([
            { id: '1', type: 'Dr', ledger: '', debit: '', credit: '', narration: '' },
            { id: '2', type: 'Cr', ledger: '', debit: '', credit: '', narration: '' },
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
  }, [isOpen, companyId, initialVoucher]);

  // Fetch next voucher number
  const fetchNextNumber = useCallback(
    async (typeId, vDate) => {
      if (!companyId || !typeId || isManualNumberOverride || (initialVoucher && initialVoucher.status !== 'draft')) {
        return;
      }
      try {
        const res = await getNextVoucherNumber(companyId, typeId, vDate);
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
    [companyId, isManualNumberOverride, initialVoucher]
  );

  useEffect(() => {
    if (voucherTypeId && date && !initialVoucher) {
      fetchNextNumber(voucherTypeId, date);
    }
  }, [voucherTypeId, date, fetchNextNumber, initialVoucher]);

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

  // Tally keyboard shortcuts listener (F4 - F9)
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

  // Add row with Tally smart auto-balancing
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
        },
      ];
    });
  };

  const handleRemoveRow = (id) => {
    if (entries.length <= 1) return;
    setEntries((prev) => prev.filter((r) => r.id !== id));
  };

  // Submit handler (Draft or Posted)
  const handleSubmit = async (targetStatus) => {
    setError(null);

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

    const cleanedEntries = entries.map((r, i) => {
      const amountVal = parseFloat(r.type === 'Dr' ? r.debit : r.credit) || 0;
      return {
        ledger: r.ledger,
        type: r.type,
        amount: Math.round(amountVal * 100) / 100,
        narration: r.narration || '',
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

      if (onSuccess) {
        onSuccess(result.data?.voucher || result.voucher);
      }
      onClose();
    } catch (err) {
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
                <span>{currentVoucherType.name}</span>
                <span style={{ color: '#93c5fd' }}>•</span>
                <span style={{ fontWeight: 500 }}>{currentVoucherType.category}</span>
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
              {TALLY_SHORTCUTS.map((item) => {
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
                disabled={submitting || (initialVoucher && initialVoucher.status !== 'draft')}
              >
                {voucherTypes.map((vt) => (
                  <option key={vt._id} value={vt._id}>
                    {vt.name} ({vt.category})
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
                {!initialVoucher && (
                  <button
                    type="button"
                    onClick={() => fetchNextNumber(voucherTypeId, date)}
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
                )}
              </div>
              <input
                type="text"
                className="voucher-input-styled"
                value={voucherNumber}
                onChange={(e) => {
                  setVoucherNumber(e.target.value);
                  setIsManualNumberOverride(true);
                }}
                placeholder="Auto-generated"
                disabled={submitting || (initialVoucher && initialVoucher.status !== 'draft')}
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
                disabled={submitting || (initialVoucher && initialVoucher.status !== 'draft')}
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
            {branches.length > 0 && (
              <div>
                <label className="voucher-field-label">Operational Branch</label>
                <select
                  className="voucher-input-styled"
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  disabled={submitting}
                >
                  <option value="">Main Branch / Head Office</option>
                  {branches.map((b) => (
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
                  return (
                    <tr key={row.id}>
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
          {/* Save as Draft */}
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

          {/* Post Voucher */}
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
        </div>
      </div>
    </Modal>
  );
}
