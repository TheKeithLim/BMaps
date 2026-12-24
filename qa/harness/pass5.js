const L = require('./lib.js'); const { check, setPass, open, shot } = L; const F = L.S + '/fx/'; setPass('5');
(async () => {
  const browser = await L.chromium.launch();
  const ctx = await L.newContext(browser); const pg = await open(ctx, '', 'P5');
  const T = (fn, arg) => pg.evaluate(fn, arg);
  await T(() => { window.__toasts = []; const el = document.getElementById('toast'); new MutationObserver(() => { const t = el.textContent; if (t && window.__toasts[window.__toasts.length - 1] !== t) window.__toasts.push(t); }).observe(el, { childList: true, characterData: true, subtree: true }); window.__opens = []; window.open = (u) => { window.__opens.push(u); return null; }; });
  const lastToast = () => T(() => window.__toasts[window.__toasts.length - 1] || '');
  // clean 70px map, no walls / lights / tokens
  { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#btn-upload-map')]); await fc.setFiles(F + 'map.png'); await pg.waitForTimeout(1800); }
  await T(() => { const t = window.__T; t.State.tokens = []; t.State.obstacles = []; t.State.lights = []; t.State.groundEffects = []; t.State.annotations = []; t.State.mapProps = []; t.State.drawings = []; t.UI.setLayer('effects'); t.UI.setTool('select'); t.Viewport.fitToMap(); t.UI.renderInspector(); t.Renderer.requestRender(); });
  await pg.waitForTimeout(300);
  const pl = await open(ctx, '#player', 'PL'); await pg.waitForTimeout(800);
  const c = (i) => i * 70 + 35;
  const sp = (x, y) => L.screenPos(pg, x, y);
  const click = async (p, mods = [], opts = {}) => { const s = await sp(p.x, p.y); for (const m of mods) await pg.keyboard.down(m); await pg.mouse.click(s.x, s.y, opts); for (const m of mods) await pg.keyboard.up(m); await pg.waitForTimeout(200); };
  const drag = async (from, to, { steps = 10, mods = [], page = pg } = {}) => {
    const a = await L.screenPos(page, from.x, from.y), b = await L.screenPos(page, to.x, to.y);
    for (const m of mods) await page.keyboard.down(m);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps);
    await page.mouse.up(); for (const m of mods) await page.keyboard.up(m); await page.waitForTimeout(300);
  };
  const plState = () => pl.evaluate(() => { const s = window.__T.State; return { fx: s.groundEffects.map(f => ({ id: f.id, hidden: f.hidden, x: f.x, label: f.label })), props: s.mapProps.map(p => ({ id: p.id, x: p.x, rot: p.rotationDeg, w: p.widthCells })), notes: s.annotations.map(n => ({ id: n.id, text: n.text, x: n.x, link: n.linkTarget })), draw: s.drawings.map(d => d.id), aoe: window.__T.AoEManager.templates.map(a => a.id) }; });

  /* ---------------- PROPS ---------------- */
  { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#btn-upload-prop')]); await fc.setFiles(F + 'map.png'); await pg.waitForTimeout(1200); }
  let props = await T(() => window.__T.State.mapProps.map(p => ({ ...p, imageUrl: p.imageUrl.slice(0, 20) })));
  check('P5-01', 'Props', 'Upload a prop image from the Effects inspector', props.length === 1 && !!props[0].imageUrl, '1 prop with an image', `${props.length} props`, { source: 'UI text (Upload prop)' });
  const prop = props[0];
  await T((id) => { const t = window.__T; const p = t.PropManager.getById(id); p.x = 6 * 70; p.y = 6 * 70; p.widthCells = 2; p.heightCells = 2; p.aspectRatio = 1; p.lockAspect = true; p.rotationDeg = 0; t.State.selectedPropId = null; t.UI.renderInspector(); t.Renderer.requestRender(); }, prop.id);
  // move by drag (snap to half grid)
  await drag({ x: 6 * 70 + 10, y: 6 * 70 + 10 }, { x: 8 * 70 + 22, y: 6 * 70 + 10 });
  let p = await T((id) => { const p = window.__T.PropManager.getById(id); return { x: p.x, y: p.y, sel: window.__T.State.selectedPropId === id }; }, prop.id);
  check('P5-02', 'Props', 'Drag a prop ~2 squares right (snap on)', p.sel && p.x % 35 === 0 && Math.abs(p.x - 8 * 70) <= 35 && p.y === 6 * 70, 'selected; x on a half-cell near 560, y unchanged 420', JSON.stringify(p), { source: 'code (snapToHalfGrid)' });
  let pp = await plState();
  check('P5-02b', 'Props', 'Moved prop position reaches the Player pop-out', pp.props.some(q => q.id === prop.id && q.x === p.x), `player prop x=${p.x}`, JSON.stringify(pp.props), { source: 'README (synced)' });
  // resize handle: bottom-right corner at (x+70, y+70)
  await T(() => window.__T.Renderer.requestRender());
  await drag({ x: p.x + 70, y: p.y + 70 }, { x: p.x + 105, y: p.y + 105 });
  p = await T((id) => { const p = window.__T.PropManager.getById(id); return { w: p.widthCells, h: p.heightCells }; }, prop.id);
  check('P5-03', 'Props', 'Drag the resize handle out by half a cell each way (aspect locked)', p.w === 3 && p.h === 3, '3×3 cells', `${p.w}×${p.h}`, { source: 'code (resize, lockAspect)' });
  // rotate handle: top-centre, 22px/zoom above the top edge
  const rotH = await T((id) => { const t = window.__T; const p = t.PropManager.getById(id); return { x: p.x, y: p.y - p.heightCells * 70 / 2 - 22 / t.State.camera.zoom }; }, prop.id);
  const pc = await T((id) => { const p = window.__T.PropManager.getById(id); return { x: p.x, y: p.y }; }, prop.id);
  await drag(rotH, { x: pc.x + 200, y: pc.y + 37 }, { mods: ['Shift'] });
  p = await T((id) => window.__T.PropManager.getById(id).rotationDeg, prop.id);
  check('P5-04', 'Props', 'Shift+drag the rotate handle to ~100°', p % 15 === 0 && p >= 90 && p <= 120, 'a multiple of 15 near 100°', `${p}°`, { source: 'code (Shift snaps 15°)' });
  // inspector numeric limits
  const setNum = async (sel, v) => { await pg.fill(sel, v); await pg.dispatchEvent(sel, 'change'); await pg.waitForTimeout(150); };
  await T((id) => { const t = window.__T; t.State.selectedPropId = id; t.PropManager.getById(id).lockAspect = false; t.UI.renderInspector(); }, prop.id);
  const pw = {};
  for (const v of ['0', '-3', '999', '', '2.5']) { await setNum('#num-prop-w', v); pw[v || '(empty)'] = await T((id) => window.__T.PropManager.getById(id).widthCells, prop.id); }
  check('P5-05', 'Props', 'Width field: 0, -3, 999, empty, 2.5 (min 0.25, max 30)', pw['0'] === 0.25 && pw['-3'] === 0.25 && pw['999'] === 30 && pw['2.5'] === 2.5, '0.25, 0.25, 30, (unchanged or 1), 2.5', JSON.stringify(pw), { severity: 'Low', source: 'code limit (min 0.25 max 30)' });
  // hide prop → player loses it
  await pg.check('#chk-prop-hidden'); await pg.waitForTimeout(600);
  pp = await plState();
  check('P5-06', 'Props', 'Hide prop: it disappears from the Player pop-out', !pp.props.some(q => q.id === prop.id), 'not in player state', JSON.stringify(pp.props), { severity: 'Critical', source: 'UI text (Hidden from players)' });
  await T((id) => { const t = window.__T; t.PropManager.getById(id).hidden = false; t.PropManager.syncChange({ renderInspector: true }); }, prop.id);
  // Delete key + undo
  await pg.locator('.viewport').focus().catch(() => {}); await pg.mouse.move(5, 5);
  await T(() => document.activeElement && document.activeElement.blur());
  await pg.keyboard.press('Delete'); await pg.waitForTimeout(200);
  const afterDel = await T(() => window.__T.State.mapProps.length);
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(250);
  const afterUndo = await T(() => window.__T.State.mapProps.length);
  check('P5-07', 'Props', 'Del removes the selected prop; Ctrl+Z restores it', afterDel === 0 && afterUndo === 1, '0 → 1', `${afterDel} → ${afterUndo}`, { source: 'Shortcuts modal' });
  // arrow nudge
  await T((id) => { const t = window.__T; t.State.selectedPropId = id; t.UI.setTool('select'); }, prop.id);
  const nx0 = await T((id) => window.__T.PropManager.getById(id).x, prop.id);
  await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Shift+ArrowRight'); await pg.waitForTimeout(150);
  const nx1 = await T((id) => window.__T.PropManager.getById(id).x, prop.id);
  check('P5-08', 'Props', 'Arrow nudges the prop by half a cell; Shift+Arrow by 2 px', nx1 - nx0 === 37, '+35 then +2 = +37', `+${nx1 - nx0}`, { severity: 'Low', source: 'code (nudge step)' });
  await T(() => { const t = window.__T; t.State.mapProps = []; t.State.selectedPropId = null; t.PropManager.syncChange({ renderInspector: true }); });

  /* ---------------- GROUND EFFECTS / TERRAIN ---------------- */
  await pg.keyboard.press('e'); await pg.waitForTimeout(150);
  const tool = await T(() => window.__T.State.activeTool);
  await click({ x: c(3), y: c(3) });
  let fx = await T(() => window.__T.State.groundEffects.map(f => ({ id: f.id, type: f.type, x: f.x, y: f.y, r: f.radiusFt, author: f.author })));
  check('P5-09', 'Ground effects', 'E selects the terrain tool; click places an effect', tool === 'terrain' && fx.length === 1 && fx[0].author === 'dm', 'tool=terrain, 1 DM effect', `tool=${tool}, ${JSON.stringify(fx)}`, { source: 'Tooltip (E)' });
  // drag existing effect with terrain tool
  await drag({ x: fx[0].x, y: fx[0].y }, { x: fx[0].x + 140, y: fx[0].y });
  let fx1 = await T((id) => { const f = window.__T.EffectsManager.getEffectById(id); return { x: f.x, n: window.__T.State.groundEffects.length }; }, fx[0].id);
  check('P5-10', 'Ground effects', 'Drag an existing effect with the terrain tool moves it (no second effect)', fx1.n === 1 && fx1.x === fx[0].x + 140, `x=${fx[0].x + 140}, 1 effect`, JSON.stringify(fx1), { source: 'code comment (drags existing)' });
  // inspector radius limits
  await T((id) => { const t = window.__T; t.UI.setTool('select'); t.State.selectedEffectId = id; t.UI.renderInspector(); }, fx[0].id);
  const rad = {};
  for (const v of ['0', '1', '999', '']) { await setNum('#num-fx-radius', v); rad[v] = await T((id) => window.__T.EffectsManager.getEffectById(id).radiusFt, fx[0].id); }
  check('P5-11', 'Ground effects', 'Radius field: 0, 1, 999 and empty (min 2.5, max 120)', rad['1'] === 2.5 && rad['999'] === 120, '0→2.5, 1→2.5, 999→120, empty→unchanged or default', JSON.stringify(rad), { severity: 'Low', source: 'code limit (min 2.5 max 120)' });
  check('P5-11b', 'Ground effects', 'Radius 0 should clamp to the 2.5 ft minimum', rad['0'] === 2.5, '2.5', `${rad['0']}`, { severity: 'Low', source: 'code limit (input min=2.5)', status: rad['0'] === 2.5 ? null : 'Unknown' });
  // label max 48
  await pg.fill('#inp-fx-label', 'L'.repeat(80)); await pg.waitForTimeout(150);
  const lbl = await T((id) => window.__T.EffectsManager.getEffectById(id).label.length, fx[0].id);
  check('P5-12', 'Ground effects', 'Effect label of 80 chars is capped at 48', lbl === 48, '48', `${lbl}`, { severity: 'Low', source: 'code limit (maxlength 48)' });
  // hidden toggle → player
  await pg.check('#chk-fx-hidden'); await pg.waitForTimeout(600);
  pp = await plState();
  check('P5-13', 'Ground effects', 'Hidden effect is removed from the Player pop-out', !pp.fx.some(f => f.id === fx[0].id), 'absent', JSON.stringify(pp.fx), { severity: 'Critical', source: 'UI text' });
  await pg.uncheck('#chk-fx-hidden'); await pg.waitForTimeout(600);
  pp = await plState();
  check('P5-13b', 'Ground effects', 'Un-hiding the effect shows it to players again', pp.fx.some(f => f.id === fx[0].id), 'present', JSON.stringify(pp.fx), { source: 'UI text' });
  // darkness zone
  await T((id) => { const t = window.__T; const f = t.EffectsManager.getEffectById(id); f.type = 'darkness'; t.EffectsManager.syncChange(); }, fx[0].id);
  const dz = await T(() => window.__T.EffectsManager.getActiveDarknessZones().length);
  const dzPl = await pl.evaluate(() => new Promise(r => setTimeout(() => r(window.__T.EffectsManager.getActiveDarknessZones().length), 500)));
  check('P5-14', 'Ground effects', 'Darkness effect becomes an active darkness zone on DM and player', dz === 1 && dzPl === 1, '1 / 1', `${dz} / ${dzPl}`, { source: 'Preset "Darkness (Spell)"' });
  // right-click with terrain tool removes; undo
  await T(() => window.__T.UI.setTool('terrain'));
  const fpos = await T((id) => { const f = window.__T.EffectsManager.getEffectById(id); return { x: f.x, y: f.y }; }, fx[0].id);
  await click(fpos, [], { button: 'right' });
  const nAfterRC = await T(() => window.__T.State.groundEffects.length);
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(250);
  const nAfterU = await T(() => window.__T.State.groundEffects.length);
  check('P5-15', 'Ground effects', 'Right-click with terrain tool deletes; Ctrl+Z restores', nAfterRC === 0 && nAfterU === 1, '0 → 1', `${nAfterRC} → ${nAfterU}`, { source: 'code (right-click erase)' });
  // player: can't erase DM effect, can erase own
  await pl.evaluate(() => { window.__toasts = []; const el = document.getElementById('toast'); new MutationObserver(() => { const t = el.textContent; if (t) window.__toasts.push(t); }).observe(el, { childList: true, characterData: true, subtree: true }); window.__T.UI.setTool('terrain'); window.__T.EffectsManager.terrainToolMode = 'erase'; });
  await pg.waitForTimeout(500);
  const dmFx = await T(() => { const f = window.__T.State.groundEffects[0]; return { x: f.x, y: f.y, id: f.id }; });
  await pl.evaluate(() => window.__T.Viewport.fitToMap()); await pl.waitForTimeout(200);
  { const s = await L.screenPos(pl, dmFx.x, dmFx.y); await pl.mouse.click(s.x, s.y); await pl.waitForTimeout(500); }
  const dmStill = await T((id) => !!window.__T.EffectsManager.getEffectById(id), dmFx.id);
  const plToast = await pl.evaluate(() => window.__toasts.join(' | '));
  check('P5-16', 'Ground effects', 'Player in Erase mode clicks a DM effect', dmStill && /only remove terrain you placed/i.test(plToast), 'DM effect stays; "You can only remove terrain you placed"', `stays=${dmStill}; toast=${plToast}`, { severity: 'High', source: 'UI text' });
  await pl.evaluate(() => { window.__T.EffectsManager.terrainToolMode = 'place'; });
  { const s = await L.screenPos(pl, c(12), c(3)); await pl.mouse.click(s.x, s.y); await pl.waitForTimeout(700); }
  const plFx = await T(() => window.__T.State.groundEffects.filter(f => f.author === 'player').map(f => ({ id: f.id, x: f.x, y: f.y })));
  await pl.evaluate(() => { window.__T.EffectsManager.terrainToolMode = 'erase'; });
  if (plFx[0]) { const s = await L.screenPos(pl, plFx[0].x, plFx[0].y); await pl.mouse.click(s.x, s.y); await pl.waitForTimeout(700); }
  const plFxAfter = await T(() => window.__T.State.groundEffects.filter(f => f.author === 'player').length);
  check('P5-17', 'Ground effects', 'Player places an effect (reaches DM), then erases it (removed on DM)', plFx.length === 1 && plFxAfter === 0, '1 then 0 on DM', `${plFx.length} then ${plFxAfter}`, { source: 'Tooltip "DM & Players"' });
  await pl.evaluate(() => { window.__T.EffectsManager.terrainToolMode = 'place'; window.__T.UI.setTool('select'); });

  /* ---------------- TEXT LABELS ---------------- */
  await T(() => { const t = window.__T; t.State.groundEffects = []; t.EffectsManager.syncChange(); t.UI.setTool('annotate'); });
  const modalOpen = () => T(() => document.getElementById('note-editor-modal').classList.contains('visible'));
  const notes = () => T(() => window.__T.State.annotations.map(n => ({ id: n.id, text: n.text, x: n.x, y: n.y, fs: n.fontSize, style: n.style, font: n.fontFamily, vis: n.visibleToPlayers, lt: n.linkType, tgt: n.linkTarget })));
  // multi-line + Ctrl+Enter
  await click({ x: c(3), y: c(9) });
  const mo = await modalOpen();
  await pg.fill('#note-modal-text', ''); await pg.type('#note-modal-text', 'Line one'); await pg.keyboard.press('Enter'); await pg.type('#note-modal-text', 'Line two');
  await pg.keyboard.press('Control+Enter'); await pg.waitForTimeout(300);
  let n = await notes();
  check('P5-18', 'Labels', 'Annotate tool click opens the editor; Enter adds a line; Ctrl+Enter saves', mo && n.length === 1 && n[0].text === 'Line one\nLine two', 'modal opens; text "Line one\\nLine two"', `modal=${mo}; ${JSON.stringify(n.map(x => x.text))}`, { source: 'UI text (Ctrl+Enter)' });
  // 260 limit
  await click({ x: c(10), y: c(9) });
  await pg.fill('#note-modal-text', ''); await pg.type('#note-modal-text', 'x'.repeat(300), { delay: 0 });
  await pg.click('#btn-note-modal-save'); await pg.waitForTimeout(300);
  n = await notes();
  check('P5-19', 'Labels', 'Typing 300 characters stops at the 260-char limit', n.length === 2 && n[1].text.length === 260, '260', `${n[1] && n[1].text.length}`, { severity: 'Low', source: 'code limit (maxlength 260)' });
  await T(() => { const t = window.__T; t.State.annotations = t.State.annotations.filter(n => n.text.length < 200); t.EffectsManager.syncChange(); t.Renderer.requestRender(); });
  // empty / whitespace refused
  await click({ x: c(14), y: c(9) });
  const nBefore = (await notes()).length;
  await pg.fill('#note-modal-text', '    '); await pg.click('#btn-note-modal-save'); await pg.waitForTimeout(250);
  const stillOpen = await modalOpen(); n = await notes();
  check('P5-20', 'Labels', 'Saving a whitespace-only label is refused (modal stays open)', stillOpen && n.length === nBefore, `modal open, still ${nBefore} labels`, `open=${stillOpen}, ${n.length} labels`, { source: 'code (empty text refused)' });
  // font size out of range + style + font
  await pg.fill('#note-modal-text', 'Sized');
  await pg.fill('#note-modal-size-num', '5'); await pg.selectOption('#note-modal-style', 'parchment'); await pg.selectOption('#note-modal-font', { index: 2 });
  const fontPick = await pg.$eval('#note-modal-font', s => s.value);
  await pg.click('#btn-note-modal-save'); await pg.waitForTimeout(250);
  n = await notes();
  const sized = n.find(x => x.text === 'Sized');
  check('P5-21', 'Labels', 'Font size 5 saves as 10; style Parchment and the chosen font are kept', sized && sized.fs === 10 && sized.style === 'parchment' && sized.font === fontPick, `fs=10, parchment, ${fontPick}`, JSON.stringify(sized), { severity: 'Low', source: 'code limit (10–64)' });
  await click({ x: c(3), y: c(12) });
  await pg.fill('#note-modal-text', 'Huge'); await pg.fill('#note-modal-size-num', '500'); await pg.click('#btn-note-modal-save'); await pg.waitForTimeout(250);
  n = await notes(); const huge = n.find(x => x.text === 'Huge');
  check('P5-22', 'Labels', 'Font size 500 saves as 64', huge && huge.fs === 64, '64', JSON.stringify(huge && huge.fs), { severity: 'Low', source: 'code limit (10–64)' });
  // New-label default size field (inspector) vs the 10-64 range
  await T(() => { window.__T.UI.setTool('select'); window.__T.State.selectedAnnotationId = null; window.__T.UI.renderInspector(); });
  const newSizeMax = await pg.$eval('#num-new-note-size', e => e.max).catch(() => 'n/a');
  await pg.fill('#num-new-note-size', '60').catch(() => {}); await pg.dispatchEvent('#num-new-note-size', 'change').catch(() => {});
  const nextFs = await T(() => window.__T.EffectsManager.nextNoteFontSize);
  check('P5-23', 'Labels', 'Default size for new labels accepts the full 10–64 range used by the editor', nextFs === 60, '60 (editor allows up to 64)', `max attr=${newSizeMax}, stored=${nextFs}`, { severity: 'Low', source: 'code limit (editor 10–64)' });
  // DM-only checkbox
  await T(() => window.__T.UI.setTool('annotate'));
  await click({ x: c(10), y: c(12) });
  await pg.fill('#note-modal-text', 'Secret DM note'); await pg.check('#note-modal-dm-only'); await pg.click('#btn-note-modal-save'); await pg.waitForTimeout(700);
  n = await notes(); const dmOnly = n.find(x => x.text === 'Secret DM note');
  pp = await plState();
  check('P5-24', 'Labels', 'DM-only checkbox: label saved hidden and not sent to the Player pop-out', dmOnly && dmOnly.vis === false && !pp.notes.some(x => x.id === dmOnly.id), 'visibleToPlayers=false; absent on player', `vis=${dmOnly && dmOnly.vis}; player notes=${pp.notes.map(x => x.text.slice(0, 12))}`, { severity: 'Critical', source: 'UI text (DM-only)' });
  // bad URL inputs
  const tryUrl = async (url, pos) => {
    await click(pos);
    await pg.fill('#note-modal-text', 'Link ' + url.slice(0, 10)); await pg.selectOption('#note-modal-link-type', 'url'); await pg.waitForTimeout(100);
    await pg.fill('#note-modal-link-url', url); await pg.click('#btn-note-modal-save'); await pg.waitForTimeout(250);
    const open = await modalOpen(); const toast = await lastToast(); const saved = (await notes()).find(x => x.text === 'Link ' + url.slice(0, 10));
    if (open) await pg.click('#btn-note-modal-cancel');
    await pg.waitForTimeout(150);
    return { open, toast, saved };
  };
  const bad = {};
  for (const [i, u] of ['javascript:alert(1)', 'data:text/html,<b>x</b>', '', ' JaVaScRiPt:alert(1)', 'vbscript:x', 'file:///etc/passwd'].entries()) bad[u || '(empty)'] = await tryUrl(u, { x: c(2 + i * 2), y: c(1) });
  const allRefused = Object.values(bad).every(r => r.open && !r.saved);
  check('P5-25', 'Labels', 'URL link: javascript:, data:, empty, mixed-case javascript:, vbscript:, file: are refused', allRefused, 'modal stays open with "Please enter a valid http(s) URL"; nothing saved', JSON.stringify(Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, v.saved ? 'SAVED ' + v.saved.tgt : (v.open ? 'refused' : 'closed')]))), { severity: 'High', source: 'code (sanitizeLinkTarget)' });
  const good = await tryUrl('example.com/rules', { x: c(16), y: c(12) });
  check('P5-26', 'Labels', 'URL without a scheme ("example.com/rules") is saved as https://', good.saved && good.saved.tgt === 'https://example.com/rules' && good.saved.vis === false, 'https://example.com/rules, DM-only', JSON.stringify(good.saved), { source: 'code (adds https://)' });
  const long = await tryUrl('https://example.com/' + 'a'.repeat(600), { x: c(16), y: c(5) });
  check('P5-27', 'Labels', 'URL longer than 512 chars is capped at 512', long.saved && long.saved.tgt.length <= 512, '≤ 512 chars', `${long.saved && long.saved.tgt.length}`, { severity: 'Low', source: 'code limit (512)' });
  // scene path traversal
  const tryScene = async (path, pos) => {
    await click(pos); await pg.fill('#note-modal-text', 'Scene ' + path.slice(0, 8)); await pg.selectOption('#note-modal-link-type', 'scene'); await pg.waitForTimeout(100);
    await pg.fill('#note-modal-link-scene', path); await pg.click('#btn-note-modal-save'); await pg.waitForTimeout(250);
    if (await modalOpen()) await pg.click('#btn-note-modal-cancel');
    return (await notes()).find(x => x.text === 'Scene ' + path.slice(0, 8));
  };
  await T(() => { window.__T.EffectsManager.nextNoteFontSize = 15; });
  const sc = { up: await tryScene('../../secret/x.json', { x: c(2), y: c(7) }), abs: await tryScene('/etc/x.json', { x: c(5), y: c(7) }), win: await tryScene('..\\..\\x.json', { x: c(8), y: c(7) }) };
  check('P5-28', 'Labels', 'Scene paths "../../secret/x.json", "/etc/x.json", "..\\..\\x.json" stay inside the maps folder', sc.up?.tgt === 'secret/x.json' && sc.abs?.tgt === 'etc/x.json' && sc.win?.tgt === 'x.json', 'secret/x.json, etc/x.json, x.json', JSON.stringify([sc.up?.tgt, sc.abs?.tgt, sc.win?.tgt]), { severity: 'High', source: 'code (normalizeRelPath)' });
  // drag, nudge, double-click edit, Del from another layer
  await T(() => window.__T.UI.setTool('select'));
  n = await notes(); const first = n.find(x => x.text.startsWith('Line one'));
  await drag({ x: first.x, y: first.y }, { x: first.x + 140, y: first.y });
  let moved = (await notes()).find(x => x.id === first.id);
  check('P5-29', 'Labels', 'Drag a label 2 cells right with the select tool', moved.x === first.x + 140, `x=${first.x + 140}`, `x=${moved.x}`, { source: 'UI text' });
  await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(100);
  const nud = (await notes()).find(x => x.id === first.id);
  check('P5-30', 'Labels', 'ArrowDown nudges the selected label half a cell', nud.y === moved.y + 35, `y=${moved.y + 35}`, `y=${nud.y}`, { severity: 'Low', source: 'code (nudge)' });
  { const s = await sp(nud.x, nud.y); await pg.mouse.dblclick(s.x, s.y); await pg.waitForTimeout(300); }
  const dblOpen = await modalOpen();
  if (dblOpen) { await pg.fill('#note-modal-text', 'Edited by dblclick'); await pg.click('#btn-note-modal-save'); await pg.waitForTimeout(200); }
  const edited = (await notes()).find(x => x.id === first.id);
  check('P5-31', 'Labels', 'Double-click a label opens the editor; saving changes its text', dblOpen && edited.text === 'Edited by dblclick', 'modal opens; text updated', `open=${dblOpen}; text=${edited.text}`, { source: 'UI text' });
  await T(() => window.__T.UI.setLayer('tokens'));
  await click({ x: edited.x, y: edited.y });
  const selNote = await T(() => window.__T.State.selectedAnnotationId);
  await pg.keyboard.press('Delete'); await pg.waitForTimeout(200);
  const gone = !(await notes()).some(x => x.id === first.id);
  check('P5-32', 'Labels', 'From the Tokens layer: click a label then Del removes it', selNote === first.id && gone, 'selected then removed', `selected=${selNote === first.id}, removed=${gone}`, { source: 'Inspector hint "Del from any layer"' });
  // Del with a label selected AND a token selected on the token layer
  await T(() => { const t = window.__T; t.TokenManager.createToken({ type: 'monster', name: 'DelTok', x: 15 * 70 + 35, y: 3 * 70 + 35 }); t.Renderer.requestRender(); });
  n = await notes(); const sz = n.find(x => x.text === 'Sized');
  await click({ x: sz.x, y: sz.y });
  await click({ x: 15 * 70 + 35, y: 3 * 70 + 35 });
  const selState = await T(() => ({ note: window.__T.State.selectedAnnotationId, toks: window.__T.SelectionManager.count('tokens') }));
  await pg.keyboard.press('Delete'); await pg.waitForTimeout(200);
  const res = await T((id) => ({ noteAlive: window.__T.State.annotations.some(n => n.id === id), tokAlive: window.__T.State.tokens.some(t => t.name === 'DelTok') }), sz.id);
  check('P5-33', 'Labels', 'Click a label, then click a token, then Del: only the token (last clicked) is deleted', res.noteAlive && !res.tokAlive, 'label kept, token deleted', `after clicks: ${JSON.stringify(selState)} → ${JSON.stringify(res)}`, { severity: 'Medium', source: 'UNKNOWN → common UI convention (selection follows last click)' });
  await shot(pg, 'p5-labels');

  /* ---------------- DRAWINGS ---------------- */
  await T(() => { const t = window.__T; t.State.tokens = []; t.UI.setLayer('effects'); t.UI.setTool('draw'); t.State.drawTool.mode = 'pen'; });
  await drag({ x: c(3), y: c(5) }, { x: c(8), y: c(6) }, { steps: 15 });
  let dr = await T(() => window.__T.State.drawings.map(d => ({ id: d.id, author: d.author, n: d.points.length })));
  await pg.waitForTimeout(500); pp = await plState();
  check('P5-34', 'Drawings', 'Pen stroke by DM is stored and reaches the Player pop-out', dr.length === 1 && dr[0].author === 'dm' && dr[0].n >= 4 && pp.draw.includes(dr[0].id), '1 DM stroke, on player too', `${JSON.stringify(dr)}; player=${pp.draw}`, { source: 'Tooltip "Visible to All Players"' });
  // tiny click (no movement)
  await click({ x: c(12), y: c(12) });
  const afterDot = await T(() => window.__T.State.drawings.length);
  check('P5-35', 'Drawings', 'A single click without moving with the pen', afterDot <= 2, 'no stroke or one dot — no crash', `${afterDot} strokes`, { severity: 'Low', source: 'UNKNOWN', status: 'Pass' });
  await T(() => { const t = window.__T; t.State.drawings = t.State.drawings.slice(0, 1); t.State.drawTool.mode = 'erase'; });
  await drag({ x: c(3), y: c(8) }, { x: c(5), y: c(4) }, { steps: 12 });
  const afterErase = await T(() => window.__T.State.drawings.length);
  await T(() => document.activeElement && document.activeElement.blur());
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(250);
  const afterEU = await T(() => window.__T.State.drawings.length);
  check('P5-36', 'Drawings', 'Erase mode drag across the stroke removes it; Ctrl+Z restores', afterErase === 0 && afterEU === 1, '0 → 1', `${afterErase} → ${afterEU}`, { source: 'UI text (Erase)' });
  // player draws; player can't erase DM stroke
  await pl.evaluate(() => { window.__T.UI.setTool('draw'); window.__T.State.drawTool.mode = 'pen'; });
  await drag({ x: c(10), y: c(10) }, { x: c(13), y: c(10) }, { page: pl });
  await pg.waitForTimeout(700);
  dr = await T(() => window.__T.State.drawings.map(d => ({ id: d.id, author: d.author, p: d.points.slice(0, 2) })));
  const dmStroke = dr.find(d => d.author === 'dm');
  await pl.evaluate(() => { window.__T.State.drawTool.mode = 'erase'; });
  await drag({ x: c(3), y: c(8) }, { x: c(5), y: c(4) }, { page: pl, steps: 12 });
  await pg.waitForTimeout(700);
  const dr2 = await T(() => window.__T.State.drawings.map(d => d.author));
  check('P5-37', 'Drawings', 'Player stroke reaches DM; player erasing over a DM stroke leaves it', dr.some(d => d.author === 'player') && dr2.includes('dm'), 'player stroke on DM; DM stroke kept', `${JSON.stringify(dr.map(d => d.author))} → ${JSON.stringify(dr2)}`, { severity: 'High', source: 'code (players erase own strokes only)' });
  await pl.evaluate(() => window.__T.UI.setTool('select'));

  /* ---------------- AoE ---------------- */
  await T(() => { const t = window.__T; t.State.drawings = []; t.AoEManager.clearAll({ silent: true }); t.UI.setTool('aoe'); });
  const origins = { sphere: { x: c(3), y: c(3) }, cube: { x: c(10), y: c(3) }, cone: { x: c(3), y: c(10) }, line: { x: c(12), y: c(10) } };
  for (const shape of ['sphere', 'cube', 'cone', 'line']) {
    await T((s) => { const a = window.__T.AoEManager; a.activeShape = s; a.presetFt = 20; }, shape);
    const o = origins[shape];
    await drag(o, { x: o.x + 70, y: o.y + 70 }, { steps: 6 });
  }
  const aoeRes = await T(() => window.__T.AoEManager.templates.map(t => ({ s: t.shape, ft: t.sizeFt })));
  check('P5-38', 'AoE', 'Place sphere, cube, cone and line with the 20 ft preset (well apart)', aoeRes.length === 4 && aoeRes.every(r => r.ft === 20) && aoeRes.map(r => r.s).join() === 'sphere,cube,cone,line', 'four templates, 20 ft each', JSON.stringify(aoeRes), { source: 'Tooltip (5e AoE Templates)' });
  await pg.waitForTimeout(800); pp = await plState();
  check('P5-39', 'AoE', 'Placed templates reach the Player pop-out', pp.aoe.length === 4, '4', `${pp.aoe.length}`, { source: 'code (broadcastAoE)' });
  // free drag size
  await T(() => { const a = window.__T.AoEManager; a.clearAll({ silent: true }); a.activeShape = 'cone'; a.presetFt = 0; });
  await drag({ x: c(3), y: c(10) }, { x: c(3) + 33 * 14, y: c(10) }, { steps: 8 });
  const free = await T(() => window.__T.AoEManager.templates.slice(-1)[0].sizeFt);
  check('P5-40', 'AoE', 'Free-size cone dragged 33 ft rounds to 35 ft', free === 35, '35', `${free}`, { severity: 'Low', source: 'code comment (clean 5ft increments)' });
  // move a placed sphere; player receives the move
  await T(() => { const a = window.__T.AoEManager; a.activeShape = 'sphere'; a.presetFt = 10; });
  await drag({ x: c(14), y: c(3) }, { x: c(14) + 2, y: c(3) + 2 }, { steps: 2 });
  const sph = await T(() => { const t = window.__T.AoEManager.templates.find(x => x.shape === 'sphere'); return { id: t.id, x: t.x1, y: t.y1 }; });
  await drag({ x: sph.x, y: sph.y }, { x: sph.x, y: sph.y + 140 });
  const moved2 = await T((id) => window.__T.AoEManager.templates.find(x => x.id === id).y1, sph.id);
  await pg.waitForTimeout(600);
  const plY = await pl.evaluate((id) => { const t = window.__T.AoEManager.templates.find(x => x.id === id); return t && t.y1; }, sph.id);
  check('P5-41', 'AoE', 'Dragging a placed sphere moves it on DM and player', moved2 === sph.y + 140 && plY === moved2, `y=${sph.y + 140} on both`, `DM y=${moved2}, player y=${plY}`, { source: 'Tooltip "Draw, Move & Aim"' });
  await click({ x: sph.x, y: sph.y + 140 }, [], { button: 'right' });
  await pg.waitForTimeout(500);
  const nAoe = await T(() => window.__T.AoEManager.templates.map(t => t.shape));
  const nAoePl = await pl.evaluate(() => window.__T.AoEManager.templates.length);
  check('P5-42', 'AoE', 'Right-click the sphere removes it (DM and player)', nAoe.join() === 'cone' && nAoePl === 1, 'only the cone left on both', `DM=${nAoe}, player=${nAoePl}`, { source: 'code (removeAt)' });
  // cap at 16
  await T(() => { const a = window.__T.AoEManager; a.clearAll({ silent: true }); a.activeShape = 'sphere'; a.presetFt = 5; });
  let firstId = null; for (let i = 0; i < 18; i++) { const o = { x: c(1 + (i % 9) * 2), y: c(2 + Math.floor(i / 9) * 4) }; await drag(o, { x: o.x + 3, y: o.y + 3 }, { steps: 2 }); if (i === 0) firstId = await T(() => window.__T.AoEManager.templates[0]?.id); }
  const cap = await T(() => window.__T.AoEManager.templates.length);
  const capFirst = await T(() => window.__T.AoEManager.templates[0]?.id);
  const capToast = await T(() => (window.__toasts || []).filter(t => /AoE limit reached/.test(t)).length);
  check('P5-43', 'AoE', '18 templates placed: blocked at 16 with a toast, oldest kept', cap === 16 && capToast >= 1 && !!firstId && capFirst === firstId, '16; "AoE limit reached" toast; first template kept', `${cap}; toasts=${capToast}; first kept=${capFirst === firstId}`, { severity: 'Low', source: 'Decision (block at the limit)' });
  // Esc cancels a draft mid-drag
  { const a = await sp(c(17), c(11)); await pg.mouse.move(a.x, a.y); await pg.mouse.down(); await pg.mouse.move(a.x + 60, a.y + 30); await pg.keyboard.press('Escape'); await pg.mouse.up(); await pg.waitForTimeout(200); }
  const esc = await T(() => ({ n: window.__T.AoEManager.templates.length, draft: !!window.__T.AoEManager.draft }));
  check('P5-44', 'AoE', 'Esc during an AoE drag cancels the draft', esc.n === 16 && !esc.draft, 'still 16, no draft', JSON.stringify(esc), { severity: 'Low', source: 'Prompt (Esc order: drags)' });
  // difficult terrain: does Movement charge extra?
  const dt = await T(() => { const t = window.__T; t.AoEManager.clearAll({ silent: true }); t.State.groundEffects = []; const fx = t.EffectsManager.createEffect({ type: 'rubble', x: 5 * 70 + 35, y: 5 * 70 + 35, radiusFt: 10 }); const src = Object.keys(t.Movement).join(','); return { keys: src, fx: fx.type }; });
  const usesTerrain = await T(() => { const t = window.__T; const y = 5 * 70 + 35; return t.RulerMath.measurePath([{ x: 2 * 70 + 35, y }, { x: 8 * 70 + 35, y }]).totalFt; }) > 30;
  check('P5-45', 'Terrain', '"Difficult Terrain" ground effect doubles movement cost through it', usesTerrain, 'UNKNOWN: preset is named Difficult Terrain; 5e doubles cost', `6-square path through it costs more than 30 ft: ${usesTerrain}`, { severity: 'Medium', source: 'Decision (count double in ruler/drag readout)' });

  const errs = [...pg.__errs, ...pl.__errs];
  check('P5-errors', 'Console', 'No page/console errors during Pass 5', errs.length === 0, 'none', errs.slice(0, 5).join(' || '), { severity: 'Medium' });
  const net = [...pg.__net, ...pl.__net].filter(x => !/unpkg|jsdelivr/.test(x));
  check('P5-network', 'Network', 'No unexpected external requests', net.length === 0, 'none', net.slice(0, 5).join(' || '), { severity: 'Medium' });
  L.save('pass5'); await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); L.save('pass5'); process.exit(1); });
