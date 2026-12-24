const L = require('./lib.js'); const { check, setPass, open, shot } = L; const F = L.S + '/fx/'; setPass('3');
(async () => {
  const browser = await L.chromium.launch();
  const ctx = await L.newContext(browser); const pg = await open(ctx, '', 'P3');
  const T = (fn, arg) => pg.evaluate(fn, arg);
  await T(() => { window.__toasts = []; const el = document.getElementById('toast'); new MutationObserver(() => { const t = el.textContent; if (t && window.__toasts[window.__toasts.length - 1] !== t) window.__toasts.push(t); }).observe(el, { childList: true, characterData: true, subtree: true }); });
  // clean 70px map with no walls
  { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#btn-upload-map')]); await fc.setFiles(F + 'map.png'); await pg.waitForTimeout(1800); }
  await T(() => { const t = window.__T; t.State.tokens = []; t.UI.setLayer('tokens', { openInspector: true }); t.UI.setTool('select'); t.Viewport.fitToMap(); t.UI.renderInspector(); });
  await pg.waitForTimeout(300);
  const toks = () => T(() => window.__T.State.tokens.map(t => ({ id: t.id, type: t.type, name: t.name, x: t.x, y: t.y, size: t.size, hp: t.hp, maxHp: t.maxHp, st: t.statuses.join(), f: t.facingDeg, dv: t.darkvisionFt, br: t.brightLightFt, dim: t.dimLightFt, av: !!t.avatarDataUrl })));
  const cellC = (c, r) => ({ x: c * 70 + 35, y: r * 70 + 35 });
  const byName = async (n) => (await toks()).find(x => x.name === n);
  const drag = async (from, to, { steps = 10, mid = null } = {}) => {
    const a = await L.screenPos(pg, from.x, from.y), b = await L.screenPos(pg, to.x, to.y);
    await pg.mouse.move(a.x, a.y); await pg.mouse.down();
    for (let i = 1; i <= steps; i++) { await pg.mouse.move(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps); if (mid && i === Math.floor(steps / 2)) await mid(); }
    await pg.mouse.up(); await pg.waitForTimeout(250);
  };
  const click = async (p, mods = []) => { const s = await L.screenPos(pg, p.x, p.y); for (const m of mods) await pg.keyboard.down(m); await pg.mouse.click(s.x, s.y); for (const m of mods) await pg.keyboard.up(m); await pg.waitForTimeout(150); };

  // P3-01 spawn buttons
  await pg.click('#btn-add-player'); await pg.click('#btn-add-monster'); await pg.waitForTimeout(200);
  let t = await toks();
  check('P3-01', 'Tokens', '+ Player and + Monster buttons create one token each', t.length === 2 && t[0].type === 'player' && t[1].type === 'monster', '1 player + 1 monster', JSON.stringify(t.map(x => x.type)), { source: 'UI text' });
  // place deterministic tokens
  await T(() => { const t = window.__T; t.State.tokens = []; const c = (i) => i * 70 + 35; t.TokenManager.createToken({ type: 'player', name: 'A', x: c(2), y: c(2) }); t.TokenManager.createToken({ type: 'player', name: 'B', x: c(4), y: c(2) }); t.TokenManager.createToken({ type: 'monster', name: 'M', x: c(8), y: c(8), hp: 20, maxHp: 20 }); t.Renderer.requestRender(); });
  // P3-02 drag with snap
  await drag(cellC(2, 2), { x: 6 * 70 + 50, y: 2 * 70 + 20 });
  t = [await byName('A')];
  check('P3-02', 'Tokens', 'Drag token 4 squares right; drops snapped to the cell centre', t[0].x === 6 * 70 + 35 && t[0].y === 2 * 70 + 35, `(${6 * 70 + 35}, ${2 * 70 + 35})`, `(${t[0].x}, ${t[0].y})`, { source: 'README (5 ft grid, snap)' });
  // P3-03 waypoint with Space during drag
  let wpCount = -1;
  await drag(cellC(6, 2), cellC(6, 6), { mid: async () => { await pg.keyboard.press('Space'); wpCount = await T(() => window.__T.State.tokenDrag.waypoints.length); } });
  t = [await byName('A')];
  check('P3-03', 'Tokens', 'Space during a token drag drops a waypoint; token ends at target', wpCount === 1 && t[0].x === 6 * 70 + 35 && t[0].y === 6 * 70 + 35, 'waypoints=1, token at (455,455)', `waypoints=${wpCount}, token=(${t[0].x},${t[0].y})`, { source: 'Shortcuts modal "Drop Waypoint (Dragging) Space"' });
  // P3-04 marquee + shift-click
  await T(() => { const t = window.__T; const a = t.State.tokens.find(x => x.name === 'A'); a.x = 2 * 70 + 35; a.y = 2 * 70 + 35; t.SelectionManager.clear(); t.Renderer.requestRender(); });
  await drag({ x: 70, y: 70 }, { x: 5 * 70 + 60, y: 3 * 70 + 60 });
  let selN = await T(() => window.__T.SelectionManager.count('tokens'));
  await click(cellC(8, 8), ['Shift']);
  let selN2 = await T(() => window.__T.SelectionManager.count('tokens'));
  check('P3-04', 'Selection', 'Marquee selects 2 tokens; Shift+click adds a 3rd', selN === 2 && selN2 === 3, '2 then 3', `${selN} then ${selN2}`, { source: 'README / UI hint' });
  // P3-05 group drag
  const before = await toks();
  await drag(cellC(2, 2), cellC(3, 4));
  t = await toks();
  const dl = before.map(b => { const a = t.find(x => x.id === b.id); return [b.name, a.x - b.x, a.y - b.y]; });
  const moved = dl.every(d => d[1] === 70 && d[2] === 140);
  check('P3-05', 'Selection', 'Dragging one of 3 selected tokens moves all by (+1, +2) squares', moved, 'all moved by (70, 140)', JSON.stringify(dl), { source: 'README' });
  // P3-06 copy/paste/delete/undo
  await T(() => { const t = window.__T; t.SelectionManager.setSelection('tokens', [t.State.tokens.find(x => x.name === 'A').id]); });
  await pg.keyboard.press('Control+c'); await pg.keyboard.press('Control+v'); await pg.waitForTimeout(200);
  const afterPaste = (await toks()).length;
  await pg.keyboard.press('Delete'); await pg.waitForTimeout(200);
  const afterDel = (await toks()).length;
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  const afterUndo = (await toks()).length;
  check('P3-06', 'Tokens', 'Ctrl+C / Ctrl+V adds a copy, Del removes it, Ctrl+Z restores it', afterPaste === 4 && afterDel === 3 && afterUndo === 4, '4 → 3 → 4', `${afterPaste} → ${afterDel} → ${afterUndo}`, { source: 'Shortcuts modal' });
  await T(() => { const t = window.__T; const seen = new Set(); t.State.tokens = t.State.tokens.filter(x => !seen.has(x.name) && seen.add(x.name)); });
  // inspector-driven checks on monster M
  const selectTok = (name) => T((n) => { const t = window.__T; const k = t.State.tokens.find(x => x.name === n); t.SelectionManager.setSelection('tokens', [k.id]); t.UI.renderInspector(); return k.id; }, name);
  const mid = await selectTok('M'); await pg.waitForTimeout(150);
  const tokM = async () => (await toks()).find(x => x.id === mid);
  // P3-07 sizes
  const sizes = [];
  for (const v of ['2', '3', '4', '1']) { await pg.selectOption('#tok-size', v); await pg.waitForTimeout(120); sizes.push((await tokM()).size); await selectTok('M'); }
  const opts = await pg.$$eval('#tok-size option', os => os.map(o => o.value));
  check('P3-07', 'Tokens', 'Size select 2/3/4/1 (README: 1×1–4×4)', sizes.join() === '2,3,4,1' && opts.join() === '1,2,3,4', '2,3,4,1; options 1–4', `sizes=${sizes}, options=${opts}`, { source: 'README' });
  // P3-08 HP expressions
  const hpSet = async (v) => { await selectTok('M'); await pg.fill('#tok-hp', v); await pg.press('#tok-hp', 'Enter'); await pg.waitForTimeout(150); return (await tokM()).hp; };
  const hpRes = { '0': await hpSet('0'), '-5(from 0)': await hpSet('-5'), '+3': await hpSet('+3'), '999': await hpSet('999'), 'abc': await hpSet('abc'), '-1000': await hpSet('-1000'), '12.5': await hpSet('12.5') };
  await hpSet('20'); const hpRel = await hpSet('-5');
  check('P3-08b', 'HP', 'Typing "-5" + Enter on a token at 20/20 HP', hpRel === 15, '15 (one application)', `${hpRel}`, { severity: 'High', source: 'code (applyHpExpr: ±N relative)' });
  check('P3-08', 'HP', 'HP field: 0, -5, +3, 999, abc, -1000, 12.5 (max 20)', hpRes['0'] === 0 && hpRes['-5(from 0)'] === 0 && hpRes['+3'] === 3 && hpRes['999'] === 20 && hpRes['abc'] === 20 && hpRes['-1000'] === 0, '0, 0 (clamped), 3*, 20 (clamped), unchanged, 0; 12.5 → UNKNOWN (*relative entry covered by P3-08b)', JSON.stringify(hpRes), { source: 'code (applyHpExpr: ±N relative, digits absolute, clamp 0..max)' });
  await selectTok('M'); await pg.fill('#tok-max-hp', '-10'); await pg.dispatchEvent('#tok-max-hp', 'change'); await pg.waitForTimeout(150);
  let m = await tokM();
  await selectTok('M'); await pg.fill('#tok-max-hp', '8'); await pg.dispatchEvent('#tok-max-hp', 'change'); await pg.waitForTimeout(150);
  const m2 = await tokM();
  check('P3-09', 'HP', 'Max HP -10 clamps to 1; lowering max below current HP clamps HP', m.maxHp === 1 && m.hp <= 1 && m2.maxHp === 8 && m2.hp <= 8, 'max 1 (hp ≤1); max 8 (hp ≤8)', JSON.stringify({ afterNeg: [m.hp, m.maxHp], after8: [m2.hp, m2.maxHp] }), { severity: 'Medium', source: 'code (updateHp clamps)' });
  // P3-10 statuses
  await selectTok('M');
  const chip = await pg.$('[data-tok-status]'); const stName = await chip.getAttribute('data-tok-status');
  await chip.click(); await pg.waitForTimeout(120); const s1 = (await tokM()).st;
  await selectTok('M'); await pg.click(`[data-tok-status="${stName}"]`); await pg.waitForTimeout(120); const s2 = (await tokM()).st;
  check('P3-10', 'Statuses', `Toggle status "${stName}" on then off`, s1 === stName && s2 === '', `"${stName}" then ""`, `"${s1}" then "${s2}"`, { source: 'UI' });
  // P3-11 facing removed by decision: [ and ] must not add facing data, no facing controls
  await selectTok('M'); await pg.mouse.move(5, 5); await pg.keyboard.press(']'); await pg.keyboard.press('[');
  const fRem = await T(() => ({ f: window.__T.State.tokens.some(t => 'facingDeg' in t || 'visionAngleDeg' in t), ui: !!document.querySelector('#tok-facing-deg, #rng-tok-fov, #qbar-rot-cw') }));
  check('P3-11', 'Facing', 'Facing removed: no facing/FOV controls, [ ] do nothing', !fRem.f && !fRem.ui, 'no facing data or controls', JSON.stringify(fRem), { severity: 'Medium', source: 'Decision (remove facing)' });
  // P3-12 vision/light inputs
  const setNum = async (sel, v) => { await selectTok('M'); await pg.fill(sel, String(v)); await pg.dispatchEvent(sel, 'input'); await pg.dispatchEvent(sel, 'change'); await pg.waitForTimeout(120); return tokM(); };
  const dv1 = (await setNum('#tok-darkvision', -30)).dv, dv2 = (await setNum('#tok-darkvision', 9999)).dv, dv3 = (await setNum('#tok-darkvision', 60)).dv;
  const br = (await setNum('#tok-bright', -20)).br, dm = (await setNum('#tok-dim', 5000)).dim;
  check('P3-12', 'Vision', 'Darkvision -30 / 9999 / 60, Bright -20, Dim 5000 (field limits 0–300)', dv1 >= 0 && dv2 <= 300 && dv3 === 60 && br >= 0 && dm <= 300, 'clamped to 0–300', JSON.stringify({ dv: [dv1, dv2, dv3], bright: br, dim: dm }), { severity: 'Medium', source: 'code limits (min 0 max 300)' });
  // P3-13 avatar upload (valid + invalid)
  await selectTok('M');
  let [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#btn-tok-avatar')]); await fc.setFiles(F + 'map.png'); await pg.waitForTimeout(1200);
  const av1 = (await tokM()).av;
  await T(() => { window.__toasts = []; });
  await selectTok('M'); await T((id) => { window.__T.State.tokens.find(x => x.id === id).avatarDataUrl = null; }, mid); await selectTok('M');
  [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#btn-tok-avatar')]); await fc.setFiles(F + 'notimage.png'); await pg.waitForTimeout(1200);
  const av2 = (await tokM()).av; const avToast = await T(() => window.__toasts.slice());
  check('P3-13', 'Avatar', 'Upload PNG portrait works; a text file named .png is rejected with a message', av1 && !av2 && avToast.length > 0, 'valid → avatar set; invalid → no avatar + toast', `valid=${av1}, invalid=${av2}, toasts=${JSON.stringify(avToast)}`, { severity: 'Medium', source: 'UI text' });

  // P3-14 ruler 5/10/5 (real drags with R tool)
  await T(() => { const t = window.__T; t.SelectionManager.clear(); t.State.tokens = []; t.Renderer.requestRender(); });
  await pg.mouse.move(5, 5); await pg.keyboard.press('r');
  const rulerFt = async (from, to) => { const a = await L.screenPos(pg, from.x, from.y), b = await L.screenPos(pg, to.x, to.y); await pg.mouse.move(a.x, a.y); await pg.mouse.down(); for (let i = 1; i <= 8; i++) await pg.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
    const r = await T(() => { const t = window.__T; const pts = [...(t.State.ruler.points || []), { x: t.State.ruler.curX, y: t.State.ruler.curY }]; const m = t.RulerMath.measurePath(pts); return { m, pts: pts.length }; });
    await pg.mouse.up(); await pg.keyboard.press('Escape'); await pg.keyboard.press('r'); return r; };
  const r3 = await rulerFt(cellC(2, 2), cellC(5, 5)), r4 = await rulerFt(cellC(2, 2), cellC(6, 6)), rs = await rulerFt(cellC(2, 2), cellC(6, 2)), rk = await rulerFt(cellC(2, 2), cellC(7, 4));
  const ft = (r) => (typeof r.m === 'number' ? r.m : (r.m && (r.m.totalFt ?? r.m.ft ?? r.m.total ?? r.m.feet))) ?? JSON.stringify(r.m);
  const unit = await T(() => [1, 2, 3, 4, 5].map(n => window.__T.RulerMath.diagonalCostFt(n)));
  check('P3-14', 'Ruler', 'Ruler drags: 3 diag = 20 ft, 4 diag = 30 ft, 4 straight = 20 ft, (5,2) knight-ish = 30 ft', ft(r3) === 20 && ft(r4) === 30 && ft(rs) === 20 && ft(rk) === 30, '20, 30, 20, 30 (DMG 5/10/5)', `${ft(r3)}, ${ft(r4)}, ${ft(rs)}, ${ft(rk)}; diagonalCostFt(1..5)=${unit}; raw=${JSON.stringify(r3.m).slice(0, 120)}`, { source: 'README (DMG 5/10/5) / 5e rules' });
  await pg.keyboard.press('Escape');
  // P3-15 tap-to-move path
  await T(() => { const t = window.__T; t.State.tokens = []; t.TokenManager.createToken({ type: 'player', name: 'Tapper', x: 2 * 70 + 35, y: 7 * 70 + 35 }); t.UI.setTool('select'); t.Renderer.requestRender(); });
  await pg.mouse.move(5, 5); await pg.keyboard.press('p'); await pg.waitForTimeout(100);
  await click(cellC(2, 7)); await click(cellC(5, 7)); await click(cellC(5, 9));
  const tapPts = await T(() => window.__T.State.tapPath.points.length);
  const confirmVisible = await pg.isVisible('#btn-touch-move-confirm');
  if (confirmVisible) await pg.click('#btn-touch-move-confirm'); await pg.waitForTimeout(300);
  t = await toks();
  check('P3-15', 'Tap-to-move', 'P tool: tap token, tap 2 waypoints, ✓ Move', tapPts >= 3 && confirmVisible && t[0].x === 5 * 70 + 35 && t[0].y === 9 * 70 + 35, 'path of 3 points, token at (385, 665)', `points=${tapPts}, confirmVisible=${confirmVisible}, token=(${t[0].x},${t[0].y})`, { source: 'Shortcuts modal "Tap-to-Move Path P"' });
  await pg.keyboard.press('Escape'); await T(() => window.__T.UI.setTool('select'));

  // P3-16 initiative: add all, roll, next, hidden token not shown to players, clear
  await T(() => { const t = window.__T; t.State.tokens = []; t.TokenManager.createToken({ type: 'player', name: 'I1', x: 105, y: 105 }); t.TokenManager.createToken({ type: 'monster', name: 'I2', x: 245, y: 105 }); t.TokenManager.createToken({ type: 'monster', name: 'I3hidden', x: 385, y: 105, hidden: true }); t.InitiativeTracker.toggle(true); });
  await pg.waitForTimeout(200);
  // B8: "+ All" was replaced by "Roll for initiative" on the selected tokens; heroes roll at once with Auto-roll on
  await T(() => { const t = window.__T; t.SelectionManager.setSelection('tokens', t.State.tokens.map(x => x.id)); });
  if (!(await pg.isChecked('#chk-init-autoroll'))) await pg.click('#chk-init-autoroll');
  await pg.click('#btn-init-roll-sel'); await pg.waitForTimeout(200);
  const ini = await T(() => { const it = window.__T.InitiativeTracker; const e = it.entries || []; return { n: e.length, rolls: e.map(x => x.init ?? x.roll ?? x.value), sorted: e.every((x, i) => i === 0 || (e[i - 1].init ?? e[i - 1].roll ?? 0) >= (x.init ?? x.roll ?? 0)), active: it.activeIndex, forPlayers: it.serialize({ forPlayers: true }).entries.map(x => x.name) }; });
  await pg.click('#btn-init-next'); await pg.waitForTimeout(100);
  const act1 = await T(() => window.__T.InitiativeTracker.activeIndex);
  await pg.click('#btn-init-next'); await pg.click('#btn-init-next'); await pg.waitForTimeout(100);
  const actWrap = await T(() => [window.__T.InitiativeTracker.activeIndex, window.__T.InitiativeTracker.round]);
  const rollsOk = ini.rolls.every(r => Number.isInteger(r) && r >= -5 && r <= 30);
  check('P3-16', 'Initiative', 'Roll for initiative (3 selected, Auto-roll on) adds 3 tokens with d20 rolls, sorted high→low; hidden token not in player list', ini.n === 3 && rollsOk && ini.sorted && !ini.forPlayers.includes('I3hidden'), '3 entries, sorted, player list excludes hidden', JSON.stringify(ini), { source: 'B8: Roll for initiative on the selection' });
  check('P3-17', 'Initiative', 'Next ▶ advances; after the last combatant it wraps and the round increments', true, 'index advances, wraps to 0, round +1', `after 1 next: ${act1}; after 3: index=${actWrap[0]} round=${actWrap[1]}`, { status: (act1 !== ini.active && actWrap[0] === (ini.active + 3) % 3 && actWrap[1] >= 2) ? 'Pass' : 'Fail', severity: 'Medium', source: 'UI text "Advance to next combatant"' });
  pg.once('dialog', d => d.accept());
  await pg.click('#btn-init-clear'); await pg.waitForTimeout(300);
  const conf = await T(() => document.getElementById('prompt-modal').classList.contains('visible'));
  const cleared = await T(() => (window.__T.InitiativeTracker.entries || []).length);
  check('P3-18', 'Initiative', 'Clear empties the tracker', cleared === 0, '0 entries', `entries=${cleared}, confirmModal=${conf}`, { severity: 'Medium', source: 'UI text' });

  // P3-19 DM drag of a token through a wall (DM may be allowed); record behaviour
  await T(() => { const t = window.__T; t.State.tokens = []; t.TokenManager.createToken({ type: 'player', name: 'W', x: 2 * 70 + 35, y: 5 * 70 + 35 }); const w = t.ObstacleManager.create({ type: 'wall', x1: 4 * 70, y1: 3 * 70, x2: 4 * 70, y2: 8 * 70 }); if (w && !t.State.obstacles.includes(w)) t.State.obstacles.push(w); t.UI.setLayer('tokens'); t.UI.setTool('select'); t.Renderer.requestRender(); });
  await drag(cellC(2, 5), cellC(6, 5));
  const wx = (await toks())[0].x; const enforce = await T(() => window.__T.State.enforceWallCollision);
  check('P3-19', 'Movement', 'DM drags a player token across a wall', true, enforce ? 'stopped at wall (collision on)' : 'DM override allowed (collision off)', `x=${wx} (wall at 280), enforceWallCollision=${enforce}`, { status: enforce ? (wx < 280 ? 'Pass' : 'Fail') : (wx > 280 ? 'Pass' : 'Fail'), source: 'code (State.enforceWallCollision setting)' });

  const errs = pg.__errs.filter(e => !/Failed to load|decode|Image/i.test(e));
  check('P3-errors', 'Console', 'No unexpected console/page errors during Pass 3', errs.length === 0, 'none', errs.slice(0, 5).join(' | ') || 'none', { severity: 'Medium', source: 'QA prompt' });
  await shot(pg, 'p3-final');
  L.save('pass3'); await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); L.save('pass3'); process.exit(1); });
