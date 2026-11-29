const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/hottake-ai.js');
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

test('take: returns the first new, cleaned statement and sends the category text', async () => {
  const r = await run({ action: 'take', category: 'food', avoid: ['Pizza is better cold.'] }, groq({ takes: [
    'pizza is better cold', '<b>Breakfast is the best meal', 'Soup is a drink.',
  ] }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.take, 'bBreakfast is the best meal.');
  assert.equal(r.body.category, 'food');
  const sent = JSON.parse(groq.last.messages[1].content);
  assert.match(sent.category, /food/);
  assert.deepEqual(sent.avoid, ['Pizza is better cold.']);
});

test('take: an unknown category is treated as mixed', async () => {
  const r = await run({ action: 'take', category: 'politics' }, groq({ takes: ['Mornings are better than nights.'] }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.category, 'mixed');
});

test('take: nothing usable is a 502 (host falls back to the built-in list)', async () => {
  const r = await run({ action: 'take', category: 'food', avoid: ['Soup is a drink.'] }, groq({ takes: ['Soup is a drink!'] }));
  assert.equal(r.statusCode, 502);
});

test('take: wrong access code never reaches Groq', async () => {
  let called = false;
  const r = await run({ action: 'take', code: 'nope' }, async () => { called = true; });
  assert.equal(r.statusCode, 401);
  assert.equal(called, false);
});
