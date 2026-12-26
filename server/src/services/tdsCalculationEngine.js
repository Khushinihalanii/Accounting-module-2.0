/**
 * TDS Calculation Engine
 * Production-grade calculation of applicable TDS based on configured rules,
 * vendor cumulative transactions, GST inclusion/exclusion, and statutory threshold boundaries.
 */

export function calculateApplicableTds({
  rule,
  previousCumulativeAmount = 0,
  previousUndeductedAmount = 0, // earlier amounts of the same year on which no TDS was deducted yet
  taxableAmount = 0,
  gstAmount = 0,
  isPanAvailable = true,
  nonPanRate = 20,
}) {
  const prevCumulative = Math.max(0, parseFloat(previousCumulativeAmount) || 0);
  const taxable = Math.max(0, parseFloat(taxableAmount) || 0);
  const gst = Math.max(0, parseFloat(gstAmount) || 0);
  const threshold = Math.max(0, parseFloat(rule?.thresholdAmount ?? 5000000));
  const standardRate = parseFloat(rule?.tdsPercentage ?? 0.1);
  const effectiveRate = !isPanAvailable ? Math.max(standardRate, nonPanRate) : standardRate;

  // Determine current transaction value based on GST Treatment configuration
  const gstTreatment = rule?.gstTreatment || 'Include GST in TDS Calculation';
  let currentTransactionEligible = taxable;

  if (gstTreatment === 'Include GST in TDS Calculation') {
    currentTransactionEligible = taxable + gst;
  } else if (gstTreatment === 'Exclude GST from TDS Calculation') {
    currentTransactionEligible = taxable;
  } else {
    // Conditional: default to after GST if calculationBase is After GST
    currentTransactionEligible = rule?.calculationBase === 'Before GST' ? taxable : taxable + gst;
  }

  const newCumulative = prevCumulative + currentTransactionEligible;
  let amountSubjectToTds = 0;
  const deductionRule = rule?.deductionRule || 'Exceeding Threshold';

  const isSingleOnly = rule?.thresholdType === 'Single Transaction';
  const singleLimit =
    Math.max(0, parseFloat(rule?.singleTransactionThreshold) || 0) || (isSingleOnly ? threshold : 0);
  const singleCrossed = (singleLimit > 0 || isSingleOnly) && currentTransactionEligible > singleLimit;
  const aggregateCrossed = !isSingleOnly && currentTransactionEligible > 0 && newCumulative > threshold;

  if (deductionRule === 'Exceeding Threshold') {
    if (aggregateCrossed) {
      amountSubjectToTds =
        prevCumulative >= threshold ? currentTransactionEligible : newCumulative - threshold;
    }
    if (singleCrossed) {
      amountSubjectToTds = Math.max(amountSubjectToTds, currentTransactionEligible - singleLimit);
    }
  } else if (aggregateCrossed) {
    // 'Full Amount Once Crossed': crossing the yearly limit also brings in the earlier bills
    amountSubjectToTds =
      currentTransactionEligible + Math.max(0, parseFloat(previousUndeductedAmount) || 0);
  } else if (singleCrossed) {
    amountSubjectToTds = currentTransactionEligible;
  }
  amountSubjectToTds = Math.round(amountSubjectToTds * 100) / 100;

  // Calculate TDS with 2 decimal precision
  const rawTds = amountSubjectToTds * (effectiveRate / 100);
  const tdsAmount = Math.round(rawTds * 100) / 100;
  const netPayableToVendor = Math.round((currentTransactionEligible - tdsAmount) * 100) / 100;

  // Prepare accounting journal entry blueprint
  const accountingEntry = {
    creditTdsPayable: {
      ledger: rule?.tdsPayableLedger || null,
      amount: tdsAmount,
      type: 'Cr',
      description: `TDS deducted u/s ${rule?.tdsNature || 'TDS'} @ ${effectiveRate}%`,
    },
    debitExpense: {
      ledger: rule?.expenseLedger || null,
      amount: taxable,
      type: 'Dr',
      description: `Expense / Purchase gross allocation`,
    },
    debitGst: gst > 0 ? {
      amount: gst,
      type: 'Dr',
      description: `Input Tax Credit (GST)`,
    } : null,
    creditVendor: {
      ledger: rule?.vendorLedger || null,
      amount: netPayableToVendor,
      type: 'Cr',
      description: `Net vendor liability after TDS`,
    },
  };

  return {
    ruleId: rule?._id || null,
    ruleName: rule?.ruleName || 'TDS Rule',
    tdsNature: rule?.tdsNature || '194Q',
    tdsPercentage: effectiveRate,
    isNonPanRateApplied: !isPanAvailable,
    thresholdAmount: threshold,
    previousCumulative: prevCumulative,
    currentTransactionAmount: currentTransactionEligible,
    taxableAmount: taxable,
    gstAmount: gst,
    gstTreatmentApplied: gstTreatment,
    newCumulativeAmount: newCumulative,
    thresholdExceeded: aggregateCrossed || singleCrossed,
    singleTransactionThreshold: singleLimit,
    amountSubjectToTds,
    tdsAmount,
    netPayableToVendor,
    accountingEntry,
  };
}

