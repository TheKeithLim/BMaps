const L = require('./lib.js'); const { check, setPass, open, shot } = L; const F = L.S + '/fx/'; setPass('4');
(async () => {
  const browser = await L.chromium.launch();
  const ctx = await L.newContext(browser); const pg = await open(ctx, '', 'P4');
  const T = (fn, arg) => pg.evaluate(fn, arg);
  { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#btn-upload-map')]); await fc.setFiles(F + 'map.png'); await pg.waitForTimeout(1800); }
  const C = (c, r) => ({ x: c * 70 + 35, y: r * 70 + 35 });
  const V = C(2, 7), TGT = C(8, 7), FAR = C(16, 7);
  await T(([v]) => { const t = window.__T; t.State.tokens = []; t.State.obstacles = []; t.State.lights = []; t.TokenManager.createToken({ type: 'player', name: 'Viewer', x: v.x, y: v.y, facingDeg: 0, visionAngleDeg: 360 }); t.State.lighting.enabled = true; t.State.lighting.globalMode = 'bright'; t.FogEngine.resetFog(); t.Viewport.fitToMap(); }, [V]);
  const vis = (p) => T((p) => { const f = window.__T.FogEngine; f.markDirty(); f.recompute(); return f.getVisibilityAt(p.x, p.y); }, p);
  const setObs = (list) => T((list) => { const t = window.__T; t.State.obstacles = []; for (const o of list) { const ob = t.ObstacleManager.create(o); if (ob && !t.State.obstacles.includes(ob)) t.State.obstacles.push(ob); Object.assign(ob, o); } t.FogEngine.resetFog(); }, list);
  const wallAt = { x1: 5 * 70, y1: 3 * 70, x2: 5 * 70, y2: 11 * 70 };
  // ---- LOS matrix
  const los = {};
  await setObs([]); los.none = await vis(TGT);
  await setObs([{ type: 'wall', ...wallAt }]); los.wall = await vis(TGT);
  await setObs([{ type: 'invisible', ...wallAt }]); los.invisible = await vis(TGT);
  await setObs([{ type: 'wall', x1: wallAt.x1, y1: wallAt.y1, x2: wallAt.x1, y2: 7 * 70 }, { type: 'wall', x1: wallAt.x1, y1: 8 * 70, x2: wallAt.x1, y2: wallAt.y2 }, { type: 'door', x1: wallAt.x1, y1: 7 * 70, x2: wallAt.x1, y2: 8 * 70, open: false }]); los.doorClosed = await vis(TGT);
  await T(() => { const d = window.__T.State.obstacles.find(o => o.type === 'door'); d.open = true; window.__T.FogEngine.resetFog(); }); los.doorOpen = await vis(TGT);
  await setObs([{ type: 'wall', x1: wallAt.x1, y1: wallAt.y1, x2: wallAt.x1, y2: 7 * 70 }, { type: 'wall', x1: wallAt.x1, y1: 8 * 70, x2: wallAt.x1, y2: wallAt.y2 }, { type: 'window', x1: wallAt.x1, y1: 7 * 70, x2: wallAt.x1, y2: 8 * 70, opaque: false }]); los.window = await vis(TGT);
  await T(() => { const d = window.__T.State.obstacles.find(o => o.type === 'window'); d.opaque = true; window.__T.FogEngine.resetFog(); }); los.windowOpaque = await vis(TGT);
  const exp = { none: 'color', wall: 'unexplored', invisible: 'color', doorClosed: 'unexplored', doorOpen: 'color', window: 'color', windowOpaque: 'unexplored' };
  for (const k of Object.keys(exp)) check(`P4-LOS-${k}`, 'Line of sight', `Point behind ${k} (token 6 squares away, bright light)`, los[k] === exp[k], exp[k], los[k], { severity: 'Critical', source: 'README (raycasting LoS; clear windows transparent; invisible = move-only)' });
  // movement blocking (Movement.resolvePath used for player moves)
  const mv = await T(([v, tg, wa]) => { const t = window.__T; const tok = t.State.tokens[0]; const out = {}; for (const [k, o] of [['wall', { type: 'wall' }], ['invisible', { type: 'invisible' }], ['window', { type: 'window' }], ['doorOpen', { type: 'door', open: true }]]) { t.State.obstacles = []; const ob = t.ObstacleManager.create({ ...o, ...wa }); if (!t.State.obstacles.includes(ob)) t.State.obstacles.push(ob); Object.assign(ob, o); const prev = t.State.enforceWallCollision; t.State.enforceWallCollision = true; const r = t.Movement.resolvePath([{ x: v.x, y: v.y }, { x: tg.x, y: tg.y }], tok); t.State.enforceWallCollision = prev; out[k] = r.finalPos ? Math.round(r.finalPos.x) : null; } return out; }, [V, TGT, wallAt]);
  check('P4-MOVE', 'Movement blocking', 'Walls, invisible walls and closed windows block movement; open doors do not', mv.wall < 350 && mv.invisible < 350 && mv.window < 350 && mv.doorOpen === TGT.x, `wall/invisible/window stop before x=350; open door reaches ${TGT.x}`, JSON.stringify(mv), { severity: 'Critical', source: 'README / code blocksMovement' });
  // ---- 3-tier fog
  await setObs([{ type: 'wall', ...wallAt }]); const never = await vis(C(9, 3));
  await setObs([]); const seen = await vis(TGT);
  await T((wa) => { const t = window.__T; const ob = t.ObstacleManager.create({ type: 'wall', ...wa }); if (!t.State.obstacles.includes(ob)) t.State.obstacles.push(ob); }, wallAt);
  const remembered = await vis(TGT);
  check('P4-FOG-3tier', 'Fog', 'Seen area becomes "explored" after a wall cuts sight; never-seen area stays "unexplored"', seen === 'color' && remembered === 'explored' && never === 'unexplored', 'color → explored; other point unexplored', `${seen} → ${remembered}; never-seen=${never}`, { severity: 'High', source: 'README (3-tier fog)' });
  // ---- Reset fog button (real click)
  await T(() => { const t = window.__T; t.UI.setLayer('fog', { openInspector: true }); t.UI.renderInspector(); });
  await pg.waitForTimeout(200);
  pg.once('dialog', d => d.accept());
  await pg.click('#btn-reset-fog'); await pg.waitForTimeout(400);
  const afterReset = await vis(TGT);
  check('P4-FOG-reset', 'Fog', 'Reset Fog clears remembered (explored) areas', afterReset === 'unexplored', 'unexplored', afterReset, { severity: 'High', source: 'UI text "Reset Fog (Keep Active Vision Only)"' });
  // ---- Reveal / hide brush & polygon (real input)
  const dragW = async (a, b) => { const p = await L.screenPos(pg, a.x, a.y), q = await L.screenPos(pg, b.x, b.y); await pg.mouse.move(p.x, p.y); await pg.mouse.down(); for (let i = 1; i <= 8; i++) await pg.mouse.move(p.x + (q.x - p.x) * i / 8, p.y + (q.y - p.y) * i / 8); await pg.mouse.up(); await pg.waitForTimeout(200); };
  const clickW = async (a, opts = {}) => { const p = await L.screenPos(pg, a.x, a.y); await pg.mouse.click(p.x, p.y, opts); await pg.waitForTimeout(120); };
  await pg.click('#btn-fog-reveal'); await pg.waitForTimeout(100); await T(() => window.__T.UI.renderInspector());
  if (await pg.$('[data-fog-shape="brush"]')) await pg.click('[data-fog-shape="brush"]');
  await dragW(C(8, 6), C(8, 8)); const rev = await vis(TGT);
  await T(() => window.__T.UI.renderInspector()); await pg.click('#btn-fog-hide'); await pg.waitForTimeout(100);
  await dragW(C(8, 6), C(8, 8)); const hid = await vis(TGT);
  check('P4-FOG-brush', 'Fog', 'Reveal brush over a walled-off point, then Hide brush over it', rev !== 'unexplored' && hid === 'unexplored', 'revealed (not unexplored) → unexplored', `${rev} → ${hid}`, { severity: 'High', source: 'README (DM Reveal Map / Draw Fog brush)' });
  await T(() => window.__T.UI.renderInspector()); await pg.click('#btn-fog-reveal'); await T(() => window.__T.UI.renderInspector()); await pg.click('[data-fog-shape="polygon"]');
  for (const p of [C(11, 2), C(14, 2), C(14, 5), C(11, 5)]) await clickW(p);
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  const poly = await vis(C(12, 3)), outside = await vis(C(16, 9));
  check('P4-FOG-poly', 'Fog', 'Reveal polygon (4 clicks + Enter) reveals inside only', poly !== 'unexplored' && outside === 'unexplored', 'inside revealed, outside unexplored', `inside=${poly}, outside=${outside}`, { severity: 'High', source: 'Shortcuts modal "Finish Fog Polygon Enter"' });
  await pg.keyboard.press('Escape'); await T(() => { const t = window.__T; t.UI.setTool('select'); t.FogEngine.resetFog(); });

  // ---- Global light & darkvision & light fixtures
  await setObs([]);
  await pg.click('#btn-light-dark'); await pg.waitForTimeout(200);
  await T(() => window.__T.FogEngine.resetFog());
  const gm = await T(() => window.__T.State.lighting.globalMode);
  const dvNear = await vis(TGT), dvFar = await vis(FAR);
  check('P4-LIGHT-dark', 'Lighting', 'Darkness button: point at 30 ft is darkvision-only, point at 70 ft unseen (darkvision 60 ft)', gm === 'darkness' && dvNear === 'darkvision' && dvFar === 'unexplored', 'darkness; darkvision; unexplored', `mode=${gm}; 30ft=${dvNear}; 70ft=${dvFar}`, { severity: 'High', source: 'README (grayscale Darkvision) / 5e darkvision 60 ft' });
  await T(() => { const t = window.__T; t.UI.setLayer('fog', { openInspector: true }); t.UI.renderInspector(); });
  await pg.click('#btn-place-light'); await pg.waitForTimeout(100);
  await clickW(C(17, 7)); await pg.waitForTimeout(300);
  const nl = await T(() => window.__T.State.lights.length);
  const lit = await vis(FAR);
  check('P4-LIGHT-place', 'Lighting', '+ Place Light at 75 ft: lit area becomes visible in darkness', nl === 1 && lit === 'color', '1 light; far point "color"', `lights=${nl}; far=${lit}`, { severity: 'High', source: 'README (shared light sources + map light fixtures)' });
  await pg.keyboard.press('Escape');
  await pg.click('#btn-light-bright'); await pg.waitForTimeout(150);
  const gm2 = await T(() => window.__T.State.lighting.globalMode); const brightFar = await vis(FAR);
  check('P4-LIGHT-bright', 'Lighting', 'Bright button restores full sight', gm2 === 'bright' && brightFar === 'color', 'bright; color', `${gm2}; ${brightFar}`, { severity: 'High', source: 'UI text' });
  await pg.click('#btn-light-dim'); await pg.waitForTimeout(150);
  const gm3 = await T(() => window.__T.State.lighting.globalMode); const dimFar = await vis(FAR);
  check('P4-LIGHT-dim', 'Lighting', 'Dim Twilight mode: far point', gm3 === 'dim', 'dim; far point visible (dim light is not darkness)', `${gm3}; far=${dimFar}`, { status: gm3 === 'dim' ? (dimFar === 'color' ? 'Pass' : 'Unknown') : 'Fail', severity: 'Medium', source: 'UI text / 5e dim light' });
  await pg.click('#btn-light-bright');

  // ---- Drawing tools via keyboard + clicks (walls layer)
  await T(() => { const t = window.__T; t.State.obstacles = []; t.UI.setLayer('walls', { openInspector: true }); t.UI.setTool('select'); });
  const drawWith = async (key, pts) => { await pg.mouse.move(5, 5); await pg.keyboard.press(key); await pg.waitForTimeout(80); for (const p of pts) await clickW(p); await pg.keyboard.press('Escape'); await pg.waitForTimeout(120); await pg.keyboard.press('Escape'); return T(() => window.__T.State.obstacles.map(o => `${o.type}${o.secret ? ':secret' : ''}${o.opaque ? ':opaque' : ''}`)); };
  const P = (c, r) => ({ x: c * 70, y: r * 70 });
  let o = await drawWith('w', [P(10, 2), P(10, 5), P(13, 5)]);
  const wallsDrawn = o.filter(x => x === 'wall').length;
  o = await drawWith('i', [P(15, 2), P(15, 4)]);
  o = await drawWith('d', [P(2, 2), P(3, 2)]);
  o = await drawWith('s', [P(4, 2), P(5, 2)]);
  o = await drawWith('n', [P(6, 2), P(7, 2)]);
  o = await drawWith('m', [P(8, 2), P(9, 2)]);
  const counts = o.reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), {});
  check('P4-DRAW', 'Draw tools', 'W chain (3 clicks), I, D, S, N, M each draw the right type', wallsDrawn === 2 && counts.invisible === 1 && counts.door === 1 && counts['door:secret'] === 1 && counts.window === 1 && counts['window:opaque'] === 1, 'wall×2, invisible, door, secret door, window, opaque window', JSON.stringify(counts), { source: 'Shortcuts modal (W, I, D/S, N/M)' });
  // auto-carve: door drawn on top of an existing wall
  await T(() => { const t = window.__T; t.State.obstacles = []; const w = t.ObstacleManager.create({ type: 'wall', x1: 10 * 70, y1: 9 * 70, x2: 14 * 70, y2: 9 * 70 }); if (!t.State.obstacles.includes(w)) t.State.obstacles.push(w); });
  o = await drawWith('d', [P(11, 9), P(12, 9)]);
  const segs = await T(() => window.__T.State.obstacles.map(o => [o.type, o.x1, o.x2]).sort((a, b) => Math.min(a[1], a[2]) - Math.min(b[1], b[2])));
  const carved = segs.filter(s => s[0] === 'wall').length === 2 && segs.some(s => s[0] === 'door');
  check('P4-CARVE', 'Draw tools', 'Door drawn over an existing wall carves the wall into two pieces', carved, 'wall | door | wall', JSON.stringify(segs), { source: 'README (auto-carving)' });
  // O / L on selected door
  const doorId = await T(() => { const t = window.__T; const d = t.State.obstacles.find(o => o.type === 'door'); t.SelectionManager.setSelection('walls', [d.id]); t.UI.renderInspector(); return d.id; });
  await pg.mouse.move(5, 5);
  await pg.keyboard.press('o'); const o1 = await T((id) => window.__T.ObstacleManager.getById(id).open, doorId);
  await pg.keyboard.press('o'); const o2 = await T((id) => window.__T.ObstacleManager.getById(id).open, doorId);
  await pg.keyboard.press('l'); const l1 = await T((id) => window.__T.ObstacleManager.getById(id).locked, doorId);
  await pg.keyboard.press('o'); const o3 = await T((id) => window.__T.ObstacleManager.getById(id).open, doorId);
  check('P4-PORTAL', 'Doors', 'O opens/closes selected door, L locks it; DM pressing O on a locked door', o1 === true && o2 === false && l1 === true, 'open, closed, locked; locked+O → UNKNOWN for DM', `O→${o1}, O→${o2}, L→locked=${l1}, O on locked→open=${o3}`, { severity: 'High', source: 'Shortcuts modal "Open / Lock Selected Portal O / L"' });
  // endpoint drag
  const wId = await T(() => { const t = window.__T; const w = t.State.obstacles.find(o => o.type === 'wall'); t.SelectionManager.setSelection('walls', [w.id]); t.UI.renderInspector(); t.Renderer.requestRender(); return [w.id, w.x1, w.y1, w.x2, w.y2]; });
  const ep = { x: Math.min(wId[1], wId[3]) === wId[1] ? wId[1] : wId[3], y: wId[2] };
  await dragW(ep, { x: ep.x - 70, y: ep.y + 140 });
  const wAfter = await T((id) => { const w = window.__T.ObstacleManager.getById(id); return [w.x1, w.y1, w.x2, w.y2]; }, wId[0]);
  const moved = JSON.stringify(wAfter) !== JSON.stringify(wId.slice(1));
  check('P4-ENDPOINT', 'Draw tools', 'Dragging a selected wall\'s endpoint moves only that end', moved && (wAfter.includes(ep.x - 70) || wAfter.some(v => Math.abs(v - (ep.x - 70)) < 1)), 'endpoint moved by (−70, +140)', `before=${JSON.stringify(wId.slice(1))} after=${JSON.stringify(wAfter)}`, { severity: 'Medium', source: 'UI (endpoint handles)' });
  // thickness slider on selected wall
  await T((id) => { const t = window.__T; t.SelectionManager.setSelection('walls', [id]); t.UI.renderInspector(); }, wId[0]);
  await pg.waitForTimeout(150);
  const hasThick = await pg.$('#rng-sel-obs-thick');
  if (hasThick) { await pg.$eval('#rng-sel-obs-thick', (el) => { el.value = '20'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }); await pg.waitForTimeout(150); }
  const th = await T((id) => window.__T.ObstacleManager.getThickness(window.__T.ObstacleManager.getById(id)), wId[0]);
  check('P4-THICK', 'Draw tools', 'Selected-wall thickness slider set to 20 px', th === 20, '20', `${th} (slider present=${!!hasThick})`, { severity: 'Low', source: 'UI' });
  await shot(pg, 'p4-final');
  const errs = pg.__errs;
  check('P4-errors', 'Console', 'No console/page errors during Pass 4', errs.length === 0, 'none', errs.slice(0, 5).join(' | ') || 'none', { severity: 'Medium', source: 'QA prompt' });
  L.save('pass4'); await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); L.save('pass4'); process.exit(1); });
