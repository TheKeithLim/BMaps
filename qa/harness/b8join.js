// B8 review fixes: a joining token (a self-named room player or a CharForge hero) never changes what players have
// explored or seen; it goes beside a hero players can see. Also names with a bracketed note, and the hero list label.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const wait = (p, ms = 900) => p.waitForTimeout(ms);
async function openPage(ctx, hash = '', label = 'page') {
  const p = await ctx.newPage(); p.__errs = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 700);
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await wait(p, 800); }
  return p;
}
// What players have: explored pixels and the monsters they can see (on the DM's page, which decides, and on a player's page)
const state = (p) => p.evaluate(() => {
  const T = window.__T; const F = T.FogEngine;
  if (T.State.viewMode === 'dm' && T.SceneManager.isViewingLiveScene()) F.recompute();
  const ex = F.exploredCanvas; let n = 0;
  if (ex && ex._ctx) { const d = ex._ctx.getImageData(0, 0, ex.width, ex.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 28) n++; }
  const mons = T.State.tokens.filter(t => t.type === 'monster' && !t.hidden && F.getTokenVisibility(t) !== 'hidden').map(t => t.name).sort();
  return { explored: n, mons };
});
const joinedTok = (dm, name) => dm.evaluate(n => {
  const T = window.__T; const toks = T.CharForge.liveSceneTokens() || [];
  const t = toks.find(x => x.name === n); if (!t) return null;
  const heroes = toks.filter(x => x !== t && x.type === 'player' && !x.hidden);
  const c = T.State.grid.cellSize || 70;
  const near = heroes.length ? Math.min(...heroes.map(h => Math.hypot(h.x - t.x, h.y - t.y))) / c : 99;
  return { id: t.id, x: t.x, y: t.y, vision: t.visionEnabled, near: Math.round(near * 10) / 10, held: Boolean(t.joinHold || (T.CharForge.held && T.CharForge.held.has && T.CharForge.held.has(t.id))) };
}, name);
async function typeName(p, name) {
  await p.waitForSelector('#rp-name-modal.visible', { timeout: 15000 });
  await p.click('#rp-name-input', { clickCount: 3 }); await p.keyboard.press('Backspace');
  await p.keyboard.type(name); await p.click('#rp-join'); await wait(p, 1800);
}
const label = (p) => p.evaluate(() => document.getElementById('player-sync-text')?.textContent || '');