/**
 * Calculate TDS on Advance Payment supporting both Normal & Gross-Up modes
 *
 * Mode 'Normal': Vendor agreed on Gross amount; TDS is deducted, Net disbursed.
 * Mode 'GrossUp': Vendor demands Net amount in hand; Gross is stepped up so Net = Amount.
 */
export function calculateAdvanceTds({
  amount = 0,
  tdsRate = 0,
  calculationMode = 'Normal',
  tdsSection = '194C',
}) {
  const baseAmt = Math.max(0, parseFloat(amount) || 0);
  const rate = Math.max(0, parseFloat(tdsRate) || 0);

  if (baseAmt === 0 || rate === 0) {
    return {
      calculationMode,
      tdsSection,
      tdsRate: rate,
      grossAmount: baseAmt,
      tdsAmount: 0,
      netDisbursedAmount: baseAmt,
    };
  }

  let grossAmount = 0;
  let tdsAmount = 0;
  let netDisbursedAmount = 0;

  if (calculationMode === 'GrossUp') {
    // Net desired in hand = baseAmt
    // Gross = Net / (1 - rate/100)
    const factor = 1 - rate / 100;
    if (factor <= 0) {
      const err = new Error('TDS rate must be below 100% for a gross-up calculation.');
      err.code = 'INVALID_TDS_RATE';
      err.statusCode = 400;
      throw err;
    }
    grossAmount = Math.round((baseAmt / factor) * 100) / 100;
    tdsAmount = Math.round((grossAmount - baseAmt) * 100) / 100;
    netDisbursedAmount = baseAmt;
  } else {
    // Normal deduction from gross
    grossAmount = baseAmt;
    tdsAmount = Math.round(((grossAmount * rate) / 100) * 100) / 100;
    netDisbursedAmount = Math.round((grossAmount - tdsAmount) * 100) / 100;
  }

  return {
    calculationMode,
    tdsSection,
    tdsRate: rate,
    grossAmount,
    tdsAmount,
    netDisbursedAmount,
  };
}

/**
 * Calculate Final Invoice TDS Adjustment preventing double deduction on adjusted advances
 */
export function calculateFinalBillTdsAdjustment({
  invoiceAmount = 0,
  tdsRate = 0,
  advanceAdjustments = [],
}) {
  const invAmt = Math.max(0, parseFloat(invoiceAmount) || 0);
  const rate = Math.max(0, parseFloat(tdsRate) || 0);

  const totalAdvanceAdjusted = advanceAdjustments.reduce(
    (sum, a) => sum + (parseFloat(a.adjustedAmount) || 0),
    0
  );

  const priorTdsDeducted = advanceAdjustments.reduce((sum, a) => {
    // If a.tdsDeductedOnAdvance is explicitly passed, use it;
    // else if a.tdsRate was recorded, compute proportional TDS on the adjusted portion
    if (parseFloat(a.tdsDeductedOnAdvance) > 0) {
      return sum + parseFloat(a.tdsDeductedOnAdvance);
    }
    if (parseFloat(a.tdsRate) > 0) {
      return sum + Math.round(((parseFloat(a.adjustedAmount) * parseFloat(a.tdsRate)) / 100) * 100) / 100;
    }
    return sum;
  }, 0);

  const totalTdsOnGross = rate > 0 ? Math.round(((invAmt * rate) / 100) * 100) / 100 : 0;
  const netTdsToDeductNow = Math.max(0, Math.round((totalTdsOnGross - priorTdsDeducted) * 100) / 100);
  const netPayableToVendor = Math.max(
    0,
    Math.round((invAmt - totalAdvanceAdjusted - netTdsToDeductNow) * 100) / 100
  );

  return {
    invoiceAmount: invAmt,
    tdsRate: rate,
    totalTdsOnGross,
    totalAdvanceAdjusted,
    priorTdsDeducted,
    netTdsToDeductNow,
    netPayableToVendor,
  };
}


