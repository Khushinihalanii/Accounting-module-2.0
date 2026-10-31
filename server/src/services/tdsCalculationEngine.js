/**
 * TDS Calculation Engine
 * Production-grade calculation of applicable TDS based on configured rules,
 * vendor cumulative transactions, GST inclusion/exclusion, and statutory threshold boundaries.
 */

export function calculateApplicableTds({
  rule,
  previousCumulativeAmount = 0,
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

  if (deductionRule === 'Exceeding Threshold') {
    if (prevCumulative >= threshold) {
      // Threshold was already crossed in earlier transactions
      amountSubjectToTds = currentTransactionEligible;
    } else if (newCumulative > threshold) {
      // Threshold is breached in the current transaction
      amountSubjectToTds = newCumulative - threshold;
    } else {
      // Threshold not yet reached
      amountSubjectToTds = 0;
    }
  } else {
    // 'Full Amount Once Crossed'
    if (newCumulative >= threshold) {
      amountSubjectToTds = currentTransactionEligible;
    } else {
      amountSubjectToTds = 0;
    }
  }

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
    thresholdExceeded: newCumulative > threshold,
    amountSubjectToTds,
    tdsAmount,
    netPayableToVendor,
    accountingEntry,
  };
}

