const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/crackword-ai.js');
const { _reset } = require('../api/_guard.js');

const ENV = { GROQ_API_KEY: 'gsk_test', AI_MODEL: 'llama-3.3-70b-versatile', AI_ACCESS_CODE: 'host123' };
function res() {
  const r = { statusCode: 200, body: null };
  r.status = c => { r.statusCode = c; return r; };
  r.json = b => { r.body = b; return r; };
  return r;
}
const groq = content => async (url, init) => {
  groq.last = JSON.parse(init.body);
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }) };
};
async function run(body, fetchImpl) {
  const saved = { ...process.env }, realFetch = global.fetch;
  Object.assign(process.env, ENV);
  if (fetchImpl) global.fetch = fetchImpl;
  _reset();
  try { const r = res(); await handler({ method: 'POST', headers: { 'x-forwarded-for': '1.1.1.1' }, body: { code: 'host123', ...body } }, r); return r; }
  finally { process.env = saved; global.fetch = realFetch; }
}

const { fits } = handler;
test('fits(): the length rules match crack-word-engine tiers', () => {
  assert.ok(fits('Frog', 'short')); assert.ok(!fits('Pillow', 'short'));
  assert.ok(fits('Pillow', 'medium')); assert.ok(!fits('Classroom', 'medium'));
  assert.ok(fits('Classroom', 'long')); assert.ok(!fits('Ice Cream', 'long'));
  assert.ok(fits('Give Up', 'phrase')); assert.ok(!fits('Take A Deep Breath', 'phrase')); assert.ok(!fits('Hello', 'phrase'));
  assert.ok(!fits('Rock-n-Roll', 'long'));
});
test('word: skips wrong lengths and avoided words, title-cases the answer', async () => {
  const r = await run({ action: 'word', tier: 'short', avoid: ['frog'] }, groq({ items: [
    { word: 'elephant', emoji: '🐘', level: 'easy' }, { word: 'FROG', emoji: '🐸' }, { word: 'bread', emoji: '🍞', level: 'easy' },
  ] }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body, { word: 'Bread', emoji: '🍞', level: 'easy' });
});
test('word: nothing fits → 502', async () => {
  assert.equal((await run({ action: 'word', tier: 'phrase' }, groq({ items: [{ word: 'Hello' }] }))).statusCode, 502);
});
