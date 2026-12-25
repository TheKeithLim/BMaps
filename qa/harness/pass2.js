const L = require('./lib.js');
const { check, setPass, open, shot } = L;
const F = L.S + '/fx/';
setPass('2');
const summary = (pg) => pg.evaluate(() => { const T = window.__T, S = T.State; const by = {}; for (const o of S.obstacles) { const k = o.type + (o.secret ? ':secret' : '') + (o.locked ? ':locked' : '') + (o.open ? ':open' : '') + (o.opaque ? ':opaque' : ''); by[k] = (by[k] || 0) + 1; }
  return { name: S.map.name, w: S.map.width, h: S.map.height, sample: S.map.isSample, video: S.map.isVideo, hasImg: !!(S.map.image || S.map.video), obs: by, nObs: S.obstacles.length, lights: S.lights.length, tokens: S.tokens.length, monsters: S.tokens.filter(t => t.type === 'monster').length, cell: S.grid.cellSize, ox: S.grid.offsetX, oy: S.grid.offsetY, scenes: T.SceneManager.scenes.length, toasts: window.__toasts.slice(), prompt: document.getElementById('prompt-modal').classList.contains('visible') }; });
async function fresh(browser, label) {
  const ctx = await L.newContext(browser); const pg = await open(ctx, '', label);
  await pg.evaluate(() => { window.__toasts = []; const el = document.getElementById('toast'); new MutationObserver(() => { const t = el.textContent; if (t && window.__toasts[window.__toasts.length - 1] !== t) window.__toasts.push(t); }).observe(el, { childList: true, characterData: true, subtree: true }); });
  return { ctx, pg };
}
async function upload(pg, file, wait = 1800) {
  const [fc] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 4000 }), pg.click('#btn-upload-map')]);
  await fc.setFiles(F + file);
  await pg.waitForTimeout(wait);
  return summary(pg);
}
(async () => {
  const browser = await L.chromium.launch();
  const allErrs = [];
  const run = async (id, kase, file, judge, opts = {}) => {
    const { ctx, pg } = await fresh(browser, id);
    let s;
    try { s = await upload(pg, file, opts.wait); } catch (e) { s = { error: e.message }; }
    const [ok, expected, actual, extra] = judge(s);
    let ev = '';
    if (!ok) ev = await shot(pg, id);
    check(id, opts.area || 'Map import', kase, ok, expected, actual, { severity: opts.sev || 'High', source: opts.src || 'README / file input accept list', status: opts.status ? opts.status(s) : null, evidence: ev });
    allErrs.push(...pg.__errs.filter(e => !(opts.allowErr && opts.allowErr.test(e))));
    await ctx.close();
    return s;
  };
  const isImg = (w, h) => (s) => [s.w === w && s.h === h && !s.sample && s.hasImg && !s.prompt, `map ${w}×${h}, not sample`, JSON.stringify({ w: s.w, h: s.h, sample: s.sample, name: s.name, toast: s.toasts && s.toasts.slice(-1)[0], err: s.error })];
  await run('P2-01', 'Upload PNG map', 'map.png', isImg(1400, 980));
  await run('P2-02', 'Upload JPG map', 'map.jpg', isImg(1400, 980));
  await run('P2-03', 'Upload WebP map', 'map.webp', isImg(1400, 980));
  await run('P2-04', 'Upload a 12000×8000 PNG (very large)', 'huge.png', (s) => [s.w === 12000 && s.h === 8000, 'loads (or clear size warning)', JSON.stringify({ w: s.w, h: s.h, toast: s.toasts?.slice(-1)[0], err: s.error })], { wait: 6000, sev: 'Medium' });
  const keepsSample = (s) => [s.sample === true && s.toasts.length > 0, 'sample map kept + error toast', JSON.stringify({ sample: s.sample, w: s.w, toasts: s.toasts, err: s.error })];
  await run('P2-05', 'Corrupt PNG bytes', 'corrupt.png', keepsSample, { sev: 'Medium', src: 'UI text (error toasts used elsewhere)', allowErr: /./ });
  await run('P2-06', 'Text file renamed .png', 'notimage.png', keepsSample, { sev: 'Medium', src: 'UI text', allowErr: /./ });
  await run('P2-07', 'Empty 0-byte .png', 'empty.png', keepsSample, { sev: 'Medium', src: 'UI text', allowErr: /./ });
  await run('P2-08', 'Wrong type (.txt) via Upload Map', 'notes.txt', (s) => [s.sample === true && s.toasts.some(t => /Please choose/.test(t)), 'rejected with "Please choose…" toast', JSON.stringify({ sample: s.sample, toasts: s.toasts })], { sev: 'Low', src: 'UI text (loadFromFile toast)' });
  await run('P2-09', 'Universal VTT .dd2vtt (1 wall, 1 closed door, 1 light, 70 px grid)', 'map.dd2vtt', (s) => [s.w === 700 && s.h === 560 && (s.obs.wall || 0) >= 1 && (s.obs.door || 0) === 1 && s.lights === 1 && Math.abs(s.cell - 70) < 0.01, 'map 700×560, wall≥1, door=1 closed, 1 light, cell 70', JSON.stringify({ w: s.w, h: s.h, obs: s.obs, lights: s.lights, cell: s.cell, toast: s.toasts?.slice(-1)[0] })], { src: 'README (UVTT import with walls, doors, lights)' });
  await run('P2-10', 'Universal VTT .uvtt extension', 'map.uvtt', (s) => [s.w === 700 && s.lights === 1, 'same as .dd2vtt', JSON.stringify({ w: s.w, obs: s.obs, lights: s.lights })], { src: 'README' });
  await run('P2-11', '.dd2vtt with no embedded image', 'noimage.dd2vtt', (s) => [s.sample && s.toasts.some(t => /missing embedded map image/i.test(t)), 'rejected with toast', JSON.stringify({ sample: s.sample, toasts: s.toasts })], { sev: 'Medium', src: 'UI text (importObject toast)' });
  await run('P2-12', 'Malformed .dd2vtt JSON', 'malformed.dd2vtt', (s) => [s.sample && s.toasts.some(t => /Failed to parse/i.test(t)), 'rejected with toast', JSON.stringify({ sample: s.sample, toasts: s.toasts })], { sev: 'Medium', src: 'UI text', allowErr: /UVTT import failed/ });
  const fExpect = (s) => [ (s.obs.wall || 0) >= 1 && s.obs['door:locked'] === 1 && s.obs['door:secret'] === 1 && s.obs['door:open'] === 1 && s.lights === 1, 'wall, locked door, secret door, open door, window-ish, 1 light', JSON.stringify({ obs: s.obs, lights: s.lights, cell: s.cell, w: s.w, h: s.h, toast: s.toasts?.slice(-1)[0] }) ];
  await run('P2-13', 'Foundry scene .json (5 walls incl. doors, 1 light)', 'foundry-scene.json', fExpect, { src: 'README + Foundry wall flags in importer' });
  await run('P2-14', 'Foundry NeDB .db (same scene)', 'foundry.db', fExpect, { src: 'file input accept list' });
  await run('P2-15', 'Foundry module .zip (scene + image)', 'foundry.zip', (s) => { const [ok, e, a] = fExpect(s); return [ok && s.hasImg && !s.sample, e + ' + map image from zip', a]; }, { wait: 3000, src: 'file input accept list / ZIP reader' });
  await run('P2-16', 'Corrupt .zip', 'broken.zip', (s) => [s.toasts.length > 0, 'error toast, no crash', JSON.stringify({ sample: s.sample, toasts: s.toasts })], { sev: 'Medium', src: 'UI text', allowErr: /./ });
  await run('P2-17', 'Malformed session .json', 'malformed.json', (s) => [s.sample && s.toasts.length > 0, 'rejected with toast', JSON.stringify({ sample: s.sample, toasts: s.toasts })], { sev: 'Medium', src: 'UI text', allowErr: /./ });
  await run('P2-18', 'Unrelated valid .json', 'unrelated.json', (s) => [s.sample && s.nObs > 0 && s.toasts.some(t => /isn't a Dungeonbinder/.test(t)) && !s.toasts.some(t => /Imported session/.test(t)), 'rejected with "isn\'t an ArcaneTable…" toast, map untouched', JSON.stringify({ sample: s.sample, nObs: s.nObs, tokens: s.tokens, toasts: s.toasts })], { sev: 'High', src: 'UI text', allowErr: /./ });
  await run('P2-19', 'Video map .webm (VP8)', 'map.webm', (s) => [s.video === true && s.w === 640 && s.h === 480, 'video map 640×480', JSON.stringify({ video: s.video, w: s.w, h: s.h, toasts: s.toasts })], { wait: 4000, src: 'README / accept list' });
  await run('P2-20', 'Video map .mp4 (H.264; headless Chromium has no H.264)', 'map.mp4', (s) => [s.toasts.length > 0, 'loads, or clear error toast', JSON.stringify({ video: s.video, w: s.w, h: s.h, toasts: s.toasts })], { wait: 4000, sev: 'Medium', src: 'accept list', allowErr: /./, status: (s) => (s.video && s.w === 640) ? 'Pass' : (s.toasts.length ? 'Blocked' : 'Fail') });

  // ---- Upload replaces scene: what happens to existing walls/monsters; can it be undone?
  {
    const { ctx, pg } = await fresh(browser, 'P2-21');
    const before = await summary(pg);
    const after = await upload(pg, 'map.png');
    await pg.mouse.click(700, 450); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(1200);
    const undone = await summary(pg);
    check('P2-21', 'Map import', 'Uploading a new map over the sample: walls/lights/monsters cleared, then Ctrl+Z', true, 'UNKNOWN whether clearing without confirmation is intended; undo should restore', `before obs=${before.nObs} lights=${before.lights} monsters=${before.monsters}; after obs=${after.nObs} lights=${after.lights} monsters=${after.monsters}; after Ctrl+Z sample=${undone.sample} obs=${undone.nObs} monsters=${undone.monsters}`, { status: (undone.sample && undone.nObs === before.nObs && undone.monsters === before.monsters) ? 'Unknown' : 'Fail', severity: 'High', source: 'UNKNOWN (no confirm prompt); undo per saveUndoSnapshot()' });
    allErrs.push(...pg.__errs); await ctx.close();
  }

  // ---- Confirmation before a new map clears a custom scene
  {
    const { ctx, pg } = await fresh(browser, 'P2-30');
    await upload(pg, 'map.png');
    await pg.evaluate(() => { const T = window.__T; T.TokenManager.createToken({ type: 'monster', name: 'Keep', x: 300, y: 300 }); const w = T.ObstacleManager.create({ type: 'wall', x1: 100, y1: 100, x2: 400, y2: 100 }); if (!T.State.obstacles.includes(w)) T.State.obstacles.push(w); });
    let s = await upload(pg, 'map.jpg', 800);
    const label = await pg.textContent('#prompt-modal-label');
    const inputHidden = await pg.evaluate(() => getComputedStyle(document.getElementById('prompt-modal-input')).display === 'none');
    await pg.click('#btn-prompt-cancel'); await pg.waitForTimeout(400);
    const afterCancel = await summary(pg);
    check('P2-30', 'Map import', 'New map over a custom scene with walls/monsters asks first; Cancel keeps everything', s.prompt && inputHidden && afterCancel.name === 'map.png' && afterCancel.nObs === 1 && afterCancel.monsters === 1, 'prompt (no text box) → Cancel → unchanged', `prompt=${s.prompt}, inputHidden=${inputHidden}, label="${label}", afterCancel=${JSON.stringify({ name: afterCancel.name, nObs: afterCancel.nObs, monsters: afterCancel.monsters })}`, { source: 'user decision (confirm if content)' });
    s = await upload(pg, 'map.jpg', 600);
    await pg.click('#btn-prompt-confirm'); await pg.waitForTimeout(1800);
    const afterOk = await summary(pg);
    check('P2-31', 'Map import', '"Replace Map" loads the new map and clears the scene', afterOk.name === 'map.jpg' && afterOk.nObs === 0 && afterOk.monsters === 0, 'map.jpg, 0 walls, 0 monsters', JSON.stringify({ name: afterOk.name, nObs: afterOk.nObs, monsters: afterOk.monsters }), { source: 'user decision' });
    s = await upload(pg, 'map.webp', 1500);
    check('P2-32', 'Map import', 'No prompt when the scene has nothing to lose', !s.prompt && s.name === 'map.webp', 'loads directly', JSON.stringify({ prompt: s.prompt, name: s.name }), { severity: 'Medium', source: 'user decision' });
    allErrs.push(...pg.__errs); await ctx.close();
  }

  // ---- Align to Grid (real drag), grid controls, sample reload
  {
    const { ctx, pg } = await fresh(browser, 'P2-align');
    await upload(pg, 'map.png');
    await pg.evaluate(() => { const T = window.__T; T.UI.setLayer('map', { openInspector: true }); T.UI.setTool('align-grid'); });
    await pg.waitForTimeout(200);
    const sq = await pg.evaluate(() => window.__T.State.alignTool.squares);
    // our image has 70 px squares with lines at multiples of 70; drag a box over sq squares starting at (140,140)
    const a = await L.screenPos(pg, 140, 140), b = await L.screenPos(pg, 140 + 70 * sq, 140 + 70 * sq);
    await pg.mouse.move(a.x, a.y); await pg.mouse.down(); for (let i = 1; i <= 8; i++) await pg.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await pg.mouse.up();
    await pg.waitForTimeout(300);
    let s = await summary(pg);
    const offOk = (s.ox % 70 + 70) % 70 < 0.6 || (s.ox % 70 + 70) % 70 > 69.4;
    check('P2-22', 'Align to Grid', `Drag-box over ${sq} squares of a 70 px grid`, Math.abs(s.cell - 70) < 0.6 && offOk, 'cell ≈ 70, offset ≡ 0 (mod 70)', `cell=${s.cell}, offset=${s.ox.toFixed(2)},${s.oy.toFixed(2)}, toast=${s.toasts.slice(-1)[0]}`, { source: 'README (drag-box Align to Grid)' });
    const c0 = s.cell;
    const p = await L.screenPos(pg, 400, 400);
    await pg.mouse.move(p.x, p.y); await pg.mouse.down(); await pg.mouse.move(p.x + 4, p.y + 4); await pg.mouse.up(); await pg.waitForTimeout(200);
    s = await summary(pg);
    check('P2-23', 'Align to Grid', 'Tiny drag (<16 px) is rejected and grid unchanged', s.cell === c0 && s.toasts.some(t => /larger box/.test(t)), 'unchanged + "Drag a larger box" toast', `cell=${s.cell}, toast=${s.toasts.slice(-1)[0]}`, { severity: 'Low', source: 'UI text' });
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => { const T = window.__T; T.UI.setTool('select'); T.UI.setLayer('map', { openInspector: true }); T.UI.renderInspector(); });
    await pg.waitForTimeout(200);
    const setNum = async (sel, v) => { await pg.fill(sel, String(v)); await pg.dispatchEvent(sel, 'input'); await pg.dispatchEvent(sel, 'change'); await pg.waitForTimeout(150); return pg.evaluate(() => [window.__T.State.grid.cellSize, window.__T.State.grid.offsetX]); };
    const hasNum = await pg.$('#num-cell-size');
    if (hasNum) {
      const r1 = await setNum('#num-cell-size', 5), r2 = await setNum('#num-cell-size', 1000), r3 = await setNum('#num-cell-size', -40), r4 = await setNum('#num-cell-size', ''), r5 = await setNum('#num-cell-size', 72.5);
      check('P2-24', 'Grid controls', 'Cell size: 5 / 1000 / -40 / empty / 72.5 (limits 12–350)', r1[0] === 12 && r2[0] === 350 && r3[0] >= 12 && r4[0] >= 12 && r5[0] === 72.5, '12, 350, ≥12, unchanged or default, 72.5', JSON.stringify([r1[0], r2[0], r3[0], r4[0], r5[0]]), { severity: 'Medium', source: 'code limits (min 12 max 350, clampCellSize)' });
      const o1 = await setNum('#num-offset-x', 500), o2 = await setNum('#num-offset-x', -20);
      check('P2-25', 'Grid controls', 'Offset X 500 and -20 (field limits 0–350)', o1[1] >= 0 && o1[1] <= 350 && o2[1] >= 0, 'clamped/normalised to 0–350 (or 0–cell)', JSON.stringify([o1[1], o2[1]]), { severity: 'Low', source: 'code limits (num-offset-x min 0 max 350)' });
      const rangeAttrs = await pg.evaluate(() => [document.getElementById('rng-cell-size').min, document.getElementById('rng-cell-size').max, document.getElementById('num-cell-size').min, document.getElementById('num-cell-size').max]);
      check('P2-26', 'Grid controls', 'Cell-size slider range matches number field range', rangeAttrs[0] === rangeAttrs[2] && rangeAttrs[1] === rangeAttrs[3], 'same min/max', `slider ${rangeAttrs[0]}–${rangeAttrs[1]} vs field ${rangeAttrs[2]}–${rangeAttrs[3]}`, { severity: 'Low', source: 'code limits' });
    } else check('P2-24', 'Grid controls', 'Cell-size field present in Map inspector', false, 'field present', 'not found', { severity: 'Medium' });
    await pg.click('#btn-reset-grid').catch(() => {}); await pg.waitForTimeout(200);
    s = await summary(pg);
    check('P2-27', 'Grid controls', 'Reset Grid button', s.cell === 70 && s.ox === 0 && s.oy === 0, '70 px, 0/0 (button label)', `cell=${s.cell}, offset=${s.ox},${s.oy}`, { severity: 'Low', source: 'UI text "Reset Grid (70px, 0/0)"' });
    await pg.click('#btn-toggle-grid'); await pg.waitForTimeout(100);
    const vis = await pg.evaluate(() => window.__T.State.grid.visible);
    await pg.click('#btn-toggle-grid'); await pg.waitForTimeout(100);
    const vis2 = await pg.evaluate(() => window.__T.State.grid.visible);
    check('P2-28', 'Grid controls', 'Grid toggle button hides/shows grid', vis === false && vis2 === true, 'false then true', `${vis}, ${vis2}`, { severity: 'Low', source: 'UI text' });
    // Sample reload via menu
    await pg.click('#btn-campaign-menu'); await pg.waitForTimeout(200);
    await pg.click('#btn-sample-map'); await pg.waitForTimeout(1500);
    const conf = await pg.evaluate(() => document.getElementById('prompt-modal').classList.contains('visible'));
    s = await summary(pg);
    check('P2-29', 'Sample map', 'Load Sample Dungeon from menu after a custom map', s.sample && s.nObs > 0 && s.lights > 0, 'sample with walls and lights', JSON.stringify({ sample: s.sample, nObs: s.nObs, lights: s.lights, tokens: s.tokens, confirmShown: conf }), { severity: 'Medium', source: 'README (built-in Sunken Keep)' });
    allErrs.push(...pg.__errs); await ctx.close();
  }
  check('P2-errors', 'Console', 'No unexpected page/console errors during Pass 2 (expected parse errors excluded)', allErrs.length === 0, 'none', allErrs.slice(0, 6).join(' | ') || 'none', { severity: 'Medium', source: 'QA prompt' });
  L.save('pass2');
  await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); L.save('pass2'); process.exit(1); });
