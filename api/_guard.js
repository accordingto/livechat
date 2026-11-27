// Protection for AI endpoints: host access code + per-IP rate limit.
// livechat has no login, so every AI route must call guard() first.
//   AI_ACCESS_CODE  (Vercel env var) — the code hosts type on the page.
const crypto = require('crypto');
const { modelName } = require('./_groq');

const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 10;          // requests per IP per minute (best effort: per warm instance)
const hits = new Map();

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || 'unknown';
}

function rateLimited(ip, now = Date.now()) {
  const list = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear(); // keep memory bounded
  return list.length > MAX_PER_WINDOW;
}

function codeMatches(given) {
  const expected = String(process.env.AI_ACCESS_CODE || '').trim();
  if (!expected) return false;
  const a = crypto.createHash('sha256').update(String(given || '').trim()).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

// Returns null when the request may proceed, otherwise { status, error }.
function guard(req, body) {
  if (req.method !== 'POST') return { status: 405, error: 'Use POST.' };
  if (rateLimited(clientIp(req))) return { status: 429, error: 'Too many requests. Wait a minute and try again.' };
  if (!process.env.GROQ_API_KEY || !modelName()) return { status: 503, error: 'AI is not set up on the server (GROQ_API_KEY / AI_MODEL).' };
  if (!process.env.AI_ACCESS_CODE) return { status: 503, error: 'AI is not set up on the server (AI_ACCESS_CODE).' };
  if (!codeMatches(body && body.code)) return { status: 401, error: 'Wrong access code.' };
  return null;
}
function readBody(req) {
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  return body && typeof body === 'object' ? body : {};
}

module.exports = { guard, readBody, _reset: () => hits.clear() };
