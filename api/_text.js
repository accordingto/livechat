// Text helpers shared by the AI endpoints. Everything the AI writes, and everything
// the page sends back as `avoid`, passes through these before it is used or returned.

// one line of plain text: no < or > (pages put this straight into innerHTML), single
// spaces, at most `max` characters
const clean = (s, max) => String(s || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
// the same, and braces removed too — for text that must never carry a {placeholder}
const cleanText = (s, max) => clean(String(s || '').replace(/[{}]/g, ''), max);
// a comparison key: lowercase letters, digits and single spaces, so "The Last Slice!"
// and "the last slice" count as the same thing. One argument on purpose — it is used
// as `avoid.map(key)`, which passes the index as a second argument.
const key = s => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
// the same, cut to the opening `len` characters (long situations differ at the end)
const prefixKey = (s, len) => key(s).slice(0, len);
const words = s => s.split(' ').filter(Boolean).length;
// the page's "already used" list: an array of strings, each cleaned, the newest n kept
const avoidList = (body, n, maxLen, cleaner) =>
  (Array.isArray(body && body.avoid) ? body.avoid : []).map(a => (cleaner || cleanText)(a, maxLen)).filter(Boolean).slice(-n);

module.exports = { clean, cleanText, key, prefixKey, words, avoidList };
