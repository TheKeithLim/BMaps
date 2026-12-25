// B7 Co-DM, part 2: CharForge heroes (HP and conditions through the DM's path, also with CharForge
// unreachable), a lost connection, two Co-DMs at once, and the quick bar at 1440 / 1024 / 390 (touch).
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const calls = async (n) => (await ctl('log')).filter(x => x.name === n);
const CODE = 'COTW-4821-K7QM';
async function dismiss(p) {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await p.waitForTimeout(500); }
}
async function openPage(ctx, hash = '', label = 'page') {
  const p = await ctx.newPage(); p.__errs = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(700);
  await dismiss(p);
  return p;
}
const wait = (p, ms = 900) => p.waitForTimeout(ms);
const settle = (p) => p.waitForTimeout(3800);
const tok = (p, pred) => p.evaluate(src => { const f = new Function('t', 'return ' + src); const t = window.__T.State.tokens.find(f); return t ? { id: t.id, name: t.name, x: Math.round(t.x), y: Math.round(t.y), hp: t.hp, maxHp: t.maxHp, st: (t.statuses || []).join(','), sheetConds: !!t.sheetConds } : null; }, pred);
const select = (p, id) => p.evaluate(id => { const T = window.__T; T.SelectionManager.setSelection('tokens', [id]); T.UI.updateTokenQuickBar(); }, id);
const centreOn = (p, id) => p.evaluate(id => { const T = window.__T; const t = T.State.tokens.find(t => t.id === id); const z = T.State.camera.zoom; T.State.camera.x = T.Viewport.width / 2 - t.x * z; T.State.camera.y = T.Viewport.height / 2 - t.y * z; T.Renderer.requestRender(); T.UI.updateTokenQuickBar(); }, id);
async function grantNum(dm, num) {
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const key = await dm.evaluate((n) => { const c = window.__T.OnlineRoom.connections.find(c => c.__num === n && !window.__T.CoDm.grantFor(c)); return c ? c.__key : null; }, num);
  if (key) { await dm.click(`[data-codm-make="${key}"]`); await wait(dm, 900); }
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  return Boolean(key);
}
const toastSpy = async (p) => { p.__toasts = []; await p.exposeFunction('__toastSpy', t => p.__toasts.push(t)); await p.evaluate(() => { const T = window.__T; const o = T.UI.showToast.bind(T.UI); T.UI.showToast = (m, ...r) => { window.__toastSpy(m); return o(m, ...r); }; }); };
(async () => {
  L.setPass('codm2');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await openPage(ctx, '', 'DM');
  await dm.evaluate(() => window.__T.CharForge.createTable('Co-DM table'));
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE); await wait(dm, 900);
  await ctl('join', { hero: 'h_brin' }); await settle(dm);
  const ctxA = await L.newContext(b); const A = await openPage(ctxA, '#room=' + CODE, 'A');
  const ctxB = await L.newContext(b); const B = await openPage(ctxB, '#room=' + CODE, 'B');
  await wait(A, 2500);
  const numA = await A.evaluate(() => window.__T.CoDm.me.num);
  await grantNum(dm, numA);
  await A.waitForFunction(() => window.__T.CoDm.isCoDmClient(), null, { timeout: 5000 }).catch(() => {});
  await toastSpy(A); await toastSpy(B);
  const hero = await tok(dm, "t.cfHero === 'h_brin'");
  const hpBefore = (await calls('cf_table_hp')).length;

  // CF-1 a Co-DM's 8 damage on a linked hero reaches the stand-in once, through the DM's queue
  await centreOn(A, hero.id); await select(A, hero.id); await wait(A, 300);
  await A.click('#qbar-codm-amt'); await A.keyboard.type('8'); await A.click('#qbar-codm-dmg');
  await settle(dm); await settle(dm);
  const hp1 = (await calls('cf_table_hp')).slice(hpBefore).map(c => `${c.args.p_kind}:${c.args.p_amount}`);
  const dmHero1 = await tok(dm, "t.cfHero === 'h_brin'");
  L.check('CDC-1', 'CharForge', 'Co-DM damage 8 on a linked hero: one cf_table_hp damage:8 from the DM\'s page; the token shows it', hp1.join() === 'damage:8' && dmHero1.hp === hero.hp - 8, 'damage:8 once', `${hp1.join()} hp ${hero.hp}->${dmHero1.hp}`, { severity: 'High' });

  // CF-2 the same with CharForge unreachable at the time: queued, then sent once when it is back
  await ctx.route('http://127.0.0.1:8766/**', r => r.abort());
  await A.click('#qbar-codm-amt'); await A.keyboard.type('8'); await A.click('#qbar-codm-dmg'); await wait(dm, 1500);
  const q2 = await dm.evaluate(() => window.__T.CharForge.queue.filter(e => e.kind === 'damage').map(e => e.amount).join(','));
  const dmHero2 = await tok(dm, "t.cfHero === 'h_brin'");
  const n2 = (await calls('cf_table_hp')).length;
  await ctx.unroute('http://127.0.0.1:8766/**');
  await dm.evaluate(() => window.__T.CharForge.schedule(0)); await settle(dm); await settle(dm);
  const hp2 = (await calls('cf_table_hp')).slice(n2).map(c => `${c.args.p_kind}:${c.args.p_amount}`);
  L.check('CDC-2', 'CharForge', 'CharForge unreachable: the Co-DM\'s 8 is queued on the DM\'s page, shown, and sent once when CharForge is back', q2 === '8' && dmHero2.hp === hero.hp - 16 && hp2.join() === 'damage:8', 'queued, sent once', `queue=${q2} hp=${dmHero2.hp} sentAfter=${hp2.join()}`, { severity: 'High' });

  // CF-3 synced conditions: the Co-DM's popover works (no "change this on your sheet"); one call
  await ctl('apply'); await settle(dm);
  const cBefore = (await calls('cf_table_condition')).length;
  const aHero3 = await tok(A, `t.id === '${hero.id}'`);
  await A.click('#qbar-status-btn'); await wait(A, 300); await A.click('[data-qbar-status="Prone"]'); await settle(dm);
  const c3 = (await calls('cf_table_condition')).slice(cBefore).map(c => `${c.args.p_condition}:${c.args.p_on}`);
  const dm3 = await tok(dm, "t.cfHero === 'h_brin'");
  // An ordinary player still gets the sheet message
  await B.evaluate((id) => { const T = window.__T; T.SelectionManager.setSelection('tokens', [id]); T.UI.updateTokenQuickBar(); }, hero.id); await centreOn(B, hero.id); await wait(B, 300);
  await B.click('#qbar-status-btn'); await wait(B, 300); await B.click('[data-qbar-status="Blinded"]'); await wait(dm, 900);
  const c3b = (await calls('cf_table_condition')).slice(cBefore).length;
  L.check('CDC-3', 'CharForge', 'Co-DM sets Prone on a synced hero: one cf_table_condition prone:true, no sheet message; an ordinary player still gets "Change this on your sheet"', aHero3.sheetConds && c3.join() === 'prone:true' && /Prone/.test(dm3.st) && !A.__toasts.some(t => /on your sheet/.test(t)) && B.__toasts.some(t => /Change this on your sheet/.test(t)) && c3b === 1, 'one call; B refused', `mark=${aHero3.sheetConds} calls=${c3.join()} st=${dm3.st} Atoasts=${A.__toasts.join('|')} Btoasts=${B.__toasts.join('|')} after=${c3b}`);

  // CF-4 concentration: the Co-DM can end it (the DM's page sends the spell), can't start it, never gets the spell name
  await ctl('apply'); await ctl('hero', { id: 'h_brin', set: { concentration: 'Hold Person' } }); await settle(dm); await settle(A);
  const aRx = await A.evaluate(() => JSON.stringify(window.__T.State.tokens) + JSON.stringify(window.__rx));
  const c4a = (await calls('cf_table_condition')).length;
  await A.evaluate(() => document.getElementById('status-quick-popover').classList.remove('open'));
  await A.click('#qbar-status-btn'); await wait(A, 300);
  const concOn = await A.evaluate(() => document.querySelector('[data-qbar-status="Concentrating"]')?.classList.contains('active'));
  await A.click('[data-qbar-status="Concentrating"]'); await settle(dm);
  const c4 = (await calls('cf_table_condition')).slice(c4a).map(c => `${c.args.p_condition}:${c.args.p_on}:${c.args.p_spell}`);
  await ctl('apply'); await settle(dm); await settle(A);
  const c4b = (await calls('cf_table_condition')).length;
  await A.evaluate(() => document.getElementById('status-quick-popover').classList.remove('open'));
  await A.click('#qbar-status-btn'); await wait(A, 300); await A.click('[data-qbar-status="Concentrating"]'); await wait(dm, 900);
  await A.evaluate((id) => window.__T.SyncManager.sendPlayerAction({ kind: 'codm-status', tokenId: id, status: 'Concentrating', on: true }), hero.id); await settle(dm);
  const c4c = (await calls('cf_table_condition')).length;
  const dm4 = await tok(dm, "t.cfHero === 'h_brin'");
  L.check('CDC-4', 'CharForge', 'Co-DM ends concentration (DM sends the spell), can\'t start it (button or forged), and never receives the spell name', concOn && c4.join() === 'concentrating:false:Hold Person' && c4c === c4b && !/Concentrating/.test(dm4.st) && !aRx.includes('Hold Person') && A.__toasts.some(t => /concentration starts on the Herobinder sheet/.test(t)), 'ended once; start refused; no spell', `on=${concOn} end=${c4.join()} startCalls=${c4c - c4b} st=${dm4.st} spellToA=${aRx.includes('Hold Person')}`, { severity: 'High' });

  // CF-5 a lost connection keeps the role
  await A.evaluate(() => { const O = window.__T.OnlineRoom; O.hostConn.close(); });
  await dm.waitForFunction(() => window.__T.OnlineRoom.connections.some(c => window.__T.CoDm.grantFor(c)), null, { timeout: 40000 }).catch(() => {});
  await A.waitForFunction(() => window.__T.CoDm.isCoDmClient(), null, { timeout: 10000 }).catch(() => {});
  const mon = await dm.evaluate(() => { const T = window.__T; const pc = T.State.tokens.find(t => t.type === 'player'); T.TokenManager.createToken({ type: 'monster', name: 'Gob', x: pc.x + 140, y: pc.y }); const g = T.State.tokens.find(t => t.name === 'Gob'); g.hp = 30; g.maxHp = 30; T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SyncManager.broadcastNow({ includeMap: false, includeFog: true }); return g.id; });
  await wait(A, 900);
  await A.evaluate((id) => window.__T.SyncManager.sendPlayerAction({ kind: 'codm-hp', tokenId: id, amount: 2, dir: 'damage' }), mon); await wait(dm, 900);
  const g5 = await tok(dm, "t.name === 'Gob'");
  L.check('CDC-5', 'Reconnect', 'After a lost connection the Co-DM reconnects by itself and is still a Co-DM', g5.hp === 28, '28', String(g5.hp));

  // CF-6..8 layout: the Co-DM quick bar at 1440 and 1024 (mouse) and 390 (touch); two more Co-DMs at once
  const sizes = [{ w: 1440, h: 900, touch: false }, { w: 1024, h: 768, touch: false }, { w: 390, h: 844, touch: true }];
  let id = 6;
  for (const sz of sizes) {
    const c = await L.newContext(b, sz.touch ? { viewport: { width: sz.w, height: sz.h }, hasTouch: true, isMobile: true } : { viewport: { width: sz.w, height: sz.h } });
    const p = await openPage(c, '#room=' + CODE, `P${sz.w}`); await wait(p, 2500);
    const n = await p.evaluate(() => window.__T.CoDm.me.num);
    await grantNum(dm, n);
    await p.waitForFunction(() => window.__T.CoDm.isCoDmClient(), null, { timeout: 5000 }).catch(() => {});
    const before = await tok(dm, "t.name === 'Gob'");
    await centreOn(p, mon); await wait(p, 300);
    const g = await tok(p, "t.name === 'Gob'");
    const s = await L.screenPos(p, g.x, g.y);
    if (sz.touch) await p.touchscreen.tap(s.x, s.y); else await p.mouse.click(s.x, s.y);
    await wait(p, 500);
    const lay = await p.evaluate(() => {
      const ids = ['qbar-codm-hp', 'qbar-codm-amt', 'qbar-codm-dmg', 'qbar-codm-heal', 'qbar-status-btn', 'qbar-codm-del'];
      const out = {};
      for (const id of ids) {
        const e = document.getElementById(id); const r = e.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        out[id] = { w: Math.round(r.width), h: Math.round(r.height), on: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 0, hit: hit === e || e.contains(hit) };
      }
      const del = document.getElementById('qbar-codm-del').getBoundingClientRect();
      let gap = 1e9;
      for (const id of ['qbar-codm-amt', 'qbar-codm-dmg', 'qbar-codm-heal', 'qbar-status-btn']) {
        const r = document.getElementById(id).getBoundingClientRect();
        const dx = Math.max(0, Math.max(r.left - del.right, del.left - r.right));
        const dy = Math.max(0, Math.max(r.top - del.bottom, del.top - r.bottom));
        gap = Math.min(gap, Math.hypot(dx, dy));
      }
      out.gap = Math.round(gap);
      out.hpText = document.getElementById('qbar-codm-hp').textContent;
      return out;
    });
    await p.screenshot({ path: `${L.S}/shots/codm-bar-${sz.w}.png` });
    if (sz.touch) { await p.tap('#qbar-codm-amt'); } else { await p.click('#qbar-codm-amt'); }
    await p.keyboard.type('6');
    if (sz.touch) await p.tap('#qbar-codm-dmg'); else await p.click('#qbar-codm-dmg');
    await wait(dm, 1200);
    const after = await tok(dm, "t.name === 'Gob'");
    const allOn = ['qbar-codm-hp', 'qbar-codm-amt', 'qbar-codm-dmg', 'qbar-codm-heal', 'qbar-status-btn', 'qbar-codm-del'].every(k => lay[k].on && lay[k].hit);
    const big = !sz.touch || ['qbar-codm-amt', 'qbar-codm-dmg', 'qbar-codm-heal', 'qbar-status-btn', 'qbar-codm-del'].every(k => lay[k].h >= 32);
    const minGap = sz.touch ? 20 : 12;
    L.check(`CDC-${id}`, 'Layout', `${sz.w} px (${sz.touch ? 'touch' : 'mouse'}): the Co-DM bar on a monster shows health, amount, Damage, Heal, Status and Delete on screen, Delete set apart; typing 6 and Damage works (also while other Co-DMs exist)`, allOn && big && lay.gap >= minGap && /^(Healthy|Bloodied|Down)$/.test(lay.hpText) && after.hp === before.hp - 6, `all on screen, gap >= ${minGap}`, `${JSON.stringify(lay)} hp ${before.hp}->${after.hp}`);
    id++;
    await c.close();
  }
  const grants = await dm.evaluate(() => window.__T.CoDm.grants.length);
  L.check('CDC-9', 'Several', 'More than one Co-DM at once', grants >= 4, '>= 4', String(grants));
  L.check('CDC-10', 'Console', 'No page errors', [dm, A, B].every(p => p.__errs.length === 0), '0', [dm, A, B].flatMap(p => p.__errs).join(' | ') || '0');
  L.save('codm2');
  await b.close();
})().catch(e => { console.error(e); L.save('codm2'); process.exit(1); });
