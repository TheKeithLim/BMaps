// B8 follow-up: a joined token whose vision is held off keeps that state through a DM reload, an autosave restore and a
// file save and load; moving it (DM drag, tap path, arrows, group, a Co-DM's move) or the vision box releases it; an
// ordinary player's move doesn't; a hand-made vision-off token is never turned on; copies aren't left blind; the flag
// never reaches players or the TV; a join during prep followed by a DM reload is still checked.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const wait = (p, ms = 900) => p.waitForTimeout(ms);
async function dismiss(p, restore) {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click(restore ? '#btn-prompt-confirm' : '#btn-prompt-cancel'); await wait(p, 1500); }
}
async function openPage(ctx, hash = '', label = 'page', restore = false) {
  const p = await ctx.newPage(); p.__errs = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 700);
  await dismiss(p, restore);
  return p;
}
async function reloadDm(dm, code = null, want = 0) {
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm, 400);
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await wait(dm, 900);
  await dismiss(dm, true); await wait(dm, 1200);
  if (code) {
    await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), code);
    await dm.waitForFunction((n) => window.__T.OnlineRoom.connections.length >= n, want, { timeout: 60000 }).catch(() => {});
    await wait(dm, 2000);
  }
}
async function typeName(p, name) {
  await p.waitForSelector('#rp-name-modal.visible', { timeout: 15000 });
  await p.click('#rp-name-input', { clickCount: 3 }); await p.keyboard.press('Backspace');
  await p.keyboard.type(name); await p.click('#rp-join'); await wait(p, 1800);
}
const tk = (p, name) => p.evaluate(n => { const T = window.__T; const toks = (T.CharForge && T.CharForge.liveSceneTokens && T.CharForge.liveSceneTokens()) || T.State.tokens; const t = toks.find(x => x.name === n); return t ? { id: t.id, x: t.x, y: t.y, vision: t.visionEnabled, hold: t.joinHold || null } : null; }, name);
async function dragTok(dm, name, dy = 70) {
  const t = await tk(dm, name); const sp = await L.screenPos(dm, t.x, t.y);
  await dm.evaluate(() => { window.__T.UI.setLayer('tokens'); window.__T.UI.setTool('select'); });
  await dm.mouse.move(sp.x, sp.y); await dm.mouse.down(); await dm.mouse.move(sp.x + 3, sp.y + dy, { steps: 5 }); await dm.mouse.up(); await wait(dm, 600);
}
// Hide the heroes so a joiner has no hero in view (lighting on): its vision is held off
const hideHeroes = (dm) => dm.evaluate(() => { const T = window.__T; T.State.tokens.filter(t => t.type === 'player').forEach(t => { t.hidden = true; }); T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SyncManager.broadcastNow({}); });
const label = (p) => p.evaluate(() => document.getElementById('player-sync-text')?.textContent || '');
const CODE = 'HOLD-4821-K7QM';

