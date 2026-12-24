// CharForge link, B6 fix: conditions keep following the sheet before the first read after
// a reload (CharForge slow or unreachable), and the quick-bar condition popover on a phone.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const condCalls = async () => (await ctl('log')).filter(x => x.name === 'cf_table_condition');
async function dismiss(p, restore) {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click(restore ? '#btn-prompt-confirm' : '#btn-prompt-cancel'); await p.waitForTimeout(800); }
}
const select = (p, hero) => p.evaluate((h) => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === h); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; T.UI.renderInspector(); T.UI.updateTokenQuickBar(); return t.id; }, hero);
const statuses = (p, hero) => p.evaluate((h) => { const t = window.__T.State.tokens.find(t => t.cfHero === h); return t ? t.statuses.join(',') : 'missing'; }, hero);
const settle = (p) => p.waitForTimeout(3800);
async function reloadOffline(ctx, dm) {
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await dm.waitForTimeout(200);
  await ctx.route('http://127.0.0.1:8766/**', r => r.abort());
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700); await dismiss(dm, true);
  await dm.waitForTimeout(1500);
}
(async () => {
  L.setPass('cfcond2');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await ctx.newPage(); dm.__errs = []; dm.on('pageerror', e => dm.__errs.push(e.message));
  await dm.addInitScript(() => { window.open = () => null; });
  await dm.goto(BASE); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700); await dismiss(dm, false);
  await dm.evaluate(() => window.__T.CharForge.createTable('Reload table'));
  await ctl('join', { hero: 'h_brin' }); await settle(dm);
  await reloadOffline(ctx, dm);
  const noRead = await dm.evaluate(() => !window.__T.CharForge.last);
  // 1: the DM sets Prone before any read: queued, shown, sent once when CharForge is back
  await select(dm, 'h_brin');
  await dm.click('[data-tok-status="Prone"]'); await dm.waitForTimeout(500);
  const q1 = await dm.evaluate(() => window.__T.CharForge.queue.filter(e => e.kind === 'condition').map(e => `${e.condition}:${e.on}`).join(','));
  const st1 = await statuses(dm, 'h_brin');
  // 2: a forged Stunned from the room is refused
  await dm.evaluate(() => window.__T.OnlineRoom.hostRoom('RELD-1234-ABCD')); await dm.waitForTimeout(800);
  const ctxB = await L.newContext(b);
  const room = await ctxB.newPage(); await room.goto(BASE + '#room=RELD-1234-ABCD'); await room.waitForFunction(() => window.__T && window.__T.State); await room.waitForTimeout(3000);
  const heroId = await dm.evaluate(() => window.__T.State.tokens.find(t => t.cfHero === 'h_brin').id);
  await room.evaluate((id) => window.__T.SyncManager.sendPlayerAction({ kind: 'toggle-status', tokenId: id, status: 'Stunned' }), heroId);
  await dm.waitForTimeout(1200);
  const st2 = await statuses(dm, 'h_brin');
  // 3: players' data still has the mark
  await dm.evaluate(() => window.__T.SyncManager.broadcastNow({ includeMap: false, includeFog: false })); await room.waitForTimeout(1200);
  const mark = await room.evaluate((id) => { const t = window.__T.TokenManager.getById(id); return t ? t.sheetConds === true : null; }, heroId);
  await ctx.unroute('http://127.0.0.1:8766/**');
  await dm.evaluate(() => window.__T.CharForge.schedule(0)); await settle(dm); await settle(dm);
  const sent = (await condCalls()).filter(c => c.args.p_condition === 'prone' && c.args.p_on === true).length;
  const st1b = await statuses(dm, 'h_brin');
  L.check('CF-R2-1', 'Reload', 'No read yet after a reload: Prone is queued, stays on, reaches CharForge once when it is back', noRead && q1 === 'prone:true' && /Prone/.test(st1) && sent === 1 && /Prone/.test(st1b), 'queued, 1 sent, kept', `noRead=${noRead} q=${q1} st=${st1} sent=${sent} after=${st1b}`);
  L.check('CF-R2-2', 'Reload', 'No read yet: a forged Stunned from the room is refused', !/Stunned/.test(st2), 'refused', st2);
  L.check('CF-R2-3', 'Reload', 'No read yet: the players\' data still has the sheet mark', mark === true, 'true', String(mark));
  // 4: a table that never sent now.conditions: conditions stay local, nothing is sent
  await ctl('oldDb', { on: true });
  await dm.evaluate(() => window.__T.CharForge.createTable('Old table'));
  await ctl('join', { hero: 'h_mira' }); await settle(dm);
  await reloadOffline(ctx, dm);
  await select(dm, 'h_mira');
  const n4 = (await ctl('log')).length;
  await dm.click('[data-tok-status="Charmed"]'); await dm.waitForTimeout(500);
  const q4 = await dm.evaluate(() => window.__T.CharForge.queue.filter(e => e.kind === 'condition').length);
  await ctx.unroute('http://127.0.0.1:8766/**');
  await dm.evaluate(() => window.__T.CharForge.schedule(0)); await settle(dm);
  const sent4 = (await ctl('log')).slice(n4).filter(x => x.name === 'cf_table_condition').length;
  const st4 = await statuses(dm, 'h_mira');
  L.check('CF-R2-4', 'Reload', 'A table that never sent conditions: Charmed stays local, nothing queued or sent', q4 === 0 && sent4 === 0 && /Charmed/.test(st4), 'local only', `q=${q4} sent=${sent4} st=${st4}`);
  await ctl('oldDb', { on: false });
  L.check('CF-R2-5', 'Console', 'No page errors', dm.__errs.length === 0, '0', dm.__errs.join(' | ') || '0');
  // 6: the quick-bar condition popover on a phone: all 17 chips on screen and tappable
  const c = await L.newContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await c.newPage(); await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(700); await dismiss(p, false);
  const res = [];
  for (const [name, wy] of [['middle', null], ['near the top', 0.08], ['near the bottom', 0.92]]) {
    await p.evaluate((wy) => { const T = window.__T; T.State.tokens.filter(t => t.name === 'Ogre').forEach(t => T.TokenManager.deleteToken ? T.TokenManager.deleteToken(t.id) : null);
      const vp = document.querySelector('.viewport').getBoundingClientRect();
      const sy = wy == null ? vp.height / 2 : vp.height * wy;
      const w = T.Coords.screenToWorld(vp.width / 2, sy);
      const t = T.TokenManager.createToken({ type: 'monster', name: 'Ogre', x: w.x, y: w.y }); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; T.UI.updateTokenQuickBar(); }, wy);
    await p.waitForTimeout(300);
    await p.tap('#qbar-status-btn'); await p.waitForTimeout(400);
    const chips = await p.evaluate(() => [...document.querySelectorAll('#status-quick-popover [data-qbar-status]')].map(el => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { st: el.dataset.qbarStatus, on: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, hit: !!top && (top === el || el.contains(top)) }; }));
    const bad = chips.filter(x => !x.on || !x.hit).map(x => x.st);
    await p.screenshot({ path: `${L.S}/shots/cfcond2-popover-${name.replace(/ /g, '-')}.png` });
    await p.tap('#status-quick-popover [data-qbar-status="Unconscious"]').catch(() => {}); await p.waitForTimeout(300);
    const tapped = await p.evaluate(() => window.__T.TokenManager.getSelected().statuses.includes('Unconscious'));
    res.push(`${name}:${chips.length === 17 && bad.length === 0 && tapped ? 'ok' : `n=${chips.length} bad=${bad} tap=${tapped}`}`);
    await p.evaluate(() => document.getElementById('status-quick-popover').classList.remove('open'));
  }
  L.check('CF-R2-6', 'Layout', 'Phone (390): the quick-bar popover shows all 17 conditions on screen and a tap works, wherever the token is', res.every(r => /:ok$/.test(r)), 'ok x3', res.join(' '));
  L.save('cfcond2');
  await b.close();
})();
