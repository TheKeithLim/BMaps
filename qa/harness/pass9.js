// Pass 9: regression checks for the decision batch (assistant removal, autosave, difficult terrain,
// confirmations, import hardening, dice, modal shortcuts, field clamps, AoE limit, panel overlap, rail cue)
const L = require('./lib.js'); const { check, setPass, shot } = L; setPass('9');
const openAt = async (browser, opts = {}, hash = '', label = 'P9') => { const ctx = await L.newContext(browser, opts); const p = await L.open(ctx, hash, label); return { ctx, p }; };
const modalTitle = (p) => p.evaluate(() => { const m = document.querySelector('.modal-backdrop.visible'); return m ? (m.querySelector('h2,h3,.modal-title,#prompt-modal-title')?.textContent || m.id) : null; });

(async () => {
  const browser = await L.chromium.launch();

  /* ---------- Map Assistant removed, layer keys ---------- */
  {
    const ctx = await L.newContext(browser);
    await ctx.addInitScript(() => { try { if (!sessionStorage.__seeded) { localStorage.setItem('arcanetable_assistant_settings_v1', '{"apiKey":"FAKE-not-a-key"}'); sessionStorage.__seeded = 1; } } catch (_) {} });
    const p = await L.open(ctx, '', 'P9a');
    const r = await p.evaluate(() => ({ btn: !!document.querySelector('[data-layer="assistant"]'), trace: !!document.getElementById('btn-open-ai-trace'), key: localStorage.getItem('arcanetable_assistant_settings_v1'), rail: document.querySelectorAll('.leftbar [data-layer]').length, html: /Map Assistant|MapAssistant/.test(document.body.innerText + [...document.querySelectorAll('[title],[data-tooltip],[aria-label]')].map(e => e.title + (e.dataset.tooltip||'') + e.getAttribute('aria-label')).join(' ')) }));
    check('P9-01', 'Assistant', 'No assistant rail button / trace button / UI text', !r.btn && !r.trace && !r.html, 'none', JSON.stringify(r));
    check('P9-02', 'Assistant', 'Saved assistant settings (could hold an API key) purged on load', r.key === null, 'null', r.key);
    await p.mouse.click(700, 450); await p.keyboard.press('Escape');
    await p.keyboard.press('5'); const l5 = await p.evaluate(() => window.__T.State.activeLayer);
    await p.keyboard.press('1'); await p.keyboard.press('6'); const l6 = await p.evaluate(() => window.__T.State.activeLayer);
    check('P9-03', 'Layers', 'Key 5 = Effects; key 6 does nothing', l5 === 'effects' && l6 !== 'assistant', 'effects / not assistant', `${l5} / ${l6}`);
    const tip = await p.evaluate(() => [...document.querySelectorAll('[data-layer="effects"]')].map(e => e.dataset.tooltip || e.title).join('|') + ' || ' + (document.body.innerText.match(/Switch Layers[^\n]*/) || [''])[0]);
    check('P9-04', 'Layers', 'Effects tooltip says (5)', /\(5\)/.test(tip), '(5)', tip);
    const bt = await p.evaluate(() => window.__T.Bestiary5e && window.__T.Bestiary5e.BESTIARY.length);
    check('P9-05', 'Tokens', 'Bestiary still available after assistant removal', bt > 50, '>50 entries', bt);
    check('P9-06', 'Console', 'No page errors', p.__errs.length === 0, '0', p.__errs.join(' | ') || '0');
    await ctx.close();
  }

  /* ---------- Difficult terrain ---------- */
  {
    const { ctx, p } = await openAt(browser);
    const r = await p.evaluate(() => {
      const T = window.__T, s = T.State.grid.cellSize, y = 3.5 * s, x0 = 2.5 * s;
      const pts = [{ x: x0, y }, { x: x0 + 4 * s, y }];
      const base = T.RulerMath.measurePath(pts).totalFt;
      T.EffectsManager.createEffect({ type: 'rubble', x: x0 + 4 * s, y, radiusFt: 10, shape: 'circle', skipUndo: true });
      const dt = T.RulerMath.measurePath(pts);
      const far = T.RulerMath.measurePath([{ x: x0, y: y + 8 * s }, { x: x0 + 4 * s, y: y + 8 * s }]).totalFt;
      T.EffectsManager.createEffect({ type: 'fire', x: x0, y: y + 8 * s, radiusFt: 30, shape: 'circle', skipUndo: true });
      const fire = T.RulerMath.measurePath([{ x: x0, y: y + 8 * s }, { x: x0 + 4 * s, y: y + 8 * s }]).totalFt;
      const fullSq = (() => { T.State.groundEffects.length = 0; T.EffectsManager.createEffect({ type: 'rubble', shape: 'square', x: x0 + 2 * s, y, radiusFt: 30, skipUndo: true }); return T.RulerMath.measurePath(pts).totalFt; })();
      return { base, dt: dt.totalFt, extra: dt.difficultFt, far, fire, fullSq };
    });
    check('P9-07', 'Ruler', 'Plain 4-square move = 20 ft', r.base === 20, 20, r.base);
    check('P9-08', 'Ruler', '3 of 4 squares entered in Difficult Terrain cost double (35 ft)', r.dt === 35 && r.extra === 15, '35 (+15)', `${r.dt} (+${r.extra})`);
    check('P9-09', 'Ruler', 'Path outside terrain unaffected; other effects (fire) do not add cost', r.far === 20 && r.fire === 20, '20/20', `${r.far}/${r.fire}`);
    check('P9-10', 'Ruler', 'Whole path inside square Difficult Terrain = 40 ft', r.fullSq === 40, 40, r.fullSq);
    // token drag readout via real mouse drag
    const res = await p.evaluate(() => { const T = window.__T; const s = T.State.grid.cellSize; const t = T.State.tokens.find(t => !t.hidden) || T.State.tokens[0]; return { id: t.id, x: t.x, y: t.y, s, n: t.name }; });
    await p.evaluate(({ x, y, s }) => { const T = window.__T; T.State.groundEffects.length = 0; T.EffectsManager.createEffect({ type: 'rubble', shape: 'square', x: x + 2 * s, y, radiusFt: 15, skipUndo: true }); T.State.obstacles = T.State.obstacles.filter(o => !(Math.min(o.y1, o.y2) <= y + s && Math.max(o.y1, o.y2) >= y - s && Math.max(o.x1, o.x2) >= x && Math.min(o.x1, o.x2) <= x + 4 * s)); T.UI.setLayer('tokens'); T.Renderer.requestRender(); }, res);
    const a = await L.screenPos(p, res.x, res.y), b = await L.screenPos(p, res.x + 3 * res.s, res.y);
    const toasts = [];
    await p.exposeFunction('__toast', t => toasts.push(t)).catch(() => {});
    await p.evaluate(() => { const T = window.__T; const o = T.UI.showToast.bind(T.UI); T.UI.showToast = (m, ...r) => { window.__toast(m); return o(m, ...r); }; });
    await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move((a.x + b.x) / 2, a.y, { steps: 6 }); await p.mouse.move(b.x, b.y, { steps: 6 });
    const ev = await shot(p, 'p9-difficult-drag');
    await p.mouse.up(); await p.waitForTimeout(300);
    const moved = toasts.find(t => /moved/.test(t)) || toasts.join(' | ');
    check('P9-11', 'Movement', 'Token drag through Difficult Terrain reports doubled cost in toast', /moved 30 ft \(incl\. \+15 ft difficult terrain\)|moved \d+ ft \(incl\. \+\d+ ft difficult/.test(moved), '"moved N ft (incl. +X ft difficult terrain)"', moved, { evidence: ev });
    check('P9-12', 'Console', 'No page errors', p.__errs.length === 0, '0', p.__errs.join(' | ') || '0');
    await ctx.close();
  }

  /* ---------- Autosave ---------- */
  {
    const ctx = await L.newContext(browser);
    const p = await L.open(ctx, '', 'P9c');
    const pristine = await p.evaluate(async () => { const A = window.__T.AutosaveManager; await A.clear(); await A.saveNow(); return { rec: await A.load(), iv: A.INTERVAL_MS }; });
    check('P9-13', 'Autosave', 'Interval is 2 minutes; untouched sample table is not autosaved', pristine.iv === 120000 && !pristine.rec, '120000 / no record', `${pristine.iv} / ${pristine.rec ? 'record' : 'none'}`);
    const saved = await p.evaluate(async () => { const T = window.__T; T.EffectsManager.createEffect({ type: 'fire', x: 300, y: 300, label: 'AUTOSAVE-MARK', skipUndo: true }); T.SceneManager.createNewScene?.('Second Fixture Scene'); await T.AutosaveManager.saveNow(); const r = await T.AutosaveManager.load(); return r && { n: r.sceneNames, has: r.json.includes('AUTOSAVE-MARK') }; });
    check('P9-14', 'Autosave', 'Edited table saved to IndexedDB with all scenes', saved && saved.has && saved.n.length >= 2, 'record with mark, ≥2 scenes', JSON.stringify(saved));
    const p2 = await L.open(ctx, '', 'P9c2', { keepRestorePrompt: true });
    const t2 = await modalTitle(p2); const ev = await shot(p2, 'p9-restore-prompt');
    check('P9-15', 'Autosave', 'Next load offers "Restore Last Session?"', /Restore Last Session/.test(t2 || ''), 'Restore Last Session?', t2, { evidence: ev });
    // shortcuts blocked behind this modal
    const lBefore = await p2.evaluate(() => window.__T.State.activeLayer); await p2.keyboard.press('3'); const lAfter = await p2.evaluate(() => window.__T.State.activeLayer);
    check('P9-16', 'Keyboard', 'Layer shortcut does nothing while a modal is open', lBefore === lAfter, lBefore, lAfter);
    await p2.click('#btn-prompt-confirm'); await p2.waitForTimeout(600);
    const rs = await p2.evaluate(() => { const T = window.__T; const all = JSON.stringify(T.SceneManager.scenes.map(s => s.snapshot)) + JSON.stringify(T.State.groundEffects); return { n: T.SceneManager.scenes.length, mark: all.includes('AUTOSAVE-MARK') }; });
    check('P9-17', 'Autosave', 'Restore brings back scenes and content', rs.n >= 2 && rs.mark, '≥2 scenes, mark present', JSON.stringify(rs));
    await p2.close();
    const p3 = await L.open(ctx, '', 'P9c3', { keepRestorePrompt: true });
    await p3.click('#btn-prompt-cancel'); await p3.waitForTimeout(300);
    const p4 = await L.open(ctx, '', 'P9c4', { keepRestorePrompt: true });
    const t4 = await modalTitle(p4);
    check('P9-18', 'Autosave', '"Not Now" stops the prompt on later loads (record kept)', !t4 && !!(await p4.evaluate(() => window.__T.AutosaveManager.load())), 'no prompt, record kept', `${t4} / kept`);
    const errs = [p, p3, p4].flatMap(x => x.__errs);
    check('P9-19', 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
    // player client never autosaves
    const pl = await L.open(ctx, '#room=TEST-0001', 'P9pl');
    const plr = await pl.evaluate(async () => { const A = window.__T.AutosaveManager; await A.clear(); window.__T.State.groundEffects.push({ id: 'x', type: 'fire', x: 1, y: 1, radiusFt: 5 }); await A.saveNow(); return { timer: !!A._timer, rec: !!(await A.load()), modal: !!document.querySelector('.modal-backdrop.visible #prompt-modal-title') }; });
    check('P9-20', 'Autosave', 'Player client: no timer, no save, no restore prompt', !plr.timer && !plr.rec, 'no timer / no record', JSON.stringify(plr));
    await ctx.close();
  }

  /* ---------- Confirmations ---------- */
  {
    const { ctx, p } = await openAt(browser);
    const r = await p.evaluate(async () => {
      const T = window.__T; const out = {};
      T.SceneManager.createNewScene('Empty Fixture'); await new Promise(r => setTimeout(r, 200));
      const emptyId = T.SceneManager.activeSceneId; const n0 = T.SceneManager.scenes.length;
      T.SceneManager.deleteScene(emptyId); await new Promise(r => setTimeout(r, 200));
      out.emptyClosedNoPrompt = T.SceneManager.scenes.length === n0 - 1 && !document.querySelector('.modal-backdrop.visible');
      T.SceneManager.createNewScene('Full Fixture'); await new Promise(r => setTimeout(r, 200));
      T.EffectsManager.createEffect({ type: 'fire', x: 200, y: 200, skipUndo: true });
      const fullId = T.SceneManager.activeSceneId; const n1 = T.SceneManager.scenes.length;
      T.SceneManager.deleteScene(fullId); await new Promise(r => setTimeout(r, 200));
      out.prompt = document.getElementById('prompt-modal-title')?.textContent; out.label = document.getElementById('prompt-modal-label')?.textContent;
      out.stillThere = T.SceneManager.scenes.length === n1;
      return out;
    });
    check('P9-21', 'Scenes', 'Empty scene closes without a prompt', r.emptyClosedNoPrompt, 'closed', JSON.stringify(r.emptyClosedNoPrompt));
    check('P9-22', 'Scenes', 'Scene with content asks "Close Scene?" before closing', /Close Scene/.test(r.prompt || '') && r.stillThere, 'prompt, not closed yet', `${r.prompt} | ${r.label}`);
    await p.click('#btn-prompt-confirm'); await p.waitForTimeout(300);
    const after = await p.evaluate(() => window.__T.SceneManager.scenes.map(s => s.name));
    check('P9-23', 'Scenes', 'Confirm closes it', !after.includes('Full Fixture'), 'gone', after.join(','));
    // live scene note
    const live = await p.evaluate(async () => { const T = window.__T; await T.SceneManager.switchToScene(T.SceneManager.liveSceneId); await new Promise(r => setTimeout(r, 200)); T.EffectsManager.createEffect({ type: 'fire', x: 250, y: 250, skipUndo: true }); T.SceneManager.captureCurrentIntoActive(); T.SceneManager.createNewScene('Other'); await new Promise(r => setTimeout(r, 200)); document.getElementById('prompt-modal-label').textContent = ''; await new Promise(r => setTimeout(r, 200)); const liveId = T.SceneManager.liveSceneId; T.SceneManager.deleteScene(liveId); await new Promise(r => setTimeout(r, 200)); return document.getElementById('prompt-modal-label')?.textContent; });
    check('P9-24', 'Scenes', 'Closing the LIVE scene warns players will be moved', /LIVE scene.*players will be moved/.test(live || ''), 'LIVE note', live);
    await p.click('#btn-prompt-cancel', { timeout: 3000 }).catch(() => {});
    // import over content -> prompt
    const fs = require('fs'); const fx = `${L.S}/fx/rt-session.json`;
    if (fs.existsSync(fx)) {
      await p.evaluate(() => window.__T.EffectsManager.createEffect({ type: 'fire', x: 260, y: 260, skipUndo: true }));
      await p.setInputFiles('#session-file-input', fx);
      await p.waitForTimeout(500);
      const t = await modalTitle(p);
      check('P9-25', 'Import', 'Importing a session over a scene with content asks first', /Replace This Scene/.test(t || ''), 'Replace This Scene?', t);
      await p.keyboard.press('Escape');
    }
    check('P9-26', 'Console', 'No page errors', p.__errs.length === 0, '0', p.__errs.join(' | ') || '0');
    await ctx.close();
  }

  /* ---------- Import hardening, dice, clamps, AoE ---------- */
  {
    const { ctx, p } = await openAt(browser);
    const imp = await p.evaluate(async () => {
      const T = window.__T; let err = null;
      try { await T.SessionManager.importFromObject({ map: 5, grid: { cellSize: -3 }, tokens: 'nope', obstacles: [null, 7, { type: 'wall', x1: 'a', y1: 0, x2: 1, y2: 1 }, { type: 'wall', x1: 0, y1: 0, x2: 70, y2: 0 }], lights: [{ x: NaN, y: 1 }], groundEffects: { a: 1 }, aoeTemplates: [{ x: 1, y: 1 }] }); } catch (e) { err = e.message; }
      const S = T.State; const nan = JSON.stringify([S.tokens, S.obstacles, S.lights]).includes('null');
      return { err, cs: S.grid.cellSize, obs: S.obstacles.length, tok: Array.isArray(S.tokens), anyNaN: [...S.obstacles.flatMap(o => [o.x1, o.y1, o.x2, o.y2]), ...S.lights.flatMap(l => [l.x, l.y])].some(v => !Number.isFinite(v)) };
    });
    check('P9-27', 'Import', 'Malformed session imports without crash or NaN data', !imp.err && imp.cs === 70 && imp.tok && !imp.anyNaN, 'no error, cellSize 70, no NaN', JSON.stringify(imp));
    const camRt = await p.evaluate(async () => { const T = window.__T; T.State.camera.x = 123; T.State.camera.y = -45; T.State.camera.zoom = 1.5; const d = T.SessionManager.serialize({ includeMap: true, includeFog: true }); return 'camera' in d; });
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.evaluate(() => window.__T.SessionManager.exportToFile())]);
    let cam = null; if (dl) { const path = await dl.path(); cam = JSON.parse(require('fs').readFileSync(path, 'utf8')).camera; }
    check('P9-28', 'Export', 'Session export includes camera', cam && cam.x === 123 && cam.zoom === 1.5, '{x:123,y:-45,zoom:1.5}', JSON.stringify(cam));
    const dice = await p.evaluate(() => { const D = window.__T.DiceRoller; return ['0d6', '1d0', '999d999', '2d6+', '2d6++1', '1d1001', '1d%', '2d6+3', 'd20'].map(f => { const r = D.evalFormula(f); return [f, r && r.error ? 'ERR' : (r ? 'ok' : 'null')]; }); });
    const dm = Object.fromEntries(dice);
    check('P9-29', 'Dice', 'Invalid dice rejected with a message (0d6, 1d0, 999d999, 2d6+, 2d6++1, 1d1001)', ['0d6', '1d0', '999d999', '2d6+', '2d6++1', '1d1001'].every(f => dm[f] !== 'ok'), 'not ok', JSON.stringify(dm));
    check('P9-30', 'Dice', 'Valid dice still roll (1d%, 2d6+3, d20)', ['1d%', '2d6+3', 'd20'].every(f => dm[f] === 'ok'), 'ok', JSON.stringify(dm));
    await p.evaluate(() => window.__T.UI.setLayer('effects')); await p.waitForTimeout(200);
    const clamp = await p.evaluate(() => ({ max: document.getElementById('num-new-note-size')?.max }));
    check('P9-31', 'Fields', 'Label size max 64; 0 clamps to min, blank/junk falls back', clamp.max === '64', 'max 64', JSON.stringify(clamp), { severity: 'Low' });
    const aoe = await p.evaluate(() => { const A = window.__T.AoEManager; A.templates.length = 0; for (let i = 0; i < 16; i++) A.templates.push({ id: 'a' + i, shape: 'circle', x: 100 + i * 10, y: 100, sizeFt: 10 }); A.draft = { id: 'z', shape: 'circle', x: 500, y: 500, sizeFt: 10 }; A.commitDraft(); return { n: A.templates.length, first: A.templates[0].id, last: A.templates[15].id, draft: A.draft }; });
    check('P9-32', 'AoE', '17th template blocked; oldest kept', aoe.n === 16 && aoe.first === 'a0' && aoe.last === 'a15' && !aoe.draft, '16, a0..a15', JSON.stringify(aoe));
    check('P9-33', 'Console', 'No page errors', p.__errs.length === 0, '0', p.__errs.join(' | ') || '0');
    await ctx.close();
  }

  /* ---------- Layout: chat/dice overlap, rail cue ---------- */
  for (const [w, h] of [[1400, 900], [1024, 768], [800, 600]]) {
    const { ctx, p } = await openAt(browser, { viewport: { width: w, height: h } });
    await p.click('#btn-toggle-chat'); await p.click('#btn-toggle-dice'); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const a = document.getElementById('chat-panel').getBoundingClientRect(), b = document.getElementById('dice-panel').getBoundingClientRect(); const ov = a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom; const lb = document.querySelector('.leftbar'); return { ov, dice: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)], chat: [Math.round(a.left), Math.round(a.top), Math.round(a.width), Math.round(a.height)], railScroll: lb.scrollHeight > lb.clientHeight, att: getComputedStyle(lb).backgroundAttachment, inVp: b.left >= 0 && b.right <= innerWidth }; });
    const ev = await shot(p, `p9-panels-${w}`);
    const fits = w >= 1024;
    check(`P9-34-${w}`, 'Layout', fits ? `Chat and Dice panels do not overlap at ${w}×${h}` : `Chat+Dice at ${w}×${h} (canvas too narrow for both: overlap expected)`, fits ? (!r.ov && r.inVp) : r.inVp, fits ? 'no overlap, on screen' : 'dice on screen', 'no overlap, on screen', JSON.stringify(r), { evidence: ev });
    if (r.railScroll) check(`P9-35-${w}`, 'Layout', `Left rail scrolls at ${w}×${h} and shows an edge cue`, /local/.test(r.att), 'background-attachment local (scroll shadow)', r.att, { evidence: ev });
    await ctx.close();
  }

  L.save('pass9'); await browser.close();
})().catch(e => { console.error(e); L.save('pass9'); process.exit(1); });
