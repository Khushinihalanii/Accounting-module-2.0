import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  EMPTY_FPO_FIELDS,
  applyFpoFields,
  formatFpoOption,
  mapBranchToFpoFields,
  mapFpoToBranchFields,
} from '../src/utils/branchFpo.js';

const fullFpo = {
  _id: 'a',
  fpoCode: 'FPO-001',
  fpoName: 'First FPO',
  registeredUnder: 'Cooperative Societies Act',
  dateOfIncorporation: '2021-06-15T00:00:00.000Z',
  cinOrRegNo: 'REG/1',
  pan: 'AABCN1234F',
  tan: 'BPLN12345E',
  gstin: '23AABCN1234F1Z5',
  pfRegistrationCode: 'PF1',
  esicRegistrationCode: 'ESIC1',
  professionalTaxNo: 'PT1',
  registeredAddress: 'Road 1',
  logo: { url: '/api/fpos/logos/a.png' },
};
const emptyForm = { hasSeparateGstin: false, country: 'India', state: 'Madhya Pradesh', gstin: '', stateCode: '' };

describe('Branch form FPO details', () => {
  test('every FPO Master field lands on its branch field', () => {
    assert.deepEqual(mapFpoToBranchFields(fullFpo), {
      fpoCode: 'FPO-001',
      fpoName: 'First FPO',
      registeredUnder: 'Cooperative Societies Act',
      dateOfIncorporation: '2021-06-15',
      cinNumber: 'REG/1',
      pan: 'AABCN1234F',
      tanNumber: 'BPLN12345E',
      fpoGstin: '23AABCN1234F1Z5',
      pfRegistrationCode: 'PF1',
      esicRegistrationCode: 'ESIC1',
      ptOrganizationNo: 'PT1',
      ptEmployerNo: '',
      registeredAddress: 'Road 1',
      fpoLogo: '/api/fpos/logos/a.png',
    });
    assert.deepEqual(mapFpoToBranchFields({}), EMPTY_FPO_FIELDS);
    assert.deepEqual(mapBranchToFpoFields({}), EMPTY_FPO_FIELDS);
    assert.equal(formatFpoOption(fullFpo), 'FPO-001 — First FPO');
  });

  test('switching to an FPO with empty fields leaves nothing from the previous one', () => {
    const first = applyFpoFields(emptyForm, mapFpoToBranchFields(fullFpo));
    assert.deepEqual([first.gstin, first.stateCode, first.gstRegistrationType], ['23AABCN1234F1Z5', '23', 'Regular']);

    const second = applyFpoFields(
      { ...first, state: 'Maharashtra' },
      mapFpoToBranchFields({ fpoCode: 'FPO-002', fpoName: 'Second FPO', pan: 'AAACM4321K' })
    );
    assert.deepEqual(
      [second.fpoName, second.pan, second.gstin, second.gstRegistrationType, second.stateCode],
      ['Second FPO', 'AAACM4321K', '', 'Unregistered', '27']
    );
    for (const key of ['tanNumber', 'cinNumber', 'pfRegistrationCode', 'esicRegistrationCode', 'ptOrganizationNo', 'registeredAddress', 'fpoLogo']) {
      assert.equal(second[key], '', key);
    }
  });

  test('a separate state GSTIN is not overwritten by the FPO', () => {
    const form = { ...emptyForm, hasSeparateGstin: true, gstin: '27AABCN1234F1Z7', stateCode: '27' };
    const next = applyFpoFields(form, mapFpoToBranchFields(fullFpo));
    assert.deepEqual([next.gstin, next.stateCode, next.pan], ['27AABCN1234F1Z7', '27', 'AABCN1234F']);
  });

  test('the form reads FPO Master and not the company list', () => {
    const source = fs.readFileSync(new URL('../src/pages/BranchFormModal.jsx', import.meta.url), 'utf8');
    assert.ok(source.includes('getSelectableFpos(companyId)'));
    assert.ok(!source.includes('companiesApi'));
  });
});
