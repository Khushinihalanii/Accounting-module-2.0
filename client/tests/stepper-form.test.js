import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';

const CLIENT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(CLIENT_ROOT, 'src');
const read = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');
const h = React.createElement;
const sources = fs
  .readdirSync(SRC, { recursive: true })
  .filter((file) => file.endsWith('.jsx'))
  .map((file) => [file, read(file)]);

describe('Common stepper form', () => {
  let vite;
  let lib;
  before(async () => {
    vite = await createServer({ root: CLIENT_ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
    lib = await vite.ssrLoadModule('/src/components/common/StepperForm.jsx');
  });
  after(async () => {
    await vite?.close();
  });

  const form = (props = {}) =>
    renderToString(
      h(
        lib.default,
        { steps: [{ id: 'a', title: 'First' }, { id: 'b', title: 'Second' }, { id: 'c', title: 'Review & Save' }], onSubmit() {}, ...props },
        h(lib.FormStep, { id: 'a' }, h('input', { name: 'one', defaultValue: 'x' })),
        h(lib.FormStep, { id: 'b' }, h('input', { name: 'two', defaultValue: 'y' })),
        h(lib.FormStep, { id: 'c' }, h(lib.FormReview)),
        h(lib.StepperActions, null, h('button', { type: 'submit' }, 'Save'))
      )
    );

  test('starts on the first step with Next, and without Previous or Save', () => {
    const html = form();
    assert.match(html, /Step <!-- -->1<!-- --> of <!-- -->3/);
    assert.match(html, /Next/);
    assert.doesNotMatch(html, /Previous<|>Save</);
  });

  test('fields of every step stay in the form, later ones only hidden', () => {
    const html = form();
    assert.match(html, /name="one"/);
    assert.match(html, /data-step="b"[^>]*style="display:none"[\s\S]*name="two"/);
  });

  test('plain shows every field at once with the own button and no steps', () => {
    const html = form({ plain: true });
    assert.doesNotMatch(html, /stepper-bar|display:none|Next/);
    assert.match(html, />Save</);
  });
});

describe('Forms that use the common stepper', () => {
  const users = sources.filter(([file, code]) => code.includes('common/StepperForm.jsx') && !file.endsWith('StepperForm.jsx'));

  test('every step in the list has its fields and every field block belongs to a listed step', () => {
    assert.ok(users.length >= 30, `only ${users.length} forms found`);
    for (const [file, code] of users) {
      const used = new Set([...code.matchAll(/<FormStep\b[^>]*?\bid="([^"]+)"/g)].map((match) => match[1]));
      for (const id of used) assert.ok(new RegExp(`id: '${id}'`).test(code), `${file}: step ${id} is not in its list`);
      assert.match(code, /<FormReview/, `${file}: has no review step`);
      assert.match(code, /<StepperActions/, `${file}: has no Previous / Next`);
    }
  });
});

describe('Forms with their own stepper', () => {
  test('the button that opens the last step is never turned into the save button', () => {
    for (const [file, code] of sources) {
      const shared = code.match(/\?\s*\(\s*<button((?:(?!<button)[\s\S])*?)type="button"(?:(?!<\/button>)[\s\S])*?<\/button>\s*\)\s*:\s*\(\s*<button((?:(?!<button|>)[\s\S])*?)type="submit"/);
      if (shared) assert.ok(/key=/.test(shared[1]) && /key=/.test(shared[2]), `${file}: Next and Save need their own key`);
    }
  });
});

describe('Branch Groups screen is removed', () => {
  test('no page opens or calls Branch Groups management', () => {
    assert.equal(fs.existsSync(path.join(SRC, 'pages/BranchGroupFormModal.jsx')), false);
    const page = read('pages/BranchesPage.jsx');
    assert.doesNotMatch(page, /branchGroupsApi|BranchGroupFormModal|Branch Group/);
    assert.match(page, /BranchFormModal/);
    for (const [file, code] of sources) assert.doesNotMatch(code, /branchGroupsApi\.(create|update|delete|remove)/, file);
  });
});

describe('Employee Master form', () => {
  const code = read('pages/masters/EmployeeFormModal.jsx');
  test('Date of Appointment is not required, Date of Joining is', () => {
    assert.doesNotMatch(code, /Date of Appointment is required/);
    assert.match(code, /Date of Joining is required/);
  });
  test('nominee phone number is in the form and in the details view', () => {
    assert.match(code, /id="emp-nominee-mobile"/);
    assert.match(read('pages/masters/EmployeeDisplayModal.jsx'), /label="Nominee Phone Number" value=\{nominee\.mobile\}/);
  });
});
