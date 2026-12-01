import React, { useState, useEffect } from 'react';
import {
  X,
  Calculator,
  Percent,
  ArrowRight,
  ShieldAlert,
  Coins,
  CheckCircle2,
  RotateCcw,
  Info,
  Calendar,
  Building2,
  FileText,
} from 'lucide-react';
import { tdsConfigurationsApi } from '../../api/tdsConfigurations.js';
import { listLedgers } from '../../api/ledgers.js';

export const TDS_SECTION_PRESETS = [
  { value: '194C_INDIVIDUAL', label: '194C - Contractor (Individual / HUF - 1%)', rate: 1 },
  { value: '194C_OTHER', label: '194C - Contractor (Company / Firm - 2%)', rate: 2 },
  { value: '194J_TECH', label: '194J - Technical Services (2%)', rate: 2 },
  { value: '194J_PROF', label: '194J - Professional / Royalty (10%)', rate: 10 },
  { value: '194H', label: '194H - Commission / Brokerage (5%)', rate: 5 },
  { value: '194I_PLANT', label: '194I - Plant & Machinery Rent (2%)', rate: 2 },
  { value: '194I_LAND', label: '194I - Land & Building Rent (10%)', rate: 10 },
  { value: '194Q', label: '194Q - Purchase of Goods (0.1%)', rate: 0.1 },
  { value: 'CUSTOM', label: 'Custom TDS Rate', rate: 2 },
];

