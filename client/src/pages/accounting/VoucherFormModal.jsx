import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import {
  AccountGroupSelect,
  LedgerSelect,
  isLedgerInGroupOrSubgroup,
  findLedgerGroupId,
} from '../../components/common/GroupLedgerCascadingSelect.jsx';
import {
  buildGroupMap,
  isCashOrBankLedgerDoc,
  isLedgerAllowedForVoucherSide,
  isGroupRelevantForVoucherSide,
  buildHierarchicalGroupOptions,
  getGroupBreadcrumb,
} from '../../utils/voucherLedgerFiltering.js';
import { getNextVoucherNumber, createVoucher, updateVoucher, correctPostedVoucher } from '../../api/vouchers.js';
import { useAuth } from '../../context/AuthContext.jsx';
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
import { numberToWords } from '../../utils/numberToWords.js';
import NarrationField from '../../components/common/NarrationField.jsx';
import AmountInput from '../../components/common/AmountInput.jsx';
import BillAllocationSection from '../../components/common/BillAllocationSection.jsx';
import { todayInput } from '../../utils/localDate.js';
import {
  hasInvalidAmount,
  INVALID_AMOUNT_MESSAGE,
  isOverrideSwitchedOff,
  isProvisionalVoucherType,
  newIdempotencyKey,
  saveWarnings,
} from '../../utils/voucherEntry.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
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
  Package,
  Boxes,
  ShoppingCart,
  ArrowRightLeft,
  Layers,
  Lock,
  Unlock,
} from 'lucide-react';
import { applySmartAutoBalance, getBalancingRowDefaults, parseAmount, calculateVoucherTotals } from '../../utils/voucherBalancing.js';
import { getInventoryMasters, calculateInventoryAccountingEntries } from '../../api/inventory.js';
import { BILL_ALLOCATION, NO_ALLOCATION, billAllocationLabel } from '../../utils/billAllocation.js';

// Inventory integration inside accounting vouchers is temporarily on hold; set true to re-enable Section A.
const INVENTORY_MODULE_ENABLED = false;

function formatDateInputValue(val) {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T00:00:00/.test(trimmed)) return trimmed.slice(0, 10);
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Voucher categories that can settle, or be kept against, a party's bills. Purchases and sales create the bills. */
const BILL_ALLOCATION_CATEGORIES = ['payment', 'receipt', 'journal', 'credit note', 'debit note'];

const refId = (ref) => String((ref && typeof ref === 'object' ? ref._id : ref) || '');

