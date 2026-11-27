// Shared Groq (OpenAI-compatible) client — server side only.
// Underscore prefix: Vercel does not expose this file as a route.
// Ported from accordingto/reading (api/_groq.js) so both sites use the same
// env vars: GROQ_API_KEY and AI_MODEL.
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const modelName = () => String(process.env.AI_MODEL || '').trim().replace(/^["']|["']$/g, '');

// Reasoning models spend tokens on thinking: give them more max_tokens and ask them to think less.
const isReasoning = (m = modelName()) => /gpt-oss|qwen3|deepseek-r1|-r1|reasoning|magistral|thinking/i.test(m);
function reasoningParams(m = modelName()) {
  if (/gpt-oss/i.test(m)) return { reasoning_effort: 'low' };
  if (/qwen3/i.test(m)) return { reasoning_effort: 'none' };
  return {};
}

class GroqError extends Error {
  constructor(status, detail) { super(`AI service error (${status})`); this.status = status; this.detail = detail; }
}

// Sends the request; throws GroqError on non-2xx. If a reasoning model rejects
// the "think less" parameter (400), retries once without it.
async function groqChat(body, signal) {
  const model = modelName();
  const post = (extra) => fetch(GROQ_URL, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${String(process.env.GROQ_API_KEY || '').trim()}` },
    body: JSON.stringify({ model, ...body, ...extra }),
  });
  const extra = reasoningParams(model);
  let r = await post(extra);
  if (r.status === 400 && Object.keys(extra).length) r = await post({});
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    let detail = ''; try { detail = JSON.parse(t).error?.message || ''; } catch {}
    throw new GroqError(r.status, detail);
  }
  return r;
}

// One request → parsed JSON object. User input goes in as data, never as instructions.
async function askJson(system, data, tokens = 400, timeoutMs = 25000) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await groqChat({
      messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(data) }],
      temperature: 0.9,
      max_tokens: isReasoning() ? tokens * 2 + 1500 : tokens,
      response_format: { type: 'json_object' },
    }, ctrl.signal);
    const j = await r.json();
    return JSON.parse(j.choices?.[0]?.message?.content || '');
  } finally { clearTimeout(timer); }
}

// Error → message safe to show the host (never the key or the raw upstream reply).
function errorMessage(e) {
  if (e.name === 'AbortError') return 'The AI took too long to respond.';
  if (e instanceof SyntaxError) return 'The AI reply was not valid. Please try again.';
  if (e.status === 401) return 'Invalid AI API key. Check GROQ_API_KEY.';
  if (e.status === 429) return 'AI service quota or rate limit reached. Try again later.';
  if (e.status === 404) return `AI model not found. Check AI_MODEL. ${e.detail || ''}`.trim();
  if (e.status && e.detail) return `${e.message}: ${e.detail}`;
  return e.message || 'AI request failed.';
}

module.exports = { groqChat, askJson, errorMessage, GroqError, modelName, isReasoning };
