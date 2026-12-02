const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../api/_text.js');

test('clean strips < and >, squashes spaces, caps length', () => {
  assert.equal(T.clean('  a <b>bold</b>\n  x ', 50), 'a bbold/b x');
  assert.equal(T.clean('abcdef', 3), 'abc');
});
test('cleanText also strips braces', () => assert.equal(T.cleanText('hi {player} <x>', 50), 'hi player x'));
test('key ignores case and punctuation, and is safe to use with map()', () => {
  assert.equal(T.key('The Last Slice!'), 'the last slice');
  assert.deepEqual(['A b!', 'Cd e?', 'Fgh'].map(T.key), ['a b', 'cd e', 'fgh']);
});
test('prefixKey compares only the opening', () => assert.equal(T.prefixKey('Abc def', 3), 'abc'));
test('avoidList keeps the newest n cleaned strings and ignores junk', () => {
  assert.deepEqual(T.avoidList({ avoid: ['a', '', '<b>', 'c', 'd'] }, 3, 10), ['b', 'c', 'd']);
  assert.deepEqual(T.avoidList({ avoid: 'nope' }, 3, 10), []);
  assert.deepEqual(T.avoidList(null, 3, 10), []);
});
