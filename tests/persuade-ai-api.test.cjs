const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/persuade-ai.js');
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

test('scenario: returns a cleaned scene', async () => {
  const r = await run({ action: 'scenario', avoid: ['Old one.'] }, groq({ cat: '🏫 School', emoji: '📚', judge: 'Teacher', team: 'The Students', situation: 'Your class forgot the <b>homework</b>. Convince the teacher to give you one more day' }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.judge, 'Teacher');
  assert.equal(r.body.situation, 'Your class forgot the bhomework/b. Convince the teacher to give you one more day.');
  assert.deepEqual(JSON.parse(groq.last.messages[1].content).avoid, ['Old one.']);
});
test('scenario: missing parts or a repeat → 502', async () => {
  assert.equal((await run({ action: 'scenario' }, groq({ situation: 'Too short.', judge: 'A', team: 'B' }))).statusCode, 502);
  const s = 'Your class forgot the homework. Convince the teacher to give you one more day.';
  assert.equal((await run({ action: 'scenario', avoid: [s] }, groq({ judge: 'Teacher', team: 'Class', situation: s }))).statusCode, 502);
});
test('scenario: wrong code is refused before Groq', async () => {
  let called = false;
  const r = await run({ action: 'scenario', code: 'nope' }, async () => { called = true; });
  assert.equal(r.statusCode, 401); assert.equal(called, false);
});
test('scenario: a repeat is caught anywhere in a long avoid list', async () => {
  const s = 'Your class forgot the homework. Convince the teacher to give you one more day.';
  const r = await run({ action: 'scenario', avoid: ['Old one.', 'Another old one here.', s.toUpperCase()] }, groq({ judge: 'Teacher', team: 'Class', situation: s }));
  assert.equal(r.statusCode, 502);
});