export default function AdvanceTdsCalculatorModal({
  isOpen,
  onClose,
  companyId,
  initialAmount = 50000,
  partyId = null,
  onApply = null,
}) {
  const [activeTab, setActiveTab] = useState('calculator'); // 'calculator' | 'advances'
  const [calculationMode, setCalculationMode] = useState('GrossUp'); // 'GrossUp' | 'Normal'
  const [amount, setAmount] = useState(initialAmount || 50000);
  const [tdsSection, setTdsSection] = useState('194C_OTHER');
  const [tdsRate, setTdsRate] = useState(2);

  // Results
  const [result, setResult] = useState({
    grossAmount: 0,
    tdsAmount: 0,
    netDisbursedAmount: 0,
  });

  // Advances listing
  const [advances, setAdvances] = useState([]);
  const [loadingAdvances, setLoadingAdvances] = useState(false);

  // Calculate whenever amount, mode, or rate changes
  useEffect(() => {
    const baseAmt = Math.max(0, parseFloat(amount) || 0);
    const rate = Math.max(0, parseFloat(tdsRate) || 0);

    if (baseAmt === 0 || rate === 0) {
      setResult({
        grossAmount: baseAmt,
        tdsAmount: 0,
        netDisbursedAmount: baseAmt,
      });
      return;
    }

    if (calculationMode === 'GrossUp') {
      const factor = 1 - rate / 100;
      if (factor <= 0) return;
      const gross = Math.round((baseAmt / factor) * 100) / 100;
      const tds = Math.round((gross - baseAmt) * 100) / 100;
      setResult({
        grossAmount: gross,
        tdsAmount: tds,
        netDisbursedAmount: baseAmt,
      });
    } else {
      const gross = baseAmt;
      const tds = Math.round(((gross * rate) / 100) * 100) / 100;
      const net = Math.round((gross - tds) * 100) / 100;
      setResult({
        grossAmount: gross,
        tdsAmount: tds,
        netDisbursedAmount: net,
      });
    }
  }, [amount, calculationMode, tdsRate]);

  // Handle section dropdown
  const handleSectionSelect = (secVal) => {
    setTdsSection(secVal);
    const found = TDS_SECTION_PRESETS.find((p) => p.value === secVal);
    if (found && secVal !== 'CUSTOM') {
      setTdsRate(found.rate);
    }
  };

  // Fetch advances when on advances tab
  useEffect(() => {
    if (!isOpen || activeTab !== 'advances' || !companyId || !partyId) return;
    setLoadingAdvances(true);
    tdsConfigurationsApi
      .getPartyAdvancesWithTds(companyId, partyId)
      .then((res) => {
        setAdvances(res?.data || []);
      })
      .catch(() => setAdvances([]))
      .finally(() => setLoadingAdvances(false));
  }, [isOpen, activeTab, companyId, partyId]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-t-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-purple-100 dark:bg-purple-900/50 text-purple-600 dark:text-purple-400 rounded-lg">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                TDS on Advance Payment Calculator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Gross-up calculation & prior advance settlement linking
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 px-6 pt-3 gap-6 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('calculator')}
            className={`pb-2.5 transition-colors border-b-2 flex items-center gap-2 ${
              activeTab === 'calculator'
                ? 'border-purple-600 text-purple-600 dark:text-purple-400 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            <Calculator className="w-4 h-4" />
            Advance TDS Calculator
          </button>
          {partyId && (
            <button
              onClick={() => setActiveTab('advances')}
              className={`pb-2.5 transition-colors border-b-2 flex items-center gap-2 ${
                activeTab === 'advances'
                  ? 'border-purple-600 text-purple-600 dark:text-purple-400 font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Coins className="w-4 h-4" />
              Party Prior Advances ({advances.length})
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {activeTab === 'calculator' ? (
            <>
              {/* Calculation Mode Selector */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Calculation Mode
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setCalculationMode('GrossUp')}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      calculationMode === 'GrossUp'
                        ? 'border-purple-600 bg-purple-50/60 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200 ring-2 ring-purple-500/20'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center justify-between">
                      <span>Reverse Calculation (Gross-Up)</span>
                      {calculationMode === 'GrossUp' && <CheckCircle2 className="w-4 h-4 text-purple-600" />}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Vendor demands net in hand. ERP steps up gross so contractor gets full amount.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCalculationMode('Normal')}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      calculationMode === 'Normal'
                        ? 'border-purple-600 bg-purple-50/60 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200 ring-2 ring-purple-500/20'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center justify-between">
                      <span>Standard Deduction (Normal)</span>
                      {calculationMode === 'Normal' && <CheckCircle2 className="w-4 h-4 text-purple-600" />}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Agreed on gross payment. TDS is subtracted, vendor receives remaining net.
                    </p>
                  </button>
                </div>
              </div>

              {/* Amount & Section Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {calculationMode === 'GrossUp' ? 'Desired Net in Hand (₹)' : 'Gross Advance Amount (₹)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
                    className="w-full text-sm font-semibold font-mono border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    TDS Section & Statutory Rate
                  </label>
                  <select
                    value={tdsSection}
                    onChange={(e) => handleSectionSelect(e.target.value)}
                    className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500"
                  >
                    {TDS_SECTION_PRESETS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Custom rate override */}
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Applicable Rate (%):
                </span>
                <input
                  type="number"
                  min="0.01"
                  max="100"
                  step="0.01"
                  value={tdsRate}
                  onChange={(e) => setTdsRate(parseFloat(e.target.value) || 0)}
                  className="w-24 text-xs font-mono font-semibold border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <span className="text-[11px] text-slate-400">
                  {calculationMode === 'GrossUp'
                    ? `Gross = Desired Net ÷ (1 - ${(tdsRate / 100).toFixed(4)})`
                    : `TDS = Gross × ${(tdsRate / 100).toFixed(4)}`}
                </span>
              </div>

              {/* Live Result Summary Card */}
              <div className="p-4 bg-gradient-to-br from-purple-50 to-slate-50 dark:from-purple-950/30 dark:to-slate-900 rounded-xl border border-purple-200 dark:border-purple-900/60 space-y-3 font-mono">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600 dark:text-slate-400 font-sans">
                    Gross Advance (Booked to Party):
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white text-sm">
                    ₹{result.grossAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600 dark:text-slate-400 font-sans">
                    TDS Deducted u/s {tdsSection.split('_')[0]} ({tdsRate}%):
                  </span>
                  <span className="font-bold text-purple-600 dark:text-purple-400 text-sm">
                    - ₹{result.tdsAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="pt-2 border-t border-purple-200 dark:border-purple-800/80 flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-900 dark:text-white font-sans">
                    Net Disbursed to Vendor (Bank / Cash):
                  </span>
                  <span className="font-extrabold text-emerald-600 dark:text-emerald-400 text-base">
                    ₹{result.netDisbursedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Statutory Note */}
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Under Indian Income Tax Law, TDS must be deducted at the time of payment or credit,
                  whichever is earlier. When the final invoice is submitted, prior TDS deducted on advances is
                  credited so that tax is not double-deducted.
                </span>
              </div>
            </>
          ) : (
            /* Advances Listing Tab */
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Recorded advance vouchers with prior TDS details for this party:
              </p>
              {loadingAdvances ? (
                <div className="py-8 text-center text-xs text-slate-500">Loading party advances...</div>
              ) : advances.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No open unadjusted advances found for this party.
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="p-2.5">Voucher #</th>
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5 text-right">Available Advance</th>
                        <th className="p-2.5 text-right">Prior TDS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                      {advances.map((adv) => (
                        <tr key={adv._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-2.5 font-bold text-slate-900 dark:text-white">
                            {adv.voucherNumber}
                          </td>
                          <td className="p-2.5 text-slate-500">
                            {adv.date ? new Date(adv.date).toLocaleDateString('en-IN') : '-'}
                          </td>
                          <td className="p-2.5 text-right text-emerald-600 font-bold">
                            ₹{(adv.advanceRemaining || 0).toFixed(2)}
                          </td>
                          <td className="p-2.5 text-right text-purple-600 font-bold">
                            ₹{(adv.tdsDeductedOnAdvance || 0).toFixed(2)}
                            {adv.tdsSection && (
                              <span className="text-[10px] text-slate-400 block font-sans">
                                {adv.tdsSection} ({adv.tdsRate}%)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            Close
          </button>
          {onApply && activeTab === 'calculator' && (
            <button
              type="button"
              onClick={() => {
                onApply({
                  calculationMode,
                  tdsSection,
                  tdsRate,
                  grossAmount: result.grossAmount,
                  tdsAmount: result.tdsAmount,
                  netDisbursedAmount: result.netDisbursedAmount,
                });
                onClose();
              }}
              className="px-5 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors"
            >
              Apply to Voucher <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
