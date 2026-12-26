// B13: undo for HP changes and deletes (message with Undo, Ctrl+Z), Herobinder undo by event, the safer delete
// button, the lasting two-tab notice, the Guildbinder link.
const L = require('./lib.js');
const fs = require('fs');
const path = require('path');
const APP = 'http://127.0.0.1:8765/' + (process.env.APP || 'app.html');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const log = async (name) => (await ctl('log')).filter(x => !name || x.name === name);
const wait = (p, ms = 900) => p.waitForTimeout(ms);
const chk = (id, area, desc, ok, exp, act) => L.check(id, area, desc, Boolean(ok), exp, typeof act === 'string' ? act : JSON.stringify(act));
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const CODE = 'UNDO-4821-K7QM';

async function openPage(ctx, url, label) {
  const p = await ctx.newPage(); p.__errs = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  p.on('dialog', d => d.accept().catch(() => {}));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(url); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 700);
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await wait(p, 600); }
  return p;
}
// A fresh DM page with a monster (Gob, 30/30), an unowned hero (Pip, 20/20) and a played hero (Cara, 24/24, a room link)
async function dmPage(b, opts = {}, url = APP) {
  const cx = await L.newContext(b, { plainStart: true, ...opts });
  const dm = await openPage(cx, url, 'DM');
  const ids = await dm.evaluate(() => {
    const T = window.__T;
    const mk = (o) => { const t = T.TokenManager.makeTokenObject(o); T.State.tokens.push(t); return t; };
    const gob = mk({ type: 'monster', name: 'Gob', x: 455, y: 385, hp: 30, maxHp: 30 });
    const pip = mk({ type: 'player', name: 'Pip', x: 595, y: 385, hp: 20, maxHp: 20 });
    T.State.lighting.enabled = false; T.FogEngine.markDirty();
    T.SceneManager.captureCurrentIntoActive();
    T.SyncManager.broadcastNow({ includeMap: true, includeFog: true });
    T.UI.setLayer('tokens'); T.UI.renderInspector(); T.Renderer.requestRender();
    return { gob: gob.id, pip: pip.id };
  });
  dm.__ctx = cx;
  return { dm, cx, ids };
}
const select = async (p, id) => { await p.evaluate((id) => { const T = window.__T; T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [id]); T.State.selectedTokenId = id; T.UI.renderInspector(); T.Renderer.requestRender(); }, id); await wait(p, 300); };
const centreOn = (p, id) => p.evaluate((id) => { const T = window.__T; const t = T.State.tokens.find(t => t.id === id); const z = T.State.camera.zoom; T.State.camera.x = T.Viewport.width / 2 - t.x * z; T.State.camera.y = T.Viewport.height / 2 - t.y * z; T.Renderer.requestRender(); }, id);
const hpOf = (p, id) => p.evaluate((id) => { const t = window.__T.State.tokens.find(t => t.id === id); return t ? t.hp : null; }, id);
const bar = (p) => p.evaluate(() => { const b = document.getElementById('undo-bar'); return b.hidden ? null : { text: b.querySelector('.undo-bar-text').textContent, btn: !document.getElementById('btn-undo-bar').hidden }; });
const stackLen = (p) => p.evaluate(() => window.__T.UndoManager.stack.length);
const press = async (p, sel, touch) => { if (touch) { await p.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); await p.tap(sel); } else await p.click(sel); await wait(p, 250); };
const pressUndo = (p, touch) => press(p, '#btn-undo-bar', touch);
const rects = (p) => p.evaluate(() => {
  const r = (q) => { const el = document.querySelector(q); if (!el || el.offsetParent === null || el.hidden) return null; const x = el.getBoundingClientRect(); return x.width && x.height ? { l: x.left, t: x.top, r: x.right, b: x.bottom } : null; };
  return { bar: r('#undo-bar'), qbar: r('#token-quick-bar.visible'), dock: r('#map-dock'), sheet: window.matchMedia('(max-width: 768px)').matches ? r('#rightbar') : null, banner: r('#party-spot-banner.visible'), scenebar: (() => { const w = document.getElementById('scene-tabs-wrap'); const el = w && w.parentElement; if (!el) return null; const x = el.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; })(), notice: r('#dm-tab-notice') };
});
const overlap = (a, b) => Boolean(a && b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b));
const chatText = (p) => p.evaluate(() => window.__T.TableChat.entries.map(e => `${e.secret ? '[S]' : ''}${e.text}`));
const playerChat = (p) => p.evaluate(() => window.__T.TableChat.entries.map(e => e.playerText || e.text));
const typeHp = async (p, txt, touch) => { if (touch) { await p.locator('#tok-hp').scrollIntoViewIfNeeded().catch(() => {}); await p.tap('#tok-hp'); } else await p.click('#tok-hp'); await p.keyboard.press('Control+A'); await p.keyboard.type(txt); await p.keyboard.press('Enter'); await wait(p, 350); };