(async () => {
  L.setPass('b8join');
  await ctl('reset');
  const b = await L.chromium.launch();

  // ---------- J1/J2: live scene, lighting on, two heroes in the west room ----------
  {
    const ctx = await L.newContext(b);
    const dm = await openPage(ctx, '', 'DM');
    await dm.evaluate(async () => { await window.__T.CharForge.createTable('Join table'); });
    await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'JOIN-4821-K7QM'); await wait(dm, 1200);
    const tv = await openPage(ctx, '#player', 'TV'); await wait(tv, 1800);
    const watch = await L.newContext(b, { nameWindow: true }); const W = await openPage(watch, '#room=JOIN-4821-K7QM', 'W');
    await W.waitForSelector('#rp-name-modal.visible', { timeout: 15000 }); await W.click('#rp-watch'); await wait(W, 2000);
    const s0 = await state(dm), w0 = await state(W), t0 = await state(tv);
    const cx = await L.newContext(b, { nameWindow: true }); const P = await openPage(cx, '#room=JOIN-4821-K7QM', 'P');
    await typeName(P, 'Cara');
    await wait(dm, 1500);
    const s1 = await state(dm), w1 = await state(W), t1 = await state(tv);
    const cara = await joinedTok(dm, 'Cara');
    L.check('B8-J1', 'Join', 'A self-named player joins on the live scene (lighting on): their token goes beside a hero, and players\' explored area and visible monsters don\'t change (DM, Room, TV)', cara && cara.near <= 2.9 && s1.explored <= s0.explored && JSON.stringify(s1.mons) === JSON.stringify(s0.mons) && JSON.stringify(w1.mons) === JSON.stringify(w0.mons) && JSON.stringify(t1.mons) === JSON.stringify(t0.mons) && w1.explored <= w0.explored, 'beside a hero; nothing new', `tok=${JSON.stringify(cara)} dm ${JSON.stringify(s0)}→${JSON.stringify(s1)} room ${JSON.stringify(w0)}→${JSON.stringify(w1)} tv ${JSON.stringify(t0)}→${JSON.stringify(t1)}`, { severity: 'Critical' });
    await ctl('join', { hero: 'h_mira' });
    await dm.waitForFunction(() => window.__T.State.tokens.some(t => t.cfHero === 'h_mira'), null, { timeout: 15000 }).catch(() => {});
    await wait(dm, 1500);
    const s2 = await state(dm), w2 = await state(W), t2 = await state(tv);
    const mira = await joinedTok(dm, 'Mira Vell');
    L.check('B8-J2', 'Join', 'A CharForge hero joins on the live scene: beside a hero, and nothing new is explored or seen by players', mira && mira.near <= 2.9 && s2.explored <= s1.explored && JSON.stringify(s2.mons) === JSON.stringify(s1.mons) && JSON.stringify(w2.mons) === JSON.stringify(w1.mons) && JSON.stringify(t2.mons) === JSON.stringify(t1.mons), 'beside; nothing new', `tok=${JSON.stringify(mira)} dm ${JSON.stringify(s1)}→${JSON.stringify(s2)} room ${JSON.stringify(w2)} tv ${JSON.stringify(t2)}`, { severity: 'Critical' });
    // The DM moves Cara: an ordinary token again (vision on if it was held)
    const heldBefore = cara && cara.held;
    if (cara) {
      const sp = await L.screenPos(dm, cara.x, cara.y);
      await dm.evaluate(() => { window.__T.UI.setLayer('tokens'); window.__T.UI.setTool('select'); });
      await dm.mouse.move(sp.x, sp.y); await dm.mouse.down(); await dm.mouse.move(sp.x + 5, sp.y + 70, { steps: 5 }); await dm.mouse.up(); await wait(dm, 600);
    }
    const caraAfter = await joinedTok(dm, 'Cara');
    L.check('B8-J3', 'Join', 'After the DM moves a joined token it is an ordinary token with vision on', caraAfter && caraAfter.vision === true && !caraAfter.held, 'vision on', `held before=${heldBefore} after=${JSON.stringify(caraAfter)}`);
    await L.shot(dm, 'b8join-live-1440');
    await ctx.close(); await watch.close(); await cx.close();
  }

  // ---------- J4: while the DM prepares another scene ----------
  await ctl('reset');
  {
    const ctx = await L.newContext(b);
    const dm = await openPage(ctx, '', 'DM');
    await dm.evaluate(async () => { await window.__T.CharForge.createTable('Prep table'); });
    await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'PREP-4821-K7QM'); await wait(dm, 1200);
    const watch = await L.newContext(b, { nameWindow: true }); const W = await openPage(watch, '#room=PREP-4821-K7QM', 'W');
    await W.waitForSelector('#rp-name-modal.visible', { timeout: 15000 }); await W.click('#rp-watch'); await wait(W, 2000);
    const s0 = await state(dm), w0 = await state(W);
    const live = await dm.evaluate(async () => { const T = window.__T; T.SceneManager.setLiveScene(T.SceneManager.activeSceneId); const id = T.SceneManager.activeSceneId; T.SceneManager.captureCurrentIntoActive(); await T.SceneManager.createNewScene(); return id; });
    await wait(dm, 1000);
    const cx = await L.newContext(b, { nameWindow: true }); const P = await openPage(cx, '#room=PREP-4821-K7QM', 'P');
    await typeName(P, 'Dara');
    await ctl('join', { hero: 'h_brin' }); await wait(dm, 5000);
    const wMid = await state(W);
    await dm.evaluate(async (id) => { await window.__T.SceneManager.switchToScene(id); }, live); await wait(dm, 2500);
    const s1 = await state(dm); await wait(W, 1500); const w1 = await state(W);
    const dara = await joinedTok(dm, 'Dara'); const brin = await joinedTok(dm, 'Brin Ashfoot');
    L.check('B8-J4', 'Join', 'Joining while the DM prepares another scene (a self-named player and a CharForge hero): both land on the live scene beside a hero; after the DM returns nothing new is explored or seen', dara && brin && dara.near <= 2.9 && brin.near <= 2.9 && s1.explored <= s0.explored && JSON.stringify(s1.mons) === JSON.stringify(s0.mons) && JSON.stringify(wMid.mons) === JSON.stringify(w0.mons) && JSON.stringify(w1.mons) === JSON.stringify(w0.mons), 'beside; nothing new', `dara=${JSON.stringify(dara)} brin=${JSON.stringify(brin)} dm ${JSON.stringify(s0)}→${JSON.stringify(s1)} room ${JSON.stringify(w0)}→${JSON.stringify(wMid)}→${JSON.stringify(w1)}`, { severity: 'Critical' });
    await ctx.close(); await watch.close(); await cx.close();
  }

  // ---------- J5: no hero in view (both hidden), lighting on; J6: lighting off ----------
  await ctl('reset');
  {
    const ctx = await L.newContext(b);
    const dm = await openPage(ctx, '', 'DM');
    await dm.evaluate(() => { const T = window.__T; T.State.tokens.filter(t => t.type === 'player').forEach(t => { t.hidden = true; }); T.FogEngine.markDirty(true); T.FogEngine.recompute(); });
    const toasts = []; await dm.exposeFunction('__toast', t => toasts.push(t));
    await dm.evaluate(() => { const U = window.__T.UI; const o = U.showToast.bind(U); U.showToast = (m, ...r) => { window.__toast(m); return o(m, ...r); }; });
    await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'NONE-4821-K7QM'); await wait(dm, 1200);
    const s0 = await state(dm);
    const cx = await L.newContext(b, { nameWindow: true }); const P = await openPage(cx, '#room=NONE-4821-K7QM', 'P');
    await typeName(P, 'Esk');
    const s1 = await state(dm); const esk = await joinedTok(dm, 'Esk');
    L.check('B8-J5', 'Join', 'No hero in view (lighting on): the token goes near the middle of the DM\'s view with vision off, nothing is explored, and the DM gets a short notice', esk && esk.vision === false && esk.held && s1.explored <= s0.explored && JSON.stringify(s1.mons) === JSON.stringify(s0.mons) && toasts.some(t => /vision is off/.test(t)), 'vision off; notice', `tok=${JSON.stringify(esk)} ${JSON.stringify(s0)}→${JSON.stringify(s1)} toasts=${toasts.join('|')}`, { severity: 'Critical' });
    // the DM switches its vision on in the inspector: released
    await dm.evaluate((id) => { const T = window.__T; T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [id]); T.UI.renderInspector(); }, esk && esk.id);
    await wait(dm, 400);
    const hasBox = await dm.$('#chk-tok-vision');
    if (hasBox) { await dm.evaluate(() => document.getElementById('chk-tok-vision').scrollIntoView()); await dm.click('#chk-tok-vision'); }
    const esk2 = await joinedTok(dm, 'Esk');
    L.check('B8-J6', 'Join', 'The DM turns the held token\'s vision on in the inspector: it is an ordinary token from then on', esk2 && esk2.vision === true && !esk2.held, 'vision on', JSON.stringify(esk2));
    // lighting off: beside a visible hero
    await dm.evaluate(() => { const T = window.__T; T.State.tokens.filter(t => t.type === 'player' && t.name !== 'Esk').forEach(t => { t.hidden = false; }); T.State.lighting.enabled = false; T.SyncManager.broadcastNow({}); });
    const cy = await L.newContext(b, { nameWindow: true }); const Q = await openPage(cy, '#room=NONE-4821-K7QM', 'Q');
    await typeName(Q, 'Fen');
    const fen = await joinedTok(dm, 'Fen');
    L.check('B8-J7', 'Join', 'Lighting off: the joined token goes beside a hero players can see', fen && fen.near <= 2.9, 'beside', JSON.stringify(fen));
    await ctx.close(); await cx.close(); await cy.close();
  }

  // ---------- N9/N10: names with a note in brackets; the hero list says which player has a hero ----------
  await ctl('reset');
  {
    const ctx = await L.newContext(b);
    const dm = await openPage(ctx, '', 'DM');
    await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'NAME-4821-K7QM'); await wait(dm, 1200);
    const cx = await L.newContext(b, { nameWindow: true }); const P = await openPage(cx, '#room=NAME-4821-K7QM', 'P');
    await typeName(P, 'aldric');
    const ask = await dm.evaluate(() => document.getElementById('prompt-modal').classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : '');
    await dm.click('#btn-prompt-confirm'); await wait(P, 1500);
    const lab = await label(P);
    const n = await dm.evaluate(() => window.__T.State.tokens.filter(t => /^aldric/i.test(t.name)).length);
    L.check('B8-N9', 'Name', 'Typing "aldric" when the token is "Aldric (Fighter)" asks the DM (the bracketed note is ignored); Link links it; no second Aldric', /Link Aldric \(Fighter\)/.test(ask) && lab.startsWith('Aldric (Fighter)') && n === 1, 'asked, linked, one token', `ask=${ask} label=${lab} tokens=${n}`);
    // two unowned "Lyra (…)" tokens: the DM picks one
    await dm.evaluate(() => { const T = window.__T; const l = T.State.tokens.find(t => t.name.startsWith('Lyra')); T.TokenManager.createToken({ type: 'player', name: 'Lyra (Bard)', x: l.x, y: l.y + 140 }); T.SyncManager.broadcastNow({}); });
    const cy = await L.newContext(b, { nameWindow: true }); const Q = await openPage(cy, '#room=NAME-4821-K7QM', 'Q');
    await typeName(Q, 'Lyra');
    const ask2 = await dm.evaluate(() => ({ t: document.getElementById('prompt-modal-title').textContent, opts: [...document.querySelectorAll('#rp-dm-pick option')].map(o => o.textContent) }));
    const bard = await dm.evaluate(() => window.__T.State.tokens.find(t => t.name === 'Lyra (Bard)').id);
    if (ask2.opts.length) await dm.selectOption('#rp-dm-pick', bard);
    await dm.click('#btn-prompt-confirm'); await wait(Q, 1500);
    const lab2 = await label(Q);
    L.check('B8-N10', 'Name', 'Two unowned tokens match (Lyra (Elf Ranger), Lyra (Bard)): the DM chooses which one in the prompt', ask2.opts.length === 2 && /Which token/.test(ask2.t) && lab2.startsWith('Lyra (Bard)'), 'DM picks', `ask=${JSON.stringify(ask2)} label=${lab2}`);
    await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 400);
    const opt = await dm.evaluate(() => [...document.querySelectorAll('select.rp-add option')].map(o => o.textContent).filter(t => /now/.test(t)));
    await L.shot(dm, 'b8join-panel-1440');
    L.check('B8-N11', 'Panel', 'In the hero list a hero someone already plays says which player: "(now Player n)"', opt.length > 0 && opt.every(t => /\(now Player \d+\)$/.test(t)), '(now Player n)', opt.join(' / '));
    const errs = [dm, P, Q].flatMap(p => p.__errs);
    L.check('B8-JE', 'Errors', 'No page errors', errs.length === 0, 'none', errs.slice(0, 5).join(' | '));
    await ctx.close(); await cx.close(); await cy.close();
  }
  L.save('b8join');
  await b.close();
})().catch(e => { console.error(e); L.save('b8join'); process.exit(1); });
