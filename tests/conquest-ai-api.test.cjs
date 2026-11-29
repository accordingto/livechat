const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/conquest-ai.js');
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

test('prompt: returns a cleaned dare, keeps one {player} token, sends kind and level text', async () => {
  const r = await run({ action: 'prompt', kind: 'dare', level: 'easy', avoid: ['Say hi.'] }, groq({
    cat: '🐱 Cat Voice', text: 'Talk like a <b>cat to {player} and then to {player} again {for} ten seconds',
  }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.text, 'Talk like a bcat to {player} and then to them again for ten seconds.');
  assert.equal(r.body.cat, '🐱 Cat Voice');
  assert.equal(r.body.level, 'easy');
  const sent = JSON.parse(groq.last.messages[1].content);
  assert.match(sent.kind, /DARE/);
  assert.match(sent.level, /EASY/);
  assert.deepEqual(sent.avoid, ['Say hi.']);
});

test('prompt: a truth gets a question mark, unknown level falls back to easy', async () => {
  const r = await run({ action: 'prompt', kind: 'truth', level: 'extreme' }, groq({ cat: '🍜 Food', text: 'What is your favorite breakfast' }));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.text, 'What is your favorite breakfast?');
  assert.equal(r.body.level, 'easy');
});

test('prompt: a repeat of the avoid list or an empty text is a 502', async () => {
  let r = await run({ action: 'prompt', kind: 'truth', avoid: ['What is your favorite food?'] }, groq({ cat: 'x', text: 'What is your favorite food!' }));
  assert.equal(r.statusCode, 502);
  r = await run({ action: 'prompt', kind: 'dare' }, groq({ cat: 'x', text: '' }));
  assert.equal(r.statusCode, 502);
});

test('prompt: wrong access code never reaches Groq', async () => {
  let called = false;
  const r = await run({ action: 'prompt', code: 'nope' }, async () => { called = true; });
  assert.equal(r.statusCode, 401);
  assert.equal(called, false);
});