/** 'Vendor', 'Customer' or '' for a ledger that is not a trade party. */
function tradePartyType(ledger) {
  const groupName = (ledger?.group?.name || '').toLowerCase();
  if (ledger?.accountType === 'Vendor' || groupName.includes('creditor')) return 'Vendor';
  if (ledger?.accountType === 'Customer' || groupName.includes('debtor')) return 'Customer';
  return '';
}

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
  const submitLockRef = React.useRef(false);
  const entryKeyRef = React.useRef(null);
  const [budgetWarnings, setBudgetWarnings] = useState([]);
  const [creditLimitWarnings, setCreditLimitWarnings] = useState([]);
  const [creditLimitBlock, setCreditLimitBlock] = useState(null);
  const [overrideReasonInput, setOverrideReasonInput] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [checkingBudget, setCheckingBudget] = useState(false);
  const [budgetCheckResult, setBudgetCheckResult] = useState(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Voucher Validation');
  useSyncNotification(
    creditLimitBlock ? (creditLimitBlock.message || 'Credit limit exceeded — override authorization required.') : '',
    'warning',
    'Credit Limit Warning'
  );

  const {
    selectedBranch,
    isConsolidated,
    authorizedBranches = [],
  } = useBranch() || {};
  const { hasPermission, isSuperAdmin } = useAuth() || {};

  const isPostedEdit = initialVoucher?.status === 'posted';
  const isDraftEdit = initialVoucher?.status === 'draft';
  const canReverseOrCancel = Boolean(
    isSuperAdmin ||
      (typeof hasPermission === 'function' &&
        (hasPermission('vouchers.cancel') || hasPermission('vouchers.reverse')))
  );
  const canPost = Boolean(isSuperAdmin || hasPermission?.('vouchers.post'));
  const canOverrideCredit = Boolean(isSuperAdmin || hasPermission?.('credit_limits.override'));
  const canCorrectPosted = Boolean(isPostedEdit && canReverseOrCancel && canPost);

  // Form fields
  const [voucherTypeId, setVoucherTypeId] = useState('');
  const [voucherNumber, setVoucherNumber] = useState('');
  const [isManualNumberOverride, setIsManualNumberOverride] = useState(false);
  const [date, setDate] = useState(todayInput);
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

  // Inventory state
  const [inventoryMasters, setInventoryMasters] = useState({
    items: [],
    categories: [],
    uoms: [],
    warehouses: [],
    parties: [],
    defaultSalesLedgerId: null,
    defaultPurchaseLedgerId: null,
  });
  const [partyLedgerId, setPartyLedgerId] = useState('');
  const [billAllocationData, setBillAllocationData] = useState(null);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [showInventorySection, setShowInventorySection] = useState(false);
  const [isAccountingManuallyEdited, setIsAccountingManuallyEdited] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState(null);

  // Entry rows
  const [gstSupplyType, setGstSupplyType] = useState('auto'); // 'auto' | 'intra' | 'inter'
  const [showAllAccountGroups, setShowAllAccountGroups] = useState(false);
  const [entries, setEntries] = useState([
    { id: '1', type: 'Dr', group: '', ledger: '', debit: '', credit: '', narration: '', costCentreAllocations: [], isAllocationsExpanded: true },
    { id: '2', type: 'Cr', group: '', ledger: '', debit: '', credit: '', narration: '', costCentreAllocations: [], isAllocationsExpanded: true },
  ]);

  // Load masters on open
  useEffect(() => {
    if (!isOpen || !companyId) return;

    entryKeyRef.current = newIdempotencyKey(initialVoucher ? `corr-${initialVoucher._id}` : 'voucher');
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
      INVENTORY_MODULE_ENABLED
        ? getInventoryMasters(companyId).catch(() => ({
            items: [],
            categories: [],
            uoms: [],
            warehouses: [],
            parties: [],
            defaultSalesLedgerId: null,
            defaultPurchaseLedgerId: null,
          }))
        : Promise.resolve({
            items: [],
            categories: [],
            uoms: [],
            warehouses: [],
            parties: [],
            defaultSalesLedgerId: null,
            defaultPurchaseLedgerId: null,
          }),
    ])
      .then(([vtRes, lRes, gRes, bRes, catRes, centreRes, invRes]) => {
        if (!isMounted) return;
        const vtList = (vtRes.data?.voucherTypes || vtRes.voucherTypes || []).filter((v) => v.isActive);
        const lList = (lRes.data?.ledgers || lRes.ledgers || []).filter((l) => l.isActive);
        if (initialVoucher?.voucherType && typeof initialVoucher.voucherType === 'object' && initialVoucher.voucherType._id) {
          if (!vtList.some((vt) => String(vt._id) === String(initialVoucher.voucherType._id))) {
            vtList.unshift(initialVoucher.voucherType);
          }
        }
        if (Array.isArray(initialVoucher?.entries)) {
          for (const ent of initialVoucher.entries) {
            if (ent?.ledger && typeof ent.ledger === 'object' && ent.ledger._id) {
              if (!lList.some((l) => String(l._id) === String(ent.ledger._id))) {
                lList.push(ent.ledger);
              }
            }
          }
        }
        setCorrectionReason('');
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

        const invData = invRes.data || invRes || {};
        setInventoryMasters({
          items: invData.items || [],
          categories: invData.categories || [],
          uoms: invData.uoms || [],
          warehouses: invData.warehouses || [],
          parties: invData.parties || [],
          defaultSalesLedgerId: invData.defaultSalesLedgerId || null,
          defaultPurchaseLedgerId: invData.defaultPurchaseLedgerId || null,
        });

        setShowAllAccountGroups(false);

        if (initialVoucher) {
          // Edit mode (Draft vouchers)
          setVoucherTypeId(initialVoucher.voucherType?._id || initialVoucher.voucherType || '');
          setVoucherNumber(initialVoucher.voucherNumber || '');
          setDate(formatDateInputValue(initialVoucher.date));
          setReferenceNumber(initialVoucher.referenceNumber || '');
          setReferenceDate(formatDateInputValue(initialVoucher.referenceDate));
          setNarration(initialVoucher.narration || '');
          setBranchId(initialVoucher.branch?._id || initialVoucher.branch || '');
          setGstSupplyType(
            initialVoucher.gstSupplyType ||
              (initialVoucher.isInterstate === true
                ? 'inter'
                : initialVoucher.isInterstate === false
                ? 'intra'
                : 'auto')
          );

          setPartyLedgerId(
            typeof initialVoucher.party === 'object'
              ? initialVoucher.party?._id || ''
              : initialVoucher.party || ''
          );

          if (Array.isArray(initialVoucher.inventoryItems) && initialVoucher.inventoryItems.length > 0) {
            setInventoryItems(
              initialVoucher.inventoryItems.map((item, idx) => ({
                id: item._id || String(idx + 1),
                stockItem: typeof item.stockItem === 'object' ? item.stockItem?._id : item.stockItem,
                itemCode: item.itemCode || '',
                itemName: item.itemName || '',
                itemCategory: typeof item.itemCategory === 'object' ? item.itemCategory?._id : item.itemCategory,
                categoryName: item.stockItem?.category?.name || '',
                warehouse: typeof item.warehouse === 'object' ? item.warehouse?._id : item.warehouse,
                quantity: item.quantity !== undefined ? String(item.quantity) : '1',
                uom: item.uom || 'PCS',
                rate: item.rate !== undefined ? String(item.rate) : '0',
                discount: item.discount !== undefined ? String(item.discount) : '0',
                discountType: item.discountType || 'percent',
                taxableAmount: item.taxableAmount !== undefined ? item.taxableAmount : 0,
                gstRate: item.gstRate !== undefined ? item.gstRate : 18,
                gstAmount: item.gstAmount !== undefined ? item.gstAmount : 0,
                cgstAmount: item.cgstAmount !== undefined ? item.cgstAmount : 0,
                sgstAmount: item.sgstAmount !== undefined ? item.sgstAmount : 0,
                igstAmount: item.igstAmount !== undefined ? item.igstAmount : 0,
                totalAmount: item.totalAmount !== undefined ? item.totalAmount : 0,
                availableStock: 0,
                narration: item.narration || '',
              }))
            );
            setShowInventorySection(INVENTORY_MODULE_ENABLED);
          }

          if (Array.isArray(initialVoucher.entries) && initialVoucher.entries.length > 0) {
            setEntries(
              initialVoucher.entries.map((e, idx) => {
                const resolvedLedgerId = typeof e.ledger === 'object' ? e.ledger?._id || '' : e.ledger || '';
                const explicitGroupId = typeof e.group === 'object' ? e.group?._id || '' : e.group || '';
                const populatedLedgerGroupId =
                  typeof e.ledger?.group === 'object' ? e.ledger.group?._id || '' : e.ledger?.group || '';
                const resolvedGroupId =
                  explicitGroupId || populatedLedgerGroupId || findLedgerGroupId(resolvedLedgerId, lList);

                return {
                  id: String(idx + 1),
                  type: e.type,
                  group: resolvedGroupId ? String(resolvedGroupId) : '',
                  ledger: resolvedLedgerId ? String(resolvedLedgerId) : '',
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
                };
              })
            );
          }
        } else {
          // Create mode: select Payment or first available voucher type
          const defaultType = vtList.find((v) => v.category === 'Payment') || vtList[0];
          if (defaultType) {
            setVoucherTypeId(defaultType._id);
          }
          setDate(todayInput());
          setReferenceNumber('');
          setReferenceDate('');
          setNarration('');
          setGstSupplyType('auto');
          let initialBranchId = '';
          if (selectedBranch?._id) {
            initialBranchId = selectedBranch._id;
          } else if (!isConsolidated && authorizedBranches && authorizedBranches.length > 0) {
            initialBranchId = authorizedBranches[0]._id;
          } else if (!isConsolidated && bList.length > 0) {
            initialBranchId = bList[0]._id;
          }
          setBranchId(initialBranchId);
          setPartyLedgerId('');
          setInventoryItems([]);
          setIsAccountingManuallyEdited(false);
          setEntries([
            { id: '1', type: 'Dr', group: '', ledger: '', debit: '', credit: '', narration: '', costCentreAllocations: [], isAllocationsExpanded: true },
            { id: '2', type: 'Cr', group: '', ledger: '', debit: '', credit: '', narration: '', costCentreAllocations: [], isAllocationsExpanded: true },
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

  const isTradeVoucher = useMemo(() => {
    const cat = (currentVoucherType?.category || '').toLowerCase();
    return ['sales', 'purchase', 'credit note', 'debit note'].includes(cat);
  }, [currentVoucherType]);

  const calculateInventoryLine = useCallback((row, isInterstate = false) => {
    const quantity = Math.max(0, parseFloat(row.quantity) || 0);
    const rate = Math.max(0, parseFloat(row.rate) || 0);
    const gross = Math.round(quantity * rate * 100) / 100;

    const discountVal = Math.max(0, parseFloat(row.discount) || 0);
    let discountAmount = 0;
    if (row.discountType === 'amount') {
      discountAmount = Math.min(gross, discountVal);
    } else {
      discountAmount = Math.round((gross * (discountVal / 100)) * 100) / 100;
    }
    discountAmount = Math.min(gross, discountAmount);

    const taxableAmount = Math.max(0, Math.round((gross - discountAmount) * 100) / 100);
    const gstRate = Math.max(0, parseFloat(row.gstRate) || 0);
    const gstAmount = Math.round((taxableAmount * (gstRate / 100)) * 100) / 100;

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (isInterstate) {
      igstAmount = gstAmount;
    } else {
      cgstAmount = Math.round((gstAmount / 2) * 100) / 100;
      sgstAmount = Math.round((gstAmount - cgstAmount) * 100) / 100;
    }

    const totalAmount = Math.round((taxableAmount + gstAmount) * 100) / 100;

    return {
      grossAmount: gross,
      discountAmount,
      taxableAmount,
      gstAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalAmount,
    };
  }, []);

  const inventoryTotals = useMemo(() => {
    const isInter = gstSupplyType === 'inter';
    let totalQty = 0;
    let subtotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    let grandTotal = 0;

    inventoryItems.forEach((row) => {
      if (!row.stockItem) return;
      const calc = calculateInventoryLine(row, isInter);
      totalQty += parseFloat(row.quantity) || 0;
      subtotal += calc.taxableAmount;
      cgstTotal += calc.cgstAmount;
      sgstTotal += calc.sgstAmount;
      igstTotal += calc.igstAmount;
      grandTotal += calc.totalAmount;
    });

    subtotal = Math.round(subtotal * 100) / 100;
    cgstTotal = Math.round(cgstTotal * 100) / 100;
    sgstTotal = Math.round(sgstTotal * 100) / 100;
    igstTotal = Math.round(igstTotal * 100) / 100;
    const taxTotal = Math.round((cgstTotal + sgstTotal + igstTotal) * 100) / 100;
    grandTotal = Math.round((subtotal + taxTotal) * 100) / 100;

    return {
      totalQty,
      subtotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      taxTotal,
      grandTotal,
    };
  }, [inventoryItems, gstSupplyType, calculateInventoryLine]);

  const syncInventoryToAccounting = useCallback((customPartyId = null, customSupplyType = null) => {
    const category = (currentVoucherType?.category || '').toLowerCase();
    if (!['purchase', 'sales', 'credit note', 'debit note'].includes(category)) {
      return;
    }

    const partyId = customPartyId !== null ? customPartyId : partyLedgerId;
    const isInter = (customSupplyType !== null ? customSupplyType : gstSupplyType) === 'inter';

    let subtotal = 0;
    let totalCGST = 0;
    let totalSGST = 0;
    let totalIGST = 0;
    let grandTotal = 0;

    const validItems = inventoryItems.filter((i) => i.stockItem);
    if (validItems.length === 0) return;

    validItems.forEach((item) => {
      const calc = calculateInventoryLine(item, isInter);
      subtotal += calc.taxableAmount;
      totalCGST += calc.cgstAmount;
      totalSGST += calc.sgstAmount;
      totalIGST += calc.igstAmount;
      grandTotal += calc.totalAmount;
    });

    subtotal = Math.round(subtotal * 100) / 100;
    totalCGST = Math.round(totalCGST * 100) / 100;
    totalSGST = Math.round(totalSGST * 100) / 100;
    totalIGST = Math.round(totalIGST * 100) / 100;
    grandTotal = Math.round(grandTotal * 100) / 100;

    const findLedger = (...names) => {
      for (const name of names) {
        const match = ledgers.find((l) => (l.name || '').trim().toLowerCase() === name.toLowerCase());
        if (match) return match;
      }
      return null;
    };

    const purchaseLedger =
      (inventoryMasters.defaultPurchaseLedgerId && ledgers.find((l) => l._id === inventoryMasters.defaultPurchaseLedgerId)) ||
      findLedger('Purchase Account', 'Purchases', 'Raw Material Purchases') ||
      ledgers.find((l) => l.group?.name === 'Purchase Accounts');

    const salesLedger =
      (inventoryMasters.defaultSalesLedgerId && ledgers.find((l) => l._id === inventoryMasters.defaultSalesLedgerId)) ||
      findLedger('Sales Account', 'Sales', 'Domestic Sales') ||
      ledgers.find((l) => l.group?.name === 'Sales Accounts');

    const inputCgst = findLedger('Input CGST', 'CGST Input');
    const inputSgst = findLedger('Input SGST', 'SGST Input');
    const inputIgst = findLedger('Input IGST', 'IGST Input');
    const outputCgst = findLedger('Output CGST', 'CGST Output');
    const outputSgst = findLedger('Output SGST', 'SGST Output');
    const outputIgst = findLedger('Output IGST', 'IGST Output');

    const newEntries = [];
    let rowIdx = 1;

    if (category === 'purchase') {
      if (purchaseLedger) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Dr',
          ledger: purchaseLedger._id,
          debit: String(subtotal),
          credit: '',
          narration: 'Purchase of inventory items',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalCGST > 0 && inputCgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Dr',
          ledger: inputCgst._id,
          debit: String(totalCGST),
          credit: '',
          narration: 'Input CGST on purchases',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalSGST > 0 && inputSgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Dr',
          ledger: inputSgst._id,
          debit: String(totalSGST),
          credit: '',
          narration: 'Input SGST on purchases',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalIGST > 0 && inputIgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Dr',
          ledger: inputIgst._id,
          debit: String(totalIGST),
          credit: '',
          narration: 'Input IGST on purchases',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      newEntries.push({
        id: String(rowIdx++),
        type: 'Cr',
        ledger: partyId || '',
        debit: '',
        credit: String(grandTotal),
        narration: 'Payable to supplier',
        costCentreAllocations: [],
        isAllocationsExpanded: false,
      });
    } else if (category === 'sales') {
      newEntries.push({
        id: String(rowIdx++),
        type: 'Dr',
        ledger: partyId || '',
        debit: String(grandTotal),
        credit: '',
        narration: 'Receivable from customer',
        costCentreAllocations: [],
        isAllocationsExpanded: false,
      });
      if (salesLedger) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Cr',
          ledger: salesLedger._id,
          debit: '',
          credit: String(subtotal),
          narration: 'Sales of inventory items',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalCGST > 0 && outputCgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Cr',
          ledger: outputCgst._id,
          debit: '',
          credit: String(totalCGST),
          narration: 'Output CGST on sales',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalSGST > 0 && outputSgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Cr',
          ledger: outputSgst._id,
          debit: '',
          credit: String(totalSGST),
          narration: 'Output SGST on sales',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalIGST > 0 && outputIgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Cr',
          ledger: outputIgst._id,
          debit: '',
          credit: String(totalIGST),
          narration: 'Output IGST on sales',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
    } else if (category === 'credit note') {
      if (salesLedger) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Dr',
          ledger: salesLedger._id,
          debit: String(subtotal),
          credit: '',
          narration: 'Sales return inward',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalCGST > 0 && outputCgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Dr',
          ledger: outputCgst._id,
          debit: String(totalCGST),
          credit: '',
          narration: 'Output CGST reversal',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalSGST > 0 && outputSgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Dr',
          ledger: outputSgst._id,
          debit: String(totalSGST),
          credit: '',
          narration: 'Output SGST reversal',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalIGST > 0 && outputIgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Dr',
          ledger: outputIgst._id,
          debit: String(totalIGST),
          credit: '',
          narration: 'Output IGST reversal',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      newEntries.push({
        id: String(rowIdx++),
        type: 'Cr',
        ledger: partyId || '',
        debit: '',
        credit: String(grandTotal),
        narration: 'Credit given to customer',
        costCentreAllocations: [],
        isAllocationsExpanded: false,
      });
    } else if (category === 'debit note') {
      newEntries.push({
        id: String(rowIdx++),
        type: 'Dr',
        ledger: partyId || '',
        debit: String(grandTotal),
        credit: '',
        narration: 'Debit note issued to supplier',
        costCentreAllocations: [],
        isAllocationsExpanded: false,
      });
      if (purchaseLedger) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Cr',
          ledger: purchaseLedger._id,
          debit: '',
          credit: String(subtotal),
          narration: 'Purchase return outward',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalCGST > 0 && inputCgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Cr',
          ledger: inputCgst._id,
          debit: '',
          credit: String(totalCGST),
          narration: 'Input CGST reversal',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalSGST > 0 && inputSgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Cr',
          ledger: inputSgst._id,
          debit: '',
          credit: String(totalSGST),
          narration: 'Input SGST reversal',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
      if (totalIGST > 0 && inputIgst) {
        newEntries.push({
          id: String(rowIdx++),
          type: 'Cr',
          ledger: inputIgst._id,
          debit: '',
          credit: String(totalIGST),
          narration: 'Input IGST reversal',
          costCentreAllocations: [],
          isAllocationsExpanded: false,
        });
      }
    }

    if (newEntries.length > 0) {
      setEntries(newEntries);
      setIsAccountingManuallyEdited(false);
      setSyncFeedback('Accounting entries synchronized with inventory!');
      setTimeout(() => setSyncFeedback(null), 3000);
    }
  }, [currentVoucherType, partyLedgerId, gstSupplyType, inventoryItems, ledgers, inventoryMasters, calculateInventoryLine]);

  const handleAddInventoryRow = () => {
    const defaultWarehouse = inventoryMasters.warehouses?.find((w) => w.isDefault) || inventoryMasters.warehouses?.[0];
    setInventoryItems((prev) => [
      ...prev,
      {
        id: String(Date.now() + Math.random()),
        stockItem: '',
        itemCode: '',
        itemName: '',
        itemCategory: '',
        categoryName: '',
        warehouse: defaultWarehouse ? defaultWarehouse._id : '',
        quantity: '1',
        uom: 'PCS',
        rate: '',
        discount: '0',
        discountType: 'percent',
        taxableAmount: 0,
        gstRate: 18,
        gstAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalAmount: 0,
        availableStock: 0,
        narration: '',
      },
    ]);
    setShowInventorySection(true);
  };

  const handleRemoveInventoryRow = (id) => {
    setInventoryItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleStockItemSelect = (rowId, stockItemId) => {
    const item = inventoryMasters.items?.find((i) => i._id === stockItemId);
    if (!item) return;

    const category = (currentVoucherType?.category || '').toLowerCase();
    const isSales = category === 'sales' || category === 'credit note';
    const defaultRate = isSales
      ? item.standardSellingRate || item.openingRate || 0
      : item.standardPurchaseRate || item.openingRate || 0;
    const defaultWarehouse =
      item.defaultWarehouse?._id ||
      inventoryMasters.warehouses?.find((w) => w.isDefault)?._id ||
      (inventoryMasters.warehouses?.[0]?._id || '');

    setInventoryItems((prev) => {
      const updatedList = prev.map((row) => {
        if (row.id !== rowId) return row;
        const updatedRow = {
          ...row,
          stockItem: item._id,
          itemCode: item.code || '',
          itemName: item.name,
          itemCategory: item.category?._id || item.category || '',
          categoryName: item.category?.name || '',
          warehouse: row.warehouse || defaultWarehouse,
          uom: item.uom?.symbol || 'PCS',
          rate: String(defaultRate),
          gstRate: item.gstRate !== undefined ? item.gstRate : 18,
          availableStock: item.currentStock || 0,
        };
        const math = calculateInventoryLine(updatedRow, gstSupplyType === 'inter');
        return {
          ...updatedRow,
          ...math,
        };
      });

      // Auto sync if user hasn't modified accounting
      if (!isAccountingManuallyEdited) {
        setTimeout(() => syncInventoryToAccounting(), 0);
      }
      return updatedList;
    });
  };

  const handleInventoryRowChange = (rowId, field, val) => {
    setInventoryItems((prev) => {
      const updatedList = prev.map((row) => {
        if (row.id !== rowId) return row;
        const updated = { ...row, [field]: val };
        const math = calculateInventoryLine(updated, gstSupplyType === 'inter');
        return {
          ...updated,
          ...math,
        };
      });

      // Auto sync if user hasn't modified accounting
      if (!isAccountingManuallyEdited) {
        setTimeout(() => syncInventoryToAccounting(), 0);
      }
      return updatedList;
    });
  };

  // Ancestry-aware group map
  const groupMap = useMemo(() => buildGroupMap(accountingGroups), [accountingGroups]);

  // Check if ledger is Cash or Bank
  const isCashOrBankLedger = useCallback(
    (ledger) => isCashOrBankLedgerDoc(ledger, groupMap),
    [groupMap]
  );

  // Validate ledger compatibility for a specific row type & voucher category
  const isLedgerAllowedForRow = useCallback(
    (ledgerId, rowType, category) => {
      if (!ledgerId || !category) return true;
      const ledgerDoc = ledgers.find((l) => String(l._id) === String(ledgerId));
      if (!ledgerDoc) return true;
      return isLedgerAllowedForVoucherSide(ledgerDoc, rowType, category, groupMap, {
        showAllGroups: showAllAccountGroups,
      });
    },
    [ledgers, groupMap, showAllAccountGroups]
  );

  // Validate group compatibility for a specific row type & voucher category
  const isGroupAllowedForRow = useCallback(
    (groupId, rowType, category) => {
      if (!groupId || !category) return true;
      const grpDoc = groupMap.get(String(groupId));
      if (!grpDoc) return true;
      return isGroupRelevantForVoucherSide(grpDoc, rowType, category, groupMap, 0, showAllAccountGroups);
    },
    [groupMap, showAllAccountGroups]
  );

  // Keyboard shortcuts listener (F4 - F9)
  const handleSelectShortcut = useCallback(
    (categoryName) => {
      const matched = voucherTypes.find((vt) => vt.category === categoryName);
      if (matched) {
        setVoucherTypeId(matched._id);
        setIsManualNumberOverride(false);
        setShowAllAccountGroups(false);
        fetchNextNumber(matched._id, date);
        setEntries((prev) =>
          prev.map((row) => {
            const allowedLedger = row.ledger ? isLedgerAllowedForRow(row.ledger, row.type, categoryName) : true;
            const allowedGroup = row.group ? isGroupAllowedForRow(row.group, row.type, categoryName) : true;
            return {
              ...row,
              group: allowedGroup ? row.group : '',
              ledger: allowedLedger && allowedGroup ? row.ledger : '',
            };
          })
        );
      }
    },
    [voucherTypes, date, fetchNextNumber, isLedgerAllowedForRow, isGroupAllowedForRow]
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

  // Opposite-side ledger IDs for duplicate / self-cancelling prevention
  const getOppositeSideLedgerIds = useCallback(
    (rowId, rowType) => {
      const ids = new Set();
      entries.forEach((r) => {
        if (r.id !== rowId && r.type !== rowType && r.ledger) {
          ids.add(String(r.ledger));
        }
      });
      return ids;
    },
    [entries]
  );

  // Hierarchical group options filtered by voucher category & Dr/Cr side
  const getGroupOptionsForRow = useCallback(
    (row) => {
      const category = currentVoucherType?.category || '';
      const oppositeSideLedgerIds = getOppositeSideLedgerIds(row.id, row.type);
      return buildHierarchicalGroupOptions(accountingGroups, ledgers, {
        rowType: row.type,
        category,
        showAllGroups: showAllAccountGroups,
        currentGroupId: row.group || '',
        currentSelectedLedgerId: row.ledger || '',
        oppositeSideLedgerIds,
      });
    },
    [accountingGroups, ledgers, currentVoucherType, showAllAccountGroups, getOppositeSideLedgerIds]
  );

  // Per-row ledger eligibility predicate (respects voucher category, Dr/Cr side, and duplicates)
  const getLedgerFilterForRow = useCallback(
    (row) => {
      const category = currentVoucherType?.category || '';
      const oppositeSideLedgerIds = getOppositeSideLedgerIds(row.id, row.type);
      return (ledgerDoc) =>
        isLedgerAllowedForVoucherSide(ledgerDoc, row.type, category, groupMap, {
          showAllGroups: showAllAccountGroups,
          currentSelectedLedgerId: row.ledger || '',
          oppositeSideLedgerIds,
        });
    },
    [currentVoucherType, groupMap, showAllAccountGroups, getOppositeSideLedgerIds]
  );

  // Dynamic placeholder for group SearchableSelect
  const getGroupPlaceholderForRow = useCallback(
    (rowType) => {
      const category = currentVoucherType?.category?.toLowerCase();
      if (category === 'payment') {
        return rowType === 'Dr'
          ? 'Step 1: Expense / Party Group...'
          : 'Step 1: Cash / Bank Group...';
      }
      if (category === 'receipt') {
        return rowType === 'Dr'
          ? 'Step 1: Cash / Bank Group...'
          : 'Step 1: Income / Debtor Group...';
      }
      if (category === 'contra') {
        return 'Step 1: Cash / Bank Group...';
      }
      if (category === 'sales') {
        return rowType === 'Dr'
          ? 'Step 1: Customer / Asset Group...'
          : 'Step 1: Sales / Tax Group...';
      }
      if (category === 'purchase') {
        return rowType === 'Dr'
          ? 'Step 1: Purchase / Expense Group...'
          : 'Step 1: Vendor / Payment Group...';
      }
      return 'Step 1: Select Group...';
    },
    [currentVoucherType]
  );

  // Dynamic placeholder for ledger SearchableSelect
  const getPlaceholderForRow = useCallback(
    (rowType) => {
      const category = currentVoucherType?.category?.toLowerCase();
      if (category === 'payment') {
        return rowType === 'Dr'
          ? 'Step 2: Select Expense / Party Ledger...'
          : 'Step 2: Select Cash or Bank Account...';
      }
      if (category === 'receipt') {
        return rowType === 'Dr'
          ? 'Step 2: Select Cash or Bank Account...'
          : 'Step 2: Select Income / Party Ledger...';
      }
      if (category === 'contra') {
        return 'Step 2: Select Cash or Bank Account...';
      }
      if (category === 'sales') {
        return rowType === 'Dr'
          ? 'Step 2: Select Customer / Debit Ledger...'
          : 'Step 2: Select Sales / Tax Ledger...';
      }
      return 'Step 2: Select Ledger Account...';
    },
    [currentVoucherType]
  );

  // Real-time calculations: Total Debit, Total Credit, Difference
  const { totalDebit, totalCredit, difference, isBalanced } = useMemo(
    () => calculateVoucherTotals(entries),
    [entries]
  );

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

  // Party saved with the voucher, else the first trade party among the rows
  const isPartyRowRemoved =
    Boolean(partyLedgerId) &&
    (initialVoucher?.entries || []).some((e) => refId(e.ledger) === String(partyLedgerId)) &&
    !entries.some((r) => String(r.ledger) === String(partyLedgerId));
  const inferredPartyId = useMemo(
    () =>
      entries.find((r) => {
        const doc = r.ledger && ledgers.find((l) => String(l._id) === String(r.ledger));
        return doc && !isCashOrBankLedger(doc) && !isTaxLedger(doc) && tradePartyType(doc);
      })?.ledger || '',
    [entries, ledgers, isCashOrBankLedger, isTaxLedger]
  );
  const voucherPartyId =
    (isPartyRowRemoved ? '' : partyLedgerId) ||
    (isGstApplicableVoucher ? partyLedgerDoc?._id : null) ||
    inferredPartyId ||
    null;

  // Bill allocation applies when the voucher reduces what the party owes or is owed
  const supportsAllocation = BILL_ALLOCATION_CATEGORIES.includes(currentVoucherType?.category?.toLowerCase());
  const allocationParty = ledgers.find((l) => String(l._id) === String(voucherPartyId)) || null;
  const allocationPartyType = tradePartyType(allocationParty);
  const partyRows = entries.filter((r) => String(r.ledger) === String(voucherPartyId));
  const allocationAmount =
    partyRows.length > 0
      ? partyRows
          .filter((r) => r.type === (allocationPartyType === 'Vendor' ? 'Dr' : 'Cr'))
          .reduce((sum, r) => sum + parseAmount(r.type === 'Dr' ? r.debit : r.credit), 0)
      : totalDebit;
  const showAllocation = supportsAllocation && Boolean(allocationPartyType) && allocationAmount > 0;
  const savedAllocation = useMemo(() => {
    if (!initialVoucher) return null;
    const billAllocations = initialVoucher.billAllocations || [];
    let allocationMethod = billAllocationLabel(initialVoucher.allocationMethod, billAllocations.length > 0);
    // Only a posted voucher without bills can be corrected; its money stands on account
    if (initialVoucher.status === 'posted' && billAllocations.length === 0 && allocationMethod !== BILL_ALLOCATION.ADVANCE) {
      allocationMethod = BILL_ALLOCATION.ON_ACCOUNT;
    }
    return { allocationMethod, billAllocations };
  }, [initialVoucher]);

  const selectedBranchDoc = useMemo(
    () => branches.find((b) => String(b._id) === String(branchId)) || null,
    [branches, branchId]
  );

  const companyState = useMemo(() => {
    return (
      selectedCompany?.state ||
      selectedCompany?.mailingDetails?.state ||
      selectedCompany?.address?.state ||
      selectedBranchDoc?.state ||
      ''
    ).trim();
  }, [selectedCompany, selectedBranchDoc]);

  const companyGstin = useMemo(() => {
    return (
      selectedCompany?.gstin ||
      selectedCompany?.taxDetails?.gstin ||
      selectedBranchDoc?.gstin ||
      ''
    ).trim();
  }, [selectedCompany, selectedBranchDoc]);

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
            group: findLedgerGroupId(cgstLedger._id, ledgers),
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
            group: findLedgerGroupId(sgstLedger._id, ledgers),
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
            group: findLedgerGroupId(igstLedger._id, ledgers),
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
      const partyRowIdx =
        (partyLedgerDoc?._id
          ? newRows.findIndex((r) => r.type === partySide && String(r.ledger) === String(partyLedgerDoc._id))
          : -1) >= 0
          ? newRows.findIndex((r) => r.type === partySide && String(r.ledger) === String(partyLedgerDoc._id))
          : newRows.findIndex((r) => r.type === partySide);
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
          group: '',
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
    setShowAllAccountGroups(false);
    const newType = voucherTypes.find((vt) => vt._id === newTypeId);
    const category = newType?.category;
    if (category) {
      setEntries((prev) =>
        prev.map((row) => {
          const allowedLedger = row.ledger ? isLedgerAllowedForRow(row.ledger, row.type, category) : true;
          const allowedGroup = row.group ? isGroupAllowedForRow(row.group, row.type, category) : true;
          return {
            ...row,
            group: allowedGroup ? row.group : '',
            ledger: allowedLedger && allowedGroup ? row.ledger : '',
          };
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
        const keepGroup = isGroupAllowedForRow(row.group, newType, category);
        const keepLedger = keepGroup && isLedgerAllowedForRow(row.ledger, newType, category);
        return {
          ...row,
          type: newType,
          group: keepGroup ? row.group : '',
          ledger: keepLedger ? row.ledger : '',
          debit: newType === 'Dr' ? currentAmount : '',
          credit: newType === 'Cr' ? currentAmount : '',
        };
      })
    );
  };

  const handleRowGroupChange = (id, groupId) => {
    setEntries((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (!groupId) {
          return { ...row, group: '', ledger: '' };
        }
        const currentLedgerGroupId = row.ledger ? findLedgerGroupId(row.ledger, ledgers) : '';
        const keepLedger =
          Boolean(row.ledger && currentLedgerGroupId) &&
          isLedgerInGroupOrSubgroup(currentLedgerGroupId, groupId, accountingGroups);
        return {
          ...row,
          group: groupId,
          ledger: keepLedger ? row.ledger : '',
        };
      })
    );
  };

  const handleRowLedgerChange = (id, ledgerId) => {
    setEntries((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const resolvedGroup = row.group || (ledgerId ? findLedgerGroupId(ledgerId, ledgers) : '');
        return {
          ...row,
          group: resolvedGroup,
          ledger: ledgerId,
        };
      })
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
    setIsAccountingManuallyEdited(true);

    setEntries((prev) => {
      const idx = prev.findIndex((r) => r.id === id);
      if (idx === -1) return prev;
      const field = type === 'Dr' ? 'debit' : 'credit';
      return applySmartAutoBalance(prev, idx, field, amountStr);
    });
  };

  const handleRowNarrationChange = (id, val) => {
    setEntries((prev) =>
      prev.map((row) => (row.id === id ? { ...row, narration: val } : row))
    );
  };

  // Add row with smart auto-balancing
  const handleAddRow = () => {
    setIsAccountingManuallyEdited(true);
    setEntries((prev) => {
      const balancing = getBalancingRowDefaults(prev);
      return [
        ...prev,
        {
          id: String(Date.now() + Math.random()),
          type: balancing.type,
          group: '',
          ledger: '',
          debit: balancing.debit,
          credit: balancing.credit,
          isAutoBalanced: balancing.isAutoBalanced,
          isManual: false,
          narration: '',
          costCentreAllocations: [],
          isAllocationsExpanded: true,
        },
      ];
    });
  };

  const handleRemoveRow = (id) => {
    if (entries.length <= 1) return;
    setIsAccountingManuallyEdited(true);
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

  const isProvisional = isProvisionalVoucherType(currentVoucherType);

  // Submit handler (Draft or Posted)
  const handleCheckBudget = async () => {
    try {
      setCheckingBudget(true);
      setError(null);

      const rowsForCheck = entries
        .filter((e) => e.ledger && ((parseFloat(e.debit) || 0) > 0 || (parseFloat(e.credit) || 0) > 0))
        .map((e) => ({
          ledger: e.ledger,
          type: e.type,
          amount: parseFloat(e.type === 'Dr' ? e.debit : e.credit) || 0,
          costCentreAllocations: e.costCentreAllocations,
        }));

      if (rowsForCheck.length === 0) {
        setError('Please select at least one ledger account and enter an amount before checking budget.');
        setCheckingBudget(false);
        return;
      }

      const res = await budgetsApi.checkVoucherBudget(companyId, {
        branch: branchId || null,
        date: date || todayInput(),
        entries: rowsForCheck,
        voucherId: initialVoucher?._id || null,
      });

      const resData = res.data?.data || res.data || res;
      setBudgetCheckResult(resData);
      setBudgetModalOpen(true);

      const warnings = resData.warnings || [];
      setBudgetWarnings(warnings);
    } catch (err) {
      console.error('Failed to validate budget:', err);
      const msg = err.response?.data?.message || err.message || 'Failed to check budget allocations.';
      setError(msg);
    } finally {
      setCheckingBudget(false);
    }
  };

  const handleSubmit = async (targetStatus, overrideParam = null) => {
    if (submitLockRef.current || submitting) return;
    setError(null);

    if (initialVoucher && initialVoucher.status === 'cancelled') {
      setError('Cancelled vouchers are archived for audit compliance and cannot be edited.');
      return;
    }

    if (initialVoucher && initialVoucher.status === 'posted') {
      if (targetStatus !== 'posted') {
        setError('Posted vouchers cannot be reverted to draft.');
        return;
      }
      if (!canCorrectPosted) {
        setError(
          'Posted vouchers cannot be overwritten directly. Reversing and reposting requires Cancel/Reverse and Post voucher permissions.'
        );
        return;
      }
      if (!correctionReason.trim()) {
        setError('Please enter a Correction / Reversal Reason before saving changes to a posted voucher.');
        return;
      }
    }

    if (isConsolidated && !branchId && (branches.length > 0 || authorizedBranches.length > 0)) {
      setError('Voucher creation is not allowed in consolidated view. Please select an operational branch.');
      return;
    }

    if (!voucherTypeId) {
      setError('Please select a voucher type.');
      return;
    }

    if (hasInvalidAmount()) {
      setError(INVALID_AMOUNT_MESSAGE);
      return;
    }

    if (!date) {
      setError('Please provide a valid voucher date.');
      return;
    }

    if (selectedCompany?.booksBeginningFrom) {
      const booksFrom = formatDateInputValue(selectedCompany.booksBeginningFrom);
      if (booksFrom && date < booksFrom) {
        setError(`Voucher date cannot be before ${booksFrom.split('-').reverse().join('-')}, when the company books begin.`);
        return;
      }
    }

    const validInventoryItems = INVENTORY_MODULE_ENABLED
      ? inventoryItems.filter((i) => i.stockItem)
      : [];
    if (INVENTORY_MODULE_ENABLED && isTradeVoucher && targetStatus === 'posted') {
      if (validInventoryItems.length === 0) {
        setError('Section A: Please add at least one stock item in Inventory Details for this trade voucher.');
        return;
      }
      if (!partyLedgerId) {
        setError('Please select a Party / Supplier / Customer for this trade voucher.');
        return;
      }
    }

    if (INVENTORY_MODULE_ENABLED) {
      for (let idx = 0; idx < validInventoryItems.length; idx++) {
        const itm = validInventoryItems[idx];
        const rowNum = idx + 1;
        const q = parseFloat(itm.quantity) || 0;
        if (q <= 0) {
          setError(`Section A, Row #${rowNum} ("${itm.itemName || 'Item'}"): Quantity must be greater than zero.`);
          return;
        }
        const r = parseFloat(itm.rate) || 0;
        if (r < 0) {
          setError(`Section A, Row #${rowNum} ("${itm.itemName || 'Item'}"): Rate cannot be negative.`);
          return;
        }
        if (!itm.warehouse) {
          setError(`Section A, Row #${rowNum} ("${itm.itemName || 'Item'}"): Warehouse / Godown selection is required.`);
          return;
        }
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
        group: r.group || (r.ledger ? findLedgerGroupId(r.ledger, ledgers) : '') || null,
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

      const category = currentVoucherType?.category?.toLowerCase();
      if (category === 'contra') {
        const drLedgerIds = new Set(cleanedEntries.filter((e) => e.type === 'Dr' && e.ledger).map((e) => String(e.ledger)));
        const duplicateContra = cleanedEntries.find((e) => e.type === 'Cr' && e.ledger && drLedgerIds.has(String(e.ledger)));
        if (duplicateContra) {
          const dupDoc = ledgers.find((l) => String(l._id) === String(duplicateContra.ledger));
          setError(
            `Contra voucher cannot debit and credit the same Cash/Bank account ("${dupDoc?.name || 'Ledger'}"). Please select distinct accounts.`
          );
          return;
        }
      }

      for (const item of cleanedEntries) {
        if (!item.ledger) {
          setError('Row #' + item.rowNumber + ': Please select a ledger account.');
          return;
        }
        const selectedLedgerGroupId = findLedgerGroupId(item.ledger, ledgers);
        if (item.group && selectedLedgerGroupId && !isLedgerInGroupOrSubgroup(selectedLedgerGroupId, item.group, accountingGroups)) {
          const ledgerDoc = ledgers.find((l) => String(l._id) === String(item.ledger));
          setError(
            `Row #${item.rowNumber}: Ledger "${ledgerDoc?.name || 'Selected ledger'}" does not belong to the chosen account group.`
          );
          return;
        }
        if (item.amount <= 0 && !currentVoucherType?.allowZeroValuedTransactions) {
          setError('Row #' + item.rowNumber + ': Amount must be greater than zero.');
          return;
        }

        // Voucher-type specific ledger selection validation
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

      if (showAllocation && billAllocationData?.blockReason) {
        setError(billAllocationData.blockReason);
        return;
      }
    } else {
      const hasAnyLedger = cleanedEntries.some((e) => e.ledger);
      if (!hasAnyLedger) {
        setError('Please select at least one ledger account to save as draft.');
        return;
      }
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const payload = {
        voucherType: voucherTypeId,
        voucherNumber: voucherNumber.trim(),
        isManualNumberOverride: Boolean(isManualNumberOverride),
        date,
        referenceNumber: referenceNumber.trim(),
        referenceDate: referenceDate || null,
        branch: branchId || null,
        narration: narration.trim(),
        status: targetStatus,
        party: voucherPartyId,
        ...(supportsAllocation
          ? {
              allocationMethod: (showAllocation && billAllocationData?.allocationMethod) || NO_ALLOCATION,
              billAllocations: (showAllocation && billAllocationData?.billAllocations) || [],
            }
          : {}),
        isInterstate: effectiveSupplyType === 'inter',
        gstSupplyType,
        ...(INVENTORY_MODULE_ENABLED
          ? {
              inventoryItems: validInventoryItems.map((i) => ({
                stockItem: i.stockItem,
                itemCode: i.itemCode || '',
                itemName: i.itemName || '',
                itemCategory: i.itemCategory || null,
                warehouse: i.warehouse || null,
                quantity: Number(i.quantity || 0),
                uom: i.uom || 'PCS',
                rate: Number(i.rate || 0),
                discount: Number(i.discount || 0),
                discountType: i.discountType || 'percent',
                taxableAmount: Number(i.taxableAmount || 0),
                gstRate: Number(i.gstRate || 0),
                gstAmount: Number(i.gstAmount || 0),
                cgstAmount: Number(i.cgstAmount || 0),
                sgstAmount: Number(i.sgstAmount || 0),
                igstAmount: Number(i.igstAmount || 0),
                totalAmount: Number(i.totalAmount || 0),
                narration: i.narration || '',
              })),
            }
          : !initialVoucher
          ? { inventoryItems: [] }
          : {}),
        entries: cleanedEntries.filter((e) => e.ledger),
      };

      let result;
      if (initialVoucher && initialVoucher.status === 'posted') {
        result = await correctPostedVoucher(companyId, initialVoucher._id, {
          ...payload,
          correctionReason: correctionReason.trim(),
          idempotencyKey: entryKeyRef.current,
          ...(overrideParam?.override
            ? { overrideCreditLimit: true, overrideReason: overrideParam.reason }
            : {}),
        });
      } else if (initialVoucher) {
        result = await updateVoucher(companyId, initialVoucher._id, payload);
      } else {
        result = await createVoucher(companyId, {
          ...payload,
          idempotencyKey: entryKeyRef.current,
          ...(overrideParam?.override
            ? { overrideCreditLimit: true, overrideReason: overrideParam.reason }
            : {}),
        });
      }

      const savedVoucher = result.data?.voucher || result.voucher;
      const warnings = saveWarnings(result);
      notify.success(
        isPostedEdit
          ? `Voucher "${initialVoucher.voucherNumber}" reversed and replaced by "${savedVoucher?.voucherNumber || ''}" successfully.`
          : `Voucher ${savedVoucher?.voucherNumber ? `"${savedVoucher.voucherNumber}" ` : ''}${initialVoucher ? 'updated' : 'created'} successfully.`,
        { title: isPostedEdit ? 'Posted Voucher Corrected' : initialVoucher ? 'Voucher Updated' : 'Voucher Created' }
      );
      if (warnings) notify.warning(warnings, { duration: 12000 });
      if (onSuccess) {
        onSuccess(savedVoucher);
      }
      onClose();
    } catch (err) {
      if (err.code === 'CREDIT_LIMIT_EXCEEDED') {
        setCreditLimitBlock({ message: err.message });
        setOverrideReasonInput('');
      }
      setError(err.message || 'Failed to save voucher');
    } finally {
      submitLockRef.current = false;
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
                {initialVoucher
                  ? isPostedEdit
                    ? `Correct Posted Voucher (${initialVoucher.voucherNumber})`
                    : `Edit Draft Voucher (${initialVoucher.voucherNumber})`
                  : 'Voucher Entry'}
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
                {isProvisional && <span style={{ color: '#b45309' }}>· Provisional</span>}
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
        {isPostedEdit && (
          <div
            style={{
              padding: '0.95rem 1.15rem',
              background: canCorrectPosted ? '#fffbeb' : '#fef2f2',
              border: `1px solid ${canCorrectPosted ? '#fde68a' : '#fecaca'}`,
              borderRadius: '8px',
              marginBottom: '1rem',
              color: canCorrectPosted ? '#92400e' : '#991b1b',
              fontSize: '0.84rem',
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <AlertCircle size={17} />
              <span>
                Posted Voucher Accounting Control — Reversal &amp; Repost Workflow
              </span>
            </div>
            {canCorrectPosted ? (
              <>
                <p style={{ margin: '0 0 0.65rem 0', lineHeight: 1.45 }}>
                  Posted vouchers cannot be overwritten directly to preserve double-entry audit logs. Submitting changes below will safely reverse/cancel{' '}
                  <strong>{initialVoucher.voucherNumber}</strong> and post a balanced replacement voucher under the same company, branch, and voucher type.
                </p>
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      marginBottom: '0.3rem',
                      color: '#78350f',
                    }}
                  >
                    Correction / Reversal Reason <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="text"
                    className="voucher-input-styled"
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="e.g. Incorrect expense ledger / revised invoice amount"
                    disabled={submitting}
                    style={{ background: '#ffffff' }}
                  />
                </div>
              </>
            ) : (
              <p style={{ margin: 0, lineHeight: 1.45 }}>
                Posted vouchers are locked and cannot be edited directly under ERP accounting rules. Your current role does not have permission to reverse/cancel and repost posted vouchers (requires Cancel/Reverse and Post voucher permissions).
              </p>
            )}
          </div>
        )}
        {isProvisional && (
          <div
            style={{
              padding: '0.75rem 1rem',
              background: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '8px',
              color: '#92400e',
              fontSize: '0.84rem',
              marginBottom: '1rem',
            }}
          >
            <strong>Provisional voucher.</strong> It is saved for reference only: it gets a number but never affects
            ledgers or reports. To record the amount in the books, enter a Journal voucher.
          </div>
        )}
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
              Credit Limit Exceeded
            </div>
            <p style={{ margin: '0 0 0.75rem 0', color: '#7f1d1d' }}>
              {creditLimitBlock.message}
            </p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {canOverrideCredit && !isOverrideSwitchedOff(creditLimitBlock.message) && (
              <>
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
              </>
              )}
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
                disabled={submitting || Boolean(initialVoucher)}
                title={initialVoucher ? 'Voucher Type is locked while editing an existing voucher' : undefined}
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
                {!initialVoucher && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isManualNumberOverride) {
                          setIsManualNumberOverride(true);
                        } else {
                          setIsManualNumberOverride(false);
                          if (voucherTypeId && date) fetchNextNumber(voucherTypeId, date, branchId);
                        }
                      }}
                      title={isManualNumberOverride ? 'Revert to automatic sequential numbering' : 'Override voucher number manually'}
                      style={{
                        border: 'none',
                        background: isManualNumberOverride ? '#fef3c7' : '#e0f2fe',
                        color: isManualNumberOverride ? '#b45309' : '#0369a1',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '3px',
                        padding: '2px 6px',
                        borderRadius: '4px',
                      }}
                    >
                      {isManualNumberOverride ? <Unlock size={11} /> : <Lock size={11} />}
                      <span>{isManualNumberOverride ? 'Manual' : 'Locked'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsManualNumberOverride(false);
                        if (voucherTypeId && date) fetchNextNumber(voucherTypeId, date, branchId);
                      }}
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
                readOnly={Boolean(initialVoucher) || !isManualNumberOverride}
                placeholder={isConsolidated && !branchId ? 'Select branch first' : 'Auto-generated'}
                disabled={submitting}
                style={{
                  fontWeight: 600,
                  color: '#0f172a',
                  backgroundColor: Boolean(initialVoucher) || !isManualNumberOverride ? '#f8fafc' : '#ffffff',
                }}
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
                  disabled={submitting || Boolean(initialVoucher)}
                  title={initialVoucher ? 'Operational Branch is preserved while editing an existing voucher' : undefined}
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

            {/* Party / Supplier / Customer (Inventory integration mode only) */}
            {INVENTORY_MODULE_ENABLED && (isTradeVoucher || inventoryMasters.parties?.length > 0) && (
              <div>
                <label className="voucher-field-label">
                  Party / Supplier / Customer {isTradeVoucher && <span style={{ color: '#ef4444' }}>*</span>}
                </label>
                <select
                  className="voucher-input-styled"
                  value={partyLedgerId}
                  onChange={(e) => {
                    const pId = e.target.value;
                    setPartyLedgerId(pId);
                    const partyDoc = ledgers.find((l) => l._id === pId);
                    let supply = gstSupplyType;
                    if (partyDoc?.mailingDetails?.state && selectedCompany?.state) {
                      supply = determineGstSupplyType(selectedCompany.state, partyDoc.mailingDetails.state);
                      setGstSupplyType(supply);
                    }
                    if (!isAccountingManuallyEdited && inventoryItems.some((i) => i.stockItem)) {
                      syncInventoryToAccounting(pId, supply);
                    }
                  }}
                  disabled={submitting}
                  style={{ fontWeight: 600, color: '#0f172a' }}
                >
                  <option value="">-- Select Party Account --</option>
                  {inventoryMasters.parties?.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.accountType || p.group?.name || 'Party'})
                    </option>
                  ))}
                </select>
                {partyLedgerId && (() => {
                  const pDoc = ledgers.find((l) => l._id === partyLedgerId);
                  return pDoc ? (
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <span>State: <b>{pDoc.mailingDetails?.state || selectedCompany?.state || 'Local'}</b></span>
                      <span>• GSTIN: <b>{pDoc.taxDetails?.gstin || 'Unregistered'}</b></span>
                    </div>
                  ) : null;
                })()}
              </div>
            )}

            {/* GST Supply Jurisdiction */}
            {(INVENTORY_MODULE_ENABLED || isGstApplicableVoucher) && (
              <div>
                <label className="voucher-field-label">GST Supply Jurisdiction</label>
                <select
                  className="voucher-input-styled"
                  value={gstSupplyType}
                  onChange={(e) => {
                    const supply = e.target.value;
                    setGstSupplyType(supply);
                    if (INVENTORY_MODULE_ENABLED && !isAccountingManuallyEdited && inventoryItems.some((i) => i.stockItem)) {
                      syncInventoryToAccounting(partyLedgerId, supply);
                    }
                  }}
                  disabled={submitting}
                >
                  <option value="auto">Auto-detect from Party</option>
                  <option value="intra">Intra-State (CGST + SGST)</option>
                  <option value="inter">Inter-State (IGST)</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Section A: Inventory Details */}
        {INVENTORY_MODULE_ENABLED && (isTradeVoucher || showInventorySection || inventoryItems.length > 0) && (
          <div className="voucher-card-section" style={{ borderLeft: '4px solid #0f766e' }}>
            <div className="voucher-card-title-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    background: '#f0fdfa',
                    color: '#0f766e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Package size={18} />
                </div>
                <div>
                  <div className="voucher-card-title" style={{ color: '#0f766e', fontSize: '1rem' }}>
                    Section A: Inventory Details
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Stock items, godown, quantities, rates, discounts and taxes
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                {syncFeedback && (
                  <span
                    style={{
                      fontSize: '0.78rem',
                      color: '#047857',
                      fontWeight: 600,
                      background: '#ecfdf5',
                      padding: '0.25rem 0.65rem',
                      borderRadius: '4px',
                      border: '1px solid #a7f3d0',
                    }}
                  >
                    ✓ {syncFeedback}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => syncInventoryToAccounting()}
                  className="btn btn-secondary"
                  style={{
                    padding: '0.35rem 0.75rem',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: '#0f766e',
                    border: '1px solid #99f6e4',
                    background: '#f0fdfa',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                  title="Generate/update balanced double-entry rows in Section B from this inventory list"
                >
                  <Sparkles size={14} color="#0d9488" />
                  <span>Sync to Accounting Entries</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddInventoryRow}
                  className="btn btn-secondary"
                  style={{
                    padding: '0.35rem 0.75rem',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    color: '#1e293b',
                  }}
                >
                  <Plus size={14} />
                  <span>Add Stock Item</span>
                </button>
              </div>
            </div>

            {inventoryItems.length === 0 ? (
              <div
                style={{
                  padding: '2rem',
                  textAlign: 'center',
                  background: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                  borderRadius: '6px',
                  color: '#64748b',
                }}
              >
                <Boxes size={32} style={{ color: '#94a3b8', margin: '0 auto 0.5rem auto' }} />
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#334155' }}>
                  No inventory items added yet
                </div>
                <div style={{ fontSize: '0.8rem', marginTop: '4px' }}>
                  Click "Add Stock Item" to enter goods with godown, quantity, rate and GST.
                </div>
                <button
                  type="button"
                  onClick={handleAddInventoryRow}
                  className="btn btn-primary"
                  style={{
                    marginTop: '0.85rem',
                    padding: '0.45rem 1rem',
                    fontSize: '0.82rem',
                    background: '#0f766e',
                  }}
                >
                  <Plus size={14} style={{ marginRight: '4px' }} />
                  Add First Item
                </button>
              </div>
            ) : (
              <div className="voucher-entries-table-wrapper" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                <table className="voucher-entries-table">
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      <th style={{ width: '35px', textAlign: 'center' }}>#</th>
                      <th style={{ minWidth: '220px' }}>
                        Stock Item <span style={{ color: '#ef4444' }}>*</span>
                      </th>
                      <th style={{ width: '150px' }}>
                        Godown / Warehouse <span style={{ color: '#ef4444' }}>*</span>
                      </th>
                      <th style={{ width: '100px', textAlign: 'right' }}>Qty</th>
                      <th style={{ width: '65px', textAlign: 'center' }}>UOM</th>
                      <th style={{ width: '115px', textAlign: 'right' }}>Rate (₹)</th>
                      <th style={{ width: '115px', textAlign: 'right' }}>Discount</th>
                      <th style={{ width: '125px', textAlign: 'right' }}>Taxable Amt (₹)</th>
                      <th style={{ width: '85px', textAlign: 'center' }}>GST Rate</th>
                      <th style={{ width: '105px', textAlign: 'right' }}>GST Amt (₹)</th>
                      <th style={{ width: '125px', textAlign: 'right' }}>Total (₹)</th>
                      <th style={{ width: '40px', textAlign: 'center' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventoryItems.map((item, idx) => {
                      const itemStockDoc = inventoryMasters.items?.find((i) => i._id === item.stockItem);
                      const isOutward = ['sales', 'debit note'].includes(
                        (currentVoucherType?.category || '').toLowerCase()
                      );
                      const isStockShortage =
                        isOutward &&
                        item.stockItem &&
                        (parseFloat(item.quantity) || 0) > (item.availableStock || 0);

                      return (
                        <React.Fragment key={item.id}>
                          <tr style={{ background: idx % 2 === 0 ? '#ffffff' : '#fcfcfd' }}>
                            <td
                              style={{
                                textAlign: 'center',
                                fontSize: '0.8rem',
                                color: '#94a3b8',
                                fontWeight: 700,
                              }}
                            >
                              {idx + 1}
                            </td>
                            <td>
                              <select
                                className="voucher-input-styled"
                                value={item.stockItem}
                                onChange={(e) => handleStockItemSelect(item.id, e.target.value)}
                                style={{ fontSize: '0.82rem', height: '34px' }}
                              >
                                <option value="">-- Select Stock Item --</option>
                                {inventoryMasters.items?.map((stk) => (
                                  <option key={stk._id} value={stk._id}>
                                    {stk.name} [{stk.code}] (Stock: {stk.currentStock} {stk.uom?.symbol || ''})
                                  </option>
                                ))}
                              </select>
                              {item.categoryName && (
                                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                                  Category: {item.categoryName} • HSN: {itemStockDoc?.hsnCode || 'N/A'}
                                </div>
                              )}
                            </td>
                            <td>
                              <select
                                className="voucher-input-styled"
                                value={item.warehouse}
                                onChange={(e) => handleInventoryRowChange(item.id, 'warehouse', e.target.value)}
                                style={{ fontSize: '0.82rem', height: '34px' }}
                              >
                                <option value="">-- Warehouse --</option>
                                {inventoryMasters.warehouses?.map((wh) => (
                                  <option key={wh._id} value={wh._id}>
                                    {wh.name} {wh.isDefault ? '(Default)' : ''}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                className="voucher-input-styled"
                                value={item.quantity}
                                onChange={(e) => handleInventoryRowChange(item.id, 'quantity', e.target.value)}
                                style={{ textAlign: 'right', fontSize: '0.84rem', height: '34px', fontWeight: 600 }}
                                placeholder="1"
                              />
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                  background: '#f1f5f9',
                                  padding: '0.2rem 0.45rem',
                                  borderRadius: '4px',
                                  color: '#475569',
                                }}
                              >
                                {item.uom || 'PCS'}
                              </span>
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                className="voucher-input-styled"
                                value={item.rate}
                                onChange={(e) => handleInventoryRowChange(item.id, 'rate', e.target.value)}
                                style={{ textAlign: 'right', fontSize: '0.84rem', height: '34px' }}
                                placeholder="0.00"
                              />
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '2px', alignItems: 'center' }}>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="voucher-input-styled"
                                  value={item.discount}
                                  onChange={(e) => handleInventoryRowChange(item.id, 'discount', e.target.value)}
                                  style={{ textAlign: 'right', fontSize: '0.82rem', height: '34px', width: '65%' }}
                                  placeholder="0"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleInventoryRowChange(
                                      item.id,
                                      'discountType',
                                      item.discountType === 'amount' ? 'percent' : 'amount'
                                    )
                                  }
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    background: '#f8fafc',
                                    borderRadius: '4px',
                                    height: '34px',
                                    padding: '0 5px',
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    color: '#475569',
                                  }}
                                  title={item.discountType === 'amount' ? 'Fixed Currency (₹)' : 'Percentage (%)'}
                                >
                                  {item.discountType === 'amount' ? '₹' : '%'}
                                </button>
                              </div>
                            </td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontWeight: 700,
                                color: '#1e293b',
                                fontSize: '0.86rem',
                              }}
                            >
                              ₹
                              {Number(item.taxableAmount || 0).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <select
                                className="voucher-input-styled"
                                value={item.gstRate}
                                onChange={(e) => handleInventoryRowChange(item.id, 'gstRate', e.target.value)}
                                style={{
                                  fontSize: '0.8rem',
                                  height: '34px',
                                  padding: '0 4px',
                                  textAlign: 'center',
                                }}
                              >
                                <option value={0}>0%</option>
                                <option value={5}>5%</option>
                                <option value={12}>12%</option>
                                <option value={18}>18%</option>
                                <option value={28}>28%</option>
                              </select>
                            </td>
                            <td style={{ textAlign: 'right', color: '#64748b', fontSize: '0.84rem' }}>
                              ₹
                              {Number(item.gstAmount || 0).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontWeight: 800,
                                color: '#0f766e',
                                fontSize: '0.9rem',
                              }}
                            >
                              ₹
                              {Number(item.totalAmount || 0).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => handleRemoveInventoryRow(item.id)}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: '#94a3b8',
                                  cursor: 'pointer',
                                  padding: '4px',
                                  borderRadius: '4px',
                                }}
                                title="Remove item"
                              >
                                <Trash2 size={16} />
                              </button>
                            </td>
                          </tr>
                          {isStockShortage && (
                            <tr>
                              <td
                                colSpan={12}
                                style={{
                                  background: '#fef2f2',
                                  padding: '0.4rem 1rem',
                                  borderBottom: '1px solid #fecaca',
                                }}
                              >
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.5rem',
                                    fontSize: '0.78rem',
                                    color: '#991b1b',
                                    fontWeight: 600,
                                  }}
                                >
                                  <AlertCircle size={14} color="#dc2626" />
                                  <span>
                                    Stock Alert: Quantity requested ({item.quantity} {item.uom}) exceeds currently
                                    available stock ({item.availableStock} {item.uom}) in this godown.
                                  </span>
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
            )}

            {inventoryItems.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '1rem',
                  marginTop: '0.85rem',
                  padding: '0.75rem 1rem',
                  background: '#f8fafc',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                    Items: <b style={{ color: '#0f172a' }}>{inventoryItems.filter((i) => i.stockItem).length}</b> •
                    Total Qty: <b style={{ color: '#0f172a' }}>{inventoryTotals.totalQty}</b>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                    Taxable Subtotal:{' '}
                    <b style={{ color: '#0f172a' }}>
                      ₹
                      {inventoryTotals.subtotal.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </b>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                    GST Total ({gstSupplyType === 'inter' ? 'IGST' : 'CGST+SGST'}):{' '}
                    <b style={{ color: '#0f172a' }}>
                      ₹
                      {inventoryTotals.taxTotal.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </b>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        color: '#64748b',
                        textTransform: 'uppercase',
                        fontWeight: 700,
                      }}
                    >
                      Inventory Grand Total
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#0f766e' }}>
                      ₹
                      {inventoryTotals.grandTotal.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Section 2: Section B - Accounting Details (Double Entry Table) */}
        <div className="voucher-card-section">
          <div className="voucher-card-title-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '6px',
                  background: '#eff6ff',
                  color: '#2563eb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Scale size={18} />
              </div>
              <div>
                <div className="voucher-card-title" style={{ color: '#1e293b', fontSize: '1rem' }}>
                  {INVENTORY_MODULE_ENABLED ? 'Section B: Accounting Details' : 'Accounting Details'}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Double-entry Dr / Cr ledger accounts, amounts, cost centres and narrations
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              {currentVoucherType?.category && (
                ['payment', 'receipt', 'contra'].includes(currentVoucherType.category.toLowerCase()) ? (
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      padding: '0.25rem 0.6rem',
                      borderRadius: '999px',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #bfdbfe',
                    }}
                  >
                    {currentVoucherType.category} Cash/Bank Rules Active
                  </span>
                ) : (
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      color: '#475569',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      padding: '0.28rem 0.6rem',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                    title="Filter groups automatically for this voucher type, or check to display all Chart of Accounts groups"
                  >
                    <input
                      type="checkbox"
                      checked={showAllAccountGroups}
                      onChange={(e) => setShowAllAccountGroups(e.target.checked)}
                      style={{ accentColor: '#2563eb' }}
                    />
                    <span>Show All Groups</span>
                  </label>
                )
              )}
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
          </div>

          <div className="voucher-entries-table-wrapper">
            <table className="voucher-entries-table">
              <thead>
                <tr>
                  <th style={{ width: '42px', textAlign: 'center' }}>#</th>
                  <th style={{ width: '112px' }}>By / To</th>
                  <th>Account Group → Ledger Account <span style={{ color: '#ef4444' }}>*</span></th>
                  <th style={{ width: '175px', textAlign: 'right' }}>Debit Amount (₹)</th>
                  <th style={{ width: '175px', textAlign: 'right' }}>Credit Amount (₹)</th>
                  <th style={{ width: '44px', textAlign: 'center' }}></th>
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

                        {/* Cascading Group -> Ledger Selection */}
                        <td style={{ minWidth: '410px' }}>
                          {(() => {
                            const rowGroupOptions = getGroupOptionsForRow(row);
                            const rowLedgerFilter = getLedgerFilterForRow(row);
                            const selectedGroupOption = rowGroupOptions.find(
                              (opt) => String(opt.value) === String(row.group || '')
                            );
                            const selectedGroupBreadcrumb =
                              selectedGroupOption?.breadcrumb ||
                              (row.group ? getGroupBreadcrumb(row.group, groupMap) : '');
                            const hasEmptyEligibleGroup =
                              Boolean(row.group) &&
                              selectedGroupOption &&
                              selectedGroupOption.eligibleCount === 0;

                            return (
                              <>
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'minmax(175px, 44%) minmax(210px, 56%)',
                                    gap: '0.5rem',
                                    alignItems: 'start',
                                  }}
                                >
                                  <AccountGroupSelect
                                    id={`voucher-row-${idx}-group`}
                                    name={`entries[${idx}].group`}
                                    groups={accountingGroups}
                                    ledgers={ledgers}
                                    groupOptionsOverride={rowGroupOptions}
                                    value={row.group || ''}
                                    onChange={(val) => handleRowGroupChange(row.id, val)}
                                    placeholder={getGroupPlaceholderForRow(row.type)}
                                    searchPlaceholder="Search group or subgroup..."
                                    noResultsText="No eligible groups found"
                                    minMenuWidth="260px"
                                  />
                                  <LedgerSelect
                                    id={`voucher-row-${idx}-ledger`}
                                    name={`entries[${idx}].ledger`}
                                    ledgers={ledgers}
                                    groups={accountingGroups}
                                    selectedGroupId={row.group || ''}
                                    value={row.ledger || ''}
                                    onChange={(val) => handleRowLedgerChange(row.id, val)}
                                    filterLedgerFn={rowLedgerFilter}
                                    placeholder={getPlaceholderForRow(row.type)}
                                    disabledPlaceholder="Select Account Group first"
                                    noLedgersText="No eligible ledgers available in this group"
                                    searchPlaceholder="Search ledger name or code..."
                                    minMenuWidth="280px"
                                  />
                                </div>

                                {(selectedGroupBreadcrumb || hasEmptyEligibleGroup) && (
                                  <div
                                    style={{
                                      marginTop: '0.3rem',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '0.5rem',
                                      flexWrap: 'wrap',
                                      fontSize: '0.71rem',
                                    }}
                                  >
                                    {selectedGroupBreadcrumb && (
                                      <span style={{ color: '#64748b' }}>
                                        Group: <strong style={{ color: '#475569' }}>{selectedGroupBreadcrumb}</strong>
                                      </span>
                                    )}
                                    {hasEmptyEligibleGroup && (
                                      <span
                                        style={{
                                          color: '#b45309',
                                          backgroundColor: '#fffbeb',
                                          border: '1px solid #fde68a',
                                          padding: '0.1rem 0.4rem',
                                          borderRadius: '4px',
                                          fontWeight: 500,
                                        }}
                                      >
                                        No eligible ledgers in this group for {row.type} entry — pick another group or subgroup.
                                      </span>
                                    )}
                                  </div>
                                )}
                              </>
                            );
                          })()}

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
                          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                            <AmountInput
                              disabled={!isDr}
                              value={isDr ? row.debit : ''}
                              onChange={(amount) => handleRowAmountChange(row.id, 'Dr', amount)}
                              placeholder={isDr ? '0.00' : '—'}
                              className="voucher-amount-input debit"
                            />
                          </div>
                        </td>

                        {/* Credit Amount */}
                        <td>
                          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                            <AmountInput
                              disabled={isDr}
                              value={!isDr ? row.credit : ''}
                              onChange={(amount) => handleRowAmountChange(row.id, 'Cr', amount)}
                              placeholder={!isDr ? '0.00' : '—'}
                              className="voucher-amount-input credit"
                            />
                          </div>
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
              ) : totalDebit === 0 && totalCredit === 0 ? (
                <div style={{ color: '#64748b', fontSize: '0.84rem', padding: '0.75rem 0' }}>
                  Enter the debit and credit amounts.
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

          {(totalDebit > 0 || totalCredit > 0) && (
            <div
              data-testid="voucher-amount-in-words"
              style={{
                marginTop: '0.75rem',
                paddingTop: '0.65rem',
                borderTop: '1px dashed #cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem',
                fontSize: '0.82rem',
                color: '#334155',
              }}
            >
              <span>
                <strong>Amount in Words:</strong>{' '}
                <span style={{ fontStyle: 'italic', color: '#0f172a', fontWeight: 500 }}>
                  {numberToWords(isBalanced ? totalDebit : totalDebit > 0 ? totalDebit : totalCredit, {
                    decimalWord: selectedCompany?.wordRepresentingAmountAfterDecimal || 'Paise',
                  })}
                </span>
              </span>
            </div>
          )}
        </div>

        {/* Bill Allocation of the party row */}
        {showAllocation && (
          <BillAllocationSection
            key={initialVoucher?._id || 'new'}
            initialData={savedAllocation}
            party={allocationParty}
            ledgers={ledgers}
            partyType={allocationPartyType}
            voucherAmount={allocationAmount}
            voucherDate={date}
            onChange={setBillAllocationData}
            readOnly={isPostedEdit && savedAllocation?.billAllocations.length > 0}
          />
        )}

        {/* Section 4: Narration */}
        <div className="voucher-card-section">
          <NarrationField
            value={narration}
            onChange={(val) => setNarration(val)}
            placeholder="Enter common voucher narration (e.g. Being payment made towards rent for the month of May 2026 via HDFC Bank cheque #98124)..."
            disabled={submitting}
            quickTemplates={[
              'Being payment made towards expenses against vendor invoice.',
              'Being amount received against customer billing settlement.',
              'Being inter-branch fund transfer recorded.',
              'Being adjustment entry passed for financial closing.',
            ]}
          />
        </div>
      </div>

      {/* Inline Budget Pre-check Summary Banner */}
      {budgetCheckResult && budgetCheckResult.summary && (
        <div
          style={{
            margin: '0 1.5rem 1rem 1.5rem',
            padding: '0.75rem 1.15rem',
            background:
              budgetCheckResult.overallStatus === 'exceeded'
                ? '#fef2f2'
                : budgetCheckResult.overallStatus === 'fully_utilized'
                ? '#eff6ff'
                : budgetCheckResult.overallStatus === 'no_budget'
                ? '#fffbeb'
                : '#f0fdf4',
            border: `1px solid ${
              budgetCheckResult.overallStatus === 'exceeded'
                ? '#fecaca'
                : budgetCheckResult.overallStatus === 'fully_utilized'
                ? '#bfdbfe'
                : budgetCheckResult.overallStatus === 'no_budget'
                ? '#fef3c7'
                : '#bbf7d0'
            }`,
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <span
              style={{
                background:
                  budgetCheckResult.overallStatus === 'exceeded'
                    ? '#ef4444'
                    : budgetCheckResult.overallStatus === 'fully_utilized'
                    ? '#2563eb'
                    : budgetCheckResult.overallStatus === 'no_budget'
                    ? '#f59e0b'
                    : '#10b981',
                color: '#fff',
                fontWeight: 700,
                fontSize: '0.75rem',
                padding: '0.2rem 0.55rem',
                borderRadius: '4px',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              {budgetCheckResult.overallStatusLabel || budgetCheckResult.summary.statusLabel}
            </span>
            <span style={{ fontSize: '0.84rem', color: '#1e293b' }}>
              Allocated: <strong>₹{Number(budgetCheckResult.summary.allocatedBudget || 0).toLocaleString('en-IN')}</strong> | 
              Previous: <strong>₹{Number(budgetCheckResult.summary.previousExpenses || 0).toLocaleString('en-IN')}</strong> | 
              Current: <strong>₹{Number(budgetCheckResult.summary.currentVoucherAmount || 0).toLocaleString('en-IN')}</strong> | 
              Remaining: <strong style={{ color: budgetCheckResult.summary.remainingBudget < 0 ? '#dc2626' : '#15803d' }}>
                {budgetCheckResult.summary.remainingBudget < 0 ? '-' : ''}₹{Math.abs(Number(budgetCheckResult.summary.remainingBudget || 0)).toLocaleString('en-IN')}
              </strong>
              <span style={{ color: '#64748b', marginLeft: '0.4rem' }}>
                ({budgetCheckResult.summary.utilizationPercentage}% Utilized)
              </span>
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => setBudgetModalOpen(true)}
              className="btn btn-secondary"
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.78rem',
                fontWeight: 600,
                color: '#2563eb',
                borderColor: '#bfdbfe',
                background: '#ffffff',
              }}
            >
              View Full Details
            </button>
            <button
              type="button"
              onClick={() => setBudgetCheckResult(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                padding: '0.2rem 0.4rem',
                fontSize: '0.9rem',
              }}
              title="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      )}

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
            isPostedEdit ? (
              <button
                type="button"
                onClick={() => handleSubmit('posted')}
                disabled={submitting || !canCorrectPosted || !isBalanced || !correctionReason.trim()}
                className="btn btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.6rem 1.45rem',
                  fontWeight: 700,
                  background: '#2563eb',
                  opacity: submitting || !canCorrectPosted || !isBalanced || !correctionReason.trim() ? 0.6 : 1,
                  cursor:
                    submitting || !canCorrectPosted || !isBalanced || !correctionReason.trim()
                      ? 'not-allowed'
                      : 'pointer',
                }}
                title={
                  !canCorrectPosted
                    ? 'Requires Cancel/Reverse and Post voucher permissions'
                    : !correctionReason.trim()
                    ? 'Enter a correction reason above'
                    : !isBalanced
                    ? 'Voucher must be balanced (Debit = Credit)'
                    : 'Reverse original posted voucher and post corrected replacement'
                }
              >
                <Send size={16} />
                <span>{submitting ? 'Processing Correction...' : 'Reverse & Post Correction'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSubmit('draft')}
                disabled={submitting || !isDraftEdit}
                className="btn btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.6rem 1.45rem',
                  fontWeight: 700,
                  background: '#2563eb',
                  opacity: !isDraftEdit ? 0.6 : 1,
                  cursor: !isDraftEdit ? 'not-allowed' : 'pointer',
                }}
                title="Save updated draft without posting"
              >
                <Save size={16} />
                <span>{submitting ? 'Saving...' : isProvisional ? 'Save Changes' : 'Save Draft Changes'}</span>
              </button>
            )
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
                <span>{submitting ? 'Saving...' : isProvisional ? 'Save Voucher' : 'Save as Draft'}</span>
              </button>

              {!isProvisional && (
              <button
                type="button"
                onClick={() => handleSubmit('posted')}
                disabled={submitting || !isBalanced || !canPost}
                className="btn btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.6rem 1.5rem',
                  fontWeight: 700,
                  opacity: !isBalanced || !canPost ? 0.6 : 1,
                  cursor: !isBalanced || !canPost ? 'not-allowed' : 'pointer',
                  background: '#2563eb',
                }}
                title={!canPost ? 'You do not have permission to post vouchers. Save a draft instead.' : !isBalanced ? 'Voucher must be balanced (Debit = Credit) to post' : 'Post Voucher to books'}
              >
                <Send size={16} />
                <span>{submitting ? 'Posting Voucher...' : 'Post Voucher'}</span>
              </button>
              )}
            </>
          )}
        </div>
      </div>
      {/* Dedicated Budget Validation Result Modal */}
      {budgetModalOpen && budgetCheckResult && (
        <Modal
          isOpen={budgetModalOpen}
          onClose={() => setBudgetModalOpen(false)}
          title="Budget Validation Result"
          maxWidth="750px"
        >
          <div style={{ padding: '0.5rem 0' }}>
            {/* Status Header Banner */}
            {(() => {
              const status = budgetCheckResult.overallStatus || budgetCheckResult.summary?.status;
              let bg = '#ecfdf5';
              let border = '#a7f3d0';
              let textColor = '#065f46';
              let badgeBg = '#10b981';
              let badgeText = '#ffffff';
              let title = 'Within Budget';
              let sub = 'Projected voucher expense is comfortably within the active budget allocation.';
              let IconComponent = CheckCircle2;

              if (status === 'exceeded') {
                bg = '#fef2f2';
                border = '#fecaca';
                textColor = '#991b1b';
                badgeBg = '#ef4444';
                badgeText = '#ffffff';
                title = 'Budget Exceeded';
                sub = `Projected expense exceeds the allocated budget limit by ₹${(budgetCheckResult.summary?.exceededAmount || 0).toLocaleString('en-IN')}.`;
                IconComponent = AlertCircle;
              } else if (status === 'fully_utilized') {
                bg = '#eff6ff';
                border = '#bfdbfe';
                textColor = '#1e40af';
                badgeBg = '#2563eb';
                badgeText = '#ffffff';
                title = 'Budget Fully Utilized';
                sub = 'Projected expense reaches exactly 100% of the allocated budget. Remaining available budget is ₹0.';
                IconComponent = CheckCircle2;
              } else if (status === 'no_budget') {
                bg = '#fffbeb';
                border = '#fef3c7';
                textColor = '#92400e';
                badgeBg = '#f59e0b';
                badgeText = '#ffffff';
                title = 'No Active Budget Mapping';
                sub = 'No active budget allocation or branch mapping was found for the selected account(s).';
                IconComponent = AlertCircle;
              }

              return (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    padding: '1rem 1.25rem',
                    background: bg,
                    border: `1px solid ${border}`,
                    borderRadius: '10px',
                    marginBottom: '1.25rem',
                  }}
                >
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '50%',
                      background: badgeBg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#fff',
                      flexShrink: 0,
                    }}
                  >
                    <IconComponent size={24} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.2rem' }}>
                      <span
                        style={{
                          background: badgeBg,
                          color: badgeText,
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.6rem',
                          borderRadius: '4px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        {title}
                      </span>
                      <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                        {budgetCheckResult.summary?.periodLabel || 'Current FY'} • {budgetCheckResult.summary?.branchName || 'All Branches'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.88rem', color: textColor, fontWeight: 500 }}>
                      {sub}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Key Metrics 5-Card KPI Grid */}
            {budgetCheckResult.summary && (
              <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))',
                    gap: '0.75rem',
                    marginBottom: '1.25rem',
                  }}
                >
                  {/* Card 1: Allocated Budget */}
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '0.85rem 1rem',
                    }}
                  >
                    <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Allocated Budget
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a', marginTop: '0.35rem' }}>
                      ₹{Number(budgetCheckResult.summary.allocatedBudget || 0).toLocaleString('en-IN')}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                      Active allocation
                    </div>
                  </div>

                  {/* Card 2: Previous Expenses */}
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '0.85rem 1rem',
                    }}
                  >
                    <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Previous Expenses
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#475569', marginTop: '0.35rem' }}>
                      ₹{Number(budgetCheckResult.summary.previousExpenses || 0).toLocaleString('en-IN')}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                      Posted in period
                    </div>
                  </div>

                  {/* Card 3: Current Voucher */}
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '0.85rem 1rem',
                    }}
                  >
                    <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Current Voucher
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#2563eb', marginTop: '0.35rem' }}>
                      ₹{Number(budgetCheckResult.summary.currentVoucherAmount || 0).toLocaleString('en-IN')}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                      Current voucher expense
                    </div>
                  </div>

                  {/* Card 4: Remaining Budget */}
                  <div
                    style={{
                      background: budgetCheckResult.summary.remainingBudget < 0 ? '#fef2f2' : '#f0fdf4',
                      border: `1px solid ${budgetCheckResult.summary.remainingBudget < 0 ? '#fecaca' : '#bbf7d0'}`,
                      borderRadius: '8px',
                      padding: '0.85rem 1rem',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: budgetCheckResult.summary.remainingBudget < 0 ? '#991b1b' : '#166534',
                        textTransform: 'uppercase',
                        letterSpacing: '0.03em',
                      }}
                    >
                      Remaining Budget
                    </div>
                    <div
                      style={{
                        fontSize: '1.2rem',
                        fontWeight: 700,
                        color: budgetCheckResult.summary.remainingBudget < 0 ? '#dc2626' : '#15803d',
                        marginTop: '0.35rem',
                      }}
                    >
                      {budgetCheckResult.summary.remainingBudget < 0 ? '-' : ''}₹{Math.abs(Number(budgetCheckResult.summary.remainingBudget || 0)).toLocaleString('en-IN')}
                    </div>
                    <div
                      style={{
                        fontSize: '0.7rem',
                        color: budgetCheckResult.summary.remainingBudget < 0 ? '#b91c1c' : '#16a34a',
                        marginTop: '0.2rem',
                      }}
                    >
                      {budgetCheckResult.summary.remainingBudget < 0 ? 'Exceeded by excess' : 'Available balance'}
                    </div>
                  </div>

                  {/* Card 5: Utilization */}
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '0.85rem 1rem',
                    }}
                  >
                    <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      Utilization
                    </div>
                    <div
                      style={{
                        fontSize: '1.2rem',
                        fontWeight: 700,
                        color:
                          budgetCheckResult.summary.utilizationPercentage > 100
                            ? '#dc2626'
                            : budgetCheckResult.summary.utilizationPercentage === 100
                            ? '#2563eb'
                            : '#15803d',
                        marginTop: '0.35rem',
                      }}
                    >
                      {budgetCheckResult.summary.utilizationPercentage}%
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                      Projected rate
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                {budgetCheckResult.summary.allocatedBudget > 0 && (
                  <div
                    style={{
                      marginBottom: '1.25rem',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '0.85rem 1rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        marginBottom: '0.45rem',
                      }}
                    >
                      <span style={{ color: '#475569' }}>Budget Utilization Progress</span>
                      <span style={{ color: budgetCheckResult.summary.utilizationPercentage > 100 ? '#dc2626' : '#15803d' }}>
                        {budgetCheckResult.summary.utilizationPercentage}% (₹{Number(budgetCheckResult.summary.projectedUtilization || 0).toLocaleString('en-IN')} of ₹{Number(budgetCheckResult.summary.allocatedBudget || 0).toLocaleString('en-IN')})
                      </span>
                    </div>
                    <div style={{ width: '100%', height: '10px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(100, budgetCheckResult.summary.utilizationPercentage)}%`,
                          background:
                            budgetCheckResult.summary.utilizationPercentage > 100
                              ? '#ef4444'
                              : budgetCheckResult.summary.utilizationPercentage >= 85
                              ? '#f59e0b'
                              : '#10b981',
                          borderRadius: '999px',
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Account Level Breakdown Table */}
            {budgetCheckResult.details && budgetCheckResult.details.length > 0 && (
              <div style={{ marginBottom: '1.25rem' }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.5rem' }}>
                  Account Level Budget Breakdown
                </div>
                <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                        <th style={{ padding: '0.6rem 0.75rem', fontWeight: 600 }}>Ledger Account</th>
                        <th style={{ padding: '0.6rem 0.75rem', fontWeight: 600 }}>Branch / Group</th>
                        <th style={{ padding: '0.6rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Allocated</th>
                        <th style={{ padding: '0.6rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Previous</th>
                        <th style={{ padding: '0.6rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Current</th>
                        <th style={{ padding: '0.6rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Remaining</th>
                        <th style={{ padding: '0.6rem 0.75rem', fontWeight: 600, textAlign: 'center' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {budgetCheckResult.details.map((item, idx) => {
                        let statusColor = '#15803d';
                        let statusBg = '#dcfce7';
                        if (item.status === 'exceeded') {
                          statusColor = '#b91c1c';
                          statusBg = '#fee2e2';
                        } else if (item.status === 'fully_utilized') {
                          statusColor = '#1d4ed8';
                          statusBg = '#dbeafe';
                        } else if (item.status === 'no_budget') {
                          statusColor = '#b45309';
                          statusBg = '#fef3c7';
                        }

                        return (
                          <tr key={idx} style={{ borderBottom: idx < budgetCheckResult.details.length - 1 ? '1px solid #f1f5f9' : 'none' }}>
                            <td style={{ padding: '0.6rem 0.75rem', fontWeight: 600, color: '#0f172a' }}>
                              {item.ledgerName}
                              {item.ledgerCode && <span style={{ color: '#64748b', fontWeight: 400, marginLeft: '0.35rem' }}>({item.ledgerCode})</span>}
                            </td>
                            <td style={{ padding: '0.6rem 0.75rem', color: '#475569' }}>
                              <div>{item.branchName || 'All Branches'}</div>
                              {item.groupName && <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{item.groupName}</div>}
                            </td>
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>
                              ₹{Number(item.allocatedBudget || 0).toLocaleString('en-IN')}
                            </td>
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', color: '#64748b' }}>
                              ₹{Number(item.previousExpenses || 0).toLocaleString('en-IN')}
                            </td>
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 600, color: '#2563eb' }}>
                              ₹{Number(item.currentVoucherAmount || 0).toLocaleString('en-IN')}
                            </td>
                            <td
                              style={{
                                padding: '0.6rem 0.75rem',
                                textAlign: 'right',
                                fontWeight: 700,
                                color: item.remainingBudget < 0 ? '#dc2626' : '#15803d',
                              }}
                            >
                              {item.remainingBudget < 0 ? '-' : ''}₹{Math.abs(Number(item.remainingBudget || 0)).toLocaleString('en-IN')}
                            </td>
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                              <span
                                style={{
                                  background: statusBg,
                                  color: statusColor,
                                  fontSize: '0.74rem',
                                  fontWeight: 700,
                                  padding: '0.15rem 0.5rem',
                                  borderRadius: '4px',
                                  display: 'inline-block',
                                }}
                              >
                                {item.statusLabel || item.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Explanatory Policy Footnote */}
            <div
              style={{
                fontSize: '0.76rem',
                color: '#64748b',
                background: '#f8fafc',
                border: '1px solid #f1f5f9',
                borderRadius: '6px',
                padding: '0.6rem 0.85rem',
                lineHeight: 1.5,
                marginBottom: '1rem',
              }}
            >
              <strong>Budget Formula:</strong> Available Budget = Allocated Budget - Previously Posted Expenses • Projected Utilization = Previous Expenses + Current Voucher Amount • Remaining Budget = Allocated Budget - Projected Utilization.
            </div>

            {/* Modal Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', paddingTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setBudgetModalOpen(false)}
                style={{
                  padding: '0.55rem 1.35rem',
                  fontWeight: 600,
                  fontSize: '0.88rem',
                }}
              >
                Close & Return to Voucher
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
