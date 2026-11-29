const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/sophies-ai.js');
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

test('scenario: returns a cleaned dilemma and sends the category text', async () => {
  const r = await run({ action: 'scenario', category: 'friends', avoid: ['Old situation.'] }, groq({
    situation: 'Your best friend asks you to keep a <b>secret</b> from their partner', a: 'Keep the secret', b: 'Tell the partner the truth.',
  }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.situation, 'Your best friend asks you to keep a bsecret/b from their partner.');
  assert.equal(r.body.a, 'Keep the secret.');
  assert.equal(r.body.category, 'friends');
  const sent = JSON.parse(groq.last.messages[1].content);
  assert.match(sent.category, /friend/);
  assert.deepEqual(sent.avoid, ['Old situation.']);
});

test('scenario: an unknown category is treated as mixed', async () => {
  const r = await run({ action: 'scenario', category: 'war' }, groq({ situation: 'You find a wallet with money on an empty street at night.', a: 'Take it to the police.', b: 'Leave it where it is.' }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.category, 'mixed');
});

test('scenario: same options, a missing option or a repeat is a 502', async () => {
  let r = await run({ action: 'scenario' }, groq({ situation: 'You find a wallet with money on an empty street at night.', a: 'Keep it.', b: 'keep it' }));
  assert.equal(r.statusCode, 502);
  r = await run({ action: 'scenario' }, groq({ situation: 'You find a wallet with money on an empty street at night.', a: 'Keep it.' }));
  assert.equal(r.statusCode, 502);
  r = await run({ action: 'scenario', avoid: ['You find a wallet with money on an empty street at night.'] }, groq({ situation: 'You find a wallet with money on an empty street at night!', a: 'Keep it.', b: 'Return it.' }));
  assert.equal(r.statusCode, 502);
});

test('scenario: wrong access code never reaches Groq', async () => {
  let called = false;
  const r = await run({ action: 'scenario', code: 'nope' }, async () => { called = true; });
  assert.equal(r.statusCode, 401);
  assert.equal(called, false);
});
