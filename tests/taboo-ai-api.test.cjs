const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/taboo-ai.js');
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

test('words: returns 3 cleaned, de-duplicated words and skips the avoid list', async () => {
  const r = await run({ action: 'words', levels: ['easy'], avoid: ['Apple'] }, groq({ words: [
    { word: 'apple', emoji: '🍎' }, { word: 'banana', emoji: '🍌' }, { word: 'Banana', emoji: '🍌' },
    { word: '<b>chair', emoji: '🪑' }, { word: 'rain coat', emoji: '🧥' }, { word: 'extra', emoji: 'x' },
  ] }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.words.map(w => w.word), ['Banana', 'Bchair', 'Rain Coat']);
  const sent = JSON.parse(groq.last.messages[1].content);
  assert.deepEqual(sent.avoid, ['apple']);
});

test('words: plural/singular forms of avoided words are skipped and the spare candidate fills the slot', async () => {
  const r = await run({ action: 'words', levels: ['easy'], avoid: ['Apple', 'glasses'] }, groq({ words: [
    { level: 'easy', word: 'Apples', emoji: '🍎' }, { level: 'easy', word: 'Glass', emoji: '🥛' },
    { level: 'easy', word: 'Spoon', emoji: '🥄' }, { level: 'easy', word: 'Spoons', emoji: '🥄' },
    { level: 'easy', word: 'Lamp', emoji: '💡' }, { level: 'easy', word: 'Kite', emoji: '🪁' },
  ] }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.words.map(w => w.word), ['Spoon', 'Lamp', 'Kite']);
});

test('words: fewer than 3 usable words is a 502 (host falls back to the deck)', async () => {
  const r = await run({ action: 'words', levels: ['easy'] }, groq({ words: [{ word: 'cat', emoji: '🐱' }] }));
  assert.equal(r.statusCode, 502);
});

test('forbidden: single words only, no forms of the secret word, max 6', async () => {
  const r = await run({ action: 'forbidden', word: 'Pineapple' }, groq({ forbidden: [
    'Yellow', 'pineapples', 'Sweet', 'sweet', 'Tropical fruit', 'Spiky', 'Juice', 'Crown', 'Hawaii', 'Pizza',
  ] }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.forbidden, ['Yellow', 'Sweet', 'Spiky', 'Juice', 'Crown', 'Hawaii']);
});

test('forbidden: vague filler words are dropped and the next candidates fill in, strongest first', async () => {
  const r = await run({ action: 'forbidden', word: 'Rain' }, groq({ forbidden: ['Water', 'thing', 'Umbrella', 'Good', 'Wet', 'Cloud', 'Storm', 'Drop', 'Weather'] }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.forbidden, ['Water', 'Umbrella', 'Wet', 'Cloud', 'Storm', 'Drop']);
  assert.match(groq.last.messages[0].content, /most giveaway first/);
});

test('forbidden: needs a word', async () => {
  const r = await run({ action: 'forbidden', word: '' });
  assert.equal(r.statusCode, 400);
});

test('wrong access code never reaches Groq', async () => {
  let called = false;
  const saved = { ...process.env };
  Object.assign(process.env, ENV); _reset();
  const realFetch = global.fetch;
  global.fetch = async () => { called = true; };
  const r = res();
  await handler({ method: 'POST', headers: {}, body: { code: 'nope', action: 'words' } }, r);
  process.env = saved; global.fetch = realFetch;
  assert.equal(r.statusCode, 401);
  assert.equal(called, false);
});

test('wordPlan: 1 level -> 3 of it; easy+medium 1/2, easy+hard 1/2, medium+hard 2/1; 3 levels -> 1 each', () => {
  const { wordPlan } = handler;
  assert.deepEqual(wordPlan(['medium']), ['medium', 'medium', 'medium']);
  assert.deepEqual(wordPlan(['medium', 'easy']), ['easy', 'medium', 'medium']);
  assert.deepEqual(wordPlan(['easy', 'hard']), ['easy', 'hard', 'hard']);
  assert.deepEqual(wordPlan(['hard', 'medium']), ['medium', 'medium', 'hard']);
  assert.deepEqual(wordPlan(['easy', 'medium', 'hard']), ['easy', 'medium', 'hard']);
});

test('words: asks for the slot plan and returns words in slot order, labelled by level', async () => {
  const r = await run({ action: 'words', levels: ['easy', 'medium'] }, groq({ words: [
    { level: 'medium', word: 'Library', emoji: '📚' },
    { level: 'easy', word: 'Apple', emoji: '🍎' },
    { level: 'medium', word: 'Dentist', emoji: '🦷' },
  ] }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.words.map(w => [w.level, w.word]), [['easy', 'Apple'], ['medium', 'Library'], ['medium', 'Dentist']]);
  const sent = JSON.parse(groq.last.messages[1].content);
  assert.equal(sent.slots.length, 3);
  assert.match(sent.slots[0], /^easy/);
  assert.match(sent.slots[1], /^medium/);
  assert.match(sent.slots[2], /^medium/);
});
