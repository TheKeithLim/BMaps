// B11: a rename button on the active scene tab, and a name the DM chose survives loading a map into that scene.
// Opened with { plainStart: true }: the app's own blank start ("Scene 1").
const L = require('./lib.js');
const F = __dirname + '/fx/';
const HOST = 'http://127.0.0.1:8765/';
const OLD = HOST + (process.env.OLD_APP || 'old-app.html');
const wait = (p, ms = 900) => p.waitForTimeout(ms);
const P = { plainStart: true };
const tabs = (p) => p.evaluate(() => [...document.querySelectorAll('#scene-tabs-list .scene-tab')].map(t => ({ name: t.querySelector('span:not(.scene-live-pill)')?.textContent, active: t.classList.contains('active'), rename: Boolean(t.querySelector('.scene-tab-rename')) })));
const scenes = (p) => p.evaluate(() => window.__T.SceneManager.scenes.map(s => ({ name: s.name, chosen: Boolean(s.nameChosen) })));
const activeName = (p) => p.evaluate(() => window.__T.SceneManager.getActiveScene().name);
const modalOpen = (p) => p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
async function typeInModal(p, text) {
  await p.waitForSelector('#prompt-modal.visible', { timeout: 4000 });
  await p.click('#prompt-modal-input', { clickCount: 3 }); await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace');
  await p.keyboard.type(text); await p.keyboard.press('Enter'); await wait(p, 400);
}
// B11_RENAME=dblclick renames by double-clicking the tab, so the loader checks can run on a build before the button
async function renameByButton(p, text) {
  if (process.env.B11_RENAME === 'dblclick') await p.dblclick('#scene-tabs-list .scene-tab.active span:not(.scene-live-pill)');
  else await p.click('#scene-tabs-list .scene-tab.active .scene-tab-rename');
  await typeInModal(p, text);
}
async function confirmIfAsked(p) { if (await modalOpen(p)) { await p.click('#btn-prompt-confirm'); await wait(p, 1500); } }
async function upload(p, file, w = 1800) { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#btn-upload-map')]); await fc.setFiles(file); await wait(p, w); await confirmIfAsked(p); }
async function byUrl(p, url) {
  await p.evaluate(() => { window.__T.UI.setLayer('map'); window.__T.UI.renderInspector(); }); await wait(p, 300);
  await p.fill('#inp-map-url', url); await p.click('#btn-load-map-url'); await wait(p, 2200); await confirmIfAsked(p);
}
async function sample(p) { await p.click('#btn-campaign-menu'); await wait(p, 200); await p.click('#btn-sample-map'); await wait(p, 900); }

(async () => {
  L.setPass('b11');
  const b = await L.chromium.launch();
  const errs = [];
  const fresh = async (opts = {}) => { const c = await L.newContext(b, { ...P, ...opts }); const p = await L.open(c, '', 'DM'); return [c, p]; };

  let ctx, dm;
  if (process.env.B11_RENAME !== 'dblclick') {   // the button checks (K1–K3) need the button
  // ---------- K1: the button ----------
  [ctx, dm] = await fresh();
  await dm.click('#btn-new-scene'); await wait(dm, 1000);            // two scenes, "Scene 2" active
  const t0 = await tabs(dm);
  const label = await dm.getAttribute('#scene-tabs-list .scene-tab.active .scene-tab-rename', 'aria-label').catch(() => null);
  const before = await scenes(dm);
  const activeBefore = await activeName(dm);
  await dm.click('#scene-tabs-list .scene-tab.active .scene-tab-rename').catch(() => {});
  const opened = await modalOpen(dm);
  if (opened) await typeInModal(dm, 'Goblin Cave');
  const t1 = await tabs(dm);
  const after = await scenes(dm);
  L.check('B11-K1', 'Button', 'Only the active tab has a rename button, labelled "Rename scene <name>"; it opens Rename Scene without switching or closing scenes, and the new name shows on the tab', t0.filter(t => t.rename).length === 1 && t0.find(t => t.rename)?.active && label === 'Rename scene Scene 2' && /Rename Scene/.test(opened) && after.length === before.length && activeBefore === 'Scene 2' && t1.find(t => t.active)?.name === 'Goblin Cave' && after[1].chosen, 'one button, rename', `tabs=${JSON.stringify(t0)} label=${label} modal=${opened} after=${JSON.stringify(t1)} scenes=${JSON.stringify(after)}`, { severity: 'High' });

  // K2: keyboard: Tab reaches it, Enter opens the window
  await dm.focus('#btn-new-scene'); let reached = false;
  for (let i = 0; i < 60 && !reached; i++) { await dm.keyboard.press('Shift+Tab'); reached = await dm.evaluate(() => document.activeElement?.classList.contains('scene-tab-rename')); }
  if (reached) { await dm.keyboard.press('Enter'); await wait(dm, 300); }
  const kOpen = await modalOpen(dm);
  if (kOpen) await typeInModal(dm, 'Crypt Level 2');
  const kName = await activeName(dm);
  const kTabs = await tabs(dm);
  L.check('B11-K2', 'Keyboard', 'The rename button is reached with Tab and opened with Enter; the name is changed with the keyboard alone', reached && /Rename Scene/.test(kOpen) && kName === 'Crypt Level 2' && kTabs.length === 2, 'reachable', `reached=${reached} modal=${kOpen} name=${kName}`);

  // K3: double-click still renames; a double-click on the button opens one window and keeps the scene
  await dm.dblclick('#scene-tabs-list .scene-tab:not(.active) span:not(.scene-live-pill)'); await wait(dm, 400);
  const dOpen = await modalOpen(dm);
  if (dOpen) await typeInModal(dm, 'Old Road');
  const dScenes = await scenes(dm);
  await dm.dblclick('#scene-tabs-list .scene-tab.active .scene-tab-rename'); await wait(dm, 400);
  const dOpen2 = await modalOpen(dm);
  if (dOpen2) await dm.click('#btn-prompt-cancel');
  await wait(dm, 300);
  const stillOpen = await modalOpen(dm);
  L.check('B11-K3', 'Double-click', 'Double-clicking a tab still renames it; double-clicking the button opens one window and leaves the scene as it was', /Rename Scene/.test(dOpen) && dScenes.some(s => s.name === 'Old Road' && s.chosen) && /Rename Scene/.test(dOpen2) && !stillOpen && dScenes.length === 2, 'rename', `dbl=${dOpen} scenes=${JSON.stringify(dScenes)} btnDbl=${dOpen2} afterCancel=${stillOpen}`);
  errs.push(...dm.__errs); await ctx.close();
  }

  // ---------- N: loaders keep a chosen name; automatic names still follow the file ----------
  const loaders = [
    ['image', p => upload(p, F + 'map.png'), 'map'],
    ['video', p => upload(p, F + 'map.webm', 2500), 'map'],
    ['url', p => byUrl(p, HOST + 'fx/map.png'), 'map'],
    ['uvtt', p => upload(p, F + 'map.dd2vtt', 2500), 'map'],
    ['foundry', p => upload(p, F + 'foundry-scene.json', 2500), 'QA Foundry'],
  ];
  const nres = {};
  for (const [kind, load, autoExpect] of loaders) {
    // chosen name
    let [c, p] = await fresh();
    await renameByButton(p, 'Goblin Cave');
    await load(p);
    const chosen = await activeName(p);
    errs.push(...p.__errs); await c.close();
    // a name chosen to look automatic
    [c, p] = await fresh();
    await renameByButton(p, 'Scene 2');
    await load(p);
    const lookalike = await activeName(p);
    errs.push(...p.__errs); await c.close();
    // automatic: the blank start's name
    [c, p] = await fresh();
    await load(p);
    const auto = await activeName(p);
    errs.push(...p.__errs); await c.close();
    nres[kind] = { chosen, lookalike, auto, ok: chosen === 'Goblin Cave' && lookalike === 'Scene 2' && auto === autoExpect };
  }
  // the sample's automatic name follows the file, as before
  {
    const [c, p] = await fresh();
    await sample(p); await upload(p, F + 'map.png');
    nres.sampleAuto = { name: await activeName(p) }; nres.sampleAuto.ok = nres.sampleAuto.name === 'map';
    errs.push(...p.__errs); await c.close();
  }
  for (const k of Object.keys(nres)) L.check('B11-N-' + k, 'Loaders', k === 'sampleAuto' ? 'The sample\'s own name still gives way to an uploaded map\'s name' : `Loading by ${k}: a chosen name ("Goblin Cave", also "Scene 2") is kept; the blank start's automatic name follows the file`, nres[k].ok, 'kept / follows', JSON.stringify(nres[k]), { severity: 'High' });

  // N-undo: undo after loading a map into a renamed scene keeps the name
  {
    const [c, p] = await fresh();
    await upload(p, F + 'map.png'); await renameByButton(p, 'Goblin Cave');
    await p.mouse.click(700, 500); await p.keyboard.press('Control+z'); await wait(p, 1500);
    const u = await activeName(p);
    L.check('B11-N-undo', 'Loaders', 'Ctrl+Z after a rename keeps the chosen name', u === 'Goblin Cave', 'kept', u);
    errs.push(...p.__errs); await c.close();
  }

  // ---------- U: a rename is a change to save ----------
  [ctx, dm] = await fresh();
  const u0 = await dm.evaluate(() => window.__T.State.hasUnsavedChanges);
  await renameByButton(dm, 'Goblin Cave');
  const u1 = await dm.evaluate(() => window.__T.State.hasUnsavedChanges);
  let warned = false; dm.on('dialog', d => { warned = true; d.dismiss().catch(() => {}); });
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm, 400);
  await dm.close({ runBeforeUnload: true }); await new Promise(r => setTimeout(r, 800));
  const r1 = await L.open(ctx, '', 'DM2', { keepRestorePrompt: true });
  const rp = await modalOpen(r1);
  if (/Restore/.test(rp)) { await r1.click('#btn-prompt-confirm'); await wait(r1, 1800); }
  const rs = await scenes(r1); const rt = await tabs(r1);
  await upload(r1, F + 'map.png');
  const rAfter = await activeName(r1);
  L.check('B11-U1', 'Save', 'A rename counts as unsaved (leave warning) and as work: autosave keeps it on a blank scene, Restore brings the name and its mark back, and a map loaded afterwards keeps it', !u0 && u1 && warned && /Restore Last Session/.test(rp) && rs[0]?.name === 'Goblin Cave' && rs[0]?.chosen && rt[0]?.name === 'Goblin Cave' && rAfter === 'Goblin Cave', 'saved, restored, kept', `unsaved ${u0}→${u1} warned=${warned} prompt=${rp} restored=${JSON.stringify(rs)} afterUpload=${rAfter}`, { severity: 'High' });
  errs.push(...r1.__errs); await ctx.close();

  // ---------- R: campaign file round trip, scene switching, old files both ways ----------
  [ctx, dm] = await fresh();
  await renameByButton(dm, 'Goblin Cave');
  await dm.click('#btn-new-scene'); await wait(dm, 1000);                       // Scene 2, automatic
  await dm.click('#scene-tabs-list .scene-tab:not(.active)'); await wait(dm, 1200);   // back to Goblin Cave
  await dm.click('#scene-tabs-list .scene-tab:not(.active)'); await wait(dm, 1200);   // Scene 2
  await dm.click('#scene-tabs-list .scene-tab:not(.active)'); await wait(dm, 1200);   // Goblin Cave
  const sw = await scenes(dm);
  const [dl] = await Promise.all([dm.waitForEvent('download'), (async () => { await dm.click('#btn-campaign-menu'); await wait(dm, 200); await dm.click('#btn-menu-save-campaign'); })()]);
  const camp = L.S + '/runs/b11-campaign.json'; await dl.saveAs(camp);
  const file = JSON.parse(L.fs.readFileSync(camp, 'utf8'));
  errs.push(...dm.__errs); await ctx.close();
  [ctx, dm] = await fresh();
  await dm.setInputFiles('#session-file-input', camp); await wait(dm, 1500); await confirmIfAsked(dm);
  const im = await scenes(dm);
  await dm.evaluate(() => { const T = window.__T; const g = T.SceneManager.scenes.find(s => s.name === 'Goblin Cave'); return T.SceneManager.switchToScene(g.id); }); await wait(dm, 1200);
  await upload(dm, F + 'map.png');
  const imKept = await activeName(dm);
  errs.push(...dm.__errs); await ctx.close();
  // an old file (no mark) behaves as before: the tab follows the uploaded map when its name looks automatic
  const oldFile = JSON.parse(JSON.stringify(file)); oldFile.scenes.forEach(s => delete s.nameChosen); oldFile.scenes.forEach(s => { if (s.name === 'Goblin Cave') s.name = 'Scene 1'; });
  const oldPath = L.S + '/runs/b11-old-campaign.json'; L.fs.writeFileSync(oldPath, JSON.stringify(oldFile));
  [ctx, dm] = await fresh();
  await dm.setInputFiles('#session-file-input', oldPath); await wait(dm, 1500); await confirmIfAsked(dm);
  const oldIm = await scenes(dm);
  await dm.evaluate(() => { const T = window.__T; return T.SceneManager.switchToScene(T.SceneManager.scenes[0].id); }); await wait(dm, 1000);
  await upload(dm, F + 'map.png');
  const oldAfter = await activeName(dm);
  errs.push(...dm.__errs); await ctx.close();
  // the build before B11 opens the new file
  ctx = await L.newContext(b, P);
  const op = await ctx.newPage(); op.__errs = []; op.on('pageerror', e => op.__errs.push('OLD ' + e.message));
  await op.goto(OLD); await op.waitForFunction(() => window.__T && window.__T.State); await wait(op, 800);
  if (await modalOpen(op)) await op.click('#btn-prompt-cancel');
  await op.setInputFiles('#session-file-input', camp); await wait(op, 1800); await confirmIfAsked(op);
  const oldOpens = await op.evaluate(() => window.__T.SceneManager.scenes.map(s => s.name));
  errs.push(...op.__errs); await ctx.close();
  L.check('B11-R1', 'Files', 'The chosen name survives scene switching and a campaign file (marked nameChosen only on that scene); after import a map loaded into it keeps the name; opening a file brings its own names', JSON.stringify(sw) === JSON.stringify([{ name: 'Goblin Cave', chosen: true }, { name: 'Scene 2', chosen: false }]) && file.scenes[0].nameChosen === true && !('nameChosen' in file.scenes[1]) && JSON.stringify(im) === JSON.stringify(sw) && imKept === 'Goblin Cave', 'kept', `switch=${JSON.stringify(sw)} file=${JSON.stringify(file.scenes.map(s => [s.name, s.nameChosen]))} imported=${JSON.stringify(im)} afterUpload=${imKept}`, { severity: 'High' });
  L.check('B11-R2', 'Files', 'An older file without the mark opens as before (its "Scene 1" follows an uploaded map), and the build before B11 opens a new file with its names', oldIm.every(s => !s.chosen) && oldAfter === 'map' && JSON.stringify(oldOpens) === '["Goblin Cave","Scene 2"]', 'both ways', `oldImported=${JSON.stringify(oldIm)} afterUpload=${oldAfter} oldBuildOpens=${JSON.stringify(oldOpens)}`);

  // ---------- E: escaping ----------
  [ctx, dm] = await fresh();
  const evil = '<img src=x onerror=window.__pwn=1>"x';
  await renameByButton(dm, evil);
  await dm.click('#btn-new-scene'); await wait(dm, 900); await dm.click('#scene-tabs-list .scene-tab:not(.active)'); await wait(dm, 1200);
  const e = await dm.evaluate(() => { const b = document.querySelector('#scene-tabs-list .scene-tab.active .scene-tab-rename'); return { label: b?.getAttribute('aria-label'), text: document.querySelector('#scene-tabs-list .scene-tab.active span:not(.scene-live-pill)')?.textContent, imgs: document.querySelectorAll('#scene-tabs-list img').length, pwn: window.__pwn || 0, prep: document.getElementById('prep-mode-pill')?.title }; });
  L.check('B11-E1', 'Escaping', 'A name with HTML and a quote shows as text on the tab and in the button label; nothing runs', e.label === 'Rename scene ' + evil.slice(0, 36) && e.text === evil.slice(0, 36) && e.imgs === 0 && !e.pwn, 'text only', JSON.stringify(e), { severity: 'High' });
  errs.push(...dm.__errs); await ctx.close();

  // ---------- W: a 36-character name with several scenes at 390 and 1440 ----------
  const long = 'The Drowned Cathedral of Saint Ulmar'.slice(0, 36);
  const wres = [];
  for (const [w, h, mobile] of [[1440, 900, false], [390, 844, true]]) {
    const [c, p] = await fresh({ viewport: { width: w, height: h }, ...(mobile ? { hasTouch: true, isMobile: true } : {}) });
    for (let i = 0; i < 3; i++) { await p.click('#btn-new-scene'); await wait(p, 900); }
    await p.click('#scene-tabs-list .scene-tab.active .scene-tab-rename'); await typeInModal(p, long);
    await wait(p, 600);
    const m = await p.evaluate(() => { const b = document.querySelector('#scene-tabs-list .scene-tab.active .scene-tab-rename').getBoundingClientRect(); const bar = document.getElementById('scene-tabs-list').getBoundingClientRect(); const t = document.querySelector('#scene-tabs-list .scene-tab.active').getBoundingClientRect();
      return { bw: Math.round(b.width), bh: Math.round(b.height), inBar: b.left >= bar.left - 0.5 && b.right <= bar.right + 0.5 && b.top >= bar.top - 0.5 && b.bottom <= bar.bottom + 0.5, tabInside: t.top >= bar.top - 0.5 && t.bottom <= bar.bottom + 0.5, docW: document.documentElement.scrollWidth, vw: innerWidth, name: document.querySelector('#scene-tabs-list .scene-tab.active span:not(.scene-live-pill)').textContent }; });
    if (mobile) { await p.tap('#scene-tabs-list .scene-tab.active .scene-tab-rename'); await wait(p, 400); m.tapOpens = /Rename Scene/.test(await modalOpen(p)); if (m.tapOpens) await p.click('#btn-prompt-cancel'); await wait(p, 300);
      // double tap on another tab's name still renames it
      const other = await p.$('#scene-tabs-list .scene-tab:not(.active)'); await other.scrollIntoViewIfNeeded(); const ob = await other.boundingBox();
      await p.touchscreen.tap(ob.x + 12, ob.y + ob.height / 2); await p.waitForTimeout(90); await p.touchscreen.tap(ob.x + 12, ob.y + ob.height / 2); await wait(p, 500);
      m.doubleTap = /Rename Scene/.test(await modalOpen(p)); if (m.doubleTap) await p.click('#btn-prompt-cancel'); }
    m.shot = await p.screenshot({ path: `${L.S}/shots/b11-long-${w}.png` }).then(() => `shots/b11-long-${w}.png`);
    m.ok = m.name === long && m.inBar && m.tabInside && m.docW <= m.vw && (mobile ? m.bw >= 32 && m.bh >= 32 && m.tapOpens && m.doubleTap : m.bw >= 16);
    wres.push({ w, ...m }); errs.push(...p.__errs); await c.close();
  }
  L.check('B11-W1', 'Layout', 'A 36-character name with four scenes: the button fits in the bar, is at least 32×32 on a phone and opens by tap; double tap on a tab still renames; nothing overflows (1440, 390)', wres.every(x => x.ok), 'fits', JSON.stringify(wres));

  // ---------- P: players get no rename button ----------
  ctx = await L.newContext(b, P);
  dm = await L.open(ctx, '', 'DM');
  await renameByButton(dm, 'Goblin Cave');
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'NAMES-4821-K7QM'); await wait(dm, 1000);
  const tv = await L.open(ctx, '#player', 'TV'); await wait(tv, 1500);
  const rcx = await L.newContext(b, P);
  const room = await L.open(rcx, '#room=NAMES-4821-K7QM', 'R'); await wait(room, 2500);
  const vis = (p) => p.evaluate(() => [...document.querySelectorAll('.scene-tab-rename, #scene-tabs-list .scene-tab')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; }).length);
  const pv = { tv: await vis(tv), room: await vis(room), roomConnected: await room.evaluate(() => window.__T.OnlineRoom.status) };
  L.check('B11-P1', 'Players', 'The Player TV and a Room player see no scene tabs and no rename button', pv.tv === 0 && pv.room === 0 && pv.roomConnected === 'connected', 'none', JSON.stringify(pv), { severity: 'High' });
  errs.push(...dm.__errs, ...tv.__errs, ...room.__errs); await rcx.close(); await ctx.close();

  L.check('B11-Z', 'Errors', 'No page errors', errs.length === 0, 'none', errs.slice(0, 5).join(' | '));
  L.save('b11');
  await b.close();
})().catch(e => { console.error(e); L.save('b11'); process.exit(1); });
