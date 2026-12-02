const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/kangaroo-ai.js');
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

test('charge: lowercase, no period, prefix stripped', async () => {
  const r = await run({ action: 'charge' }, groq({ emoji: '🍪', charge: 'The defendant is charged with Eating the last cookie and blaming the dog.' }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.charge, 'eating the last cookie and blaming the dog');
});
test('charge: too short or repeated → 502', async () => {
  assert.equal((await run({ action: 'charge' }, groq({ charge: 'lying' }))).statusCode, 502);
  assert.equal((await run({ action: 'charge', avoid: ['eating the last cookie and blaming the dog'] }, groq({ charge: 'Eating the last cookie and blaming the dog.' }))).statusCode, 502);
});
test('witness: sends the charge and side, returns name and evidence', async () => {
  const r = await run({ action: 'witness', charge: 'eating cookies', side: 'defense' }, groq({ emoji: '🐶', name: 'The Family Dog', evidence: 'saw nothing at all.' }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.evidence, 'saw nothing at all');
  const sent = JSON.parse(groq.last.messages[1].content);
  assert.equal(sent.side, 'defense'); assert.equal(sent.charge, 'eating cookies');
});
test('witness: a repeat is caught anywhere in a long avoid list', async () => {
  const r = await run({ action: 'witness', avoid: ['The Cat', 'The Old Teacher', 'The family dog!'] }, groq({ name: 'The Family Dog', evidence: 'saw it' }));
  assert.equal(r.statusCode, 502);
});
