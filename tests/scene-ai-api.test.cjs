const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/scene-ai.js');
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

const six = Array.from({ length: 6 }, (_, i) => ({ label: 'The Role ' + i, hint: 'You want thing number ' + i + '.' }));
test('scene: six roles come back as a..f', async () => {
  const r = await run({ action: 'scene' }, groq({ cat: '🍕 Food', emoji: '🍕', title: 'The Last <i>Slice</i>', situation: 'One slice is left.', roles: six }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.title, 'The Last iSlice/i');
  assert.equal(r.body.a.label, 'The Role 0');
  assert.equal(r.body.f.hint, 'You want thing number 5.');
});
test('scene: fewer than six distinct roles or a repeated title → 502', async () => {
  assert.equal((await run({ action: 'scene' }, groq({ title: 'T', situation: 'S.', roles: six.slice(0, 5) }))).statusCode, 502);
  const dup = six.map(r => ({ ...r, label: 'Same' }));
  assert.equal((await run({ action: 'scene' }, groq({ title: 'T', situation: 'S.', roles: dup }))).statusCode, 502);
  assert.equal((await run({ action: 'scene', avoid: ['The Last Slice!'] }, groq({ title: 'The last slice', situation: 'S.', roles: six }))).statusCode, 502);
});
