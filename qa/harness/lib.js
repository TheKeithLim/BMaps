const { chromium } = require('playwright');
const fs = require('fs');
const S = process.env.QA_DIR || __dirname;
const BASE = 'http://127.0.0.1:8765/' + (process.env.APP || 'app.html');
const results = [];
let pass = '?';
function setPass(p) { pass = p; }
function check(id, area, kase, ok, expected, actual, { severity = 'High', source = 'UI text', status = null, evidence = '' } = {}) {
  const st = status || (ok ? 'Pass' : 'Fail');
  results.push({ id, pass, area, case: kase, expected, source, actual: String(actual), status: st, severity: st === 'Pass' ? '' : severity, evidence });
  console.log(`${st.padEnd(7)} ${id} [${area}] ${kase}${st !== 'Pass' ? '  — ' + actual : ''}`);
}
function save(name) { fs.writeFileSync(`${S}/results-${name}.json`, JSON.stringify(results, null, 2)); }

// Fake PeerJS: routes data between pages through the test runner (works across browser contexts)
const FAKE_PEER = `(() => {
  window.__rx = [];
  const OrigBC = window.BroadcastChannel;
  if (OrigBC) { const W = function (n) { const b = new OrigBC(n); b.addEventListener('message', e => window.__rx.push({ via: 'bc', data: e.data })); return b; }; W.prototype = OrigBC.prototype; window.BroadcastChannel = W; }
  window.addEventListener('message', e => { if (e.data && e.data.__vttSync) window.__rx.push({ via: 'pm', data: e.data }); });
  class Em { constructor() { this._h = {}; } on(ev, cb) { (this._h[ev] = this._h[ev] || []).push(cb); } _emit(ev, ...a) { (this._h[ev] || []).forEach(cb => { try { cb(...a); } catch (e) { console.error(e); } }); } }
  const conns = {};
  class Conn extends Em { constructor(peer, cid, me) { super(); this.peer = peer; this.connId = cid; this.me = me; this.open = false; conns[cid] = this; }
    _emit(ev, ...a) { if (ev === 'open') this.open = true; if (ev === 'close') this.open = false; super._emit(ev, ...a); }
    send(d) { window.__fpSend({ kind: 'data', to: this.peer, from: this.me, connId: this.connId, data: JSON.parse(JSON.stringify(d)) }); }
    close() { window.__fpSend({ kind: 'close', to: this.peer, from: this.me, connId: this.connId }); this._emit('close'); } }
  class Peer extends Em { constructor(id) { super(); this.id = id || ('p' + Math.random().toString(36).slice(2, 9)); window.__fpMe = this;
      window.__fpSend({ kind: 'register', from: this.id }).then(() => setTimeout(() => this._emit('open', this.id), 30)); }
    connect(remote) { const cid = 'c' + Math.random().toString(36).slice(2, 9); const c = new Conn(remote, cid, this.id); window.__fpSend({ kind: 'connect', to: remote, from: this.id, connId: cid }); return c; }
    destroy() {} disconnect() {} }
  window.__fpRecv = (m) => { const me = window.__fpMe; if (!me) return;
    if (m.kind === 'connect') { const c = new Conn(m.from, m.connId, me.id); me._emit('connection', c); setTimeout(() => { c._emit('open'); window.__fpSend({ kind: 'open', to: m.from, from: me.id, connId: m.connId }); }, 30); }
    else if (m.kind === 'open') conns[m.connId] && conns[m.connId]._emit('open');
    else if (m.kind === 'data') { window.__rx.push({ via: 'peer', data: m.data }); conns[m.connId] && conns[m.connId]._emit('data', m.data); }
    else if (m.kind === 'close') conns[m.connId] && conns[m.connId]._emit('close'); };
  window.Peer = Peer;
})();`;

const peerRegistry = new Map();
// Since B10 the DM's page starts with a blank scene. Tests written for the old start (the Sunken Keep loaded by
// init()) get it back here, through the app's own loadSampleDungeon(), right after init() on the DM's page, and
// the start state as init() used to leave it: one live scene of the sample, no undo step, nothing unsaved.
// New tests pass { plainStart: true } to see the app's own start.
async function addSampleStart(ctx) {
  await ctx.addInitScript(() => {
    if (window.location.hash || /[?&]player\b/i.test(window.location.search)) return;
    document.addEventListener('DOMContentLoaded', () => {
      const T = window.__T; if (!T || !T.MapManager) return;
      if (T.State.map.isSample) return;            // a build from before B10 already loaded it
      T.MapManager.loadSampleDungeon();
      T.SceneManager.initFromCurrentState();
      T.MapManager.undoStack = [];
      if (T.UndoManager && T.UndoManager.clear) T.UndoManager.clear();
      T.State.hasUnsavedChanges = false;
      T.UI.updateQuickStartStrip();
    });
  });
}
async function newContext(browser, opts = {}) {
  const { nameWindow = false, plainStart = false, ...ctxOpts } = opts;
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1, ...ctxOpts });
  await ctx.addInitScript(FAKE_PEER);
  if (!plainStart) await addSampleStart(ctx);
  // Room players without a hero get the "What do you call yourself?" window (B8). Tests written before it
  // run with it hidden, so their clicks reach the map; B8 tests pass { nameWindow: true }.
  if (!nameWindow) await ctx.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#rp-name-modal{display:none!important}'; document.head.appendChild(st); }); });
  await ctx.exposeBinding('__fpSend', async (src, m) => {
    if (m.kind === 'register') { peerRegistry.set(m.from, src.page); return; }
    const tgt = peerRegistry.get(m.to);
    if (tgt && !tgt.isClosed()) await tgt.evaluate(mm => window.__fpRecv(mm), m).catch(() => {});
  });
  // block paid AI APIs + record every external request
  await ctx.route(/api\.openai\.com|generativelanguage\.googleapis\.com/, r => r.abort());
  return ctx;
}
async function open(ctx, hash = '', label = 'page', { keepRestorePrompt = false } = {}) {
  const page = await ctx.newPage();
  page.__errs = []; page.__net = [];
  page.on('pageerror', e => page.__errs.push(`${label} pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') page.__errs.push(`${label} console: ${m.text()}`); });
  page.on('requestfailed', r => page.__net.push(`${label} FAILED ${r.url()} ${r.failure()?.errorText}`));
  page.on('request', r => { const u = r.url(); if (!u.startsWith('http://127.0.0.1:8765') && !u.startsWith('data:') && !u.startsWith('blob:')) page.__net.push(`${label} external ${u}`); });
  await page.goto(BASE + hash);
  await page.waitForFunction(() => window.__T && window.__T.State);
  await page.waitForTimeout(700);
  if (!keepRestorePrompt) {
    // An autosave from an earlier page in this context offers "Restore Last Session?": skip it unless the test wants it
    const t = await page.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
    if (/Restore Last Session/.test(t)) { await page.click('#btn-prompt-cancel'); await page.waitForTimeout(150); }
  }
  return page;
}
const shot = (page, name) => page.screenshot({ path: `${S}/shots/${name}.png` }).then(() => `shots/${name}.png`);
async function screenPos(page, wx, wy) {
  return page.evaluate(([x, y]) => { const T = window.__T; const s = T.Coords.worldToScreen(x, y); const r = document.querySelector('.viewport').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [wx, wy]);
}
module.exports = { chromium, fs, S, BASE, results, check, save, setPass, newContext, addSampleStart, open, shot, screenPos };
