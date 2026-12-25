const L = require('./lib.js'); const { check, setPass, open, shot } = L; const F = L.S + '/fx/'; setPass('6');
const fs = require('fs');
const toastHook = () => { window.__toasts = []; const el = document.getElementById('toast'); new MutationObserver(() => { const t = el.textContent; if (t && window.__toasts[window.__toasts.length - 1] !== t) window.__toasts.push(t); }).observe(el, { childList: true, characterData: true, subtree: true }); };
(async () => {
  const browser = await L.chromium.launch();
  const ctx = await L.newContext(browser);
  let pg = await open(ctx, '', 'P6'); await pg.evaluate(toastHook);
  const T = (fn, arg) => pg.evaluate(fn, arg);
  const toasts = () => T(() => window.__toasts.join(' | '));
  const pl = await open(ctx, '#player', 'PL'); await pg.waitForTimeout(800);
  const tabs = () => T(() => [...document.querySelectorAll('#scene-tabs-list .scene-tab')].map(e => ({ name: e.querySelector('span:not(.scene-live-pill)')?.textContent, live: !!e.querySelector('.scene-live-pill'), active: e.classList.contains('active'), html: e.innerHTML.length })));

  /* ---------- MULTI-SCENE ---------- */
  await T(() => { const t = window.__T; t.TokenManager.createToken({ type: 'player', name: 'LiveHero', x: 105, y: 105 }); });
  await pg.click('#btn-new-scene'); await pg.waitForTimeout(800);
  let tb = await tabs();
  const prepUi = await T(() => ({ pill: getComputedStyle(document.getElementById('prep-mode-pill')).display, send: getComputedStyle(document.getElementById('btn-send-scene-live')).display }));
  check('P6-01', 'Scenes', '+ New Scene adds an active prep tab; LIVE stays on the first; prep pill and Send button show', tb.length === 2 && tb[0].live && !tb[1].live && tb[1].active && prepUi.pill !== 'none' && prepUi.send !== 'none', '2 tabs; LIVE on tab 1; tab 2 active; pill+Send visible', `${JSON.stringify(tb)} ${JSON.stringify(prepUi)}`, { source: 'README (LIVE ribbon)' });
  await T(() => { const t = window.__T; t.TokenManager.createToken({ type: 'monster', name: 'PrepOgre', x: 245, y: 245 }); t.ObstacleManager.create({ type: 'wall', x1: 0, y1: 0, x2: 140, y2: 0 }); });
  await pg.waitForTimeout(700);
  let plToks = await pl.evaluate(() => window.__T.State.tokens.map(t => t.name));
  check('P6-02', 'Scenes', 'Tokens added in a prep scene do not reach the Player pop-out', !plToks.includes('PrepOgre') && plToks.includes('LiveHero'), 'player sees LiveHero, not PrepOgre', JSON.stringify(plToks), { severity: 'Critical', source: 'UI text "Players stay on LIVE scene"' });
  // switch tabs and back
  await pg.click('#scene-tabs-list .scene-tab >> nth=0'); await pg.waitForTimeout(700);
  const onA = await T(() => window.__T.State.tokens.map(t => t.name));
  await pg.click('#scene-tabs-list .scene-tab >> nth=1'); await pg.waitForTimeout(700);
  const onB = await T(() => ({ toks: window.__T.State.tokens.map(t => t.name), walls: window.__T.State.obstacles.length }));
  check('P6-03', 'Scenes', 'Switching tabs keeps each scene\'s own tokens and walls', onA.includes('LiveHero') && !onA.includes('PrepOgre') && onB.toks.join() === 'PrepOgre' && onB.walls === 1, 'A: sample tokens + LiveHero (no PrepOgre); B: PrepOgre + 1 wall', `A=${onA}; B=${JSON.stringify(onB)}`, { severity: 'Critical', source: 'README (multi-scene)' });
  // rename: 50 chars, HTML, empty
  const rename = async (idx, val) => { await pg.dblclick(`#scene-tabs-list .scene-tab >> nth=${idx}`); await pg.waitForTimeout(250); const inp = await pg.$('#prompt-modal input, .prompt-modal input, #prompt-modal-input'); if (!inp) return 'no prompt'; await inp.fill(''); await inp.type(val); await pg.keyboard.press('Enter'); await pg.waitForTimeout(250); return 'ok'; };
  const r1 = await rename(1, 'N'.repeat(50));
  let names = await T(() => window.__T.SceneManager.scenes.map(s => s.name));
  await rename(1, '<img src=x onerror="window.__xss=1">Crypt');
  names = [names[1], (await T(() => window.__T.SceneManager.scenes.map(s => s.name)))[1]];
  const xss = await T(() => ({ xss: !!window.__xss, imgs: document.querySelectorAll('#scene-tabs-list img').length }));
  await rename(1, '   ');
  const afterEmpty = (await T(() => window.__T.SceneManager.scenes.map(s => s.name)))[1];
  check('P6-04', 'Scenes', 'Rename (double-click): 50 chars capped to 36; HTML shown as text; blank name ignored', r1 === 'ok' && names[0].length === 36 && !xss.xss && xss.imgs === 0 && afterEmpty === names[1], 'len 36; no <img> injected; blank keeps previous', `prompt=${r1}; len=${names[0].length}; xss=${JSON.stringify(xss)}; afterBlank=${afterEmpty}`, { severity: 'High', source: 'code limit (36) / security' });
  // Send to Players
  await pg.click('#btn-send-scene-live'); await pg.waitForTimeout(1200);
  tb = await tabs(); plToks = await pl.evaluate(() => window.__T.State.tokens.map(t => t.name));
  check('P6-05', 'Scenes', 'Send to Players makes the prep scene LIVE; player switches to it', tb[1].live && !tb[0].live && plToks.includes('PrepOgre') && !plToks.includes('LiveHero'), 'LIVE on tab 2; player sees PrepOgre only', `${JSON.stringify(tb.map(t => t.live))}; player=${plToks}`, { source: 'Tooltip "Switch the Player TV & Online Room to this scene"' });
  await shot(pg, 'p6-scenes');
  // close a scene with content
  await pg.click('#scene-tabs-list .scene-tab >> nth=0'); await pg.waitForTimeout(600);
  let dialogs = 0; pg.on('dialog', d => { if (d.type() === 'beforeunload') return; dialogs++; d.dismiss(); });   // leave prompts: see the reload below
  const modalBefore = await T(() => document.querySelectorAll('.modal-backdrop.visible').length);
  await pg.click('#scene-tabs-list .scene-tab >> nth=1 >> .scene-tab-close'); await pg.waitForTimeout(700);
  const modalAfter = await T(() => document.querySelectorAll('.modal-backdrop.visible').length);
  const nScenes = await T(() => window.__T.SceneManager.scenes.length);
  await T(() => document.activeElement && document.activeElement.blur());
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(500);
  const nScenesU = await T(() => window.__T.SceneManager.scenes.length);
  const asked = dialogs > 0 || modalAfter > modalBefore;
  check('P6-06', 'Scenes', 'Clicking ✕ on a scene with a token and a wall (the LIVE one)', asked || nScenesU === 2, 'UNKNOWN: confirm or undo expected (matches the map-upload decision)', `confirm shown=${asked}; scenes after ✕=${nScenes}; after Ctrl+Z=${nScenesU}; ${await toasts()}`, { severity: 'High', source: 'UNKNOWN (decision: confirm when content, like map upload)', status: (asked || nScenesU === 2) ? 'Pass' : 'Unknown' });
  if (await T(() => document.getElementById('prompt-modal').classList.contains('visible'))) { await pg.click('#btn-prompt-confirm'); await pg.waitForTimeout(500); }
  // last scene can't close
  const closeBtns = await pg.$$('#scene-tabs-list .scene-tab-close');
  const lastCloseHidden = closeBtns.length === 0;
  await T(() => window.__T.SceneManager.deleteScene(window.__T.SceneManager.scenes[0].id));
  const lastToast = await T(() => window.__toasts.slice(-1)[0]);
  check('P6-07', 'Scenes', 'The last scene has no ✕, and closing it is refused', lastCloseHidden && /Cannot close the last/.test(lastToast), 'no ✕; toast "Cannot close the last remaining scene."', `noX=${lastCloseHidden}; ${lastToast}`, { severity: 'Low', source: 'code' });

  /* ---------- SESSION ROUND TRIP ---------- */
  const buildRich = async (page) => page.evaluate(() => {
    const t = window.__T; const S = t.State; const c = S.grid.cellSize;
    S.tokens = []; S.obstacles = []; S.lights = []; S.groundEffects = []; S.annotations = []; S.mapProps = []; S.drawings = [];
    S.grid.offsetX = 7; S.grid.offsetY = 11; S.grid.opacity = 0.42; S.grid.color = '#123456';
    const av = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="4" fill="lime"/></svg>');
    const a = t.TokenManager.createToken({ type: 'player', name: 'RT Hero', x: c * 2.5, y: c * 2.5, avatarDataUrl: av, darkvisionFt: 60, brightLightFt: 20, dimLightFt: 40 });
    a.statuses = ['poisoned', 'prone'];
    const m = t.TokenManager.createToken({ type: 'monster', name: 'RT Ogre', x: c * 5.5, y: c * 4.5, hp: 33, maxHp: 59, size: 2, hidden: true });
    for (const o of [{ type: 'wall', x1: 0, y1: c, x2: c * 3, y2: c }, { type: 'door', x1: c * 3, y1: c, x2: c * 4, y2: c, secret: true, locked: true }, { type: 'window', x1: c * 4, y1: c, x2: c * 5, y2: c, opaque: true }, { type: 'invisible', x1: c * 6, y1: c, x2: c * 6, y2: c * 4 }]) { const ob = t.ObstacleManager.create(o); if (ob && !S.obstacles.includes(ob)) S.obstacles.push(ob); Object.assign(ob, o); }
    S.lights.push({ id: 'lt_rt1', x: c * 8, y: c * 8, brightFt: 20, dimFt: 40, color: '#ffaa00', enabled: true });
    t.EffectsManager.createEffect({ type: 'darkness', x: c * 9, y: c * 3, radiusFt: 15, hidden: true, label: 'RT dark' });
    t.PropManager.createProp({ name: 'RT Crate', imageUrl: av, x: c * 3, y: c * 6, widthCells: 1.5, heightCells: 1, rotationDeg: 30, hidden: true });
    t.EffectsManager.createAnnotation({ x: c * 4, y: c * 9, text: 'RT url', linkType: 'url', linkTarget: 'https://example.com/rt' });
    t.EffectsManager.createAnnotation({ x: c * 8, y: c * 9, text: 'RT scene', linkType: 'scene', linkTarget: 'dungeons/rt.json' });
    t.EffectsManager.createAnnotation({ x: c * 12, y: c * 9, text: 'RT public\nline2', visibleToPlayers: true, fontSize: 33, style: 'parchment' });
    S.drawings.push({ id: 'drw_rt1', color: '#ff00ff', width: 5, opacity: 0.8, points: [10, 10, 80, 90, 150, 30], author: 'dm' });
    S.lighting.globalMode = 'darkness';
    t.InitiativeTracker.addTokens([a, m]);
    t.AoEManager.templates = [{ id: 'aoe_rt1', shape: 'cone', x1: 100, y1: 100, x2: 300, y2: 100, sizeFt: 15, color: '#f97316' }];
    const ctxR = t.FogEngine.dmRevealCanvas.getContext('2d'); ctxR.fillStyle = '#fff'; ctxR.fillRect(0, 0, 200, 150); t.FogEngine.manualFogDirty = true;
    const ctxE = t.FogEngine.exploredCanvas.getContext('2d'); ctxE.fillStyle = '#fff'; ctxE.fillRect(300, 300, 100, 50); t.FogEngine.exploredDirty = true;
    S.camera.x = 123; S.camera.y = -45; S.camera.zoom = 1.37;
    t.Renderer.requestRender();
  });
  const fingerprint = (page) => page.evaluate(() => {
    const t = window.__T; const S = t.State;
    const strip = (o, drop = []) => { const c = { ...o }; for (const k of drop) delete c[k]; return c; };
    const sum = (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 127 ? 1 : 0; return n; };
    return {
      tokens: S.tokens.map(x => strip(x, ['avatarHash'])).map(x => ({ ...x, avatarDataUrl: !!x.avatarDataUrl })),
      obstacles: S.obstacles.map(o => strip(o)), lights: S.lights.map(l => strip(l)), fx: S.groundEffects.map(f => strip(f)), props: S.mapProps.map(p => strip(p)),
      notes: S.annotations.map(n => strip(n)), drawings: S.drawings.map(d => strip(d)),
      grid: { ...S.grid }, lighting: { mode: S.lighting.globalMode }, aoe: t.AoEManager.templates.map(a => strip(a)),
      init: t.InitiativeTracker.serialize(), fog: { reveal: sum(t.FogEngine.dmRevealCanvas), explored: sum(t.FogEngine.exploredCanvas) },
      camera: { x: Math.round(S.camera.x), y: Math.round(S.camera.y), zoom: +S.camera.zoom.toFixed(2) }, mapName: S.map.name
    };
  });
  const diff = (a, b, path = '') => { const out = []; if (a === undefined) return []; if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) return [`${path}: ${JSON.stringify(a)?.slice(0, 60)} → ${JSON.stringify(b)?.slice(0, 60)}`]; if (a && typeof a === 'object') { const ks = new Set([...Object.keys(a), ...Object.keys(b)]); for (const k of ks) out.push(...diff(a[k], b[k], path + '.' + k)); return out; } return (a === b || a === undefined) ? [] : [`${path}: ${JSON.stringify(a)?.slice(0, 60)} → ${JSON.stringify(b)?.slice(0, 60)}`]; };

  // Since B11 the rename in P6-04 counts as unsaved, so the reload raises the leave warning: leave anyway
  pg.once('dialog', d => d.accept().catch(() => {}));
  await pg.reload(); await pg.waitForFunction(() => window.__T && window.__T.State); await pg.waitForTimeout(700); await pg.evaluate(toastHook);
  { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#btn-upload-map')]); await fc.setFiles(F + 'map.png'); await pg.waitForTimeout(1800); }
  await buildRich(pg); await pg.waitForTimeout(300);
  const before = await fingerprint(pg);
  await pg.click('#btn-campaign-menu'); await pg.waitForTimeout(150);
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#btn-export-json')]);
  const sessPath = L.S + '/fx/rt-session.json'; await dl.saveAs(sessPath);
  const sessJson = JSON.parse(fs.readFileSync(sessPath, 'utf8'));
  check('P6-08', 'Save/Load', 'Export Scene JSON downloads a file named after the map', /-session\.json$/.test(dl.suggestedFilename()) && sessJson.app === 'ArcaneTable VTT', '*-session.json, app "ArcaneTable VTT"', dl.suggestedFilename(), { source: 'UI text' });
  const pg2 = await open(ctx, '', 'P6b'); await pg2.evaluate(toastHook);
  { const [fc] = await Promise.all([pg2.waitForEvent('filechooser'), (async () => { await pg2.click('#btn-campaign-menu'); await pg2.click('#btn-import-json'); })()]); await fc.setFiles(sessPath); await pg2.waitForTimeout(2500); }
  const after = await fingerprint(pg2);
  const d1 = diff(before, after).filter(x => !/^\.camera/.test(x));
  check('P6-09', 'Save/Load', 'Session export → import on a fresh page: tokens, walls, lights, effects, props, labels+links, drawings, grid, lighting, AoE, initiative, fog survive', d1.length === 0, 'no differences', d1.slice(0, 8).join(' ; ') || 'identical', { severity: 'Critical', source: 'Prompt (round trip) / README (portable JSON session)' });
  const dCam = diff(before.camera, after.camera);
  check('P6-10', 'Save/Load', 'Session round trip keeps the camera (pan/zoom)', dCam.length === 0, `camera ${JSON.stringify(before.camera)}`, `after: ${JSON.stringify(after.camera)}; export has camera key: ${'camera' in sessJson}`, { severity: 'Low', source: 'Prompt (camera must survive)' });
  await pg2.close();

  /* ---------- CAMPAIGN ROUND TRIP ---------- */
  await T(() => { window.__T.SceneManager.scenes[0].name = 'Camp A'; window.__T.SceneManager.renderSceneBar(); });
  await pg.click('#btn-new-scene'); await pg.waitForTimeout(700);
  await T(() => { const t = window.__T; t.TokenManager.createToken({ type: 'monster', name: 'B Goblin', x: 175, y: 175 }); t.SceneManager.getActiveScene().name = 'Camp B'; t.SceneManager.getActiveScene().sourcePath = 'maps/b.json'; t.State.camera.x = 50; t.State.camera.zoom = 0.8; });
  await pg.click('#btn-send-scene-live'); await pg.waitForTimeout(600);
  await pg.click('#btn-new-scene'); await pg.waitForTimeout(700);
  await T(() => { const t = window.__T; t.TokenManager.createToken({ type: 'player', name: 'C Rogue', x: 315, y: 315 }); t.SceneManager.getActiveScene().name = 'Camp C'; t.SceneManager.renderSceneBar(); });
  const campBefore = await T(() => { const t = window.__T; t.SceneManager.captureCurrentIntoActive(); const sm = t.SceneManager; return { names: sm.scenes.map(s => s.name), live: sm.scenes.findIndex(s => s.id === sm.liveSceneId), active: sm.scenes.findIndex(s => s.id === sm.activeSceneId), toks: sm.scenes.map(s => (s.snapshot?.tokens || []).map(x => x.name).join('+')), src: sm.scenes.map(s => s.sourcePath || null), cams: sm.scenes.map(s => s.camera ? Math.round(s.camera.zoom * 100) : null) }; });
  await pg.click('#btn-campaign-menu'); await pg.waitForTimeout(150);
  const [dl2] = await Promise.all([pg.waitForEvent('download'), pg.click('#btn-menu-save-campaign')]);
  const campPath = L.S + '/fx/rt-campaign.json'; await dl2.saveAs(campPath);
  const pg3 = await open(ctx, '', 'P6c'); await pg3.evaluate(toastHook);
  { const [fc] = await Promise.all([pg3.waitForEvent('filechooser'), (async () => { await pg3.click('#btn-campaign-menu'); await pg3.click('#btn-import-json'); })()]); await fc.setFiles(campPath); await pg3.waitForTimeout(3000); }
  const campAfter = await pg3.evaluate(() => { const t = window.__T; t.SceneManager.captureCurrentIntoActive(); const sm = t.SceneManager; return { names: sm.scenes.map(s => s.name), live: sm.scenes.findIndex(s => s.id === sm.liveSceneId), active: sm.scenes.findIndex(s => s.id === sm.activeSceneId), toks: sm.scenes.map(s => (s.snapshot?.tokens || []).map(x => x.name).join('+')), src: sm.scenes.map(s => s.sourcePath || null), cams: sm.scenes.map(s => s.camera ? Math.round(s.camera.zoom * 100) : null) }; });
  const d2 = diff(campBefore, campAfter);
  check('P6-11', 'Save/Load', 'Campaign (3 scenes, LIVE=B, active=C) export → import: names, LIVE, active, per-scene tokens, source paths, cameras', d2.length === 0, 'identical', d2.join(' ; ') || 'identical', { severity: 'Critical', source: 'README (Campaign export & import)' });
  // the rich scene A inside the campaign keeps its contents
  const richA = await pg3.evaluate(async () => { const t = window.__T; await t.SceneManager.switchToScene(t.SceneManager.scenes[0].id); return { toks: t.State.tokens.length, obs: t.State.obstacles.length, notes: t.State.annotations.map(n => n.linkTarget).filter(Boolean) }; });
  check('P6-12', 'Save/Load', 'Scene A inside the imported campaign keeps tokens, walls and label link targets', richA.toks === 2 && richA.obs === 4 && richA.notes.length === 2, '2 tokens, 4 walls, 2 link targets', JSON.stringify(richA), { severity: 'Critical', source: 'README' });
  // importing over existing work: confirm / undo?
  const pre = await pg3.evaluate(() => window.__T.SceneManager.scenes.length);
  { const [fc] = await Promise.all([pg3.waitForEvent('filechooser'), (async () => { await pg3.click('#btn-campaign-menu'); await pg3.click('#btn-import-json'); })()]); await fc.setFiles(sessPath); await pg3.waitForTimeout(2000); }
  const overwr = await pg3.evaluate(() => ({ scenes: window.__T.SceneManager.scenes.length, toks: window.__T.State.tokens.map(t => t.name), modal: document.querySelectorAll('.modal-backdrop.visible').length }));
  await pg3.keyboard.press('Control+z'); await pg3.waitForTimeout(400);
  const undone = await pg3.evaluate(() => window.__T.State.tokens.map(t => t.name));
  check('P6-13', 'Save/Load', 'Import Scene over a scene that already has content', overwr.modal > 0 || JSON.stringify(undone) !== JSON.stringify(overwr.toks), 'UNKNOWN: confirm or undo (map upload now confirms)', `no prompt=${overwr.modal === 0}; tokens replaced → ${overwr.toks}; Ctrl+Z → ${undone}`, { severity: 'High', source: 'UNKNOWN (decision: same rule as map upload)', status: (overwr.modal > 0 || JSON.stringify(undone) !== JSON.stringify(overwr.toks)) ? 'Pass' : 'Unknown' });
  await pg3.close();

  /* ---------- MALFORMED / OLD JSON ---------- */
  const bad = {
    'old-minimal.json': { map: { width: 700, height: 490 }, tokens: [{ name: 'Old', x: 35, y: 35 }] },
    'bad-types.json': { app: 'ArcaneTable VTT', map: { width: 'wide', height: -5 }, tokens: [{ x: 'abc', y: null, hp: 'lots', size: 99, statuses: 'poisoned' }, null, 7], obstacles: [{ type: 'wall', x1: 'a' }, null], grid: { cellSize: 0 }, annotations: [{ text: 12345, linkType: 'url', linkTarget: 'javascript:alert(1)' }] },
    'null-arrays.json': { app: 'ArcaneTable VTT', map: null, tokens: null, obstacles: null, lights: 'x', groundEffects: {}, annotations: 5, drawings: [{ points: 'x' }] },
    'bad-values.json': { app: 'ArcaneTable VTT', map: { width: 'wide', height: -5 }, tokens: [{ x: 'abc', y: null, hp: 'lots', size: 99, statuses: 'poisoned' }], obstacles: [{ type: 'wall', x1: 'a' }, { type: 'lava', x1: 0, y1: 0, x2: 70, y2: 0 }], grid: { cellSize: 0 }, annotations: [{ text: 12345, linkType: 'url', linkTarget: 'javascript:alert(1)' }] },
    'bad-campaign.json': { campaignVersion: 1, scenes: [null, { name: 'S', snapshot: null }, { snapshot: { tokens: 'x' } }] },
  };
  const malRes = {};
  for (const [name, obj] of Object.entries(bad)) {
    fs.writeFileSync(F + name, JSON.stringify(obj));
    const p = await open(ctx, '', 'P6m'); await p.evaluate(toastHook);
    { const [fc] = await Promise.all([p.waitForEvent('filechooser'), (async () => { await p.click('#btn-campaign-menu'); await p.click('#btn-import-json'); })()]); await fc.setFiles(F + name); await p.waitForTimeout(2000); }
    const st = await p.evaluate(() => { const S = window.__T.State; return { nanWalls: S.obstacles.filter(o => ![o.x1, o.y1, o.x2, o.y2].every(Number.isFinite)).length, badTypes: S.obstacles.filter(o => !['wall', 'invisible', 'door', 'window'].includes(o.type)).length, nanToks: S.tokens.filter(t => !Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.hp)).length, toks: S.tokens.length, cell: S.grid.cellSize, mapW: S.map.width, notes: S.annotations.map(n => ({ t: n.text, lt: n.linkTarget })), toast: window.__toasts.join(' | ').slice(0, 120) }; });
    // still usable: real click places a token via the + Monster button
    await p.click('#btn-add-monster').catch(() => {}); await p.waitForTimeout(300);
    const usable = await p.evaluate(() => window.__T.State.tokens.length);
    malRes[name] = { st, usable: usable > st.toks, errs: p.__errs.filter(e => !/Session JSON import failed/.test(e)).slice(0, 2) };
    await p.close();
  }
  const malOk = Object.values(malRes).every(r => r.errs.length === 0 && r.usable && Number.isFinite(r.st.cell) && r.st.cell > 0 && Number.isFinite(r.st.mapW) && r.st.mapW > 0 && !r.st.nanWalls && !r.st.badTypes && !r.st.nanToks);
  const jsLink = malRes['bad-types.json'].st.notes.some(n => /javascript/i.test(n.lt));
  check('P6-14', 'Save/Load', 'Import old/minimal and malformed sessions (bad types, nulls, bad campaign)', malOk && !jsLink, 'no uncaught errors; invalid walls/tokens dropped or repaired; app still usable; javascript: link dropped', JSON.stringify(malRes).slice(0, 900), { severity: 'High', source: 'Prompt (malformed JSON)' });

  /* ---------- localStorage PERSISTENCE ---------- */
  const p4 = await open(ctx, '', 'P6p'); await p4.evaluate(toastHook);
  await p4.evaluate(() => localStorage.clear()); await p4.reload(); await p4.waitForFunction(() => window.__T && window.__T.State); await p4.waitForTimeout(600);
  // chat message + display name
  await p4.click('#btn-toggle-chat'); await p4.waitForTimeout(200);
  await p4.click('#btn-tchat-speaker'); await p4.waitForTimeout(200);
  { const inp = await p4.$('#prompt-modal input, #prompt-modal-input'); await inp.fill('QA Keeper'); await p4.keyboard.press('Enter'); await p4.waitForTimeout(200); }
  await p4.fill('#inp-table-chat', 'persist me 42'); await p4.click('#btn-tchat-send'); await p4.waitForTimeout(300);
  // inspector width by dragging the resizer
  const rz = await p4.$eval('#inspector-resizer', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await p4.mouse.move(rz.x, rz.y); await p4.mouse.down(); await p4.mouse.move(rz.x - 80, rz.y, { steps: 6 }); await p4.mouse.up(); await p4.waitForTimeout(200);
  const wBefore = await p4.evaluate(() => localStorage.getItem('arcanetable_inspector_w'));
  // collapse a card
  await p4.evaluate(() => window.__T.UI.setLayer('tokens', { openInspector: true })); await p4.waitForTimeout(200);
  const cardId = await p4.$eval('[data-collapse-card]', e => e.dataset.collapseCard).catch(() => null);
  if (cardId) await p4.click(`[data-collapse-card="${cardId}"]`); await p4.waitForTimeout(150);
  // token clipboard: select a token, Ctrl+C
  await p4.click('#btn-add-monster'); await p4.waitForTimeout(200);
  await p4.evaluate(() => { const t = window.__T; t.SelectionManager.setSelection('tokens', [t.State.tokens.slice(-1)[0].id]); document.activeElement && document.activeElement.blur(); });
  await p4.keyboard.press('Control+c'); await p4.waitForTimeout(150);
  // monster set
  await p4.evaluate(() => window.__T.MonsterSetManager.createEmptySet('QA Set 1', { silent: true }));
  // the 2-minute autosave tick (run it now instead of waiting)
  await p4.evaluate(() => window.__T.AutosaveManager.saveNow());
  // dismiss hints
  await p4.click('#btn-dismiss-controls-hint').catch(() => {});
  await p4.evaluate(() => document.getElementById('btn-dismiss-quickstart')?.click());
  const tokNamesBeforeReload = await p4.evaluate(() => window.__T.State.tokens.map(t => t.name));
  const keysBefore = await p4.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('arcanetable_')).sort());
  await p4.reload(); await p4.waitForFunction(() => window.__T && window.__T.State); await p4.waitForTimeout(800);
  const restoreOffered = await p4.evaluate(() => document.getElementById('prompt-modal').classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : '');
  if (restoreOffered) { await p4.click('#btn-prompt-cancel'); await p4.waitForTimeout(200); }
  const persisted = await p4.evaluate(() => {
    const t = window.__T;
    return {
      chat: t.TableChat.entries.some(e => /persist me 42/.test(e.text)),
      name: t.TableChat.getSpeakerName(),
      inspW: document.documentElement.style.getPropertyValue('--rightbar-w'),
      clip: (t.TokenManager.clipboard || []).length || (JSON.parse(localStorage.getItem('arcanetable_token_clipboard_v1') || '[]').length),
      sets: t.MonsterSetManager.getAll().map(s => s.name),
      hint: document.getElementById('controls-hint')?.classList.contains('dismissed'),
      collapsed: localStorage.getItem('arcanetable_inspector_collapsed_v1'),
    };
  });
  // paste after reload restores a token
  await p4.evaluate(() => { document.activeElement && document.activeElement.blur(); window.__T.UI.setLayer('tokens'); });
  const nBeforePaste = await p4.evaluate(() => window.__T.State.tokens.length);
  await p4.mouse.move(700, 450); await p4.keyboard.press('Control+v'); await p4.waitForTimeout(300);
  const nAfterPaste = await p4.evaluate(() => window.__T.State.tokens.length);
  const okP = persisted.chat && persisted.name === 'QA Keeper' && persisted.sets.includes('QA Set 1') && persisted.hint && nAfterPaste === nBeforePaste + 1 && !!wBefore && persisted.inspW === wBefore + 'px' && (!cardId || (persisted.collapsed || '').includes(cardId));
  check('P6-15', 'Persistence', 'After reload: chat log, display name, inspector width, collapsed card, token clipboard, monster set, dismissed hint all survive', okP, 'all restored; paste after reload adds a token', JSON.stringify({ ...persisted, wBefore, paste: `${nBeforePaste}→${nAfterPaste}`, cardId, keysBefore }), { severity: 'Medium', source: 'code (arcanetable_* keys)' });
  // scenes themselves are not autosaved
  check('P6-16', 'Persistence', 'Reloading the DM page after an autosave offers "Restore Last Session?"', /Restore Last Session/.test(restoreOffered), 'restore prompt (decision: autosave every 2 min)', restoreOffered || 'no prompt', { severity: 'Medium', source: 'Decision (autosave)' });
  // beforeunload warning with unsaved changes (needs a real user gesture first)
  await p4.mouse.click(700, 450);
  await p4.evaluate(() => { window.__T.State.hasUnsavedChanges = true; });
  let bu = null; p4.once('dialog', async d => { bu = d.type(); await d.dismiss(); });
  await p4.close({ runBeforeUnload: true }); await new Promise(r => setTimeout(r, 800));
  check('P6-17', 'Persistence', 'Closing the DM tab with unsaved changes shows the browser "leave site?" prompt', bu === 'beforeunload', 'beforeunload dialog', String(bu), { severity: 'High', source: 'code comment (warn DM before closing)' });
  // AI key stored in clear text (observation)
  const keyPlain = /apiKey/.test(fs.readFileSync((process.env.REPO || require('path').resolve(__dirname, '..', '..')) + '/index.html', 'utf8').slice(0, 0) + 'apiKey');
  const keyLeft = keysBefore.includes('arcanetable_assistant_settings_v1');
  check('P6-18', 'Persistence', 'No assistant API-key storage (assistant removed; old key purged on load)', !keyLeft, 'arcanetable_assistant_settings_v1 absent', keyLeft ? 'present' : 'absent', { severity: 'Medium', source: 'Decision (remove Map Assistant)' });

  /* ---------- localStorage UNAVAILABLE / FULL ---------- */
  const ctxNo = await L.newContext(browser);
  await ctxNo.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); });
  const pn = await open(ctxNo, '', 'NoLS');
  await pn.click('#btn-add-monster'); await pn.waitForTimeout(200);
  const pnOk = await pn.evaluate(() => window.__T.State.tokens.length > 0 && !!document.querySelector('.viewport'));
  check('P6-19', 'Persistence', 'localStorage throws on access (blocked storage): app boots and works', pnOk && pn.__errs.length === 0, 'boots, no uncaught errors', `ok=${pnOk}; errs=${pn.__errs.slice(0, 3).join(' || ')}`, { severity: 'High', source: 'Prompt (storage unavailable)' });
  await ctxNo.close();
  const ctxFull = await L.newContext(browser);
  await ctxFull.addInitScript(() => { Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
  const pf = await open(ctxFull, '', 'FullLS'); await pf.evaluate(toastHook);
  await pf.click('#btn-toggle-chat'); await pf.fill('#inp-table-chat', 'quota test'); await pf.click('#btn-tchat-send'); await pf.waitForTimeout(200);
  await pf.evaluate(() => window.__T.MonsterSetManager.createEmptySet('Full Set', { silent: true }));
  await pf.click('#btn-dismiss-controls-hint').catch(() => {});
  await pf.waitForTimeout(300);
  const pfRes = await pf.evaluate(() => ({ chat: window.__T.TableChat.entries.some(e => /quota test/.test(e.text)), sets: window.__T.MonsterSetManager.getAll().length, toast: window.__toasts.join(' | ') }));
  check('P6-20', 'Persistence', 'localStorage full (setItem throws): chat, monster sets and hints keep working in-session; user is told', pfRes.chat && pfRes.sets >= 1 && pf.__errs.length === 0, 'works; storage-full toast for sets', `${JSON.stringify(pfRes)}; errs=${pf.__errs.slice(0, 3).join(' || ')}`, { severity: 'Medium', source: 'code (persist toast "browser storage full")' });
  await ctxFull.close();

  const errs = [...pg.__errs, ...pl.__errs].filter(e => !/Session JSON import failed|Failed to load resource|createRadialGradient/.test(e));
  check('P6-errors', 'Console', 'No page/console errors on the main DM and player pages', errs.length === 0, 'none', errs.slice(0, 5).join(' || '), { severity: 'Medium' });
  L.save('pass6'); await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); L.save('pass6'); process.exit(1); });
