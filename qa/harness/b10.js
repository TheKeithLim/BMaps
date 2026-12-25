// B10: the DM's page starts with a blank scene ("+ New Scene"'s), not the Sunken Keep. The sample stays in
// Campaign > Load Sample Dungeon and the Map inspector. Player TV and Room pages wait on a neutral empty map.
// Saved work, the sample in saved files and the sample sent to players are unaffected. Every page here is opened
// with { plainStart: true } (lib.js otherwise loads the sample for older tests).
const L = require('./lib.js');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const F = __dirname + '/fx/';
const wait = (p, ms = 900) => p.waitForTimeout(ms);
const P = { plainStart: true };
const st = (p) => p.evaluate(() => { const T = window.__T; const S = T.State; return {
  name: S.map.name, isSample: S.map.isSample, w: S.map.width, h: S.map.height, img: Boolean(S.map.image), blank: T.MapManager.isBlankMap ? T.MapManager.isBlankMap() : null,
  dataUrl: (S.map.dataUrl || '').slice(-40), toks: S.tokens.map(t => t.name), obs: S.obstacles.length, lights: S.lights.length, props: S.mapProps.length, effects: S.groundEffects.length, labels: S.annotations.length,
  scenes: T.SceneManager.scenes.map(s => s.name), tab: (document.getElementById('scene-tabs-list') || document.body).innerText.replace(/\s+/g, ' ').slice(0, 200),
  grid: [S.grid.cellSize, S.grid.offsetX, S.grid.offsetY, S.grid.visible, S.grid.opacity, S.grid.color, S.grid.snapToGrid], lighting: [S.lighting.enabled, S.lighting.globalMode],
  unsaved: S.hasUnsavedChanges, content: T.SceneManager.describeSceneContent(), undo: T.UndoManager.canUndo(), mapUndo: T.MapManager.undoStack.length,
  explored: (() => { const c = T.FogEngine.exploredCanvas; if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 28) n++; return n; })(),
  toast: document.getElementById('toast').textContent, qs: document.getElementById('quickstart-strip')?.classList.contains('visible') }; });
const restorePrompt = (p) => p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
async function menuSample(p) { await p.click('#btn-campaign-menu'); await wait(p, 200); await p.click('#btn-sample-map'); await wait(p, 900); }
async function typeName(p, name) {
  await p.waitForSelector('#rp-name-modal.visible', { timeout: 15000 });
  await p.click('#rp-name-input', { clickCount: 3 }); await p.keyboard.press('Backspace');
  await p.keyboard.type(name); await p.click('#rp-join'); await wait(p, 1800);
}