(async () => {
  L.setPass('b8hold');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  let dm = await openPage(ctx, '', 'DM');
  await hideHeroes(dm);
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE); await wait(dm, 1200);
  const tv = await openPage(ctx, '#player', 'TV'); await wait(tv, 1500);
  const cA = await L.newContext(b, { nameWindow: true }); const A = await openPage(cA, '#room=' + CODE, 'A'); await typeName(A, 'Esk');
  const cB = await L.newContext(b, { nameWindow: true }); const B = await openPage(cB, '#room=' + CODE, 'B'); await typeName(B, 'Fen');
  const cC = await L.newContext(b, { nameWindow: true }); const C = await openPage(cC, '#room=' + CODE, 'C'); await typeName(C, 'Gil');
  const e0 = await tk(dm, 'Esk'), f0 = await tk(dm, 'Fen'), g0 = await tk(dm, 'Gil');
  // H1: DM reload + autosave restore keeps the hold; then the DM's drag releases it
  await reloadDm(dm, CODE, 3);
  const e1 = await tk(dm, 'Esk');
  await dragTok(dm, 'Esk');
  const e2 = await tk(dm, 'Esk');
  L.check('B8-H1', 'Hold', 'A held token (vision off, no hero in view) is still held after the DM reloads and restores; the DM\'s drag then turns its vision on', e0 && e0.hold === 'held' && e0.vision === false && e1 && e1.hold === 'held' && e1.vision === false && e2.vision === true && !e2.hold, 'held → held → vision on', `${JSON.stringify(e0)} → ${JSON.stringify(e1)} → ${JSON.stringify(e2)}`, { severity: 'Critical' });
  // H2: never sent to players or the TV
  await dm.evaluate(() => window.__T.SyncManager.broadcastNow({})); await wait(A, 1200);
  const rxA = await A.evaluate(() => JSON.stringify(window.__rx || '') + JSON.stringify(window.__T.State.tokens));
  const rxTv = await tv.evaluate(() => JSON.stringify(window.__T.State.tokens));
  L.check('B8-H2', 'Leak', 'The hold flag never reaches room players (Co-DM or not) or the Player TV', !/joinHold/.test(rxA) && !/joinHold/.test(rxTv), 'absent', `room=${/joinHold/.test(rxA)} tv=${/joinHold/.test(rxTv)}`, { severity: 'Critical' });
  // H3: file save and load keeps it
  const file = await dm.evaluate(() => JSON.stringify(window.__T.SessionManager.serialize({ includeMap: true, includeFog: true })));
  await dm.evaluate(async (f) => { await window.__T.SessionManager.importFromObject(JSON.parse(f), { fromSync: false }); }, file); await wait(dm, 1200);
  const f1 = await tk(dm, 'Fen');
  L.check('B8-H3', 'Hold', 'A saved and reloaded session file keeps the hold', f0 && f0.hold === 'held' && f1 && f1.hold === 'held' && f1.vision === false, 'held', `${JSON.stringify(f0)} → ${JSON.stringify(f1)}`);
  // H4: arrow keys release
  await dm.evaluate((id) => { const T = window.__T; T.UI.setLayer('tokens'); T.UI.setTool('select'); T.SelectionManager.setSelection('tokens', [id]); }, f1.id);
  await dm.mouse.move(5, 5); await dm.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await dm.keyboard.press('ArrowRight'); await wait(dm, 300);
  const f2 = await tk(dm, 'Fen');
  L.check('B8-H4', 'Hold', 'The arrow keys move a held token and release it', f2 && f2.x !== f1.x && f2.vision === true && !f2.hold, 'released', JSON.stringify(f2));
  // H5: an ordinary player's move doesn't release; a Co-DM's move does
  const gx = await tk(dm, 'Gil');
  await B.evaluate((g) => window.__T.SyncManager.sendPlayerAction({ kind: 'move-token', tokenId: g.id, x: g.x + 70, y: g.y }), gx); await wait(dm, 1200);
  const g1 = await tk(dm, 'Gil');
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const keyC = await dm.evaluate(() => { const T = window.__T; const c = T.OnlineRoom.connections.find(c => T.RoomPlayers.nameFor(c).startsWith('Gil')); return c && c.__key; });
  await dm.click(`[data-codm-make="${keyC}"]`); await wait(C, 1500);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  const g1b = await tk(dm, 'Gil');
  await C.evaluate((g) => window.__T.SyncManager.sendPlayerAction({ kind: 'move-token', tokenId: g.id, x: g.x - 70, y: g.y }), g1b); await wait(dm, 1200);
  const g2 = await tk(dm, 'Gil');
  L.check('B8-H5', 'Hold', 'An ordinary player moving a held token doesn\'t release it; a Co-DM moving it does', g0.hold === 'held' && g1.hold === 'held' && g1.vision === false && g2.vision === true && !g2.hold && g2.x !== g1b.x, 'player no, Co-DM yes', `${JSON.stringify(g0)} → player ${JSON.stringify(g1)} → Co-DM ${JSON.stringify(g2)}`, { severity: 'Critical' });
  // H6: a token whose vision the DM turned off by hand stays off when moved
  await dm.evaluate(() => { const T = window.__T; T.State.tokens.filter(t => t.type === 'player').forEach(t => { t.hidden = false; }); const a = T.State.tokens.find(t => t.name.startsWith('Aldric')); a.visionEnabled = false; T.FogEngine.markDirty(true); });
  await dragTok(dm, 'Aldric (Fighter)');
  const ald = await tk(dm, 'Aldric (Fighter)');
  L.check('B8-H6', 'Hold', 'A token whose vision the DM turned off by hand is not turned on by moving it', ald && ald.vision === false, 'still off', JSON.stringify(ald));
  // H7: a copy of a held token isn't stuck blind
  await dm.evaluate(() => { const T = window.__T; T.State.tokens.filter(t => t.type === 'player').forEach(t => { t.hidden = true; }); T.FogEngine.markDirty(true); T.FogEngine.recompute(); });
  const cD = await L.newContext(b, { nameWindow: true }); const D = await openPage(cD, '#room=' + CODE, 'D'); await typeName(D, 'Hal');
  const h0 = await tk(dm, 'Hal');
  await dm.evaluate((id) => { const T = window.__T; T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [id]); T.SelectionManager.duplicateSelectedTokens(); }, h0.id); await wait(dm, 400);
  const copy = await dm.evaluate(() => { const t = window.__T.State.tokens.filter(t => /^Hal/.test(t.name)).find(t => !t.joinHold); return t ? { name: t.name, vision: t.visionEnabled, hold: t.joinHold || null } : null; });
  const h1 = await tk(dm, 'Hal');
  L.check('B8-H7', 'Hold', 'Duplicating a held token gives a copy with vision on and no hold; the original stays held', h0 && h0.hold === 'held' && copy && copy.vision === true && !copy.hold && h1.hold === 'held', 'copy vision on', `orig=${JSON.stringify(h1)} copy=${JSON.stringify(copy)}`);
  await cA.close(); await cB.close(); await cC.close(); await cD.close();
  const errs1 = [dm, tv].flatMap(p => p.__errs);
  await ctx.close();

  // H8: a join during prep, then a DM reload before going back: the check still runs on the live scene
  const ctx2 = await L.newContext(b);
  dm = await openPage(ctx2, '', 'DM2');
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'HLD2-4821-K7QM'); await wait(dm, 1200);
  const live = await dm.evaluate(async () => { const T = window.__T; T.SceneManager.setLiveScene(T.SceneManager.activeSceneId); const id = T.SceneManager.activeSceneId; T.SceneManager.captureCurrentIntoActive(); await T.SceneManager.createNewScene(); return id; });
  await wait(dm, 1000);
  const cE = await L.newContext(b, { nameWindow: true }); const E = await openPage(cE, '#room=HLD2-4821-K7QM', 'E'); await typeName(E, 'Ivo');
  const i0 = await tk(dm, 'Ivo');
  await reloadDm(dm, 'HLD2-4821-K7QM', 1);
  const onLive = await dm.evaluate(() => window.__T.SceneManager.isViewingLiveScene());
  if (!onLive) { await dm.evaluate(async (id) => { await window.__T.SceneManager.switchToScene(id); }, live); }
  await wait(dm, 2500);
  const i1 = await tk(dm, 'Ivo');
  L.check('B8-H8', 'Hold', 'A join during prep, then a DM reload before returning: once the DM is on the live scene the token\'s vision is checked (beside the party here, so it is turned on)', i0 && i0.hold === 'check' && i0.vision === false && i1 && i1.vision === true && !i1.hold, 'check → vision on', `${JSON.stringify(i0)} → (reload, live=${onLive}) → ${JSON.stringify(i1)}`);
  const errs = [...errs1, ...dm.__errs, ...A.__errs, ...E.__errs];
  L.check('B8-HE', 'Errors', 'No page errors', errs.length === 0, 'none', errs.slice(0, 5).join(' | '));
  L.save('b8hold');
  await b.close();
})().catch(e => { console.error(e); L.save('b8hold'); process.exit(1); });
