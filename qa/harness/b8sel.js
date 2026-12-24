// B8 selection: the DM's touch box (double tap and drag), a Co-DM's group selection, group moves,
// Co-DM "Roll for initiative" and Next turn. Real touch through CDP; the DM's page checks everything.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.SEL_APP || 'app.html');
const CODE = 'SELX-4821-K7QM';
const wait = (p, ms = 900) => p.waitForTimeout(ms);
async function dismiss(p) {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await wait(p, 800); }
}
async function openPage(ctx, hash = '', label = 'page') {
  const p = await ctx.newPage(); p.__errs = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 700);
  await dismiss(p);
  return p;
}
// Real touch: one CDP session per page
async function toucher(p) {
  const c = await p.context().newCDPSession(p);
  const ev = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i, radiusX: 4, radiusY: 4, force: 1 })) });
  return {
    async tap(x, y) { await ev('touchStart', [[x, y]]); await ev('touchEnd', []); },
    async drag(x0, y0, x1, y1, n = 8) { await ev('touchStart', [[x0, y0]]); for (let i = 1; i <= n; i++) await ev('touchMove', [[x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]]); await ev('touchEnd', []); },
    async dblDrag(x0, y0, x1, y1, gap = 120) { await ev('touchStart', [[x0, y0]]); await ev('touchEnd', []); await p.waitForTimeout(gap); await this.drag(x0, y0, x1, y1); },
    ev
  };
}
const ids = (p) => p.evaluate(() => window.__T.SelectionManager.getIds('tokens'));
const names = (p) => p.evaluate(() => window.__T.SelectionManager.getIds('tokens').map(id => (window.__T.State.tokens.find(t => t.id === id) || {}).name).sort());
const pos = async (p, n) => { const q = await p.evaluate(n => { const t = window.__T.State.tokens.find(t => t.name === n); return t ? { x: t.x, y: t.y } : null; }, n); return q ? L.screenPos(p, q.x, q.y) : null; };
const centre = (p, n) => p.evaluate(n => { const T = window.__T; const t = T.State.tokens.find(t => t.name === n); const z = T.State.camera.zoom; T.State.camera.x = T.Viewport.width / 2 - t.x * z; T.State.camera.y = T.Viewport.height / 2 - t.y * z; T.Renderer.requestRender(); }, n);
const cam = (p) => p.evaluate(() => ({ x: Math.round(window.__T.State.camera.x), y: Math.round(window.__T.State.camera.y) }));
const toast = (p) => p.evaluate(() => { const el = document.getElementById('toast'); return el && el.classList.contains('show') ? el.textContent : ''; });
// A box (screen px) around the named tokens, starting at an empty corner
async function boxAround(p, list, pad = 60, lead = 110) {
  const ps = []; for (const n of list) ps.push(await pos(p, n));
  return { x0: Math.min(...ps.map(q => q.x)) - lead, y0: Math.min(...ps.map(q => q.y)) - lead, x1: Math.max(...ps.map(q => q.x)) + pad, y1: Math.max(...ps.map(q => q.y)) + pad };
}

