import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  validateCompanyNameClient,
  validateCompanyAddressClient,
  validateStrictEmailClient,
  validateMobileClient,
  validatePinCodeFormatClient,
  resolveCurrencyCandidatesBySymbol,
  validateCurrencySyncClient,
} from '../src/utils/companyValidation.js';
import { formatCompanyCurrency } from '../src/utils/currency.js';

const MASTER_FIXTURE = [
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', decimalPrecision: 2, status: 'active' },
  { code: 'USD', name: 'US Dollar', symbol: '$', decimalPrecision: 2, status: 'active' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: '$', decimalPrecision: 2, status: 'active' },
  { code: 'EUR', name: 'Euro', symbol: '€', decimalPrecision: 2, status: 'active' },
  { code: 'DEM', name: 'Deutsche Mark', symbol: 'DM', decimalPrecision: 2, status: 'inactive' },
];

describe('Client Company Validation & Currency Sync Utilities', () => {
  test('Company Name & Address reject empty, numeric-only, and special-char-only values', () => {
    assert.equal(validateCompanyNameClient('').valid, false);
    assert.equal(validateCompanyNameClient('   ').valid, false);
    assert.equal(validateCompanyNameClient('123456').valid, false);
    assert.equal(validateCompanyNameClient('@@@###').valid, false);
    assert.equal(validateCompanyNameClient('  MPWPCL   Dairy   Farm 2  ').value, 'MPWPCL Dairy Farm 2');
    assert.equal(validateCompanyNameClient('  ABC   Enterprises  ').normalized, 'abc enterprises');

    assert.equal(validateCompanyAddressClient('   ').valid, false);
    assert.equal(validateCompanyAddressClient('Plot 14, Industrial Area, Bhopal').valid, true);
  });

  test('Email strict validation accepts Gmail/custom domains and rejects malformed addresses', () => {
    assert.equal(validateStrictEmailClient('company@gmail.com').valid, true);
    assert.equal(validateStrictEmailClient('accounts@mpwpcl.co.in').valid, true);
    assert.equal(validateStrictEmailClient('company').valid, false);
    assert.equal(validateStrictEmailClient('company@gmail').valid, false);
    assert.equal(validateStrictEmailClient('company@').valid, false);
    assert.equal(validateStrictEmailClient('company.com').valid, false);
    assert.equal(validateStrictEmailClient('company@gmail..com').valid, false);
    assert.equal(validateStrictEmailClient('comp any@gmail.com').valid, false);
  });

  test('Mobile number enforces numeric 10 digits for India', () => {
    assert.equal(validateMobileClient({ country: 'India', mobile: '9876543210' }).valid, true);
    assert.equal(validateMobileClient({ country: 'India', mobile: '98765ABCDE' }).valid, false);
    assert.equal(validateMobileClient({ country: 'India', mobile: '98765@43210' }).valid, false);
    assert.equal(validateMobileClient({ country: 'India', mobile: '12345' }).valid, false);
    assert.equal(validateMobileClient({ country: 'India', mobile: '987654321012' }).valid, false);
    assert.equal(validateMobileClient({ country: 'India', mobile: '' }).valid, false);
  });

  test('PIN code validates 6-digit Indian format', () => {
    assert.equal(validatePinCodeFormatClient({ country: 'India', pinCode: '560068' }).valid, true);
    assert.equal(validatePinCodeFormatClient({ country: 'India', pinCode: '' }).valid, false);
    assert.equal(validatePinCodeFormatClient({ country: 'India', pinCode: '012345' }).valid, false);
    assert.equal(validatePinCodeFormatClient({ country: 'India', pinCode: '56006' }).valid, false);
    assert.equal(validatePinCodeFormatClient({ country: 'India', pinCode: '56A068' }).valid, false);
    assert.equal(validatePinCodeFormatClient({ country: 'India', pinCode: '560-68' }).valid, false);
  });

  test('Currency master resolves unique vs shared symbols without guessing and validates matches', () => {
    const inrSym = resolveCurrencyCandidatesBySymbol(MASTER_FIXTURE, '₹');
    assert.equal(inrSym.uniqueMatch?.code, 'INR');

    const dollarSym = resolveCurrencyCandidatesBySymbol(MASTER_FIXTURE, '$');
    assert.equal(dollarSym.uniqueMatch, null);
    assert.deepEqual(
      dollarSym.candidates.map((c) => c.code),
      ['USD', 'CAD']
    );

    assert.equal(
      validateCurrencySyncClient({
        currencies: MASTER_FIXTURE,
        currencyCode: 'USD',
        currencySymbol: '$',
        currencyFormalName: 'US Dollar',
      }).valid,
      true
    );
    assert.equal(
      validateCurrencySyncClient({
        currencies: MASTER_FIXTURE,
        currencyCode: 'USD',
        currencySymbol: '₹',
      }).valid,
      false
    );
    assert.equal(
      validateCurrencySyncClient({
        currencies: MASTER_FIXTURE,
        currencyCode: 'DEM',
        currencySymbol: 'DM',
      }).valid,
      false
    );
  });

  test('formatCompanyCurrency respects selected company currency symbol & decimals', () => {
    assert.equal(
      formatCompanyCurrency(12500, { currencySymbol: '$', decimalPlaces: 2 }),
      '$12,500.00'
    );
    assert.equal(
      formatCompanyCurrency(12500, { currencySymbol: '¥', decimalPlaces: 0 }),
      '¥12,500'
    );
  });

  test('CompaniesPage and CompanyFormModal render cleanly via Vite SSR without runtime ReferenceErrors', async () => {
    const __filename = fileURLToPath(import.meta.url);
    const clientRoot = path.resolve(path.dirname(__filename), '..');
    const prevStorage = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

    const vite = await createServer({
      root: clientRoot,
      logLevel: 'silent',
      server: { middlewareMode: true },
      appType: 'custom',
    });

    try {
      const [{ AuthProvider }, { CompanyProvider }, { default: CompanyFormModal }, { default: CompaniesPage }] =
        await Promise.all([
          vite.ssrLoadModule('/src/context/AuthContext.jsx'),
          vite.ssrLoadModule('/src/context/CompanyContext.jsx'),
          vite.ssrLoadModule('/src/pages/CompanyFormModal.jsx'),
          vite.ssrLoadModule('/src/pages/CompaniesPage.jsx'),
        ]);

      const modalHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(CompanyFormModal, { isOpen: true, onClose: () => {}, onSuccess: () => {} })
        )
      );
      const pageHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(CompanyProvider, null, React.createElement(CompaniesPage))
        )
      );

      assert.ok(modalHtml.includes('PIN / Postal Code'));
      assert.ok(!modalHtml.includes('Fetching postal location'));
      assert.ok(!modalHtml.includes('Confirm detected location'));
      assert.ok(pageHtml.length > 0);
    } finally {
      await vite.close();
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
    }
  });
});