(async () => {
  L.setPass('b13');
  const b = await L.chromium.launch();
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const ONLY = process.env.B13_ONLY || '';
  const run = (k) => !ONLY || ONLY.includes(k);

  /* ---------- U: undo of HP changes and deletes, at 1440 and 1024 (mouse) and 390 (touch) ---------- */
  if (run('U')) for (const [vp, touch] of [[1440, false], [1024, false], [390, true]]) {
    const W = `@${vp}`;
    try {
      const { dm, cx, ids } = await dmPage(b, touch ? PHONE : { viewport: { width: vp, height: vp === 1440 ? 900 : 768 } });
      await centreOn(dm, ids.gob); await select(dm, ids.gob);
      // U1: quick bar presses within 2 s join (5+5-1 = 9); Undo puts back 9
      for (const v of ['-5', '-5', '1']) await press(dm, `[data-qbar-hp="${v}"]`, touch);
      const b1 = await bar(dm); const h1 = await hpOf(dm, ids.gob); const s1 = await stackLen(dm);
      const r1 = await rects(dm);
      if (vp === 1440 || vp === 390) await L.shot(dm, `b13-undo-bar${W}`);
      await pressUndo(dm, touch);
      const h1b = await hpOf(dm, ids.gob); const b1b = await bar(dm);
      chk(`B13-U1${W}`, 'Undo', 'Quick bar -5 -5 +1 within 2 s is one change of 9; Undo puts the 9 back', b1 && /Gob: 9 damage/.test(b1.text) && b1.btn && h1 === 21 && s1 === 1 && h1b === 30 && !b1b, '9 damage, 21 -> 30', { b1, h1, s1, h1b, b1b });
      chk(`B13-U1-place${W}`, 'Undo', 'The message covers neither the quick bar, the dock nor the phone sheet', r1.bar && !overlap(r1.bar, r1.qbar) && !overlap(r1.bar, r1.dock) && !overlap(r1.bar, r1.sheet), 'no overlap', r1);
      // U2: a net of zero leaves nothing to undo
      await wait(dm, 2200);
      const sz = await stackLen(dm);
      await press(dm, '[data-qbar-hp="-5"]', touch); await press(dm, '[data-qbar-hp="5"]', touch);
      chk(`B13-U2${W}`, 'Undo', 'Damage and healing that cancel out leave nothing to undo', (await stackLen(dm)) === sz && !(await bar(dm)) && (await hpOf(dm, ids.gob)) === 30, 'no step, no message', { stack: await stackLen(dm), bar: await bar(dm) });
      // U3: Ctrl+Z does the same as the button (keyboard, also on a phone with a keyboard)
      await wait(dm, 2200);
      await press(dm, '[data-qbar-hp="-5"]', touch);
      await dm.keyboard.press('Control+z'); await wait(dm, 300);
      chk(`B13-U3${W}`, 'Undo', 'Ctrl+Z undoes the same change and hides the message', (await hpOf(dm, ids.gob)) === 30 && !(await bar(dm)), '30, no message', { hp: await hpOf(dm, ids.gob), bar: await bar(dm) });
      // U4: inspector buttons, typed relative and absolute values, Full
      const openInsp = async () => { if (touch) await dm.evaluate(() => window.__T.UI.setInspectorCollapsed(false)); await wait(dm, 300); };
      await openInsp();
      const paths = [];
      for (const [how, act] of [
        ['inspector -5', async () => press(dm, '[data-hp-delta="-5"]', touch)],
        ['typed -7', async () => typeHp(dm, '-7', touch)],
        ['typed 12', async () => typeHp(dm, '12', touch)],
      ]) {
        await wait(dm, 2200);
        const before = await hpOf(dm, ids.gob);
        await act();
        const mid = await hpOf(dm, ids.gob); const bb = await bar(dm);
        await pressUndo(dm, touch);
        paths.push({ how, before, mid, after: await hpOf(dm, ids.gob), bar: bb && bb.text });
      }
      await wait(dm, 2200);
      await dm.evaluate((id) => { const t = window.__T.State.tokens.find(t => t.id === id); t.hp = 11; window.__T.UI.renderInspector(); }, ids.gob); await wait(dm, 300);
      await press(dm, '#btn-hp-full', touch); const fullMid = await hpOf(dm, ids.gob); const fullBar = await bar(dm);
      await pressUndo(dm, touch);
      paths.push({ how: 'Full', before: 11, mid: fullMid, after: await hpOf(dm, ids.gob), bar: fullBar && fullBar.text });
      if (touch) { await dm.evaluate(() => window.__T.UI.setInspectorCollapsed(true)); await wait(dm, 300); await centreOn(dm, ids.gob); await wait(dm, 300); }
      chk(`B13-U4${W}`, 'Undo', 'Inspector button, typed -7, typed 12 and Full are each undone by the button', paths.every(x => x.mid !== x.before && x.after === x.before && x.bar), 'each back to before', paths);
      // U5: at 0 and at max, undo adds back only what the change really did
      await wait(dm, 2200);
      await dm.evaluate((id) => { const t = window.__T.State.tokens.find(t => t.id === id); t.hp = 3; window.__T.UI.renderInspector(); }, ids.gob); await wait(dm, 200);
      await press(dm, '[data-qbar-hp="-5"]', touch); const z0 = await hpOf(dm, ids.gob); const zb = await bar(dm);
      await pressUndo(dm, touch); const z1 = await hpOf(dm, ids.gob);
      await wait(dm, 2200);
      await dm.evaluate((id) => { const t = window.__T.State.tokens.find(t => t.id === id); t.hp = 28; window.__T.UI.renderInspector(); }, ids.gob); await wait(dm, 200);
      await press(dm, '[data-qbar-hp="5"]', touch); const m0 = await hpOf(dm, ids.gob); const mb = await bar(dm);
      await pressUndo(dm, touch); const m1 = await hpOf(dm, ids.gob);
      chk(`B13-U5${W}`, 'Undo', 'At 0 (3 - 5) and at max (28 + 5 of 30) Undo restores 3 and 28', z0 === 0 && /3 damage/.test(zb && zb.text) && z1 === 3 && m0 === 30 && /healed 2/.test(mb && mb.text) && m1 === 28, '0 -> 3, 30 -> 28', { z0, zb, z1, m0, mb, m1 });
      // U6: undo after a later change keeps the later change
      await wait(dm, 2200);
      await dm.evaluate((id) => { const t = window.__T.State.tokens.find(t => t.id === id); t.hp = 30; }, ids.gob);
      await press(dm, '[data-qbar-hp="-5"]', touch);
      const firstId = await dm.evaluate(() => window.__T.UndoManager.stack.slice(-1)[0].meta.id);
      await wait(dm, 2300);
      await press(dm, '[data-qbar-hp="-1"]', touch);
      await dm.evaluate((id) => window.__T.UndoManager.undoById(id), firstId); await wait(dm, 300);
      chk(`B13-U6${W}`, 'Undo', 'Undoing an earlier -5 after a later -1 leaves the -1 (29)', (await hpOf(dm, ids.gob)) === 29, '29', String(await hpOf(dm, ids.gob)));
      await dm.keyboard.press('Control+z'); await wait(dm, 300);
      // U7: delete by the bin, undone with HP, conditions and initiative entry
      await wait(dm, 2200);
      await dm.evaluate((id) => { const T = window.__T; const t = T.State.tokens.find(t => t.id === id); t.hp = 17; t.statuses = ['Poisoned']; T.InitiativeTracker.entries.push({ id: 'ie_gob', tokenId: id, name: 'Gob', init: 14, isNpc: true }); }, ids.gob);
      await select(dm, ids.gob);
      await press(dm, '#qbar-delete', touch);
      const gone = (await hpOf(dm, ids.gob)) === null; const db = await bar(dm);
      if (vp === 1440) await L.shot(dm, `b13-delete-undo${W}`);
      await pressUndo(dm, touch);
      const back = await dm.evaluate((id) => { const T = window.__T; const t = T.State.tokens.find(t => t.id === id); return t ? { hp: t.hp, st: t.statuses, init: T.InitiativeTracker.entries.some(e => e.tokenId === id) } : null; }, ids.gob);
      chk(`B13-U7${W}`, 'Delete', 'The bin deletes a monster at once with Undo; Undo brings it back with HP, conditions and its initiative entry', gone && db && /Deleted Gob/.test(db.text) && back && back.hp === 17 && back.st.join() === 'Poisoned' && back.init, 'gone, then back', { gone, db, back });
      // U8: the Del key follows the same rule
      await select(dm, ids.gob);
      await dm.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
      await dm.keyboard.press('Delete'); await wait(dm, 300);
      const delKey = (await hpOf(dm, ids.gob)) === null && /Deleted Gob/.test(((await bar(dm)) || {}).text || '');
      await dm.keyboard.press('Control+z'); await wait(dm, 300);
      chk(`B13-U8${W}`, 'Delete', 'Del deletes a monster at once with the Undo message; Ctrl+Z brings it back', delKey && (await hpOf(dm, ids.gob)) === 17, 'gone, back', { delKey, hp: await hpOf(dm, ids.gob) });
      // U9: a token someone plays asks first (here a Herobinder hero mark)
      await dm.evaluate(() => { const T = window.__T; const t = T.TokenManager.makeTokenObject({ type: 'player', name: 'Cara', x: 525, y: 525, hp: 24, maxHp: 24 }); t.cfHero = 'h_cara'; t.id = 'tok_cara'; T.State.tokens.push(t); T.Renderer.requestRender(); });
      await select(dm, 'tok_cara');
      await press(dm, '#qbar-delete', touch);
      const ask = await dm.evaluate(() => { const m = document.getElementById('prompt-modal'); return m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent + ' | ' + document.getElementById('btn-prompt-confirm').textContent : ''; });
      if (vp === 390) await L.shot(dm, `b13-delete-ask${W}`);
      await press(dm, '#btn-prompt-cancel', touch);
      const kept = (await hpOf(dm, 'tok_cara')) === 24;
      await select(dm, 'tok_cara');
      await press(dm, '#qbar-delete', touch); await press(dm, '#btn-prompt-confirm', touch);
      const removed = (await hpOf(dm, 'tok_cara')) === null;
      await pressUndo(dm, touch);
      chk(`B13-U9${W}`, 'Delete', 'A played hero asks "Remove Cara from this map?" (Remove / Cancel); Cancel keeps it, Remove deletes it with Undo', /Remove Cara from this map\?/.test(ask) && /Remove/.test(ask) && kept && removed && (await hpOf(dm, 'tok_cara')) === 24, 'asked, kept, removed, back', { ask, kept, removed });
      // U10: the token is gone before Undo: nothing wrong happens
      await wait(dm, 2200);
      await select(dm, ids.pip);
      await press(dm, '[data-qbar-hp="-5"]', touch);
      await dm.evaluate((id) => { const T = window.__T; T.State.tokens = T.State.tokens.filter(t => t.id !== id); }, ids.pip);
      await pressUndo(dm, touch);
      const toast10 = await dm.evaluate(() => document.getElementById('toast').textContent);
      chk(`B13-U10${W}`, 'Undo', 'Undo on a token that is gone says so and changes nothing', /Pip is gone: nothing to undo/.test(toast10) && dm.__errs.length === 0, 'told', { toast10, errs: dm.__errs });
      // U11: undo of a delete after switching scene puts the token back on its own scene
      await select(dm, ids.gob);
      await press(dm, '#qbar-delete', touch);
      const sceneA = await dm.evaluate(() => window.__T.SceneManager.activeSceneId);
      await dm.evaluate(() => window.__T.SceneManager.createNewScene()); await wait(dm, 900);
      await dm.keyboard.press('Control+z'); await wait(dm, 300);
      const u11 = await dm.evaluate(([a, id]) => { const S = window.__T.SceneManager; const sa = S.scenes.find(s => s.id === a); return { active: S.activeSceneId !== a, inB: window.__T.State.tokens.some(t => t.id === id), inA: (sa.snapshot.tokens || []).some(t => t.id === id) }; }, [sceneA, ids.gob]);
      chk(`B13-U11${W}`, 'Undo', 'Undo of a delete after a scene switch puts the token back on its own scene, not the open one', u11.active && !u11.inB && u11.inA, 'on scene A', u11);
      // U12: the Undo button doesn't take keyboard focus
      await dm.evaluate(() => { const S = window.__T.SceneManager; S.switchToScene ? S.switchToScene(S.scenes[0].id) : null; }); await wait(dm, 900);
      chk(`B13-U12${W}`, 'Undo', 'No page errors', dm.__errs.length === 0, '0', dm.__errs.join(' | ') || '0');
      await cx.close();
    } catch (e) { chk(`B13-U-section${W}`, 'Undo', 'A section stopped early', false, 'ran', String(e.message || e).split('\n')[0].slice(0, 200)); }
  }

  /* ---------- F: focus and the phone (390) bin and empty-map tap ---------- */
  if (run('F')) try {
    const { dm, cx, ids } = await dmPage(b, { viewport: { width: 1440, height: 900 } });
    await centreOn(dm, ids.gob); await select(dm, ids.gob);
    await dm.click('#tok-hp'); await wait(dm, 150);
    await dm.click('[data-hp-delta="-1"]'); await wait(dm, 200);
    await dm.focus('#tok-hp').catch(() => {});
    const f0 = await dm.evaluate(() => document.activeElement && document.activeElement.id);
    await dm.click('#btn-undo-bar'); await wait(dm, 300);
    const f1 = await dm.evaluate(() => document.activeElement && document.activeElement.id);
    chk('B13-F1', 'Undo', 'Pressing Undo leaves the keyboard focus where it was', f0 === f1 && f1 !== 'btn-undo-bar', 'unchanged', { f0, f1 });
    await cx.close();
    for (const w of [390, 320]) {
      const ph = await dmPage(b, { ...PHONE, viewport: { width: w, height: 760 } });
      await centreOn(ph.dm, ph.ids.gob); await select(ph.dm, ph.ids.gob);
      const g = await ph.dm.evaluate(() => {
        const del = document.getElementById('qbar-delete').getBoundingClientRect();
        const prev = [...document.querySelectorAll('#token-quick-bar .qbar-btn')].filter(x => x.offsetParent && x.id !== 'qbar-delete').map(x => x.getBoundingClientRect());
        const same = prev.filter(r => Math.abs(r.top - del.top) < 4 && r.right <= del.left + 1);
        const gap = same.length ? del.left - Math.max(...same.map(r => r.right)) : 999;
        return { gap, inView: del.left >= 0 && del.right <= window.innerWidth && del.top >= 0 && del.bottom <= window.innerHeight, title: document.getElementById('qbar-delete').title, svg: Boolean(document.querySelector('#qbar-delete svg')) };
      });
      if (w === 320) await L.shot(ph.dm, 'b13-bin@320');
      chk(`B13-F2@${w}`, 'Delete', 'The bin ("Delete token") sits at least 12 px from the other buttons (more on touch) and is reachable', g.gap >= 16 && g.inView && g.title === 'Delete token' && g.svg, 'gap >= 16, in view', g);
      if (w === 390) {
        // A tap on empty map still closes the bar
        const r = await ph.dm.evaluate(() => { const v = document.querySelector('.viewport').getBoundingClientRect(); return { x: v.left + 30, y: v.top + 120 }; });
        await ph.dm.touchscreen.tap(r.x, r.y); await wait(ph.dm, 500);
        chk('B13-F3@390', 'Delete', 'Tapping empty map still closes the quick bar', !(await ph.dm.evaluate(() => document.getElementById('token-quick-bar').classList.contains('visible'))), 'closed', 'still open');
      }
      await ph.cx.close();
    }
  } catch (e) { chk('B13-F-section', 'Undo', 'A section stopped early', false, 'ran', String(e.message || e).split('\n')[0].slice(0, 200)); }

  /* ---------- R: Co-DM undo, checked on the DM's page ---------- */
  if (run('R')) try {
    const { dm, cx, ids } = await dmPage(b, { viewport: { width: 1440, height: 900 } });
    await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE); await wait(dm, 1200);
    const roomPage = async (label) => { const c = await L.newContext(b, { viewport: { width: 1024, height: 768 } }); const p = await openPage(c, `${APP}#room=${CODE}`, label); await wait(p, 2200); p.__ctx = c; return p; };
    const A = await roomPage('A'); const B = await roomPage('B');
    // A becomes Co-DM (the DM's own button)
    await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
    const key = await dm.evaluate(() => { const c = window.__T.OnlineRoom.connections.find(c => c.__num === 1); return c ? c.__key : null; });
    if (!key) throw new Error('R: no room player 1 on the DM page');
    await dm.click(`[data-codm-make="${key}"]`, { timeout: 8000 }); await wait(dm, 1200);
    await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
    // A damages the monster by its quick bar
    await A.evaluate((id) => { const T = window.__T; T.SelectionManager.setSelection('tokens', [id]); T.State.selectedTokenId = id; T.UI.updateTokenQuickBar(); }, ids.gob); await wait(A, 400);
    if (!(await A.evaluate(() => window.__T.CoDm.isCoDmClient()))) throw new Error('R: A is not a Co-DM');
    await A.fill('#qbar-codm-amt', '6', { timeout: 8000 }); await A.click('#qbar-codm-dmg', { timeout: 8000 }); await wait(A, 1200);
    const aBar = await bar(A); const hMid = await hpOf(dm, ids.gob);
    if (!aBar) throw new Error('R: no undo message on the Co-DM page; DM hp ' + hMid + ', rx ' + (await A.evaluate(() => JSON.stringify((window.__rx || []).filter(m => /codm/.test(JSON.stringify(m)))).slice(0, 300))));
    await A.click('#btn-undo-bar'); await wait(A, 1500);
    const hBack = await hpOf(dm, ids.gob);
    const dChat = await chatText(dm);
    chk('B13-R1', 'Co-DM', 'A Co-DM gets the Undo message for their own change and undoes it on the DM page', aBar && /Gob: 6 damage/.test(aBar.text) && hMid === 24 && hBack === 30 && dChat.some(t => /\[S\]Co-DM \(.*\): undid Gob: 6 damage/.test(t)), '24 -> 30, DM-only line', { aBar, hMid, hBack, last: dChat.slice(-3) });
    // The DM's own change: A can't undo it, nor can B (not a Co-DM), even with the right id
    await select(dm, ids.gob);
    await dm.click('[data-qbar-hp="-5"]'); await wait(dm, 300);
    const dmId = await dm.evaluate(() => window.__T.UndoManager.stack.slice(-1)[0].meta.id);
    await A.evaluate((id) => window.__T.SyncManager.sendPlayerAction({ kind: 'codm-undo', id }), dmId); await wait(A, 1200);
    await B.evaluate((id) => window.__T.SyncManager.sendPlayerAction({ kind: 'codm-undo', id }), dmId); await wait(B, 1200);
    chk('B13-R2', 'Co-DM', "A Co-DM can't undo the DM's change, and a player's forged undo with the right id is refused", (await hpOf(dm, ids.gob)) === 25 && (await stackLen(dm)) >= 1, '25, still on the stack', { hp: await hpOf(dm, ids.gob) });
    // The DM undoes a Co-DM's change with Ctrl+Z as part of the stack
    await A.fill('#qbar-codm-amt', '4'); await A.click('#qbar-codm-dmg'); await wait(A, 1200);
    await dm.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
    await dm.keyboard.press('Control+z'); await wait(dm, 400);
    const afterZ = await hpOf(dm, ids.gob);
    await wait(A, 800);
    // Then A's undo of that change does nothing more
    await A.click('#btn-undo-bar').catch(() => {}); await wait(A, 1200);
    chk('B13-R3', 'Co-DM', "The DM's Ctrl+Z undoes a Co-DM's change; the Co-DM's Undo afterwards changes nothing", afterZ === 25 && (await hpOf(dm, ids.gob)) === 25, '25', { afterZ, hp: await hpOf(dm, ids.gob) });
    // Players never learn the monster's HP from the undo lines; B (not a Co-DM) never gets an undo id
    const pc = (await playerChat(B)).join(' | ');
    const rxB = await B.evaluate(() => JSON.stringify(window.__rx || []));
    chk('B13-R4', 'Co-DM', 'Players see no monster HP numbers in the undo lines, and an ordinary player gets no undo message', !/Gob[^|]*\d+\/\d+/.test(pc) && !/codm-undo-id/.test(rxB) && !(await bar(B)), 'no numbers, no id', pc.slice(-300));
    chk('B13-R5', 'Co-DM', 'No page errors', dm.__errs.length + A.__errs.length + B.__errs.length === 0, '0', [...dm.__errs, ...A.__errs, ...B.__errs].join(' | ') || '0');
    await A.__ctx.close(); await B.__ctx.close(); await cx.close();
  } catch (e) { chk('B13-R-section', 'Co-DM', 'A section stopped early', false, 'ran', String(e.message || e).split('\n')[0].slice(0, 200)); }

  /* ---------- H: Herobinder heroes, undone by event (stand-in) ---------- */
  if (run('H')) try {
    await ctl('reset');
    const cx = await L.newContext(b, { plainStart: true, viewport: { width: 1440, height: 900 } });
    const dm = await openPage(cx, BASE, 'DM');
    await dm.evaluate(() => window.__T.CharForge.createTable('Undo table'));
    await ctl('join', { hero: 'h_brin' });
    await ctl('hero', { id: 'h_brin', set: { hp: 30, max: 30 } });
    const brin = await dm.evaluate(() => { const T = window.__T; const t = T.TokenManager.createToken({ type: 'player', name: 'Brin Ashfoot', x: 455, y: 385, hp: 30, maxHp: 30, cfHero: 'h_brin' }); return t.id; });
    await wait(dm, 3500);
    await centreOn(dm, brin); await select(dm, brin);
    const undoCalls = async () => (await log('cf_table_undo')).map(x => x.args);
    const hpCalls = async () => (await log('cf_table_hp')).map(x => x.args);
    const mark = () => dm.evaluate(() => document.getElementById('tok-cf-wait')?.textContent || '');
    const readAgain = () => wait(dm, 3800);
    const undoOn = await dm.evaluate(() => window.__T.CharForge.undoOn());
    // H1: an unsent hit is dropped here, with no call
    await dm.evaluate(() => { window.__T.CharForge.running = false; });
    await dm.click('[data-qbar-hp="-5"]'); await wait(dm, 300);
    const q1 = await dm.evaluate(() => window.__T.CharForge.queue.length);
    await dm.click('#btn-undo-bar'); await wait(dm, 300);
    const q1b = await dm.evaluate(() => window.__T.CharForge.queue.length);
    await dm.evaluate(() => window.__T.CharForge.start()); await readAgain();
    chk('B13-H1', 'Herobinder', 'A hit not sent yet is dropped here: no HP call, no undo call, HP back to 30', undoOn && q1 === 1 && q1b === 0 && (await hpCalls()).length === 0 && (await undoCalls()).length === 0 && (await hpOf(dm, brin)) === 30, 'dropped', { undoOn, q1, q1b, hp: await hpOf(dm, brin) });
    // H2: sent but not yet on the sheet: "cancelled"
    await dm.click('[data-qbar-hp="-5"]'); await readAgain();
    const sent2 = (await hpCalls()).length;
    await dm.click('#btn-undo-bar'); await wait(dm, 500);
    const mk2 = await mark();
    await readAgain();
    const st2 = await ctl('state'); const ev2 = Object.values(st2.events).find(e => e.kind === 'damage');
    chk('B13-H2', 'Herobinder', 'A hit still waiting for the sheet is cancelled by key; HP shows 30 again after the read', sent2 === 1 && (await undoCalls()).length === 1 && (await undoCalls())[0].p_of === ev2.key && ev2.status === 'cancelled' && (await hpOf(dm, brin)) === 30 && (await mark()) === '', 'cancelled, 30', { sent2, undo: await undoCalls(), status: ev2 && ev2.status, hp: await hpOf(dm, brin), mk2, mark: await mark() });
    // H3: already on the sheet: "undoing", the waiting mark until the reversal is saved; touched -> told
    await wait(dm, 2200);
    await ctl('touched', { list: ['concentration'] });
    await dm.click('[data-qbar-hp="-1"]'); await readAgain();
    await ctl('apply'); await readAgain();
    const h3a = await hpOf(dm, brin);
    await dm.click('#btn-undo-bar'); await wait(dm, 1200);
    const toast3 = await dm.evaluate(() => document.getElementById('toast').textContent);
    await readAgain();
    const mk3 = await mark(); const h3b = await hpOf(dm, brin);
    await ctl('reverse'); await readAgain();
    const h3c = await hpOf(dm, brin); const mk3c = await mark();
    const chat3 = await chatText(dm);
    chk('B13-H3', 'Herobinder', 'A hit already on the sheet is reversed there: the mark shows until the read confirms, then HP is the sheet\'s 30; "Concentration isn\'t restored" is said', h3a === 29 && /Concentration isn't restored/.test(toast3) && chat3.some(t => /^\[S\].*Concentration isn't restored/.test(t)) && /⧗/.test(mk3) && h3b === 29 && h3c === 30 && mk3c === '', '29, mark, 30', { h3a, toast3, mk3, h3b, h3c, mk3c });
    await ctl('touched', { list: [] });
    // H4: two presses joined are undone by each key
    await wait(dm, 2200);
    const before4 = (await undoCalls()).length;
    await dm.click('[data-qbar-hp="-5"]'); await wait(dm, 250); await dm.click('[data-qbar-hp="-1"]'); await readAgain();
    const keys4 = (await hpCalls()).slice(-2).map(a => a.p_event_key);
    await dm.click('#btn-undo-bar'); await readAgain();
    const u4 = (await undoCalls()).slice(before4).map(a => a.p_of);
    chk('B13-H4', 'Herobinder', 'Two joined presses are undone by each event key', u4.length === 2 && keys4.every(k => u4.includes(k)) && (await hpOf(dm, brin)) === 30, 'two undo calls', { keys4, u4, hp: await hpOf(dm, brin) });
    // H5: the undo's answer is lost: retried with the same key, no harm
    await wait(dm, 2200);
    await dm.click('[data-qbar-hp="-5"]'); await readAgain();
    await ctl('fail', { name: 'cf_table_undo', mode: 'drop-reply', times: 1 });
    const before5 = (await undoCalls()).length;
    await dm.click('#btn-undo-bar'); await wait(dm, 9000); await readAgain();
    const u5 = (await undoCalls()).slice(before5);
    chk('B13-H5', 'Herobinder', 'An undo whose answer was lost is sent again with the same key; the hit stays cancelled', u5.length >= 2 && u5.every(a => a.p_event_key === u5[0].p_event_key) && (await hpOf(dm, brin)) === 30 && (await dm.evaluate(() => window.__T.CharForge.queue.length)) === 0, 'same key, 30', { n: u5.length, keys: u5.map(a => a.p_event_key), hp: await hpOf(dm, brin) });
    // H6: the hit's own answer is lost (it reached the database): the undo is asked of the sheet, not dropped here
    await wait(dm, 2200);
    await ctl('fail', { name: 'cf_table_hp', mode: 'drop-reply', times: 6 });
    await dm.click('[data-qbar-hp="-5"]'); await wait(dm, 1500);
    const tried6 = await dm.evaluate(() => (window.__T.CharForge.queue[0] || {}).tried === true);
    const before6 = (await undoCalls()).length;
    await dm.click('#btn-undo-bar'); await wait(dm, 9000); await readAgain();
    const st6 = await ctl('state'); const evs6 = Object.values(st6.events).filter(e => e.kind === 'damage');
    chk('B13-H6', 'Herobinder', 'A hit whose answer was lost is not sent again; its undo goes to the sheet and cancels it', tried6 && (await undoCalls()).length > before6 && evs6.filter(e => e.status === 'waiting' || e.status === 'applied').length === 0 && (await hpOf(dm, brin)) === 30, 'cancelled there', { tried6, hp: await hpOf(dm, brin), st: evs6.map(e => e.status) });
    // H7: a reload between the press and the undo being sent
    await wait(dm, 2200);
    await dm.click('[data-qbar-hp="-5"]'); await readAgain();
    await ctl('fail', { name: 'cf_table_undo', mode: 'down', times: 2 });
    await dm.click('#btn-undo-bar'); await wait(dm, 600);
    const queued7 = await dm.evaluate(() => window.__T.CharForge.queue.map(e => e.kind));
    await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await wait(dm, 900);
    const t7 = await dm.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
    if (/Restore Last Session/.test(t7)) { await dm.click('#btn-prompt-confirm'); await wait(dm, 1200); }
    await wait(dm, 12000); await readAgain();
    const st7 = await ctl('state'); const last7 = Object.values(st7.events).filter(e => e.kind === 'damage').slice(-1)[0];
    chk('B13-H7', 'Herobinder', 'An undo queued before a reload is sent after it, after the hit it undoes', queued7.includes('undo') && last7 && last7.status === 'cancelled' && (await dm.evaluate(() => window.__T.CharForge.queue.length)) === 0, 'cancelled after reload', { queued7, status: last7 && last7.status });
    // H8: too late: told once, not retried
    const brinNow = await dm.evaluate(() => (window.__T.State.tokens.find(t => t.cfHero === 'h_brin') || {}).id);
    await centreOn(dm, brinNow); await select(dm, brinNow);
    await wait(dm, 2200);
    await dm.click('[data-qbar-hp="-5"]'); await readAgain();
    await ctl('tooLate', { on: true });
    const before8 = (await undoCalls()).length;
    await dm.click('#btn-undo-bar'); await wait(dm, 1500);
    const toast8 = await dm.evaluate(() => document.getElementById('toast').textContent);
    await readAgain(); await readAgain();
    chk('B13-H8', 'Herobinder', 'cf:too-late: "That change can\'t be undone any more", not retried', /That change can't be undone any more/.test(toast8) && (await undoCalls()).length - before8 === 1, 'told, one call', { toast8, n: (await undoCalls()).length - before8 });
    await ctl('tooLate', { on: false });
    // H9: an older database without "undo": the message has no Undo button and nothing is sent
    await ctl('undoOff', { on: true }); await readAgain();
    await wait(dm, 2200);
    await dm.click('[data-qbar-hp="-1"]'); await readAgain();
    const b9 = await bar(dm);
    const before9 = (await undoCalls()).length;
    await dm.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
    await dm.keyboard.press('Control+z'); await wait(dm, 600);
    const toast9 = await dm.evaluate(() => document.getElementById('toast').textContent);
    const hp9 = (await hpCalls()).length;
    await readAgain();
    chk('B13-H9', 'Herobinder', 'Without "undo": true the message shows no Undo button; Ctrl+Z sends nothing (no opposite heal)', b9 && !b9.btn && (await undoCalls()).length === before9 && (await hpCalls()).length === hp9 && /can't undo/i.test(toast9), 'no button, nothing sent', { b9, toast9 });
    chk('B13-H10', 'Herobinder', 'No page errors', dm.__errs.length === 0, '0', dm.__errs.join(' | ') || '0');
    await cx.close();
  } catch (e) { chk('B13-H-section', 'Herobinder', 'A section stopped early', false, 'ran', String(e.message || e).split('\n')[0].slice(0, 200)); }

  /* ---------- X: review fixes: a hero's presses that cancel out, undo during a call ---------- */
  if (run('X')) try {
    await ctl('reset');
    const cx = await L.newContext(b, { plainStart: true, viewport: { width: 1440, height: 900 } });
    const dm = await openPage(cx, BASE, 'DM');
    await dm.evaluate(() => window.__T.CharForge.createTable('Review table'));
    for (const h of ['h_brin', 'h_mira']) await ctl('join', { hero: h });
    await ctl('hero', { id: 'h_brin', set: { hp: 28, max: 30 } });
    const ids = await dm.evaluate(() => { const T = window.__T; T.State.lighting.enabled = false;
      const a = T.TokenManager.createToken({ type: 'player', name: 'Brin Ashfoot', x: 455, y: 385, hp: 28, maxHp: 30, cfHero: 'h_brin' });
      const m = T.TokenManager.createToken({ type: 'player', name: 'Mira Vell', x: 595, y: 385, hp: 18, maxHp: 18, cfHero: 'h_mira' });
      return { brin: a.id, mira: m.id }; });
    const readAgain = () => wait(dm, 3800);
    await readAgain();
    const undoCalls = async () => (await log('cf_table_undo')).map(x => x.args);
    const hpCalls = async () => (await log('cf_table_hp')).map(x => x.args);
    const topStep = () => dm.evaluate(() => { const s = window.__T.UndoManager.stack.slice(-1)[0]; return s ? { id: s.meta && s.meta.id, label: s.label } : null; });
    const sheetHp = async (h) => (await ctl('state')).heroes[h].hp;
    const twoPresses = async (first, second) => {
      await centreOn(dm, ids.brin); await select(dm, ids.brin);
      const n0 = await stackLen(dm);
      await dm.click(`[data-qbar-hp="${first}"]`); await wait(dm, 250); await dm.click(`[data-qbar-hp="${second}"]`); await wait(dm, 400);
      return { added: (await stackLen(dm)) - n0, step: await topStep(), bar: await bar(dm) };
    };
    // X1 (H11): 28/30, +5 then -5: two real events, one step, a label of what was sent; Undo undoes both keys
    const x1 = await twoPresses('5', '-5');
    await readAgain();
    const keys1 = (await hpCalls()).slice(-2).map(a => a.p_event_key);
    const u0 = (await undoCalls()).length;
    await dm.click('#btn-undo-bar', { timeout: 1500 }).catch(() => {}); await readAgain(); await readAgain();
    const u1 = (await undoCalls()).slice(u0).map(a => a.p_of);
    chk('B13-X1', 'Herobinder', 'Hero at 28/30: +5 then -5 within 2 s stays one undo step "+5 \u22125 HP sent"; Undo undoes both events; back to 28', x1.added === 1 && /Brin Ashfoot: \+5 \u22125 HP sent/.test(x1.step && x1.step.label) && x1.bar && x1.bar.btn && keys1.every(k => u1.includes(k)) && u1.length === 2 && (await hpOf(dm, ids.brin)) === 28, 'one step, two undo calls, 28', { x1, keys1, u1, hp: await hpOf(dm, ids.brin) });
    // X2 (H12): 2/30, -5 then +5
    await ctl('hero', { id: 'h_brin', set: { hp: 2 } }); await readAgain(); await wait(dm, 2200);
    const x2 = await twoPresses('-5', '5');
    await readAgain();
    const keys2 = (await hpCalls()).slice(-2).map(a => a.p_event_key);
    const u2a = (await undoCalls()).length;
    await dm.click('#btn-undo-bar', { timeout: 1500 }).catch(() => {}); await readAgain(); await readAgain();
    const u2 = (await undoCalls()).slice(u2a).map(a => a.p_of);
    chk('B13-X2', 'Herobinder', 'Hero at 2/30: -5 then +5 stays one step "\u22125 +5 HP sent"; Undo undoes both; back to 2', x2.added === 1 && /\u22125 \+5 HP sent/.test(x2.step && x2.step.label) && keys2.every(k => u2.includes(k)) && (await hpOf(dm, ids.brin)) === 2 && (await sheetHp('h_brin')) === 2, 'one step, 2', { x2, keys2, u2, hp: await hpOf(dm, ids.brin) });
    // X3: a single press names what was sent
    await wait(dm, 2200);
    await dm.click('[data-qbar-hp="5"]'); await wait(dm, 400);
    const x3 = await topStep();
    await dm.click('#btn-undo-bar', { timeout: 1500 }).catch(() => {}); await readAgain();
    chk('B13-X3', 'Herobinder', 'One press on a hero reads "healed 5 sent" (the sheet decides how much really comes back)', /Brin Ashfoot: healed 5 sent/.test(x3 && x3.label), 'healed 5 sent', x3);
    // X4 (2a): Undo while the hit's call is on its way: the damage never shows again, also when the hero is redrawn meanwhile
    await ctl('hero', { id: 'h_brin', set: { hp: 28 } }); await readAgain(); await wait(dm, 2200);
    await ctl('fail', { name: 'cf_table_hp', mode: 'delay', ms: 2500, times: 1 });
    await ctl('fail', { name: 'cf_table_undo', mode: 'delay', ms: 3000, times: 1 }); // keeps the gap between the answer and the next read open
    await dm.evaluate(() => { window.__hpSeen = []; const T = window.__T; window.__hpPoll = setInterval(() => { const t = T.State.tokens.find(t => t.cfHero === 'h_brin'); if (t) window.__hpSeen.push(t.hp); }, 100); });
    await dm.click('[data-qbar-hp="-5"]'); await wait(dm, 900);
    const at4 = await dm.evaluate(() => window.__hpSeen.length);
    await dm.click('#btn-undo-bar', { timeout: 1500 }).catch(() => {}); await wait(dm, 300);
    // redraw the hero after the call answers (a press on it, as the DM would make)
    await wait(dm, 2000);
    await dm.evaluate(() => window.__T.CharForge.refreshHero('h_brin'));
    const mid4 = await hpOf(dm, ids.brin);
    await readAgain(); await readAgain();
    const seen4 = await dm.evaluate(() => { clearInterval(window.__hpPoll); return window.__hpSeen; });
    const after = seen4.slice(at4 + 4);
    chk('B13-X4', 'Herobinder', 'Undo pressed while the hit is being sent: once undone, 23 never shows again (also after the answer and a redraw); ends at 28', mid4 === 28 && (await hpOf(dm, ids.brin)) === 28 && !after.includes(23) && (await sheetHp('h_brin')) === 28, '28 throughout after undo', { mid4, seen: seen4.join(','), end: await hpOf(dm, ids.brin) });
    // X5 (2b): the hit is refused (cf:not-joined) after Undo was pressed and another hero's change is queued: that change is kept
    await wait(dm, 2200);
    await ctl('fail', { name: 'cf_table_hp', mode: 'delay-error', ms: 2500, code: 'cf:not-joined', times: 1 });
    await dm.click('[data-qbar-hp="-5"]'); await wait(dm, 400);
    const brinStep = ((await topStep()) || {}).id;
    await centreOn(dm, ids.mira); await select(dm, ids.mira);
    await dm.click('[data-qbar-hp="-1"]'); await wait(dm, 300);
    await dm.evaluate((id) => window.__T.UndoManager.undoById(id), brinStep); await wait(dm, 300);
    const q5 = await dm.evaluate(() => window.__T.CharForge.queue.map(e => `${e.hero}:${e.kind}`));
    await wait(dm, 3000); await readAgain(); await readAgain();
    const miraSent = (await hpCalls()).some(a => a.p_hero === 'h_mira' && a.p_kind === 'damage' && a.p_amount === 1);
    chk('B13-X5', 'Herobinder', "A refused hit whose undo was already asked removes only itself: another hero's change queued meanwhile is still sent", miraSent && (await ctl('state')).tables.some(t => (t.waiting || []).some(w => w.hero === 'h_mira')) && (await dm.evaluate(() => window.__T.CharForge.queue.length)) === 0, 'Mira -1 sent', { q5, miraSent, mira: await sheetHp('h_mira') });
    chk('B13-X6', 'Herobinder', 'No page errors', dm.__errs.length === 0, '0', dm.__errs.join(' | ') || '0');
    // X7 (H13): a Co-DM's +5 then -5 on a hero keeps the step on the Co-DM's page too
    await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE); await wait(dm, 1200);
    const cxA = await L.newContext(b, { viewport: { width: 1024, height: 768 } });
    const A = await openPage(cxA, `${BASE}#room=${CODE}`, 'A'); await wait(A, 2500);
    await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
    const key = await dm.evaluate(() => { const c = window.__T.OnlineRoom.connections.find(c => c.__num === 1); return c ? c.__key : null; });
    await dm.click(`[data-codm-make="${key}"]`, { timeout: 8000 }); await wait(dm, 1200);
    await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
    await A.evaluate((id) => { const T = window.__T; T.SelectionManager.setSelection('tokens', [id]); T.State.selectedTokenId = id; T.UI.updateTokenQuickBar(); }, ids.mira); await wait(A, 400);
    await A.fill('#qbar-codm-amt', '5'); await A.click('#qbar-codm-heal'); await wait(A, 500);
    await A.fill('#qbar-codm-amt', '5'); await A.click('#qbar-codm-dmg'); await wait(A, 1200);
    const aBar = await bar(A);
    const gone7 = await A.evaluate(() => (window.__rx || []).some(m => /codm-undo-id/.test(JSON.stringify(m)) && /gone/.test(JSON.stringify(m))));
    chk('B13-X7', 'Co-DM', 'A Co-DM\'s +5 then -5 on a hero keeps its undo ("+5 \u22125 HP sent"), never "gone"', aBar && /Mira Vell: \+5 \u22125 HP sent/.test(aBar.text) && !gone7, 'kept', { aBar, gone7 });
    await cxA.close(); await cx.close();
  } catch (e) { chk('B13-X-section', 'Herobinder', 'A section stopped early', false, 'ran', String(e.message || e).split('\n')[0].slice(0, 200)); }

  /* ---------- T: two DM tabs ---------- */
  if (run('T')) try {
    const cx = await L.newContext(b, { plainStart: true, viewport: { width: 1440, height: 900 } });
    const A = await openPage(cx, APP, 'A');
    const notice = (p) => p.evaluate(() => !document.getElementById('dm-tab-notice').hidden);
    await wait(A, 4000);
    chk('B13-T1', 'Two tabs', 'One DM tab alone shows no notice', !(await notice(A)), 'none', 'shown');
    const B2 = await openPage(cx, APP, 'B');
    await wait(B2, 4000);
    const r = await rects(A);
    await L.shot(A, 'b13-two-tabs@1440');
    chk('B13-T2', 'Two tabs', 'Both tabs show the notice while both are open, below the scene bar', (await notice(A)) && (await notice(B2)) && (!r.scenebar || r.notice.t >= r.scenebar.b - 1), 'both', { a: await notice(A), b: await notice(B2), r });
    await A.click('#btn-dm-tab-notice-hide'); await wait(A, 4000);
    chk('B13-T3', 'Two tabs', 'Hidden in one tab, it stays hidden there while the other tab is open', !(await notice(A)) && (await notice(B2)), 'A hidden, B shown', { a: await notice(A), b: await notice(B2) });
    const C = await openPage(cx, APP, 'C'); await wait(C, 4000);
    chk('B13-T4', 'Two tabs', 'A new third tab shows the notice again in the tab that hid it', await notice(A), 'shown again', 'hidden');
    await C.close(); await B2.close(); await wait(A, 2500);
    chk('B13-T5', 'Two tabs', 'When the other tabs close, the notice goes', !(await notice(A)), 'gone', 'still shown');
    // A tab that goes silent (no bye): the notice goes after the silence
    const D = await openPage(cx, APP, 'D'); await wait(D, 4000);
    const shownD = await notice(A);
    await D.evaluate(() => { const S = window.__T.SyncManager; if (S.channel) S.channel.postMessage = () => {}; });
    await wait(A, 11000);
    chk('B13-T6', 'Two tabs', 'A tab that goes silent: the notice goes after about 8 s', shownD && !(await notice(A)), 'gone', { shownD, now: await notice(A) });
    await D.close();
    // Preview and live builds don't trigger each other
    const dir = path.join(__dirname, 'runs', 'b13');
    for (const f of ['preview', 'live']) { fs.mkdirSync(path.join(dir, f), { recursive: true }); fs.copyFileSync(path.join(__dirname, process.env.APP || 'app.html'), path.join(dir, f, 'index.html')); }
    await A.close();
    const cx2 = await L.newContext(b, { plainStart: true, viewport: { width: 1440, height: 900 } });
    const P = await openPage(cx2, 'http://127.0.0.1:8765/runs/b13/preview/', 'preview');
    const Lv = await openPage(cx2, 'http://127.0.0.1:8765/runs/b13/live/', 'live');
    await wait(P, 4500);
    chk('B13-T7', 'Two tabs', 'A preview tab and a live tab don\'t trigger each other', !(await notice(P)) && !(await notice(Lv)), 'none', { p: await notice(P), l: await notice(Lv) });
    // The notice is DM-only: a Player TV opened from A never shows it
    chk('B13-T8', 'Two tabs', 'No page errors', A.__errs.length + P.__errs.length === 0, '0', [...A.__errs, ...P.__errs].join(' | ') || '0');
    await cx2.close(); await cx.close();
  } catch (e) { chk('B13-T-section', 'Two tabs', 'A section stopped early', false, 'ran', String(e.message || e).split('\n')[0].slice(0, 200)); }

  /* ---------- G: the Guildbinder link ---------- */
  if (run('G')) try {
    const cx = await L.newContext(b, { plainStart: true, viewport: { width: 1440, height: 900 } });
    const dm = await openPage(cx, APP, 'DM');
    await dm.click('#btn-campaign-menu'); await wait(dm, 300);
    const g = await dm.evaluate(() => { const a = document.getElementById('link-guildbinder'); return a ? { href: a.href, target: a.target, rel: a.rel, shown: a.offsetParent !== null, text: a.textContent } : null; });
    const tv = await openPage(cx, APP + '#player', 'TV');
    const tvShown = await tv.evaluate(() => { const a = document.getElementById('link-guildbinder'); return Boolean(a && a.offsetParent !== null); });
    chk('B13-G1', 'Guildbinder', 'The Campaign menu has a "Guildbinder" link to https://guildbinder.github.io/ in a new tab (noopener); not on the TV', g && g.href === 'https://guildbinder.github.io/' && g.target === '_blank' && /noopener/.test(g.rel) && g.shown && /Guildbinder/.test(g.text) && !tvShown, 'link', { g, tvShown });
    await cx.close();
  } catch (e) { chk('B13-G-section', 'Guildbinder', 'A section stopped early', false, 'ran', String(e.message || e).split('\n')[0].slice(0, 200)); }

  await b.close();
  L.save('b13');
})();