async function dmTouch(b, w, h, tag) {
  const ctx = await L.newContext(b, { viewport: { width: w, height: h }, hasTouch: true, isMobile: w <= 500 });
  const p = await openPage(ctx, '', `DM${w}`);
  await p.evaluate(() => { const T = window.__T; T.UI.setLayer('tokens'); T.UI.setTool && T.UI.setTool('select'); try { localStorage.removeItem('arcanetable_touch_box_hint_v1'); } catch (_) {} });
  await centre(p, 'Aldric (Fighter)');
  const t = await toucher(p);
  const bx = await boxAround(p, ['Aldric (Fighter)', 'Lyra (Elf Ranger)']);
  // 1) double tap and drag: box around two heroes
  await t.ev('touchStart', [[bx.x0, bx.y0]]); await t.ev('touchEnd', []); await wait(p, 120);
  await t.ev('touchStart', [[bx.x0, bx.y0]]);
  const ring = await p.evaluate(() => { const m = window.__T.State.multiSelect.marquee; return m.active && m.touchBox; });
  for (let i = 1; i <= 8; i++) await t.ev('touchMove', [[bx.x0 + (bx.x1 - bx.x0) * i / 8, bx.y0 + (bx.y1 - bx.y0) * i / 8]]);
  await L.shot(p, `b8sel-dm-box-${w}`);
  await t.ev('touchEnd', []); await wait(p, 300);
  const sel1 = await names(p);
  L.check(`SEL-${tag}1`, 'Touch box', `${w}px: a double tap and drag on empty map draws the box (a ring shows when the second press lands); lifting selects what's inside`, ring && sel1.length === 2 && sel1.join(',') === 'Aldric (Fighter),Lyra (Elf Ranger)', '2 heroes', `ring=${ring} sel=${sel1}`);
  // 2) one-finger drag pans and keeps the selection; the hint shows once
  const c0 = await cam(p);
  await t.drag(bx.x0, bx.y0, bx.x0 - 80, bx.y0 - 40); await wait(p, 300);
  const c1 = await cam(p); const sel2 = await names(p); const hint1 = await toast(p);
  await wait(p, 3200);
  await t.drag(bx.x0, bx.y0, bx.x0 + 60, bx.y0 + 30); await wait(p, 300);
  const hint2 = await toast(p);
  L.check(`SEL-${tag}2`, 'Touch pan', `${w}px: a one-finger drag on empty map moves the map, keeps the selection, and shows "Double-tap and drag to select tokens" only the first time`, (c1.x !== c0.x || c1.y !== c0.y) && sel2.length === 2 && /Double-tap and drag to select tokens/.test(hint1) && !/Double-tap and drag/.test(hint2), 'panned, kept, hint once', `cam ${JSON.stringify(c0)}->${JSON.stringify(c1)} sel=${sel2.length} hint1=${hint1} hint2=${hint2}`);
  // 3) a pinch interrupts a box: no change to the selection
  await centre(p, 'Aldric (Fighter)');
  const bx2 = await boxAround(p, ['Aldric (Fighter)', 'Lyra (Elf Ranger)', 'Goblin Boss']);
  await p.evaluate(() => { const T = window.__T; T.SelectionManager.setSelection('tokens', [T.State.tokens.find(t => t.name === 'Lyra (Elf Ranger)').id]); });
  await t.ev('touchStart', [[bx2.x0, bx2.y0]]); await t.ev('touchEnd', []); await wait(p, 120);
  await t.ev('touchStart', [[bx2.x0, bx2.y0]]);
  for (let i = 1; i <= 4; i++) await t.ev('touchMove', [[bx2.x0 + (bx2.x1 - bx2.x0) * i / 8, bx2.y0 + (bx2.y1 - bx2.y0) * i / 8]]);
  const mid = [bx2.x0 + (bx2.x1 - bx2.x0) / 2, bx2.y0 + (bx2.y1 - bx2.y0) / 2];
  await t.ev('touchStart', [mid, [mid[0] + 120, mid[1] + 60]]);
  await t.ev('touchMove', [[mid[0] - 20, mid[1] - 10], [mid[0] + 160, mid[1] + 80]]);
  await t.ev('touchEnd', []); await wait(p, 300);
  const sel3 = await names(p); const mq3 = await p.evaluate(() => window.__T.State.multiSelect.marquee.active);
  // The double tap's first tap already cleared the selection (a single tap does); the cancelled box selects nothing
  L.check(`SEL-${tag}3`, 'Touch pinch', `${w}px: a second finger while a box is drawn cancels the box; it selects nothing`, sel3.length === 0 && !mq3, 'none', `sel=${sel3} box=${mq3}`);
  // 4) two quick separate pans don't start a box; a slow second tap doesn't either
  await wait(p, 500);
  await p.evaluate(() => { const T = window.__T; T.SelectionManager.setSelection('tokens', [T.State.tokens.find(t => t.name === 'Lyra (Elf Ranger)').id]); });
  await centre(p, 'Aldric (Fighter)');
  await t.drag(bx2.x0, bx2.y0, bx2.x0 + 40, bx2.y0 + 20, 4); await wait(p, 60);
  await t.drag(bx2.x0 + 40, bx2.y0 + 20, bx2.x1, bx2.y1, 6); await wait(p, 300);
  const sel4a = await names(p);
  await centre(p, 'Aldric (Fighter)');
  await t.tap(bx2.x0, bx2.y0); await wait(p, 700);
  await t.drag(bx2.x0, bx2.y0, bx2.x1, bx2.y1); await wait(p, 300);
  const sel4b = await names(p);
  L.check(`SEL-${tag}4`, 'Touch box', `${w}px: two quick separate pans don't start a box (the selection stays); a slow second tap pans instead of boxing`, sel4a.join(',') === 'Lyra (Elf Ranger)' && sel4b.length === 0, 'no box', `afterPans=${sel4a} afterSlow=${sel4b} (the slow tap clears, as a single tap does)`);
  // 5) one finger on a token still drags it; a double tap starting on a token starts no box
  await centre(p, 'Aldric (Fighter)');
  const a = await pos(p, 'Aldric (Fighter)'); const a0 = await p.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Aldric (Fighter)'); return { x: t.x, y: t.y }; });
  await t.tap(a.x, a.y); await wait(p, 120);
  await t.drag(a.x, a.y, a.x + 140, a.y, 6); await wait(p, 600);
  const a1 = await p.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Aldric (Fighter)'); return { x: t.x, y: t.y }; });
  const mq5 = await p.evaluate(() => window.__T.State.multiSelect.marquee.active);
  L.check(`SEL-${tag}5`, 'Touch token', `${w}px: one finger on a token still drags it; a double tap that starts on a token draws no box`, a1.x > a0.x && !mq5, 'moved, no box', `${JSON.stringify(a0)} -> ${JSON.stringify(a1)}`);
  const errs = p.__errs;
  await ctx.close();
  return errs;
}

