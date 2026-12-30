import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const read = (file) => fs.readFileSync(path.join(src, file), 'utf8');
const pages = fs.readdirSync(path.join(src, 'pages/broiler')).map((name) => [name, read(`pages/broiler/${name}`)]);
const styles = read('styles/index.css');

// Each of these once left the Broiler screens empty or unusable without any visible error
describe('Commercial Broiler – screens are wired to the project', () => {
  test('pages take the company under the name CompanyContext provides', () => {
    const provided = read('context/CompanyContext.jsx').match(/value=\{\{([\s\S]*?)\}\}/)[1];
    for (const [name, code] of pages) {
      for (const [, names] of code.matchAll(/const \{([^}]+)\} = useCompany\(\)/g)) {
        for (const key of names.split(',').map((n) => n.split(':')[0].trim())) {
          assert.match(provided, new RegExp(`\\b${key}\\b`), `${name} asks CompanyContext for "${key}"`);
        }
      }
    }
  });

  test('pages read answers directly, because apiRequest already returns the data', () => {
    for (const [name, code] of pages) assert.doesNotMatch(code, /\?\.data\b/, `${name} unwraps .data a second time`);
  });

  test('every API method a page calls exists', () => {
    for (const [name, code] of pages) {
      for (const [, local, file] of code.matchAll(/import (\w+) from '\.\.\/\.\.\/api\/([\w]+\.js)'/g)) {
        const api = read(`api/${file}`);
        for (const [, method] of code.matchAll(new RegExp(`\\b${local}\\.(\\w+)\\(`, 'g'))) {
          assert.match(api, new RegExp(`^  ${method}:`, 'm'), `${name} calls ${local}.${method}()`);
        }
      }
    }
  });

  test('popups use a class that the stylesheet defines', () => {
    for (const [name, code] of pages) {
      for (const [, cls] of code.matchAll(/className="(modal-[\w-]+)"/g)) {
        assert.ok(styles.includes(`.${cls} {`), `${name} uses .${cls}`);
      }
    }
  });
});