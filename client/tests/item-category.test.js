import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryPayload, categoryToForm, parentChoices, validateCategoryForm } from '../src/utils/itemCategory.js';

const cat = (_id, parent = null, status = 'active') => ({ _id, name: _id, parent: parent && { _id: parent }, status });
const ids = (list) => list.map((c) => c._id);

test('a new category is active, without a parent, and needs a name', () => {
  const form = categoryToForm();
  assert.deepEqual(form, { name: '', parent: '', description: '', status: 'active' });
  assert.deepEqual(Object.keys(validateCategoryForm({ ...form, name: '  ' })), ['name']);
  assert.deepEqual(validateCategoryForm({ ...form, name: 'Feed' }), {});
});

test('the payload is trimmed and an empty parent is null', () => {
  assert.deepEqual(categoryPayload({ ...categoryToForm(), name: ' Feed ', description: ' x ' }), { name: 'Feed', parent: null, description: 'x', status: 'active' });
  assert.equal(categoryPayload(categoryToForm({ name: 'Layer', parent: { _id: 'feed' } })).parent, 'feed');
});

test('a new category can go under the first two levels, not under an inactive one', () => {
  const list = [cat('a'), cat('b', 'a'), cat('c', 'b'), cat('off', null, 'inactive')];
  assert.deepEqual(ids(parentChoices(list)), ['a', 'b']);
});

test('a category cannot go under itself or its sub-categories, and they count as levels', () => {
  const list = [cat('a'), cat('b', 'a'), cat('c', 'b'), cat('root'), cat('second', 'root')];
  assert.deepEqual(ids(parentChoices(list, list[0])), []);
  assert.deepEqual(ids(parentChoices(list, list[1])), ['a', 'root']);
  assert.deepEqual(ids(parentChoices(list, list[2])), ['a', 'b', 'root', 'second']);
});

test('the parent a category already has stays in the list, also when it is inactive', () => {
  const list = [cat('off', null, 'inactive'), cat('x', 'off')];
  assert.deepEqual(ids(parentChoices(list, list[1])), ['off']);
});

test('old circular data does not hang the form', () => {
  const list = [cat('a', 'b'), cat('b', 'a'), cat('c')];
  assert.deepEqual(ids(parentChoices(list, list[2])), ['a', 'b']);
});
