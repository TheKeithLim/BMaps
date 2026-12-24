// CharForge link, B6: conditions sync between linked tokens and the CharForge sheet.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const condCalls = async () => (await ctl('log')).filter(x => x.name === 'cf_table_condition');
const condEvents = async () => Object.values((await ctl('state')).events).filter(e => e.condition);
async function openDm(ctx, { restore = false } = {}) {
  const p = await ctx.newPage(); p.__errs = []; p.on('pageerror', e => p.__errs.push(e.message));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(700);
  await dismiss(p, restore);
  return p;
}
async function dismiss(p, restore) {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click(restore ? '#btn-prompt-confirm' : '#btn-prompt-cancel'); await p.waitForTimeout(800); }
}
const select = (p, pred) => p.evaluate((pred) => { const T = window.__T; const t = T.State.tokens.find(t => pred.hero ? t.cfHero === pred.hero : t.name === pred.name); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; T.UI.renderInspector(); T.UI.updateTokenQuickBar(); return t.id; }, pred);
const statuses = (p, hero) => p.evaluate((h) => { const t = window.__T.State.tokens.find(t => t.cfHero === h); return t ? t.statuses.join(',') : 'missing'; }, hero);
const chipOn = (p, st) => p.evaluate((st) => { const c = document.querySelector(`[data-tok-status="${st}"]`); return c ? c.classList.contains('active') : null; }, st);
const chatCount = (p, re) => p.evaluate((src) => { const r = new RegExp(src); return (window.__T.TableChat.entries || window.__T.TableChat.log || []).filter(e => r.test(e.text || '')).length; }, re.source);
const settle = (p) => p.waitForTimeout(3800);
(async () => {
  L.setPass('cfcond');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  let dm = await openDm(ctx);
  await dm.evaluate(() => window.__T.CharForge.createTable('Conditions'));
  // C11a: a hero joins with sheet conditions: the token has them; Blessed and Dead are local only
  await ctl('hero', { id: 'h_brin', set: { conditions: ['prone'], exhaustion: 2, concentration: null } });
  await ctl('join', { hero: 'h_brin' });
  await dm.waitForFunction(() => window.__T.State.tokens.some(t => t.cfHero === 'h_brin'), null, { timeout: 15000 });
  const j = await statuses(dm, 'h_brin');
  L.check('CF-K1', 'Join', 'A joining hero gets the sheet\'s conditions', j === 'Prone', 'Prone', j);
  // C1: the DM sets and clears a condition from the inspector: one event each, logged once
  await select(dm, { hero: 'h_brin' });
  await dm.click('[data-tok-status="Grappled"]'); await settle(dm);
  await select(dm, { hero: 'h_brin' });
  await dm.click('[data-tok-status="Grappled"]'); await settle(dm);
  const ev1 = (await condEvents()).filter(e => e.condition === 'grappled').map(e => e.on).join(',');
  const chat1 = await chatCount(dm, /Grappled/);
  L.check('CF-K2', 'DM change', 'Set then clear Grappled: one event each (on, off), each logged once', ev1 === 'true,false' && chat1 === 2 && (await statuses(dm, 'h_brin')) === 'Prone', 'true,false; 2 lines', `events=${ev1} chat=${chat1} st=${await statuses(dm, 'h_brin')}`);
  // C2: reload right after the click: sent once
  await ctl('fail', { name: 'cf_table_condition', mode: 'down', times: 1 });
  await select(dm, { hero: 'h_brin' });
  await dm.click('[data-tok-status="Poisoned"]');
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow());
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700); await dismiss(dm, true);
  await settle(dm); await settle(dm);
  const ev2 = (await condEvents()).filter(e => e.condition === 'poisoned').length;
  L.check('CF-K3', 'DM change', 'Poisoned clicked, page reloaded at once: reaches CharForge once and shows', ev2 === 1 && /Poisoned/.test(await statuses(dm, 'h_brin')), '1 event', `events=${ev2} st=${await statuses(dm, 'h_brin')}`);
  // C3: a sheet change shows on every scene copy, with no chat line
  const ids = await dm.evaluate(async () => {
    const T = window.__T, S = T.SceneManager;
    if (!S.liveSceneId) S.setLiveScene(S.activeSceneId);
    const liveId = S.activeSceneId;
    const src = JSON.parse(JSON.stringify(T.State.tokens.find(t => t.cfHero === 'h_brin')));
    S.captureCurrentIntoActive();
    await S.createNewScene();
    const prepId = S.activeSceneId;
    T.State.tokens.push({ ...src, id: 'prepcopy' });
    S.captureCurrentIntoActive();
    await S.switchToScene(liveId);
    return { liveId, prepId };
  });
  const prep = ids.prepId;
  await ctl('apply'); await ctl('hero', { id: 'h_brin', set: { conditions: ['blinded', 'deafened'] } }); await settle(dm);
  const copies = await dm.evaluate(() => { const T = window.__T; const out = []; T.CharForge.eachHeroToken('h_brin', (t) => out.push(t.statuses.filter(s => s !== 'Concentrating').join('+'))); return out; });
  const chat3 = await chatCount(dm, /Blinded|Deafened/);
  L.check('CF-K4', 'Sheet change', 'Sheet sets Blinded and Deafened: every scene copy shows them, no chat line', prep && copies.length >= 2 && copies.every(c => c === 'Blinded+Deafened') && chat3 === 0, 'all Blinded+Deafened, 0 lines', `prep=${prep} copies=${JSON.stringify(copies)} chat=${chat3}`);
  // C8/C9: concentration and exhaustion
  await ctl('hero', { id: 'h_brin', set: { concentration: '<b>Hold Person</b>', exhaustion: 2 } }); await settle(dm);
  await select(dm, { hero: 'h_brin' });
  const info = await dm.evaluate(() => { const el = document.getElementById('tok-cf-info'); return el ? { text: el.textContent, html: el.innerHTML } : null; });
  L.check('CF-K5', 'Concentration', 'Sheet concentration shows Concentrating and the spell (as text) for the DM; exhaustion 2 shown', /Concentrating/.test(await statuses(dm, 'h_brin')) && info && /<b>Hold Person<\/b>/.test(info.text) && !/<b>Hold/.test(info.html) && /Exhaustion\D*2/.test(info.text), 'spell + exhaustion', JSON.stringify(info && info.text.replace(/\s+/g, ' ')));
  const n0 = (await condCalls()).length;
  await dm.click('[data-tok-status="Concentrating"]'); await settle(dm);
  const endCall = (await condCalls()).slice(n0).map(c => `${c.args.p_condition}:${c.args.p_on}:${c.args.p_spell}`);
  await select(dm, { hero: 'h_brin' });
  const n1 = (await condCalls()).length;
  await dm.click('[data-tok-status="Concentrating"]'); await dm.waitForTimeout(1500);
  const startCalls = (await condCalls()).length - n1;
  L.check('CF-K6', 'Concentration', 'DM ends concentration (spell sent as read); can\'t start it', endCall.length === 1 && endCall[0] === 'concentrating:false:<b>Hold Person</b>' && !/Concentrating/.test(await statuses(dm, 'h_brin')) && startCalls === 0, 'one end, no start', `end=${JSON.stringify(endCall)} start=${startCalls} st=${await statuses(dm, 'h_brin')}`);
  await ctl('hero', { id: 'h_brin', set: { exhaustion: 0 } }); await settle(dm); await select(dm, { hero: 'h_brin' });
  const info0 = await dm.evaluate(() => (document.getElementById('tok-cf-info') || {}).textContent || '');
  L.check('CF-K7', 'Exhaustion', 'Exhaustion 0: not shown', !/Exhaustion/.test(info0), 'hidden', info0.replace(/\s+/g, ' '));
  // C10: Blessed and Dead stay on the map only
  const n2 = (await condCalls()).length;
  await dm.click('[data-tok-status="Blessed"]'); await settle(dm);
  L.check('CF-K8', 'Local', 'Blessed on a linked token: nothing sent, kept through reads', (await condCalls()).length === n2 && /Blessed/.test(await statuses(dm, 'h_brin')), 'kept, 0 calls', `calls=${(await condCalls()).length - n2} st=${await statuses(dm, 'h_brin')}`);
  // C5: a read just after the click doesn't flicker the chip back
  await select(dm, { hero: 'h_brin' });
  await ctl('fail', { name: 'cf_table_read', mode: 'delay', ms: 1200, times: 1 });
  await dm.evaluate(() => window.__T.CharForge.schedule(0)); await dm.waitForTimeout(200);
  await dm.click('[data-tok-status="Restrained"]');
  const samples = [];
  for (let i = 0; i < 14; i++) { await dm.waitForTimeout(250); samples.push(/Restrained/.test(await statuses(dm, 'h_brin')) ? 1 : 0); }
  L.check('CF-K9', 'Flicker', 'Restrained stays on through the read in flight and the next reads', samples.every(x => x === 1), 'all 1', samples.join(''));
  // C4: forged toggle-status from a room player
  await dm.evaluate(() => { window.__T.TokenManager.createToken({ type: 'player', name: 'Plain Pat', x: 700, y: 500 }); });
  await dm.evaluate(() => window.__T.OnlineRoom.hostRoom('COND-1234-ABCD')); await dm.waitForTimeout(800);
  const ctxB = await L.newContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const room = await ctxB.newPage(); room.__errs = []; room.on('pageerror', e => room.__errs.push(e.message));
  await room.goto(BASE + '#room=COND-1234-ABCD'); await room.waitForFunction(() => window.__T && window.__T.State); await room.waitForTimeout(3000);
  const ids2 = await dm.evaluate(() => { const T = window.__T; return { hero: T.State.tokens.find(t => t.cfHero === 'h_brin').id, pat: T.State.tokens.find(t => t.name === 'Plain Pat').id }; });
  const forge = (st, id) => room.evaluate(([st, id]) => window.__T.SyncManager.sendPlayerAction({ kind: 'toggle-status', tokenId: id, status: st }), [st, id]);
  const before4 = await statuses(dm, 'h_brin');
  const nc4 = (await condCalls()).length;
  await forge('Stunned', ids2.hero); await forge('Restrained', ids2.hero); await forge('Concentrating', ids2.hero); await forge('Blessed', ids2.hero); await forge('Prone', ids2.pat);
  await dm.waitForTimeout(1500);
  const after4 = await statuses(dm, 'h_brin');
  const pat = await dm.evaluate(() => window.__T.State.tokens.find(t => t.name === 'Plain Pat').statuses.join(','));
  const sent4 = (await condCalls()).length - nc4;
  L.check('CF-K10', 'Room', 'Forged toggles: synced and Concentrating refused on the linked token; Blessed toggles; an ordinary token works', after4 === before4.split(',').filter(s => s !== 'Blessed').join(',') && pat === 'Prone' && sent4 === 0, 'refused / Blessed off / Prone', `before=${before4} after=${after4} pat=${pat} sent=${sent4}`);
  // C4b: the same while the DM prepares another scene (the live snapshot path)
  if (prep) {
    await dm.evaluate(async (id) => { await window.__T.SceneManager.switchToScene(id); }, prep); await dm.waitForTimeout(800);
    await forge('Stunned', ids2.hero); await forge('Blessed', ids2.hero); await dm.waitForTimeout(1200);
    const liveSt = await dm.evaluate((liveId) => { const T = window.__T; const sc = T.SceneManager.scenes.find(s => s.id === liveId); const t = sc && (sc.snapshot.tokens || []).find(t => t.cfHero === 'h_brin'); return t ? t.statuses.join(',') : 'missing'; }, ids.liveId);
    L.check('CF-K11', 'Room', 'While the DM preps: forged Stunned refused, Blessed works on the live scene', !/Stunned/.test(liveSt) && /Blessed/.test(liveSt), 'no Stunned, Blessed', liveSt);
    await dm.evaluate(async (id) => { await window.__T.SceneManager.switchToScene(id); }, ids.liveId); await dm.waitForTimeout(800);
  }
  // C15: the room player's own button says to use the sheet, and sends nothing
  await room.evaluate((id) => { const T = window.__T; T.SelectionManager.setSelection('tokens', [id]); T.State.selectedTokenId = id; T.UI.updateTokenQuickBar(); const p = document.getElementById('status-quick-popover'); T.UI.renderStatusQuickPopover(T.TokenManager.getById(id)); p.classList.add('open'); }, ids2.hero);
  await room.waitForTimeout(300);
  const nRx = (await ctl('log')).length;
  await room.tap('[data-qbar-status="Poisoned"]'); await room.waitForTimeout(600);
  const toast = await room.evaluate(() => document.getElementById('toast').textContent);
  const roomSt = await room.evaluate((id) => window.__T.TokenManager.getById(id).statuses.join(','), ids2.hero);
  L.check('CF-K12', 'Room', 'Player taps Poisoned on a sheet hero: "Change this on your sheet", no change', /Change this on your sheet/i.test(toast) && /Poisoned/.test(roomSt) === /Poisoned/.test(await statuses(dm, 'h_brin')), 'toast, unchanged', `toast="${toast}" room=${roomSt}`);
  // C7: no spell name, exhaustion or link in the TV or room data
  await ctl('hero', { id: 'h_brin', set: { concentration: 'Secret Spell', exhaustion: 3 } }); await settle(dm);
  await dm.evaluate(() => window.__T.SyncManager.broadcastNow({ includeMap: false, includeFog: false })); await room.waitForTimeout(1500);
  const rx = await room.evaluate(() => JSON.stringify(window.__rx.map(r => r.data)));
  const payload = await dm.evaluate(() => JSON.stringify(window.__T.SceneManager.sanitizePayloadForPlayers(window.__T.SessionManager.serialize({ includeMap: false, includeFog: false }))));
  const bad = (s) => ['Secret Spell', 'cfSpell', 'cfExhaustion', 'cfHero', 'h_brin', 'exhaustion'].filter(x => s.includes(x));
  const roomTok = await room.evaluate((id) => { const t = window.__T.TokenManager.getById(id); return t ? { sheet: t.sheetConds, conc: t.statuses.includes('Concentrating') } : null; }, ids2.hero);
  L.check('CF-K13', 'Leak', 'Room and TV data: Concentrating and a sheet mark only; no spell, exhaustion or link', bad(rx).length === 0 && bad(payload).length === 0 && roomTok && roomTok.sheet === true && roomTok.conc, 'clean', `room=${bad(rx)} payload=${bad(payload)} tok=${JSON.stringify(roomTok)}`);
  // K22: the DM's own Player View preview can't change a sheet condition either
  await dm.click('#btn-view-player'); await dm.waitForTimeout(400);
  const n22 = (await condCalls()).length; const st22 = await statuses(dm, 'h_brin');
  await dm.evaluate((id) => { const T = window.__T; T.SelectionManager.setSelection('tokens', [id]); T.State.selectedTokenId = id; T.UI.renderStatusQuickPopover(T.TokenManager.getById(id)); document.getElementById('status-quick-popover').classList.add('open'); }, ids2.hero);
  await dm.click('[data-qbar-status="Petrified"]'); await dm.waitForTimeout(1200);
  const st22b = await statuses(dm, 'h_brin');
  await dm.click('#btn-view-dm'); await dm.waitForTimeout(400);
  L.check('CF-K22', 'Preview', 'DM in Player View: a sheet condition can\'t be changed there; nothing sent', st22b === st22 && (await condCalls()).length === n22, 'unchanged, 0 calls', `${st22} → ${st22b}`);
  // C6: old database: nothing changes and nothing is sent
  await ctl('oldDb', { on: true }); await settle(dm);
  const before6 = await statuses(dm, 'h_brin');
  await select(dm, { hero: 'h_brin' });
  const n6 = (await ctl('log')).filter(x => x.name === 'cf_table_condition').length;
  await dm.click('[data-tok-status="Charmed"]'); await settle(dm);
  const after6 = await statuses(dm, 'h_brin');
  const n6b = (await ctl('log')).filter(x => x.name === 'cf_table_condition').length;
  L.check('CF-K14', 'Old database', 'No conditions in the read: statuses untouched by reads, Charmed works locally, nothing sent', after6 === [...before6.split(','), 'Charmed'].filter(Boolean).sort().join(',') || (after6.includes('Charmed') && before6.split(',').every(s => after6.includes(s))), 'local only', `before=${before6} after=${after6} sent=${n6b - n6}`);
  L.check('CF-K15', 'Old database', 'Old database: no cf_table_condition calls', n6b === n6, '0', String(n6b - n6));
  await ctl('oldDb', { on: false });
  // C14: unsent condition changes older than 24 h are dropped, not sent
  await dm.evaluate(() => { const C = window.__T.CharForge; C.queue.push({ hero: 'h_brin', kind: 'condition', condition: 'stunned', on: true, spell: null, key: 'bm_OLDOLDOLDOLDOLD1', at: Date.now() - 25 * 3600e3, table: C.table.id }); C.saveQueue(); });
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700); await dismiss(dm, true); await settle(dm);
  const old = (await ctl('log')).filter(x => x.name === 'cf_table_condition' && x.args.p_event_key === 'bm_OLDOLDOLDOLDOLD1').length;
  L.check('CF-K16', 'Queue', 'An unsent condition change over 24 h old is dropped, not sent', old === 0 && (await dm.evaluate(() => window.__T.CharForge.queue.length)) === 0, '0', `sent=${old}`);
  // C11b: a hero who leaves keeps the last conditions and becomes ordinary
  const st12 = await statuses(dm, 'h_brin');
  await ctl('leave', { hero: 'h_brin' }); await settle(dm);
  const left = await dm.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Brin Ashfoot'); return t ? { hero: t.cfHero, st: t.statuses.join(','), spell: t.cfSpell ?? null } : null; });
  L.check('CF-K17', 'Leave', 'A hero who leaves keeps the last conditions; the token becomes ordinary', left && left.hero === null && left.st === st12 && !left.spell, 'kept, unlinked', `${st12} → ${JSON.stringify(left)}`);
  // C12: an older saved map opens, and its statuses keep working
  const old12 = await dm.evaluate(async () => {
    const T = window.__T;
    const snap = { version: 3, tokens: [{ id: 'o1', type: 'player', name: 'Old Save', x: 300, y: 300, hp: 10, maxHp: 10, statuses: ['Prone', 'Blessed', 'Concentrating'] }], obstacles: [], lights: [] };
    try { await T.SessionManager.importFromObject(snap); } catch (e) { return 'error ' + e.message; }
    const t = T.State.tokens.find(t => t.name === 'Old Save'); return t ? t.statuses.join(',') + '|' + (t.cfSpell ?? null) + '|' + (t.cfExhaustion ?? 0) : 'missing';
  });
  L.check('CF-K18', 'Old save', 'A save without the new fields opens; statuses kept', old12 === 'Prone,Blessed,Concentrating|null|0', 'Prone,Blessed,Concentrating|null|0', old12);
  // New conditions for every token, monsters included, with their own icons
  const meta = await dm.evaluate(() => { const T = window.__T.TokenManager; return ['Grappled', 'Deafened', 'Paralyzed', 'Petrified', 'Unconscious'].map(s => T.STATUS_LIST.includes(s) && T.STATUS_META[s] && !/r="6"/.test(T.getStatusSvg(s)) ? 1 : 0).join(''); });
  L.check('CF-K19', 'List', 'Grappled, Deafened, Paralyzed, Petrified and Unconscious are in the list with their own colour and icon', meta === '11111', '11111', meta);
  // Layout: the longer list fits at 1440, 1024 and 390, mouse and touch
  const fit = [];
  for (const [w, h, touch] of [[1440, 900, false], [1024, 768, false], [390, 844, true]]) {
    const c = await L.newContext(b, { viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch });
    const p = await c.newPage(); await p.addInitScript(() => { window.open = () => null; });
    await p.goto(BASE); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(700); await dismiss(p, false);
    await p.evaluate(() => { const T = window.__T; const t = T.TokenManager.createToken({ type: 'monster', name: 'Ogre', x: 600, y: 600 }); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; T.UI.renderInspector(); T.UI.updateTokenQuickBar(); });
    await p.waitForTimeout(300);
    const chip = '[data-tok-status="Unconscious"]';
    if (touch) { await p.tap('#btn-toggle-inspector'); await p.waitForTimeout(500); }
    await p.$eval(chip, el => el.scrollIntoView({ block: 'center' }));
    if (touch) await p.tap(chip); else await p.click(chip);
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const w = document.querySelector('[data-tok-status="Unconscious"]').closest('.chip-wrap'); const rb = document.querySelector('.rightbar'); const T = window.__T; return { over: w.scrollWidth > w.clientWidth + 1 || rb.scrollWidth > rb.clientWidth + 1, on: T.TokenManager.getSelected().statuses.includes('Unconscious'), page: document.documentElement.scrollWidth > window.innerWidth + 1 }; });
    await p.screenshot({ path: `${L.S}/shots/cfcond-${w}.png` });
    fit.push(`${w}:${!r.over && !r.page && r.on ? 'ok' : JSON.stringify(r)}`);
    await c.close();
  }
  L.check('CF-K20', 'Layout', 'The longer list fits and works at 1440 and 1024 (mouse) and 390 (touch)', fit.every(f => /:ok$/.test(f)), 'ok x3', fit.join(' '));
  const errs = [...dm.__errs, ...room.__errs];
  L.check('CF-K21', 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
  L.save('cfcond');
  await b.close();
})();
