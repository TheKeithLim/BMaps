// Pass 10: facing / directional vision removed; monsters in plain sight show on Player TV in every direction
const L = require('./lib.js'); const { check, setPass, shot } = L; setPass('10');
(async () => {
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await L.open(ctx, '', 'P10dm');
  const tv = await L.open(ctx, '#player', 'P10tv');
  await dm.waitForTimeout(800);
  // open room: blank scene, one PC in the middle, monsters on all 8 sides 2 squares away
  await dm.evaluate(() => { const T = window.__T; const S = T.State; S.obstacles = []; S.tokens = S.tokens.filter(t => t.type === 'player').slice(0, 1); const pc = S.tokens[0]; const s = S.grid.cellSize; pc.x = 7 * s + s / 2; pc.y = 7 * s + s / 2;
    [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].forEach(([dx, dy], i) => T.TokenManager.createToken({ type: 'monster', name: 'Dir' + i, x: pc.x + dx * 2 * s, y: pc.y + dy * 2 * s }));
    T.FogEngine.markDirty(); T.SyncManager.broadcastNow({ includeMap: false, includeFog: true }); });
  await dm.waitForTimeout(1500);
  const vis = await tv.evaluate(() => { const T = window.__T; return T.State.tokens.filter(t => /^Dir/.test(t.name)).map(t => T.FogEngine.getTokenVisibility(t)); });
  const ev = await shot(tv, 'p10-tv-all-directions');
  check('P10-01', 'Vision', 'Player TV shows monsters on all 8 sides of a PC (no facing cone)', vis.length === 8 && vis.every(v => v === 'color'), '8× color', vis.join(','), { severity: 'High', evidence: ev });
  const ui = await dm.evaluate(() => { const T = window.__T; T.UI.setLayer('tokens', { openInspector: true }); T.SelectionManager.setSelection('tokens', [T.State.tokens[0].id]); T.UI.renderInspector(); return { inspector: /Facing Direction|Field of Vision/.test(document.getElementById('inspector-body').innerText), qbar: !!document.querySelector('#qbar-rot-cw, #qbar-rot-ccw'), help: /Rotate Token/.test(document.getElementById('shortcuts-modal').innerText), tokFields: T.State.tokens.some(t => 'facingDeg' in t || 'visionAngleDeg' in t) }; });
  check('P10-02', 'Facing', 'No facing/FOV controls in inspector, quick bar or shortcut sheet; new tokens carry no facing fields', !ui.inspector && !ui.qbar && !ui.help && !ui.tokFields, 'all false', JSON.stringify(ui));
  // old save with facing/FOV still loads, fields dropped
  const old = await dm.evaluate(async () => { const T = window.__T; await T.SessionManager.importFromObject({ app: 'ArcaneTable VTT', tokens: [{ id: 'o1', type: 'player', name: 'OldPC', x: 105, y: 105, facingDeg: 90, visionAngleDeg: 60 }] }); const t = T.State.tokens.find(x => x.name === 'OldPC'); return { ok: !!t, fields: t && ('facingDeg' in t || 'visionAngleDeg' in t) }; });
  check('P10-03', 'Import', 'Old save with facingDeg/visionAngleDeg loads; fields dropped', old.ok && !old.fields, 'loaded, no fields', JSON.stringify(old));
  // drag a token on the DM page: no errors
  const p0 = await dm.evaluate(() => { const T = window.__T; T.UI.setTool('select'); const t = T.State.tokens.find(x => x.type === 'player'); return { x: t.x, y: t.y, s: T.State.grid.cellSize }; });
  const a = await L.screenPos(dm, p0.x, p0.y); await dm.mouse.move(a.x, a.y); await dm.mouse.down(); await dm.mouse.move(a.x + 60, a.y, { steps: 5 }); await dm.mouse.up(); await dm.keyboard.press(']'); await dm.keyboard.press('[');
  const errs = dm.__errs.concat(tv.__errs);
  check('P10-04', 'Console', 'No page errors (drag, [ ] keys)', errs.length === 0, '0', errs.join(' | ') || '0');
  L.save('pass10'); await b.close();
})().catch(e => { console.error(e); L.save('pass10'); process.exit(1); });