(async () => {
  L.setPass('b10');
  await ctl('reset');
  const b = await L.chromium.launch();
  const errs = [];

  // ---------- S1: the start, compared with "+ New Scene" ----------
  let ctx = await L.newContext(b, P);
  let dm = await L.open(ctx, '', 'DM');
  const s0 = await st(dm);
  await dm.click('#btn-new-scene'); await wait(dm, 1200);
  const s1 = await st(dm);
  L.check('B10-S1', 'Start', 'A DM page with nothing to restore starts with one blank scene: the same picture, grid, fog and lighting as "+ New Scene", named "Scene 1"; no sample tokens, walls, lights or fog; no "Loaded Sunken Keep" toast; the tab doesn\'t say Sunken Keep', !s0.isSample && s0.blank === true && s0.dataUrl === s1.dataUrl && s0.w === s1.w && s0.h === s1.h && JSON.stringify(s0.grid) === JSON.stringify(s1.grid) && JSON.stringify(s0.lighting) === JSON.stringify(s1.lighting) && s0.name === 'Scene 1' && JSON.stringify(s0.scenes) === '["Scene 1"]' && s0.toks.length + s0.obs + s0.lights + s0.props + s0.effects + s0.labels === 0 && s0.explored === 0 && !/Sunken/i.test(s0.toast) && !/Sunken/i.test(s0.tab) && s1.name === 'Scene 2', 'blank, like a new scene', `start=${JSON.stringify({ ...s0, tab: undefined })} tab=${s0.tab} new=${JSON.stringify({ name: s1.name, dataUrl: s1.dataUrl, grid: s1.grid, lighting: s1.lighting })}`, { severity: 'High' });
  // S6: untouched: nothing unsaved, not the user's work, no autosave written, no leave warning
  errs.push(...dm.__errs); await ctx.close();
  ctx = await L.newContext(b, P);
  dm = await L.open(ctx, '', 'DM');
  await wait(dm, 2500);
  const u0 = await st(dm);
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm, 500);   // what the 120 s timer runs
  const saved = await dm.evaluate(() => window.__T.AutosaveManager.load().then(r => Boolean(r)));
  let warned = false; dm.on('dialog', d => { warned = true; d.dismiss().catch(() => {}); });
  await dm.close({ runBeforeUnload: true }); await new Promise(r => setTimeout(r, 800));
  L.check('B10-S6', 'Untouched', 'Opened and left untouched: nothing unsaved, no work counted (describeSceneContent), no autosave written, no leave warning', !u0.unsaved && u0.content.length === 0 && !saved && !warned, 'clean', `unsaved=${u0.unsaved} content=${JSON.stringify(u0.content)} autosave=${saved} warned=${warned}`);
  await ctx.close();

  // ---------- S6b + S5: an earlier autosave survives an untouched open, and still restores ----------
  ctx = await L.newContext(b, P);
  dm = await L.open(ctx, '', 'DM');
  await dm.evaluate(() => { const T = window.__T; T.TokenManager.addToken ? T.TokenManager.addToken({ name: 'Earlier Work', type: 'monster', x: 245, y: 245 }) : T.State.tokens.push({ id: 'tok_ew', name: 'Earlier Work', type: 'monster', x: 245, y: 245, size: 1, hp: 7, maxHp: 7, statuses: [], visionEnabled: false, color: '#933', label: 'EW' }); });
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm, 500);
  // A second page opens and stays untouched (its prompt unanswered); its autosave and leaving run anyway
  const dm2 = await L.open(ctx, '', 'DM2', { keepRestorePrompt: true });
  const prompt2 = await restorePrompt(dm2);
  await dm2.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm2, 500);
  await dm2.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await wait(dm2, 500);
  await dm2.close(); await dm.close();
  const dm3 = await L.open(ctx, '', 'DM3', { keepRestorePrompt: true });
  const prompt3 = await restorePrompt(dm3);
  if (/Restore/.test(prompt3)) { await dm3.click('#btn-prompt-confirm'); await wait(dm3, 1800); }
  const r3 = await st(dm3);
  await dm3.close();
  // "Not Now", then untouched: the 120 s autosave must not put a blank scene over the earlier work
  const dm4 = await L.open(ctx, '', 'DM4', { keepRestorePrompt: true });
  const prompt4 = await restorePrompt(dm4);
  if (/Restore/.test(prompt4)) { await dm4.click('#btn-prompt-cancel'); await wait(dm4, 400); }
  await dm4.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm4, 500);
  const kept = await dm4.evaluate(() => window.__T.AutosaveManager.load().then(r => r ? JSON.parse(r.json).scenes.some(sc => (sc.snapshot.tokens || []).some(t => t.name === 'Earlier Work')) : false));
  L.check('B10-S5a', 'Restore', '"Restore Last Session?" still appears after an untouched page ran its autosave, and restores the earlier work; after "Not Now" an untouched page\'s autosave keeps the earlier work stored', /Restore Last Session/.test(prompt2) && /Restore Last Session/.test(prompt3) && r3.toks.includes('Earlier Work') && /Restore/.test(prompt4) && kept, 'restored, kept', `prompt2=${prompt2} prompt3=${prompt3} toks=${r3.toks} prompt4=${prompt4} keptAfterNotNow=${kept}`, { severity: 'Critical' });
  errs.push(...dm4.__errs);
  errs.push(...dm3.__errs); await ctx.close();

  // ---------- S2: the sample stays in the menu and the Map inspector, with undo ----------
  ctx = await L.newContext(b, P);
  dm = await L.open(ctx, '', 'DM');
  await menuSample(dm);
  const m1 = await st(dm);
  await dm.mouse.click(700, 500); await dm.keyboard.press('Control+z'); await wait(dm, 1500);
  const m2 = await st(dm);
  await dm.evaluate(() => { window.__T.UI.setLayer('map'); window.__T.UI.renderInspector(); }); await wait(dm, 300);
  const inspBtn = await dm.$('#insp-sample-btn');
  if (inspBtn) { await inspBtn.click(); await wait(dm, 900); }
  const m3 = await st(dm);
  await dm.keyboard.press('Control+z'); await wait(dm, 1500);
  const m4 = await st(dm);
  L.check('B10-S2', 'Sample', 'Campaign > Load Sample Dungeon and the Map inspector button load the Sunken Keep (4 tokens, walls, lights); Ctrl+Z brings back the blank scene each time', m1.isSample && m1.toks.length === 4 && m1.obs > 0 && m1.lights > 0 && /Sunken Keep/.test(m1.toast) && !m2.isSample && m2.blank && m2.toks.length === 0 && Boolean(inspBtn) && m3.isSample && m3.toks.length === 4 && !m4.isSample && m4.blank, 'sample, undo, sample, undo', `menu=${m1.isSample}/${m1.toks.length}/${m1.obs} undo=${m2.isSample}/${m2.blank} insp=${Boolean(inspBtn)}:${m3.isSample} undo2=${m4.isSample}/${m4.blank}`);
  // C1: Reset Sample Walls only on the sample
  await dm.evaluate(() => { window.__T.UI.setLayer('walls'); window.__T.UI.renderInspector(); }); await wait(dm, 300);
  const resetOnBlank = Boolean(await dm.$('#btn-seed-walls'));
  await menuSample(dm); await dm.evaluate(() => { window.__T.UI.setLayer('walls'); window.__T.UI.renderInspector(); }); await wait(dm, 300);
  const resetOnSample = Boolean(await dm.$('#btn-seed-walls'));
  if (resetOnSample) { await dm.evaluate(() => { window.__T.State.obstacles = []; window.__T.UI.renderInspector(); }); await dm.evaluate(() => document.getElementById('btn-seed-walls').click()); await wait(dm, 300); }
  const reseeded = await dm.evaluate(() => window.__T.State.obstacles.length);
  L.check('B10-C1', 'Walls', '"Reset Sample Walls" shows on the sample only, and still restores its walls there', !resetOnBlank && resetOnSample && reseeded > 0, 'blank: no, sample: yes', `blank=${resetOnBlank} sample=${resetOnSample} walls=${reseeded}`);
  errs.push(...dm.__errs); await ctx.close();

  // C2: undo right after the start
  ctx = await L.newContext(b, P);
  dm = await L.open(ctx, '', 'DM');
  await dm.mouse.click(700, 500); await dm.keyboard.press('Control+z'); await wait(dm, 1200);
  const c2 = await st(dm);
  L.check('B10-C2', 'Undo', 'Ctrl+Z right after the start changes nothing: no sample comes back, the map keeps its picture', !c2.isSample && c2.blank && c2.img && c2.toks.length === 0 && c2.obs === 0, 'blank', JSON.stringify({ isSample: c2.isSample, blank: c2.blank, img: c2.img, toks: c2.toks.length, toast: c2.toast }));
  errs.push(...dm.__errs); await ctx.close();

  // ---------- S4: Quick Start and the first view ----------
  const qs = [];
  for (const [w, h, mobile] of [[1440, 900, false], [1024, 768, false], [390, 844, true]]) {
    const c = await L.newContext(b, { ...P, viewport: { width: w, height: h }, ...(mobile ? { hasTouch: true, isMobile: true } : {}) });
    const p = await L.open(c, '', 'DM' + w);
    const q = await p.evaluate(() => { const s = document.getElementById('quickstart-strip'); const r = s.getBoundingClientRect(); const vp = document.querySelector('.viewport').getBoundingClientRect(); const T = window.__T; const m0 = T.Coords.worldToScreen(0, 0), m1 = T.Coords.worldToScreen(T.State.map.width, T.State.map.height);
      return { visible: s.classList.contains('visible') && r.width > 0, inView: r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0, docW: document.documentElement.scrollWidth, vw: innerWidth, mapOnScreen: m1.x - m0.x > 50 && m1.y - m0.y > 50 && m0.x < vp.width && m0.y < vp.height }; });
    await L.shot(p, `b10-start-${w}`);
    // Phones (≤768 px) hide the strip by an older CSS rule, with or without the sample: unchanged here
    qs.push({ w, ...q, ok: (mobile ? !q.visible : (q.visible && q.inView)) && q.docW <= q.vw && q.mapOnScreen });
    errs.push(...p.__errs); await c.close();
  }
  L.check('B10-S4', 'Start', 'Quick Start shows on the blank start inside the window at 1440 and 1024 px (phones hide it, as before); the blank map is fitted in view and nothing overflows at 1440, 1024 and 390 px', qs.every(x => x.ok), 'shown, fits', JSON.stringify(qs));

  // ---------- S3: Player TV and Room pages before the DM's snapshot ----------
  ctx = await L.newContext(b, P);
  const tv = await L.open(ctx, '#player', 'TV');
  const t0 = await st(tv);
  const rcx = await L.newContext(b, { ...P, nameWindow: true });
  const room = await L.open(rcx, '#room=NOBODY-1234-ABCD', 'R');
  await wait(room, 12000);
  const r0 = await st(room); const rLabel = await room.evaluate(() => (document.getElementById('player-sync-text')?.textContent || '') + ' | ' + window.__T.OnlineRoom.status);
  L.check('B10-S3a', 'Waiting', 'Player TV and a Room page waiting for a DM show a neutral empty map (no Sunken Keep, no tokens, walls or lights); the Room keeps trying', !t0.isSample && t0.toks.length === 0 && t0.obs === 0 && t0.lights === 0 && !/Sunken/i.test(t0.name) && !r0.isSample && r0.toks.length === 0 && r0.obs === 0 && r0.lights === 0 && !/Sunken/i.test(r0.name) && /reconnecting|connecting|loading/.test(rLabel), 'empty, trying', `tv=${JSON.stringify({ name: t0.name, s: t0.isSample, toks: t0.toks.length, obs: t0.obs })} room=${JSON.stringify({ name: r0.name, s: r0.isSample, toks: r0.toks.length, obs: r0.obs })} label=${rLabel}`, { severity: 'High' });
  errs.push(...tv.__errs, ...room.__errs); await rcx.close(); await ctx.close();

  // ---------- S3b, C4, S5b: hosting with the blank map; late joining; the sample sent to players ----------
  await ctl('reset');
  ctx = await L.newContext(b, { ...P, viewport: { width: 1440, height: 900 } });
  dm = await L.open(ctx, '', 'DM');
  const CODE = 'BLANK-4821-K7QM';
  // B12: a join on a live scene with no heroes goes to the Waiting Room; a hidden hero keeps these joins on the blank scene
  await dm.evaluate(() => { const T = window.__T; const t = T.TokenManager.makeTokenObject({ type: 'player', name: 'Unseen', x: 105, y: 105 }); t.hidden = true; T.State.tokens.push(t); T.SceneManager.captureCurrentIntoActive(); T.State.hasUnsavedChanges = false; });
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE); await wait(dm, 1200);
  const before = await st(dm);
  const pcx = await L.newContext(b, { ...P, nameWindow: true });
  const A = await L.open(pcx, '#room=' + CODE, 'A');
  await typeName(A, 'Wren');
  const afterJoin = await st(dm);
  const wren = await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.name === 'Wren'); return t ? { x: t.x, y: t.y, vision: t.visionEnabled, hold: t.joinHold || null, inMap: t.x > 0 && t.y > 0 && t.x < T.State.map.width && t.y < T.State.map.height } : null; });
  const aSees = await st(A);
  const aLabel = await A.evaluate(() => document.getElementById('player-sync-text')?.textContent || '');
  // The same join on a "+ New Scene" scene, for comparison
  const ctxN = await L.newContext(b, { ...P, viewport: { width: 1440, height: 900 } });
  const dmN = await L.open(ctxN, '', 'DMN');
  await dmN.click('#btn-new-scene'); await wait(dmN, 1200);
  await dmN.evaluate(() => { const T = window.__T; T.SceneManager.setLiveScene(T.SceneManager.activeSceneId); });
  await dmN.evaluate(() => { const T = window.__T; const t = T.TokenManager.makeTokenObject({ type: 'player', name: 'Unseen', x: 105, y: 105 }); t.hidden = true; T.State.tokens.push(t); T.SceneManager.captureCurrentIntoActive(); T.State.hasUnsavedChanges = false; });
  await dmN.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'NEWSC-4821-K7QM'); await wait(dmN, 1200);
  const pcxN = await L.newContext(b, { ...P, nameWindow: true });
  const AN = await L.open(pcxN, '#room=NEWSC-4821-K7QM', 'AN');
  await typeName(AN, 'Wren');
  const wrenN = await dmN.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.name === 'Wren'); return t ? { vision: t.visionEnabled, hold: t.joinHold || null } : null; });
  const exN = (await st(dmN)).explored;
  L.check('B10-C4', 'Join', 'Hosting with the blank start: a self-named player gets a token on the map; its vision behaves as on a "+ New Scene" scene; nothing new is explored; the player sees the blank map and their name', wren && wren.inMap && wrenN && wren.vision === wrenN.vision && wren.hold === wrenN.hold && afterJoin.explored === before.explored && afterJoin.explored === exN && aSees.blank === true && !aSees.isSample && aSees.toks.includes('Wren') && /^Wren/.test(aLabel), 'token, same as new scene', `blank=${JSON.stringify(wren)} newScene=${JSON.stringify(wrenN)} explored ${before.explored}→${afterJoin.explored} (new scene ${exN}) player=${JSON.stringify({ blank: aSees.blank, s: aSees.isSample, toks: aSees.toks })} label=${aLabel}`, { severity: 'High' });
  errs.push(...dmN.__errs, ...AN.__errs); await pcxN.close(); await ctxN.close();
  // Late joiner after the DM loads the sample: gets the sample
  await menuSample(dm); await wait(dm, 1500);
  const bcx = await L.newContext(b, { ...P, nameWindow: true });
  const B = await L.open(bcx, '#room=' + CODE, 'B');
  await B.waitForSelector('#rp-name-modal.visible', { timeout: 15000 }).catch(() => {});
  const bWin = await B.evaluate(() => document.getElementById('rp-name-modal')?.classList.contains('visible'));
  await typeName(B, 'Kestrel'); await wait(B, 1500);
  const bSees = await st(B); const aNow = await st(A);
  const tvc = await L.newContext(b, P);
  L.check('B10-S5b', 'Sample', 'A DM showing the sample sends it to players: the Room player already in and a late joiner (with the name window) see the Sunken Keep and its visible tokens', bWin && bSees.isSample && bSees.w === 1680 && bSees.toks.includes('Kestrel') && bSees.toks.some(n => /Aldric/.test(n)) && aNow.isSample && aNow.toks.some(n => /Aldric/.test(n)), 'sample to players', `late=${JSON.stringify({ win: bWin, s: bSees.isSample, w: bSees.w, toks: bSees.toks })} A=${JSON.stringify({ s: aNow.isSample, toks: aNow.toks })}`, { severity: 'High' });
  errs.push(...dm.__errs, ...A.__errs, ...B.__errs); await tvc.close(); await bcx.close(); await pcx.close(); await ctx.close();

  // ---------- C4b: a Herobinder hero joining the blank start (Herobinder build, stand-in) ----------
  await ctl('reset');
  ctx = await L.newContext(b, { ...P, viewport: { width: 1440, height: 900 } });
  dm = await ctx.newPage(); dm.__errs = []; dm.on('pageerror', e => dm.__errs.push('CFDM ' + e.message));
  await dm.goto('http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html')); await dm.waitForFunction(() => window.__T && window.__T.State); await wait(dm, 800);
  await dm.evaluate(() => { const T = window.__T; const t = T.TokenManager.makeTokenObject({ type: 'player', name: 'Unseen', x: 105, y: 105 }); t.hidden = true; T.State.tokens.push(t); T.SceneManager.captureCurrentIntoActive(); T.State.hasUnsavedChanges = false; });
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'HERO-4821-K7QM'); await wait(dm, 1200);
  const exB0 = (await st(dm)).explored;
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  await dm.click('#cf-table-name'); await dm.keyboard.type('Blank table'); await dm.click('#cf-create-table'); await wait(dm, 900);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  await ctl('join', { hero: 'h_brin' }); await wait(dm, 5000);
  const brin = await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === 'h_brin'); return t ? { inMap: t.x > 0 && t.y > 0 && t.x < T.State.map.width && t.y < T.State.map.height, vision: t.visionEnabled, hold: t.joinHold || null } : null; });
  const exB = (await st(dm)).explored;
  L.check('B10-C4b', 'Join', 'A Herobinder hero joining the blank start gets a token on the map, and nothing new is explored', brin && brin.inMap && exB === exB0, 'token, no reveal', `brin=${JSON.stringify(brin)} explored ${exB0}→${exB}`);
  errs.push(...dm.__errs); await ctx.close();

  // ---------- S5c: old files and autosaves with the sample still open ----------
  ctx = await L.newContext(b, P);
  dm = await L.open(ctx, '', 'DM');
  await menuSample(dm);
  await dm.evaluate(() => { const T = window.__T; T.State.tokens.push({ ...T.State.tokens.find(t => t.type === 'monster'), id: 'tok_mine', name: 'My Goblin', isSample: false }); });
  const [dl] = await Promise.all([dm.waitForEvent('download'), (async () => { await dm.click('#btn-campaign-menu'); await wait(dm, 200); await dm.click('#btn-menu-save-campaign'); })()]);
  const campPath = L.S + '/runs/b10-sample-campaign.json'; await dl.saveAs(campPath);
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm, 500);
  await dm.close();
  const dmR = await L.open(ctx, '', 'DMR', { keepRestorePrompt: true });
  const pr = await restorePrompt(dmR);
  if (/Restore/.test(pr)) { await dmR.click('#btn-prompt-confirm'); await wait(dmR, 2000); }
  const ra = await st(dmR);
  errs.push(...dmR.__errs); await ctx.close();
  ctx = await L.newContext(b, P);
  dm = await L.open(ctx, '', 'DM');
  await dm.setInputFiles('#session-file-input', campPath); await wait(dm, 1500);
  if (await dm.evaluate(() => document.getElementById('prompt-modal')?.classList.contains('visible'))) { await dm.click('#btn-prompt-confirm'); await wait(dm, 1500); }
  const rc = await st(dm);
  await dm.setInputFiles('#session-file-input', F + 'old-minimal.json'); await wait(dm, 1500);
  if (await dm.evaluate(() => document.getElementById('prompt-modal')?.classList.contains('visible'))) { await dm.click('#btn-prompt-confirm'); await wait(dm, 1500); }
  const ro = await st(dm);
  L.check('B10-S5c', 'Saved', 'An autosave and a campaign file holding the sample (map.isSample) still open as the Sunken Keep on the blank start; an old scene file opens too', /Restore/.test(pr) && ra.isSample && ra.toks.includes('My Goblin') && ra.toks.length === 5 && rc.isSample && rc.toks.length === 5 && rc.obs > 0 && ro.toks.length > 0, 'all open', `autosave=${ra.isSample}/${ra.toks.length} campaign=${rc.isSample}/${rc.toks.length}/${rc.obs} old=${JSON.stringify({ name: ro.name, toks: ro.toks })}`, { severity: 'Critical' });
  errs.push(...dm.__errs); await ctx.close();

  // ---------- C3: importing as the first action ----------
  const firsts = {};
  for (const [kind, file] of [['image', 'map.png'], ['campaign', campPath], ['foundry', F + 'foundry-scene.json']]) {
    for (const start of ['blank', 'sample']) {
      const c = await L.newContext(b, start === 'blank' ? P : {});
      const p = await L.open(c, '', kind + start);
      if (kind === 'image') { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#btn-upload-map')]); await fc.setFiles(F + file); }
      else await p.setInputFiles('#session-file-input', file);
      await wait(p, 1800);
      const prompted = await p.evaluate(() => document.getElementById('prompt-modal')?.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : '');
      if (prompted) { await p.click('#btn-prompt-confirm'); await wait(p, 1500); }
      const s = await st(p);
      firsts[kind + ':' + start] = { prompted, name: s.name, w: s.w, h: s.h, isSample: s.isSample, blank: s.blank, obs: s.obs, lights: s.lights, toks: s.toks.length, pending: await p.evaluate(() => window.__T.State.map.foundryPendingMedia || null) };
      errs.push(...p.__errs); await c.close();
    }
  }
  const fi = firsts;
  const same = (k, f) => JSON.stringify(f(fi[k + ':blank'])) === JSON.stringify(f(fi[k + ':sample']));
  L.check('B10-C3', 'First import', 'Importing as the first action (a map image, a campaign file, a Foundry scene) gives the same result on the blank start as on the sample, with no "Replace Map?" question for the blank', !fi['image:blank'].prompted && fi['image:blank'].w === 1400 && !fi['image:blank'].blank && !fi['image:blank'].isSample && fi['campaign:blank'].isSample && fi['campaign:blank'].toks === 5 && same('foundry', x => [x.w, x.h, x.obs, x.lights, x.pending, x.blank]) && fi['foundry:blank'].obs >= 5 && fi['foundry:blank'].h === 1000, 'same as on the sample', JSON.stringify(fi));

  L.check('B10-E', 'Errors', 'No page errors', errs.length === 0, 'none', errs.slice(0, 5).join(' | '));
  L.save('b10');
  await b.close();
})().catch(e => { console.error(e); L.save('b10'); process.exit(1); });
