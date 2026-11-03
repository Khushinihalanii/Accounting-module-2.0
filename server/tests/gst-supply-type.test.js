import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIndianState, determineGstSupplyType, GST_STATE_MAP } from '../src/utils/gstUtils.js';

describe('GST Supply-Type & State Normalization Engine', () => {
  test('1. Normalize full state names with mixed case and whitespace', () => {
    const mp1 = normalizeIndianState('Madhya Pradesh');
    const mp2 = normalizeIndianState('madhya pradesh');
    const mp3 = normalizeIndianState('  MADHYA PRADESH  ');
    const mp4 = normalizeIndianState('MadhyaPradesh');

    assert.equal(mp1.code, '23');
    assert.equal(mp1.name, 'Madhya Pradesh');
    assert.equal(mp2.code, '23');
    assert.equal(mp3.code, '23');
    assert.equal(mp4.code, '23');

    const mh1 = normalizeIndianState('Maharashtra');
    const mh2 = normalizeIndianState('maharashtra');
    const mh3 = normalizeIndianState('MAHARASHTRA');

    assert.equal(mh1.code, '27');
    assert.equal(mh1.name, 'Maharashtra');
    assert.equal(mh2.code, '27');
    assert.equal(mh3.code, '27');
  });

  test('2. Normalize state abbreviations and GST codes', () => {
    assert.equal(normalizeIndianState('MP').code, '23');
    assert.equal(normalizeIndianState('MH').code, '27');
    assert.equal(normalizeIndianState('DL').code, '07');
    assert.equal(normalizeIndianState('GJ').code, '24');
    assert.equal(normalizeIndianState('KA').code, '29');
    assert.equal(normalizeIndianState('UP').code, '09');

    assert.equal(normalizeIndianState('23').name, 'Madhya Pradesh');
    assert.equal(normalizeIndianState('27').name, 'Maharashtra');
  });

  test('3. Extract state from GSTIN when state name is missing', () => {
    const fromGstinMP = normalizeIndianState('', '23AAACI1234F1Z5');
    assert.equal(fromGstinMP.code, '23');
    assert.equal(fromGstinMP.name, 'Madhya Pradesh');

    const fromGstinMH = normalizeIndianState('', '27AAAAA0000A1Z5');
    assert.equal(fromGstinMH.code, '27');
    assert.equal(fromGstinMH.name, 'Maharashtra');
  });

  test('4. Detect Inter-State: Company Madhya Pradesh + Supplier Maharashtra', () => {
    // Both full names
    assert.equal(
      determineGstSupplyType('Madhya Pradesh', 'Maharashtra'),
      'inter'
    );

    // Mixed case
    assert.equal(
      determineGstSupplyType('Madhya pradesh', 'Maharashtra'),
      'inter'
    );

    // Unregistered supplier (no GSTIN) with mailing state Maharashtra
    assert.equal(
      determineGstSupplyType('Madhya Pradesh', 'Maharashtra', '23AAACI1234F1Z5', ''),
      'inter'
    );

    // Company has GSTIN only and Supplier has mailing state
    assert.equal(
      determineGstSupplyType('', 'Maharashtra', '23AAACI1234F1Z5', ''),
      'inter'
    );

    // Supplier has GSTIN only and Company has state name
    assert.equal(
      determineGstSupplyType('Madhya Pradesh', '', '', '27AAAAA0000A1Z5'),
      'inter'
    );

    // Abbreviations
    assert.equal(
      determineGstSupplyType('MP', 'MH'),
      'inter'
    );
  });

  test('5. Detect Intra-State: Company Madhya Pradesh + Supplier Madhya Pradesh', () => {
    // Both full names
    assert.equal(
      determineGstSupplyType('Madhya Pradesh', 'Madhya Pradesh'),
      'intra'
    );

    // Mixed case
    assert.equal(
      determineGstSupplyType('Madhya pradesh', 'Madhya Pradesh'),
      'intra'
    );

    // Unregistered supplier in same state
    assert.equal(
      determineGstSupplyType('Madhya Pradesh', 'Madhya Pradesh', '23AAACI1234F1Z5', ''),
      'intra'
    );

    // Abbreviations matching full name
    assert.equal(
      determineGstSupplyType('MP', 'Madhya Pradesh'),
      'intra'
    );

    // Same GSTIN state code
    assert.equal(
      determineGstSupplyType('', '', '23AAACI1234F1Z5', '23BBBCI5678F1Z9'),
      'intra'
    );
  });

  test('6. Fallback to Intra-State when party state is not specified', () => {
    assert.equal(
      determineGstSupplyType('Madhya Pradesh', '', '23AAACI1234F1Z5', ''),
      'intra'
    );
    assert.equal(
      determineGstSupplyType('Madhya Pradesh', null, '', ''),
      'intra'
    );
  });

  test('7. Regression: Company "Madhya pradesh" + Supplier "Maharashtra" (Unregistered) calculates IGST', () => {
    // Exact user case:
    const companyState = 'Madhya pradesh';
    const supplierState = 'Maharashtra';
    const supplierGstin = ''; // Unregistered supplier
    const companyGstin = '23AAACI1234F1Z5';

    const autoDetected = determineGstSupplyType(companyState, supplierState, companyGstin, supplierGstin);
    assert.equal(autoDetected, 'inter', 'Company MP + Supplier MH must auto-detect Inter-State (IGST)');

    // Manual override to 'intra'
    let manualOverride = 'intra';
    let effective = manualOverride === 'auto' ? autoDetected : manualOverride;
    assert.equal(effective, 'intra', 'Manual override to intra must take precedence');

    // Reset to Auto
    manualOverride = 'auto';
    effective = manualOverride === 'auto' ? autoDetected : manualOverride;
    assert.equal(effective, 'inter', 'Reset to auto must recalculate to inter');

    // Same company with local MP supplier
    const localSupplierState = 'Madhya pradesh';
    const localAutoDetected = determineGstSupplyType(companyState, localSupplierState, companyGstin, '');
    assert.equal(localAutoDetected, 'intra', 'Company MP + Supplier MP must auto-detect Intra-State (CGST+SGST)');
  });
});
