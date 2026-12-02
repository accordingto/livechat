/* ai.js — the AI switch every game's host screen shares.
 *
 * Each game has ONE page. Whether its questions come from the AI or from the
 * built-in deck is a switch on that page's host screen (default ON), saved per game
 * on this device under `ai-on.{game}`. With the switch on, every draw asks the AI
 * first and falls back to the built-in deck if anything fails (no access code, a
 * wrong code, Groq down, a bad answer); with it off, the AI is never called.
 *
 *   AI.mountToggle('ai-toggle', 'hottake', on => …)  -> draws the switch into #ai-toggle
 *   AI.on('hottake')                                  -> is the switch on?
 *   AI.code()                                         -> the access code (index.html step 1)
 *   await AI.ask('/api/hottake-ai', { action, … })    -> the JSON answer, or throws Error(message)
 *   AI.roomList('pickSideAiUsed.v1', 'takes')         -> a per-room "already used" list
 *
 * The access code is entered once on step 1 of the home page; every page reads the
 * same `ai-access-code` key. Only an explicit '0' turns a game's AI off, so a device
 * that never touched the switch gets the AI.
 */
(function () {
  const CODE_KEY = 'ai-access-code';
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };

  if (typeof I18N !== 'undefined') {
    I18N.registerDict('ai', {
      label:   { zh: 'AI 出題', en: 'AI questions' },
      on:      { zh: '開', en: 'ON' },
      off:     { zh: '關', en: 'OFF' },
      onHint:  { zh: '每一題都由 AI 現場出題；AI 出不了題時自動改用內建題庫。', en: 'The AI writes every question; if it cannot, the built-in deck is used.' },
      offHint: { zh: '只用內建題庫，不呼叫 AI。', en: 'Built-in deck only — the AI is not called.' },
      noCode:  { zh: '⚠️ 這台裝置沒有填 AI 密碼，改用內建題庫。到首頁房間設定第 1 步填寫。', en: '⚠️ No AI access code on this device, so the built-in deck is used. Enter it on step 1 of the home page setup.' },
      failed:  { zh: '⚠️ AI 出題失敗（{err}），這一題改用內建題庫。', en: '⚠️ The AI could not write this one ({err}), so it is from the built-in deck.' },
      thinking:{ zh: '🤖 AI 正在出題…', en: '🤖 The AI is writing…' },
    });
  }
  function t(key, vars) {
    let s = typeof I18N !== 'undefined' ? I18N.t('ai', key) : key;
    if (vars) Object.keys(vars).forEach(k => { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }

  const on = game => ls.get('ai-on.' + game) !== '0';
  const setOn = (game, v) => ls.set('ai-on.' + game, v ? '1' : '0');
  const code = () => (ls.get(CODE_KEY) || '').trim();

  class NoCode extends Error {}
  // POST to an AI endpoint with the access code; resolves with the JSON or throws.
  async function ask(path, body) {
    if (!code()) throw new NoCode('no code');
    let r;
    try {
      r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ code: code() }, body)) });
    } catch (_) { throw new Error('offline'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d;
  }
  // the amber line a page shows when a draw fell back to the built-in deck
  const failNote = e => (e instanceof NoCode ? t('noCode') : t('failed', { err: (e && e.message) || '?' }));
  /* One draw: { data } from the AI, or { data: null, note } when the switch is off
     (note '') or the AI failed (note = why). Never throws. */
  async function tryAsk(game, path, body) {
    if (!on(game)) return { data: null, note: '' };
    try { return { data: await ask(path, body), note: '' }; }
    catch (e) { return { data: null, note: failNote(e) }; }
  }
  // writes the amber fallback line into an element (empty hides it)
  function setNote(id, text) { const el = document.getElementById(id); if (el) el.textContent = text || ''; }

  /* A list of things the AI already wrote, kept per room code: a new event
     (🆕 New Room on the home page) starts it over, a reload keeps it. */
  function roomList(key, field, max) {
    field = field || 'items'; max = max || 100;
    let room = null, items = [];
    try { const a = JSON.parse(ls.get(key)); if (a && Array.isArray(a[field])) { room = a.room || null; items = a[field]; } } catch (_) {}
    const save = () => ls.set(key, JSON.stringify({ room, [field]: items }));
    return {
      get items() { return items; },
      recent(n) { return items.slice(-n); },
      push(...xs) { items.push(...xs); items = items.slice(-max); save(); },
      // call once the room code is known; clears the list when it changed
      sync(code) { if (code && room !== code) { room = code; items = []; save(); } },
    };
  }

  let cssDone = false;
  function injectCSS() {
    if (cssDone) return; cssDone = true;
    const s = document.createElement('style');
    s.textContent = `
      .ai-toggle-wrap { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: 0 auto 16px; max-width: 760px; text-align: center; }
      .ai-toggle-btn {
        display: inline-flex; align-items: center; gap: 10px; cursor: pointer; font-family: inherit;
        background: var(--btn-face, #22224a); border: 1.5px solid var(--border-3, #3a3a6a); border-radius: 999px;
        padding: 7px 8px 7px 16px; color: var(--text, #eee); font-size: .92rem; font-weight: 800;
      }
      .ai-toggle-btn:hover { background: var(--btn-face-hi, #2c2c5c); }
      .ai-toggle-btn .ait-state {
        min-width: 44px; padding: 4px 10px; border-radius: 999px; font-size: .8rem; font-weight: 900;
        background: #3a3a5e; color: var(--text-dim, #9999bb);
      }
      .ai-toggle-btn.is-on { border-color: #10b981; }
      .ai-toggle-btn.is-on .ait-state { background: #10b981; color: var(--btn-ink, #050510); }
      .ai-toggle-hint { font-size: .8rem; color: var(--text-muted, #82829f); line-height: 1.45; }
      /* docked in the page's top bar, beside the language pill and the same height */
      .ai-toggle-dock { display: inline-flex; flex: 0 0 auto; }
      .ai-toggle-dock .ai-toggle-btn { gap: 7px; padding: 3px 3px 3px 11px; font-size: 12px; min-height: 37px; box-sizing: border-box; }
      .ai-toggle-dock .ai-toggle-btn .ait-state { min-width: 34px; padding: 6px 9px; font-size: 11px; line-height: 1; }
      /* phones: just 🤖 + ON/OFF, so it stays on one row with the language pill */
      @media (max-width: 520px) {
        .ai-toggle-dock .ai-toggle-btn { min-height: 35px; padding-left: 9px; gap: 5px; }
        .ai-toggle-dock .ait-txt { display: none; }
      }
      .ai-note { max-width: 760px; margin: 0 auto 14px; text-align: center; font-size: .85rem; color: var(--warn-text-soft, #fcd34d); line-height: 1.5; }
      .ai-note:empty { display: none; }
    `;
    document.head.insertBefore(s, document.head.firstChild);   // pages' own rules win
  }

  /* Draws the switch. On a page with a .topbar it docks there, just before the
     language pill (right-hand corner, out of the way of the shared screen), and the
     one-line explanation becomes its tooltip; the placeholder element with this id is
     removed. Without a top bar it draws into the placeholder, hint line included.
     onChange(isOn) runs after a flip. */
  function mountToggle(id, game, onChange) {
    let el = document.getElementById(id);
    if (!el) return;
    injectCSS();
    const bar = document.querySelector('.topbar');
    const docked = !!bar;
    if (docked) {
      el.remove();
      el = document.createElement('div');
      el.id = id;
      el.className = 'ai-toggle-dock';
      const lang = bar.querySelector('#i18n-toggle');
      if (lang) bar.insertBefore(el, lang); else bar.appendChild(el);
    } else {
      el.className = 'ai-toggle-wrap';
    }
    const draw = () => {
      const isOn = on(game);
      el.innerHTML = '';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ai-toggle-btn' + (isOn ? ' is-on' : '');
      b.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      b.innerHTML = `<span class="ait-label"><span aria-hidden="true">🤖</span> <span class="ait-txt">${t('label')}</span></span><span class="ait-state">${isOn ? t('on') : t('off')}</span>`;
      b.setAttribute('aria-label', t('label') + ': ' + (isOn ? t('on') : t('off')));
      b.onclick = () => { setOn(game, !on(game)); draw(); if (onChange) onChange(on(game)); };
      b.title = isOn ? t('onHint') : t('offHint');
      if (docked) { el.appendChild(b); return; }
      const h = document.createElement('div');
      h.className = 'ai-toggle-hint';
      h.textContent = isOn ? t('onHint') : t('offHint');
      el.appendChild(b); el.appendChild(h);
    };
    draw();
    if (typeof I18N !== 'undefined') I18N.onChange(draw);
  }

  if (document.head) injectCSS();
  window.AI = { on, setOn, code, ask, tryAsk, setNote, failNote, roomList, mountToggle, t, NoCode };
})();
