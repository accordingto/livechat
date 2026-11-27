const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/ai-test.js');
const { _reset } = require('../api/_guard.js');

const ENV = { GROQ_API_KEY: 'gsk_test', AI_MODEL: 'llama-3.3-70b-versatile', AI_ACCESS_CODE: 'host123' };
function res() {
  const r = { statusCode: 200, body: null };
  r.status = c => { r.statusCode = c; return r; };
  r.json = b => { r.body = b; return r; };
  return r;
}
const req = (body, ip = '1.1.1.1') => ({ method: 'POST', headers: { 'x-forwarded-for': ip }, body });
const groqReply = content => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });

async function run(env, body, fetchImpl, ip) {
  const saved = { ...process.env }, realFetch = global.fetch;
  Object.assign(process.env, env);
  for (const k of Object.keys(env)) if (env[k] === undefined) delete process.env[k];
  if (fetchImpl) global.fetch = fetchImpl;
  _reset();
  try { const r = res(); await handler(req(body, ip), r); return r; }
  finally { process.env = saved; global.fetch = realFetch; }
}

test('wrong or missing access code is rejected without calling Groq', async () => {
  let called = false;
  const r = await run(ENV, { code: 'nope', action: 'question' }, async () => { called = true; });
  assert.equal(r.statusCode, 401);
  assert.equal(called, false);
});

test('503 when the server is not configured', async () => {
  for (const k of ['GROQ_API_KEY', 'AI_MODEL', 'AI_ACCESS_CODE']) {
    const r = await run({ ...ENV, [k]: undefined }, { code: 'host123', action: 'check' });
    assert.equal(r.statusCode, 503, k);
  }
});

test('check returns the model and never the key', async () => {
  const r = await run(ENV, { code: 'host123', action: 'check' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.model, 'llama-3.3-70b-versatile');
  assert.ok(!JSON.stringify(r.body).includes('gsk_test'));
});

test('question: sends key + topic as data, cleans the reply', async () => {
  let sent;
  const r = await run(ENV, { code: 'host123', action: 'question', topic: 'food' }, async (url, init) => {
    sent = { url, init, body: JSON.parse(init.body) };
    return groqReply('{"question":"What is your <b>favorite</b> food?"}')();
  });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.question, 'What is your bfavorite/b food?');
  assert.equal(sent.init.headers.Authorization, 'Bearer gsk_test');
  assert.equal(sent.body.model, 'llama-3.3-70b-versatile');
  assert.equal(JSON.parse(sent.body.messages[1].content).topic, 'food');
});

test('invalid JSON from the AI becomes a friendly 502', async () => {
  const r = await run(ENV, { code: 'host123', action: 'question' }, groqReply('not json'));
  assert.equal(r.statusCode, 502);
  assert.match(r.body.error, /not valid/);
});

test('Groq 429 is reported as a quota message', async () => {
  const r = await run(ENV, { code: 'host123', action: 'question' },
    async () => ({ ok: false, status: 429, text: async () => '{"error":{"message":"rate"}}' }));
  assert.equal(r.statusCode, 502);
  assert.match(r.body.error, /rate limit/);
});

test('per-IP rate limit kicks in after 10 requests a minute', async () => {
  const saved = { ...process.env };
  Object.assign(process.env, ENV); _reset();
  try {
    let last;
    for (let i = 0; i < 11; i++) { last = res(); await handler(req({ code: 'host123', action: 'check' }, '9.9.9.9'), last); }
    assert.equal(last.statusCode, 429);
  } finally { process.env = saved; }
});