(async () => {
  L.setPass('b8sel');
  const b = await L.chromium.launch();
  const errs = [];
  errs.push(...await dmTouch(b, 1024, 768, 'T'));
  errs.push(...await dmTouch(b, 390, 844, 'P'));

  // ---------- Co-DM ----------
  const ctx = await L.newContext(b, { viewport: { width: 1440, height: 900 } });
  const dm = await openPage(ctx, '', 'DM');
  await dm.evaluate(() => {
    const T = window.__T; const pc = T.State.tokens.find(t => t.name.startsWith('Aldric'));
    T.TokenManager.createToken({ type: 'monster', name: 'Gob', x: pc.x + 140, y: pc.y, hp: 7, maxHp: 7 });
    T.TokenManager.createToken({ type: 'monster', name: 'Shade', x: pc.x + 70, y: pc.y + 70, hp: 9, maxHp: 9 });
    T.State.tokens.find(t => t.name === 'Shade').hidden = true;
    T.TokenManager.createToken({ type: 'monster', name: 'Lurker', x: T.State.map.width - 100, y: 100, hp: 30, maxHp: 30 });
    T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SelectionManager.clear();
  });
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE); await wait(dm, 900);
  const ctxA = await L.newContext(b, { viewport: { width: 1440, height: 900 } }); const A = await openPage(ctxA, '#room=' + CODE, 'A');
  const ctxB = await L.newContext(b, { viewport: { width: 1440, height: 900 } }); const B = await openPage(ctxB, '#room=' + CODE, 'B');
  await wait(A, 2500);
  const numA = await A.evaluate(() => window.__T.CoDm.me.num);
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const keyA = await dm.evaluate((n) => window.__T.OnlineRoom.connections.find(c => c.__num === n).__key, numA);
  await dm.click(`[data-codm-make="${keyA}"]`); await wait(A, 1500);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  const isCo = await A.evaluate(() => window.__T.CoDm.isCoDmClient());

  // Shift+drag box on A over heroes + Gob (visible) + Shade (hidden) + Lurker moved in view of nothing
  await dm.evaluate(() => { const T = window.__T; const l = T.State.tokens.find(t => t.name === 'Lurker'); const pc = T.State.tokens.find(t => t.name.startsWith('Aldric')); T.SyncManager.broadcastNow({ includeFog: true }); });
  await wait(A, 1000);
  await centre(A, 'Aldric (Fighter)');
  const bxA = await boxAround(A, ['Aldric (Fighter)', 'Lyra (Elf Ranger)', 'Gob']);
  const c0 = await cam(A);
  await A.mouse.move(bxA.x0, bxA.y0); await A.mouse.down(); await A.mouse.move(bxA.x1, bxA.y1, { steps: 8 }); await A.mouse.up(); await wait(A, 300);
  const plainPan = await cam(A); const plainSel = await ids(A);
  // A whole-map box first (covers the unseen Lurker and hidden Shade): only heroes and Gob
  await A.evaluate(() => { const T = window.__T; const z = Math.min(T.Viewport.width / T.State.map.width, T.Viewport.height / T.State.map.height) * 0.9; T.State.camera.zoom = z; T.State.camera.x = (T.Viewport.width - T.State.map.width * z) / 2; T.State.camera.y = (T.Viewport.height - T.State.map.height * z) / 2; T.Renderer.requestRender(); });
  const vw = await A.evaluate(() => { const r = document.querySelector('.viewport').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const lurkInBox = await A.evaluate(() => { const T = window.__T; const l = T.State.tokens.find(t => t.name === 'Lurker'); return Boolean(l); });
  await A.keyboard.down('Shift');
  await A.mouse.move(vw.x + 6, vw.y + 6); await A.mouse.down(); await A.mouse.move(vw.x + vw.w - 6, vw.y + vw.h - 6, { steps: 10 }); await A.mouse.up();
  await A.keyboard.up('Shift'); await wait(A, 300);
  const selWhole = await names(A);
  await A.evaluate(() => window.__T.SelectionManager.clear());
  await A.evaluate(() => { window.__T.State.camera.zoom = 1; });
  await centre(A, 'Aldric (Fighter)');
  await A.keyboard.down('Shift');
  await A.mouse.move(bxA.x0, bxA.y0); await A.mouse.down(); await A.mouse.move(bxA.x1, bxA.y1, { steps: 8 }); await A.mouse.up();
  await A.keyboard.up('Shift'); await wait(A, 300);
  const selA = await names(A);
  const aKnowsShade = await A.evaluate(() => window.__T.State.tokens.some(t => t.name === 'Shade'));
  L.check('SEL-C1', 'Co-DM box', '1440 mouse: a Co-DM\'s plain drag pans; Shift+drag draws a box that picks heroes and visible monsters only ; a box over the whole map leaves out the unseen and hidden monsters', isCo && (plainPan.x !== c0.x || plainPan.y !== c0.y) && plainSel.length === 0 && selA.includes('Gob') && selA.includes('Aldric (Fighter)') && !selA.some(n => /Shade|Lurker/.test(n)) && !aKnowsShade && lurkInBox && !selWhole.some(n => /Shade|Lurker/.test(n)) && selWhole.includes('Gob'), 'heroes + Gob', `whole=${selWhole} co=${isCo} pan=${JSON.stringify(c0)}->${JSON.stringify(plainPan)} sel=${selA} knows=${aKnowsShade}`, { severity: 'Critical' });
  // Shift+click removes one; ordinary player B: no box, Shift+drag pans
  const g = await pos(A, 'Gob');
  await A.keyboard.down('Shift'); await A.mouse.click(g.x, g.y); await A.keyboard.up('Shift'); await wait(A, 200);
  const selA2 = await names(A);
  await A.keyboard.down('Shift'); await A.mouse.click(g.x, g.y); await A.keyboard.up('Shift'); await wait(A, 200);
  await centre(B, 'Aldric (Fighter)');
  const bxB = await boxAround(B, ['Aldric (Fighter)', 'Lyra (Elf Ranger)']);
  await B.keyboard.down('Shift'); await B.mouse.move(bxB.x0, bxB.y0); await B.mouse.down(); await B.mouse.move(bxB.x1, bxB.y1, { steps: 6 }); await B.mouse.up(); await B.keyboard.up('Shift'); await wait(B, 300);
  const selB = await ids(B);
  L.check('SEL-C2', 'Co-DM box', 'Shift+click adds or removes one token for a Co-DM; an ordinary player gets no box', !selA2.includes('Gob') && selA2.length === selA.length - 1 && selB.length <= 1, 'removed Gob; B none', `A=${selA2} B=${selB.length}`);
  // Init label and Co-DM start: only ids; DM checks; forged by B refused; cap
  const lblA = await A.evaluate(() => { window.__T.InitiativeTracker.toggle(true); window.__T.InitiativeTracker.updateRollLabel(); return document.getElementById('btn-init-roll-codm').textContent; });
  const shadeId = await dm.evaluate(() => window.__T.State.tokens.find(t => t.name === 'Shade').id);
  const lurkId = await dm.evaluate(() => window.__T.State.tokens.find(t => t.name === 'Lurker').id);
  await B.evaluate((ids) => window.__T.SyncManager.sendPlayerAction({ kind: 'init-start', ids }), [shadeId]);
  await B.evaluate(() => window.__T.SyncManager.sendPlayerAction({ kind: 'init-next', stamp: 'x' }));
  await wait(dm, 800);
  const forgedB = await dm.evaluate(() => window.__T.InitiativeTracker.entries.length);
  await A.evaluate((x) => { const S = window.__T.SyncManager; const T = window.__T; const sel = T.SelectionManager.getIds('tokens'); S.sendPlayerAction({ kind: 'init-start', ids: [...sel, x.shadeId, x.lurkId, ...Array.from({ length: 200 }, (_, i) => 'fake' + i)] }); }, { shadeId, lurkId });
  await wait(dm, 1200);
  const dmIni = await dm.evaluate(() => window.__T.InitiativeTracker.entries.map(e => [e.name, e.init]));
  const dmChatL = await dm.evaluate(() => window.__T.TableChat.entries.map(e => `${e.secret ? '[S]' : ''}${e.text}`).join(' | '));
  L.check('SEL-C3', 'Co-DM init', '"Roll for initiative (n)" for a Co-DM sends ids only; the DM\'s page adds the allowed ones (no hidden or unseen monsters), monsters roll, heroes wait; DM chat names the Co-DM; an ordinary player\'s forged start and Next are refused', /Roll for initiative \(\d+\)/.test(lblA) && forgedB === 0 && dmIni.length === selA.length && !dmIni.some(e => /Shade|Lurker/.test(e[0])) && new RegExp(`Co-DM \\(Player ${numA}\\): started initiative`).test(dmChatL), 'checked', `label=${lblA} B=${forgedB} ini=${JSON.stringify(dmIni)} chat=${dmChatL.slice(-160)}`, { severity: 'Critical' });
  // Next turn: simultaneous presses move once; a hidden monster's turn shows nobody; stamp is not a counter
  await dm.evaluate(() => { const T = window.__T; const I = T.InitiativeTracker; I.addTokens([T.State.tokens.find(t => t.name === 'Shade')]); let n = 20; for (const e of [...I.entries]) I.setByDm(e, n--); const sh = I.entries.find(e => e.name === 'Shade'); I.setByDm(sh, 18.5); I.activeIndex = 0; I.sync(); });
  await dm.evaluate(() => window.__T.InitiativeTracker.toggle(true));
  await wait(A, 1200);
  const order = await dm.evaluate(() => window.__T.InitiativeTracker.entries.map(e => e.name));
  const st0 = await A.evaluate(() => window.__T.InitiativeTracker.stamp);
  await Promise.all([A.click('#btn-init-next-codm'), dm.click('#btn-init-next')]);
  await wait(dm, 1200);
  const idx1 = await dm.evaluate(() => window.__T.InitiativeTracker.activeIndex);
  L.check('SEL-C4', 'Co-DM next', 'The DM and a Co-DM pressing Next at the same moment move the turn once', idx1 === 1, 'index 1', `order=${order} idx=${idx1} stamp=${st0}`, { severity: 'Critical' });
  // walk to the hidden Shade's turn by the Co-DM
  const shIdx = order.indexOf('Shade');
  let guard = 0;
  while ((await dm.evaluate(() => window.__T.InitiativeTracker.activeIndex)) !== shIdx && guard++ < 8) { await A.click('#btn-init-next-codm'); await wait(dm, 900); }
  const stH = await A.evaluate(() => ({ s: window.__T.InitiativeTracker.stamp, a: window.__T.InitiativeTracker.activeIndex, n: window.__T.InitiativeTracker.entries.map(e => e.name) }));
  const aChat = await A.evaluate(() => window.__T.TableChat.entries.map(e => e.playerText || e.text).join(' | '));
  await A.click('#btn-init-next-codm'); await wait(dm, 1000);
  const after = await dm.evaluate(() => window.__T.InitiativeTracker.activeIndex);
  L.check('SEL-C5', 'Co-DM next', 'During a hidden monster\'s turn the Co-DM sees nobody highlighted and no name, and can still press Next; the stamp is random', stH.a === -1 && !stH.n.includes('Shade') && !/Shade/.test(aChat) && after === shIdx + 1 && /^[0-9a-f]{16}$/.test(stH.s || ''), 'nobody; moved on', `A=${JSON.stringify(stH)} after=${after} shIdx=${shIdx}`, { severity: 'Critical' });
  // Prep: Co-DM's Next moves the LIVE fight
  await dm.evaluate(async () => { const T = window.__T; T.SceneManager.setLiveScene(T.SceneManager.activeSceneId); T.SceneManager.captureCurrentIntoActive(); await T.SceneManager.createNewScene(); });
  await wait(dm, 1500);
  const prepping = await dm.evaluate(() => !window.__T.SceneManager.isViewingLiveScene());
  const liveIdx0 = await dm.evaluate(() => { const S = window.__T.SceneManager; const l = S.getLiveScene(); return l.snapshot.initiative.activeIndex; });
  await A.click('#btn-init-next-codm'); await wait(dm, 1200);
  const liveIdx1 = await dm.evaluate(() => { const S = window.__T.SceneManager; const l = S.getLiveScene(); return l.snapshot.initiative.activeIndex; });
  const prepIni = await dm.evaluate(() => window.__T.InitiativeTracker.entries.length);
  L.check('SEL-C6', 'Co-DM next', 'While the DM prepares another scene, a Co-DM\'s Next moves the live scene\'s fight, not the prep one', prepping && liveIdx1 !== liveIdx0 && prepIni === 0, 'live moved', `prep=${prepping} live ${liveIdx0}->${liveIdx1} prepEntries=${prepIni}`);
  await dm.evaluate(async () => { const S = window.__T.SceneManager; const l = S.getLiveScene(); await S.switchToScene(l.id); });
  await wait(dm, 1500);

  // Group move: one token hits a wall; the others move; one undo step; one chat line
  await centre(A, 'Aldric (Fighter)');
  const grp = await dm.evaluate(() => { const T = window.__T; return ['Aldric (Fighter)', 'Lyra (Elf Ranger)', 'Gob'].map(n => { const t = T.State.tokens.find(t => t.name === n); return { id: t.id, x: t.x, y: t.y }; }); });
  // a wall in front of Gob only
  await dm.evaluate((g) => { const T = window.__T; T.ObstacleManager.create({ type: 'wall', x1: g.x + 45, y1: g.y - 40, x2: g.x + 45, y2: g.y + 40 }); T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SyncManager.broadcastNow({ includeFog: true }); }, grp[2]);
  await wait(A, 1200);
  await A.evaluate((ids) => window.__T.SelectionManager.setSelection('tokens', ids), grp.map(g => g.id));
  const undo0 = await dm.evaluate(() => window.__T.UndoManager.stack.filter(x => /Co-DM group/.test(x.label)).length);
  const lp = await pos(A, 'Lyra (Elf Ranger)');
  await A.mouse.move(lp.x, lp.y); await A.mouse.down(); await A.mouse.move(lp.x + 140, lp.y, { steps: 10 }); await A.mouse.up();
  await wait(dm, 1500);
  const moved = await dm.evaluate((g) => g.map(x => { const t = window.__T.State.tokens.find(t => t.id === x.id); return Math.round(t.x - x.x); }), grp);
  const undo1 = await dm.evaluate(() => window.__T.UndoManager.stack.filter(x => /Co-DM group/.test(x.label)).length);
  const chatG = await dm.evaluate(() => window.__T.TableChat.entries.filter(e => /moved \d+ token/.test(e.text)).length);
  L.check('SEL-C7', 'Co-DM group', 'A Co-DM drags a selected token: the group moves; the token blocked by a wall stops at it, the others still move; one undo step and one chat line on the DM\'s page', moved[0] > 100 && moved[1] > 100 && moved[2] < 40 && undo1 === undo0 + 1 && chatG === 1, 'heroes moved, Gob blocked', `dx=${moved} undo ${undo0}->${undo1} chat=${chatG}`);
  // forged group move by B: refused; a group with a hidden monster: hidden one refused
  const before = await dm.evaluate(() => window.__T.State.tokens.map(t => [t.id, Math.round(t.x)]));
  await B.evaluate((g) => window.__T.SyncManager.sendPlayerAction({ kind: 'move-group', moves: g.map(x => ({ tokenId: x.id, x: x.x + 300, y: x.y })) }), grp);
  await A.evaluate((id) => window.__T.SyncManager.sendPlayerAction({ kind: 'move-group', moves: [{ tokenId: id, x: 10, y: 10 }] }), shadeId);
  await wait(dm, 1200);
  const after2 = await dm.evaluate(() => window.__T.State.tokens.map(t => [t.id, Math.round(t.x)]));
  L.check('SEL-C8', 'Forgery', 'A forged group move from an ordinary player, and a Co-DM\'s move of a hidden monster, are refused', JSON.stringify(before) === JSON.stringify(after2), 'nothing moved', `changed=${after2.filter((x, i) => x[1] !== before[i][1]).map(x => x[0])}`, { severity: 'Critical' });
  // a monster goes out of sight in the middle of a drag: refused for it, others move
  await A.evaluate((ids) => window.__T.SelectionManager.setSelection('tokens', ids), [grp[0].id, grp[2].id]);
  const ap = await pos(A, 'Aldric (Fighter)');
  const gx0 = await dm.evaluate((id) => window.__T.State.tokens.find(t => t.id === id).x, grp[2].id);
  const ax0 = await dm.evaluate((id) => window.__T.State.tokens.find(t => t.id === id).x, grp[0].id);
  await A.mouse.move(ap.x, ap.y); await A.mouse.down(); await A.mouse.move(ap.x, ap.y + 70, { steps: 4 });
  await dm.evaluate((id) => { window.__T.State.tokens.find(t => t.id === id).hidden = true; }, grp[2].id);
  await A.mouse.move(ap.x, ap.y + 140, { steps: 4 }); await A.mouse.up();
  await wait(dm, 1500);
  const gx1 = await dm.evaluate((id) => window.__T.State.tokens.find(t => t.id === id), grp[2].id);
  const ay1 = await dm.evaluate((id) => window.__T.State.tokens.find(t => t.id === id), grp[0].id);
  L.check('SEL-C9', 'Co-DM group', 'A monster hidden mid-drag is refused; the hero in the same group still moves', Math.round(gx1.x) === Math.round(gx0) && ay1.y !== grp[0].y, 'monster stays', `gob ${gx0}->${gx1.x} aldric y ${grp[0].y}->${ay1.y}`);
  await dm.evaluate((id) => { window.__T.State.tokens.find(t => t.id === id).hidden = false; window.__T.SyncManager.broadcastNow({ includeFog: true }); }, grp[2].id);
  await wait(A, 1000);
  // selection kept across DM updates; removing the role clears it at once
  await A.evaluate((ids) => window.__T.SelectionManager.setSelection('tokens', ids), grp.map(g => g.id));
  await dm.evaluate(() => window.__T.SyncManager.broadcastNow({ includeFog: true })); await wait(A, 1000);
  const keep = (await ids(A)).length;
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const gid = await dm.evaluate(() => window.__T.CoDm.grants[0].id);
  await dm.click(`[data-codm-remove="${gid}"]`); await wait(A, 1500);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  const gone = (await ids(A)).length;
  const btnGone = await A.evaluate(() => getComputedStyle(document.getElementById('btn-init-next-codm')).display === 'none');
  const ix = await dm.evaluate(() => window.__T.InitiativeTracker.activeIndex);
  await A.evaluate(() => window.__T.SyncManager.sendPlayerAction({ kind: 'init-next', stamp: window.__T.InitiativeTracker.stamp }));
  await wait(dm, 900);
  const ix2 = await dm.evaluate(() => window.__T.InitiativeTracker.activeIndex);
  L.check('SEL-C10', 'Co-DM role', 'A Co-DM keeps their group across the DM\'s updates; removing the role clears it at once, hides Next, and a Next sent right after is refused', keep === 3 && gone === 0 && btnGone && ix2 === ix, 'cleared, refused', `keep=${keep} after=${gone} btnHidden=${btnGone} idx ${ix}->${ix2}`, { severity: 'Critical' });

  // Co-DM touch at 390: double tap and drag
  const ctxT = await L.newContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const C = await openPage(ctxT, '#room=' + CODE, 'C'); await wait(C, 2500);
  const numC = await C.evaluate(() => window.__T.CoDm.me.num);
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const keyC = await dm.evaluate((n) => window.__T.OnlineRoom.connections.find(c => c.__num === n).__key, numC);
  await dm.click(`[data-codm-make="${keyC}"]`); await wait(C, 1500);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  await centre(C, 'Aldric (Fighter)');
  const tc = await toucher(C);
  const bxC = await boxAround(C, ['Aldric (Fighter)', 'Lyra (Elf Ranger)'], 50, 90);
  const cc0 = await cam(C);
  await tc.drag(bxC.x0, bxC.y0, bxC.x0 + 50, bxC.y0 + 20); await wait(C, 300);
  const cc1 = await cam(C);
  await centre(C, 'Aldric (Fighter)');
  await tc.dblDrag(bxC.x0, bxC.y0, bxC.x1, bxC.y1); await wait(C, 400);
  const selC = await names(C);
  await L.shot(C, 'b8sel-codm-390');
  L.check('SEL-C11', 'Co-DM touch', '390 touch: a Co-DM\'s one-finger drag moves the map; a double tap and drag selects the heroes in the box', (cc1.x !== cc0.x || cc1.y !== cc0.y) && selC.includes('Aldric (Fighter)') && selC.includes('Lyra (Elf Ranger)'), 'panned; 2+', `cam ${JSON.stringify(cc0)}->${JSON.stringify(cc1)} sel=${selC}`);
  // An ordinary player's touch is unchanged: one finger pans, double tap and drag pans too
  await centre(B, 'Aldric (Fighter)');
  const ctxPB = await L.newContext(b, { viewport: { width: 1024, height: 768 }, hasTouch: true });
  const PB = await openPage(ctxPB, '#room=' + CODE, 'PB'); await wait(PB, 2500);
  await centre(PB, 'Aldric (Fighter)');
  const tb = await toucher(PB);
  const bxP = await boxAround(PB, ['Aldric (Fighter)', 'Lyra (Elf Ranger)']);
  await tb.dblDrag(bxP.x0, bxP.y0, bxP.x1, bxP.y1); await wait(PB, 400);
  const selP = await ids(PB);
  L.check('SEL-C12', 'Player touch', 'An ordinary player\'s double tap and drag draws no box (their touch controls are unchanged)', selP.length === 0, 'no selection', `sel=${selP.length}`);

  errs.push(...[dm, A, B, C, PB].flatMap(p => p.__errs));
  L.check('SEL-E', 'Errors', 'No page errors', errs.length === 0, 'none', errs.slice(0, 5).join(' | '));
  L.save('b8sel');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
