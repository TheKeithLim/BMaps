// B12: the Waiting Room. A new Online Room player who joins a live scene with no heroes waits in a plain, bright
// "Waiting Room" scene while the DM prepares; Send to players then carries the party's tokens to the scene going live.
// The DM's unfinished map never reaches the player's device. Runs at 1440 and 1024 (mouse) and 390 (touch).
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const wait = (p, ms = 900) => p.waitForTimeout(ms);
const chk = (id, desc, st, detail) => L.check(id, 'Waiting Room', desc, st === 'Pass', 'as described', detail);
const SECRET = 'Ogre Lair';          // the scene the DM is preparing: nothing from it may reach a waiting player
const MONSTER = 'Secret Ogre';
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };

async function openPage(ctx, hash = '', label = 'page', { keepRestore = false } = {}) {
  const p = await ctx.newPage(); p.__errs = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  p.on('dialog', d => d.accept().catch(() => {}));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 700);
  if (!keepRestore) {
    const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
    if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await wait(p, 800); }
  }
  return p;
}
// The DM prepares a scene the players must not see: a monster, a wall, lighting on
const prepSecret = (dm) => dm.evaluate(([scene, mon]) => {
  const T = window.__T;
  T.State.tokens.push(T.TokenManager.makeTokenObject({ type: 'monster', name: mon, x: 315, y: 315 }));
  T.State.obstacles.push({ id: 'w_secret', type: 'wall', x1: 70, y1: 490, x2: 1330, y2: 490 });
  T.SceneManager.getActiveScene().name = scene; T.SceneManager.getActiveScene().nameChosen = true;
  T.SceneManager.captureCurrentIntoActive(); T.SceneManager.renderSceneBar();
}, [SECRET, MONSTER]);
const host = (dm, code) => dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), code);
async function join(b, code, name, ctxOpts = {}) {
  const cx = await L.newContext(b, { plainStart: true, nameWindow: true, ...ctxOpts });
  const p = await openPage(cx, `#room=${code}`, name || 'watcher');
  await p.waitForSelector('#rp-name-modal.visible', { timeout: 15000 });
  if (name) { await p.fill('#rp-name-input', name); await p.click('#rp-join'); } else await p.click('#rp-watch');
  await wait(p, 2200);
  p.__ctx = cx;
  return p;
}
const dmInfo = (dm) => dm.evaluate(() => {
  const T = window.__T, S = T.SceneManager, W = T.WaitingRoom;
  const toks = (sc) => (sc.id === S.activeSceneId ? T.State.tokens : (sc.snapshot && sc.snapshot.tokens) || []);
  return {
    has: Boolean(W),
    scenes: S.scenes.map(sc => ({ id: sc.id, name: sc.name, wr: sc.waitingRoom === true, toks: toks(sc).map(t => ({ id: t.id, name: t.name, type: t.type, x: t.x, y: t.y, hp: t.hp, st: (t.statuses || []).slice(), hidden: !!t.hidden, vision: t.visionEnabled, hold: t.joinHold || null, cf: t.cfHero || null })) })),
    live: S.getLiveScene() && S.getLiveScene().name, liveId: S.liveSceneId, active: S.getActiveScene() && S.getActiveScene().name,
    banner: document.getElementById('party-spot-banner')?.classList.contains('visible') || false,
    toast: document.getElementById('toast')?.textContent || '',
    // The DM-only chat line about players waiting (the toast may already show a later message)
    notice: (T.TableChat.entries || []).some(m => m.secret && /joined: players are in the Waiting Room/.test(m.text || m.message || ''))
  };
});
const sceneBy = (info, name) => info.scenes.find(s => s.name === name);
// What a player's page holds, and whether anything of the secret scene ever arrived there
const playerInfo = (p) => p.evaluate(([scene, mon]) => {
  const T = window.__T; const rx = JSON.stringify(window.__rx || []);
  return { mapW: T.State.map.width, light: T.State.lighting.enabled, obs: T.State.obstacles.length, toks: T.State.tokens.map(t => ({ id: t.id, name: t.name, x: t.x, y: t.y, hp: t.hp, cf: t.cfHero, ward: t.ward, tempHp: t.tempHp, hold: t.joinHold })),
    leak: rx.includes(scene) || rx.includes(mon) || rx.includes('w_secret'), rxHeroLink: /"cfHero":"h_/.test(rx), rxHold: rx.includes('joinHold"'), pill: document.getElementById('player-sync-text')?.textContent || '' };
}, [SECRET, MONSTER]);
const screenOf = (p, x, y) => p.evaluate(([x, y]) => { const T = window.__T; const r = document.querySelector('.viewport').getBoundingClientRect(); const s = T.Coords.worldToScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const centreOn = (p, x, y) => p.evaluate(([x, y]) => { const T = window.__T; const z = T.State.camera.zoom; T.State.camera.x = T.Viewport.width / 2 - x * z; T.State.camera.y = T.Viewport.height / 2 - y * z; T.Renderer.requestRender(); }, [x, y]);
// Player drags their own token by real mouse (or finger)
async function dragToken(p, name, dx, dy, touch = false) {
  const t = await p.evaluate(n => { const t = window.__T.State.tokens.find(t => t.name === n); return t ? { x: t.x, y: t.y } : null; }, name);
  if (!t) return false;
  await centreOn(p, t.x, t.y); await wait(p, 300);
  const a = await screenOf(p, t.x, t.y); const z = await p.evaluate(() => window.__T.State.camera.zoom);
  const b = { x: a.x + dx * z, y: a.y + dy * z };
  if (touch) {
    const cdp = await p.context().newCDPSession(p);
    const tp = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt.x, y: pt.y, id: 1 }] : [] });
    await tp('touchStart', a); for (let i = 1; i <= 8; i++) { await tp('touchMove', { x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }); await wait(p, 30); } await tp('touchEnd', null);
  } else {
    await p.mouse.move(a.x, a.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await wait(p, 30); } await p.mouse.up();
  }
  await wait(p, 1500);
  return true;
}
const clickSend = async (dm) => { await dm.click('#btn-send-scene-live'); await wait(dm, 700); };
const switchTo = async (dm, name) => { await dm.evaluate(async n => { const S = window.__T.SceneManager; const sc = S.scenes.find(s => s.name === n); await S.switchToScene(sc.id); }, name); await wait(dm, 900); };
// The DM picks the party's spot on the scene going live: a real click, or a real tap on a phone
async function pickSpot(dm, x, y, touch = false) {
  await centreOn(dm, x, y); await wait(dm, 300);
  const s = await screenOf(dm, x, y);
  if (touch) await dm.touchscreen.tap(s.x, s.y); else await dm.mouse.click(s.x, s.y);
  await wait(dm, 1600);
}
const setTok = (dm, scene, name, fields) => dm.evaluate(([scene, name, f]) => {
  const T = window.__T, S = T.SceneManager; const sc = S.scenes.find(s => s.name === scene);
  const toks = sc.id === S.activeSceneId ? T.State.tokens : sc.snapshot.tokens; const t = toks.find(t => t.name === name); Object.assign(t, f);
}, [scene, name, fields]);

async function partyRun(b, vp, touch) {
  const tag = `@${vp}`;
  const dmCtx = await L.newContext(b, touch ? { plainStart: true, ...PHONE } : { plainStart: true, viewport: { width: vp, height: vp >= 1400 ? 900 : 768 } });
  const dm = await openPage(dmCtx, '', 'DM');
  await prepSecret(dm);
  const code = `WAIT-${vp}-K7QM`;
  await host(dm, code); await wait(dm, 1200);
  const i0 = await dmInfo(dm);
  if (!i0.has) console.log('(this build has no Waiting Room)');

  // A1-A4: two players join at once; one Waiting Room, one token each, nothing of the DM's scene reaches them
  const [A, B] = await Promise.all([join(b, code, 'Wren', touch ? PHONE : {}), join(b, code, 'Lux', touch ? PHONE : {})]);
  await wait(dm, 1500);
  const i1 = await dmInfo(dm); const pa = await playerInfo(A), pb = await playerInfo(B);
  const wr = i1.scenes.filter(s => s.wr);
  const wrToks = wr[0] ? wr[0].toks.map(t => t.name).sort() : [];
  chk(`B12-A1${tag}`, 'New players with no heroes on the live scene go to one Waiting Room, made live', (wr.length === 1 && i1.live === wr[0].name && JSON.stringify(wrToks) === '["Lux","Wren"]') ? 'Pass' : 'Fail', JSON.stringify({ wr: wr.map(s => s.name), live: i1.live, wrToks }));
  const toldWait = await A.evaluate(() => JSON.stringify(window.__rx || []).includes('preparing another scene'));
  chk(`B12-A2-notice${tag}`, 'A waiting player is not told they must wait to move', !toldWait ? 'Pass' : 'Fail', `prep notice received: ${toldWait}`);
  chk(`B12-A2${tag}`, "The DM's unfinished scene never reaches a waiting player's device", (!pa.leak && !pb.leak && pa.obs === 6 && !pa.light && pa.toks.some(t => t.name === 'Wren') && !pa.toks.some(t => t.name === MONSTER)) ? 'Pass' : 'Fail', JSON.stringify({ a: pa.leak, b: pb.leak, obs: pa.obs, light: pa.light, toks: pa.toks.map(t => t.name) }));
  const ogre = sceneBy(i1, SECRET);
  chk(`B12-A3${tag}`, 'The DM stays on their scene, unchanged, and is told players are in the Waiting Room', (i1.active === SECRET && ogre && ogre.toks.length === 1 && ogre.toks[0].name === MONSTER && i1.notice) ? 'Pass' : 'Fail', JSON.stringify({ active: i1.active, toks: ogre && ogre.toks.map(t => t.name), notice: i1.notice }));
  const blankUrl = await dm.evaluate(() => { const T = window.__T, S = T.SceneManager; const w = S.scenes.find(s => s.waitingRoom); return { same: w ? w.snapshot.map.dataUrl === S._blankMapUrl : null, lighting: w && w.snapshot.lighting.enabled, obs: w && w.snapshot.obstacles.length }; });
  chk(`B12-B1${tag}`, 'The Waiting Room is the bright tavern: its six walls, door and window, lighting off, not the blank new scene', (blankUrl.same === false && blankUrl.lighting === false && blankUrl.obs === 6) ? 'Pass' : 'Fail', JSON.stringify(blankUrl));
  await L.shot(A, `b12-waiting-player-${vp}`);
  await L.shot(dm, `b12-waiting-dm-${vp}`);

  // B2: while the DM prepares, players move (real drag), chat, ping and roll in the Waiting Room
  if (!wr.length) { chk(`B12-party${tag}`, 'The rest of the party run needs a Waiting Room', 'Fail', 'no Waiting Room'); await dmCtx.close(); return; }
  const before = (await dmInfo(dm)).scenes.find(s => s.wr).toks.find(t => t.name === 'Wren');
  await dragToken(A, 'Wren', 140, 0, touch);
  const i2 = await dmInfo(dm);
  const after = i2.scenes.find(s => s.wr).toks.find(t => t.name === 'Wren');
  const sawB = await B.evaluate(() => (window.__T.State.tokens.find(t => t.name === 'Wren') || {}).x);
  const prepToks = sceneBy(i2, SECRET).toks.map(t => t.name);
  chk(`B12-B2-move${tag}`, 'A player moves their token in the Waiting Room while the DM prepares', (after && before && after.x > before.x + 60 && Math.abs(sawB - after.x) < 1 && JSON.stringify(prepToks) === JSON.stringify([MONSTER]) && i2.active === SECRET) ? 'Pass' : 'Fail', JSON.stringify({ before: before && before.x, after: after && after.x, sawB, prepToks }));
  // Chat, ping and dice while the DM prepares
  if (!touch) {
    await A.click('#btn-toggle-chat'); await wait(A, 300);
    await A.fill('#inp-table-chat', 'hello from the waiting room'); await A.click('#btn-tchat-send'); await wait(A, 900);
    await A.click('#btn-toggle-dice').catch(() => {}); await wait(A, 300);
    await A.click('[data-quick-die="1d20"]').catch(() => {}); await wait(A, 900);
    const pingCount = (p) => p.evaluate(() => (window.__rx || []).filter(m => m.data && (m.data.type === 'map-ping' || (m.data.__raw && m.data.__raw.includes('"map-ping"')))).length);
    const pings0 = await pingCount(dm);
    await A.click('[data-tool="ping"]'); await wait(A, 200);
    const pt = await screenOf(A, 400, 500); await A.mouse.click(pt.x, pt.y); await wait(A, 900);
    const chat = await dm.evaluate(() => JSON.stringify(window.__T.TableChat.entries || []));
    const pings1 = await pingCount(dm);
    chk(`B12-B2-table${tag}`, 'Chat, dice and pings from a waiting player reach the DM while they prepare', (/hello from the waiting room/.test(chat) && /Wren/.test(chat) && /d20/i.test(chat) && pings1 > pings0) ? 'Pass' : 'Fail', JSON.stringify({ chat: /hello from the waiting room/.test(chat), roll: /d20/i.test(chat), pings0, pings1 }));
    await A.evaluate(() => document.querySelector('[data-tool="select"]')?.click());
  }

  // C1: Send to players asks where the party starts; Esc cancels and nothing changes
  await setTok(dm, i2.scenes.find(s => s.wr).name, 'Wren', { hp: 6, statuses: ['poisoned'] });
  await setTok(dm, i2.scenes.find(s => s.wr).name, 'Lux', { hidden: true });
  await clickSend(dm);
  const i3 = await dmInfo(dm);
  if (touch) await L.shot(dm, `b12-spot-${vp}`);
  const bannerBox = await dm.evaluate(() => { const r = document.getElementById('party-spot-banner').getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth }; });
  await dm.keyboard.press('Escape'); await wait(dm, 700);
  const i4 = await dmInfo(dm); const pa4 = await playerInfo(A);
  chk(`B12-C1-ask${tag}`, 'Send to players asks the DM where the party starts (banner fits the screen)', (i3.banner && i3.live === wr[0].name && bannerBox.l >= 0 && bannerBox.r <= bannerBox.w + 1) ? 'Pass' : 'Fail', JSON.stringify({ banner: i3.banner, live: i3.live, bannerBox }));
  chk(`B12-C1-esc${tag}`, 'Esc cancels: nothing is sent, nothing changes', (!i4.banner && i4.live === wr[0].name && sceneBy(i4, SECRET).toks.length === 1 && !pa4.leak) ? 'Pass' : 'Fail', JSON.stringify({ banner: i4.banner, live: i4.live, toks: sceneBy(i4, SECRET).toks.map(t => t.name), leak: pa4.leak }));

  // C2/C3: send again and pick a spot just above the wall: the party lands around it, on the same side, values carried
  await clickSend(dm);
  await pickSpot(dm, 700, 420, touch);
  const i5 = await dmInfo(dm); const o5 = sceneBy(i5, SECRET); const w5 = i5.scenes.find(s => s.wr);
  const wren = o5.toks.find(t => t.name === 'Wren'), lux = o5.toks.find(t => t.name === 'Lux');
  const owners = await dm.evaluate(() => { const T = window.__T; return T.State.tokens.filter(t => t.type === 'player').map(t => Boolean(T.RoomPlayers.ownerOf(t))); });
  chk(`B12-C2${tag}`, 'The party is placed around the chosen spot, not through the wall, vision on, not held', (wren && lux && wren.y < 490 && lux.y < 490 && Math.hypot(wren.x - 700, wren.y - 420) < 200 && Math.hypot(lux.x - 700, lux.y - 420) < 200 && wren.vision && lux.vision && !wren.hold && !lux.hold && Math.hypot(wren.x - lux.x, wren.y - lux.y) > 30) ? 'Pass' : 'Fail', JSON.stringify({ wren, lux }));
  chk(`B12-C3${tag}`, 'HP, conditions, hidden state and player ownership come along; the scene went live after', (i5.live === SECRET && wren && wren.hp === 6 && wren.st.includes('poisoned') && lux && lux.hidden && owners.length === 2 && owners.every(Boolean) && w5.toks.length === 0) ? 'Pass' : 'Fail', JSON.stringify({ live: i5.live, wren: wren && [wren.hp, wren.st], luxHidden: lux && lux.hidden, owners, left: w5.toks.map(t => t.name) }));
  const pa5 = await playerInfo(A);
  chk(`B12-C3-player${tag}`, 'The player now sees the live scene with their token; no hero link or hold in their data', (pa5.toks.some(t => t.name === 'Wren') && !pa5.toks.some(t => t.name === 'Lux') && !pa5.rxHeroLink && !pa5.rxHold && pa5.obs > 0) ? 'Pass' : 'Fail', JSON.stringify({ toks: pa5.toks.map(t => t.name), link: pa5.rxHeroLink, hold: pa5.rxHold, obs: pa5.obs }));

  // C5/C6: a break: sending the Waiting Room needs no click; the scene keeps its tokens for later
  await setTok(dm, SECRET, 'Lux', { hidden: false });
  const posBefore = (await dmInfo(dm)).scenes.find(s => s.name === SECRET).toks.filter(t => t.type === 'player').map(t => [t.name, t.x, t.y]);
  await switchTo(dm, w5.name); await clickSend(dm);
  const i6 = await dmInfo(dm);
  chk(`B12-C5${tag}`, 'Sending the Waiting Room places everyone there without a click', (!i6.banner && i6.live === w5.name && i6.scenes.find(s => s.wr).toks.filter(t => t.type === 'player').length === 2 && sceneBy(i6, SECRET).toks.filter(t => t.type === 'player').length === 2) ? 'Pass' : 'Fail', JSON.stringify({ banner: i6.banner, live: i6.live, wr: i6.scenes.find(s => s.wr).toks.map(t => t.name), ogre: sceneBy(i6, SECRET).toks.map(t => t.name) }));
  // C4: back to the scene: no click, same positions, current HP
  await setTok(dm, w5.name, 'Wren', { hp: 4, statuses: [] });
  await switchTo(dm, SECRET); await clickSend(dm);
  const i7 = await dmInfo(dm);
  const posAfter = sceneBy(i7, SECRET).toks.filter(t => t.type === 'player').map(t => [t.name, t.x, t.y]);
  const w7 = sceneBy(i7, SECRET).toks.find(t => t.name === 'Wren');
  chk(`B12-C4${tag}`, 'After a break the party is back where it stood, with its current HP and conditions', (!i7.banner && i7.live === SECRET && JSON.stringify(posAfter) === JSON.stringify(posBefore) && w7.hp === 4 && !w7.st.includes('poisoned') && i7.scenes.find(s => s.wr).toks.length === 0) ? 'Pass' : 'Fail', JSON.stringify({ banner: i7.banner, posBefore, posAfter, hp: w7.hp, st: w7.st }));
  await A.__ctx.close(); await B.__ctx.close(); await dmCtx.close();
}

(async () => {
  L.setPass('b12');
  await ctl('reset');
  const b = await L.chromium.launch();

  // B12_FIXES_ONLY=1 runs only the review-fix cases, =0 only the others
  if (process.env.B12_FIXES_ONLY !== '1') {
  try { await partyRun(b, 1440, false); } catch (e) { chk('B12-party@1440', 'The party run stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  try { await partyRun(b, 1024, false); } catch (e) { chk('B12-party@1024', 'The party run stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  try { await partyRun(b, 390, true); } catch (e) { chk('B12-party@390', 'The party run stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }

  // ---------- A5/A6 and never-triggered cases ----------
  try {
    // A6: the live scene has heroes: joining works as before (beside a hero), no Waiting Room
    const cx = await L.newContext(b); const dm = await openPage(cx, '', 'DM');
    await host(dm, 'HERO-4821-K7QM'); await wait(dm, 1200);
    const P = await join(b, 'HERO-4821-K7QM', 'Cara');
    await wait(dm, 1000);
    const i = await dmInfo(dm);
    const cara = await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.name === 'Cara'); const h = T.State.tokens.filter(x => x !== t && x.type === 'player'); return t ? Math.min(...h.map(x => Math.hypot(x.x - t.x, x.y - t.y))) / 70 : 99; });
    chk('B12-A6', 'A live scene with heroes: the player joins beside them, no Waiting Room', (!i.scenes.some(s => s.wr) && i.scenes.length === 1 && cara < 2.5) ? 'Pass' : 'Fail', JSON.stringify({ scenes: i.scenes.map(s => s.name), near: cara }));
    // A5: a returning player (a watcher who reloads) on a live scene that now has no heroes: no Waiting Room
    const W = await join(b, 'HERO-4821-K7QM', '');
    await dm.evaluate(() => { const T = window.__T; T.SceneManager.createNewScene ? T.SceneManager.createNewScene() : document.getElementById('btn-new-scene').click(); });
    await wait(dm, 900);
    await dm.click('#btn-send-scene-live'); await wait(dm, 900);
    const mid = await dmInfo(dm);
    if (mid.banner) { await pickSpot(dm, 300, 300); }
    // Remove the heroes from the new live scene, so only a returning device stands between it and a Waiting Room
    await dm.evaluate(() => { const T = window.__T; T.State.tokens = T.State.tokens.filter(t => t.type !== 'player'); T.SceneManager.captureCurrentIntoActive(); T.SyncManager.broadcastNow({ includeMap: true }); });
    await W.reload(); await W.waitForFunction(() => window.__T && window.__T.State); await wait(W, 3500);
    const j = await dmInfo(dm);
    chk('B12-A5-return', 'A returning player reconnecting never makes a Waiting Room', (!j.scenes.some(s => s.wr)) ? 'Pass' : 'Fail', JSON.stringify(j.scenes.map(s => [s.name, s.wr])));
    await P.__ctx.close(); await W.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  try {
    // A5: hidden heroes count as heroes; a running fight; the Player TV; no hosted room
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    const tv = await openPage(cx, '#player', 'TV'); await wait(tv, 1800);
    const t0 = await dmInfo(dm);
    chk('B12-A5-tv', 'The Player TV (no room hosted) never makes a Waiting Room', (!t0.scenes.some(s => s.wr)) ? 'Pass' : 'Fail', JSON.stringify(t0.scenes.map(s => s.name)));
    await dm.evaluate(() => { const T = window.__T; const t = T.TokenManager.makeTokenObject({ type: 'player', name: 'Shade', x: 600, y: 300 }); t.hidden = true; T.State.tokens.push(t); T.SceneManager.captureCurrentIntoActive(); });
    await host(dm, 'HIDE-4821-K7QM'); await wait(dm, 1200);
    const P = await join(b, 'HIDE-4821-K7QM', 'Mo');
    const h = await dmInfo(dm);
    chk('B12-A5-hidden', 'A hidden hero on the live scene counts: no Waiting Room', (!h.scenes.some(s => s.wr)) ? 'Pass' : 'Fail', JSON.stringify(h.scenes.map(s => s.name)));
    await P.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  try {
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await dm.evaluate(() => { const T = window.__T; const m = T.State.tokens.find(t => t.type === 'monster'); T.InitiativeTracker.entries.push({ id: 'ie_1', tokenId: m.id, name: m.name, init: 12, roll: 12 }); });
    await host(dm, 'FITE-4821-K7QM'); await wait(dm, 1200);
    const P = await join(b, 'FITE-4821-K7QM', 'Mo');
    const f = await dmInfo(dm);
    chk('B12-A5-fight', 'A running fight on the live scene: no Waiting Room', (!f.scenes.some(s => s.wr)) ? 'Pass' : 'Fail', JSON.stringify(f.scenes.map(s => s.name)));
    await P.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }

  // ---------- A2: a Herobinder hero joining with a room hosted; reads during the click make no second token ----------
  try {
    await ctl('reset');
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await dm.evaluate(async () => { await window.__T.CharForge.createTable('Wait table'); });
    // No room hosted: the hero joins the live scene as before
    await ctl('join', { hero: 'h_brin' }); await wait(dm, 4500);
    const n0 = await dmInfo(dm);
    chk('B12-A5-noroom', 'No hosted room: a joining Herobinder hero goes on the live scene, no Waiting Room', (!n0.scenes.some(s => s.wr) && sceneBy(n0, SECRET).toks.some(t => t.cf === 'h_brin')) ? 'Pass' : 'Fail', JSON.stringify(n0.scenes.map(s => [s.name, s.toks.map(t => t.name)])));
    await ctl('reset');
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  try {
    await ctl('reset');
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await dm.evaluate(async () => { await window.__T.CharForge.createTable('Wait table'); });
    await host(dm, 'HERO-9999-K7QM'); await wait(dm, 1200);
    const W = await join(b, 'HERO-9999-K7QM', '');      // a watcher, so the room has someone looking
    await ctl('join', { hero: 'h_brin' }); await wait(dm, 4500);
    const a = await dmInfo(dm); const wr = a.scenes.find(s => s.wr);
    const pw = await playerInfo(W);
    chk('B12-A2', 'A Herobinder hero joining with a room hosted and no heroes live goes to the Waiting Room', (wr && a.live === wr.name && wr.toks.filter(t => t.cf === 'h_brin').length === 1 && !sceneBy(a, SECRET).toks.some(t => t.cf) && !pw.leak) ? 'Pass' : 'Fail', JSON.stringify({ wr: wr && wr.toks.map(t => t.name), live: a.live, leak: pw.leak }));
    // Send to players: reads (every 3 s) during the choice make no second token, and none after
    await clickSend(dm); await wait(dm, 6500);
    const mid = await dmInfo(dm);
    await pickSpot(dm, 500, 300);
    await wait(dm, 6500);
    const c = await dmInfo(dm);
    const onOgre = sceneBy(c, SECRET).toks.filter(t => t.cf === 'h_brin').length, onWr = c.scenes.find(s => s.wr).toks.filter(t => t.cf === 'h_brin').length;
    const deleted = await dm.evaluate(() => (window.__T.CharForge.deleted || []).length);
    chk('B12-W-reads', 'Reads during and after the spot choice make no second Herobinder token; leaving is not a deletion', (mid.scenes.find(s => s.wr).toks.filter(t => t.cf).length === 1 && onOgre === 1 && onWr === 0 && deleted === 0 && c.live === SECRET) ? 'Pass' : 'Fail', JSON.stringify({ mid: mid.scenes.find(s => s.wr).toks.length, onOgre, onWr, deleted, live: c.live }));
    // A break and back: the hero returns to the Waiting Room and then to where it stood
    const pos = sceneBy(c, SECRET).toks.find(t => t.cf === 'h_brin');
    await switchTo(dm, wr.name); await clickSend(dm); await wait(dm, 4500);
    const d = await dmInfo(dm);
    await switchTo(dm, SECRET); await clickSend(dm); await wait(dm, 4500);
    const e = await dmInfo(dm); const pos2 = sceneBy(e, SECRET).toks.filter(t => t.cf === 'h_brin');
    chk('B12-W-break', 'After a break the Herobinder hero is back in the Waiting Room, then where it stood', (d.scenes.find(s => s.wr).toks.filter(t => t.cf === 'h_brin').length === 1 && pos2.length === 1 && pos2[0].x === pos.x && pos2[0].y === pos.y && e.scenes.find(s => s.wr).toks.length === 0) ? 'Pass' : 'Fail', JSON.stringify({ inWr: d.scenes.find(s => s.wr).toks.length, pos, pos2 }));
    // C7: the DM deletes the hero from the scene while it's in the Waiting Room: it isn't put back there
    await switchTo(dm, wr.name); await clickSend(dm); await wait(dm, 3500);
    await switchTo(dm, SECRET);
    await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === 'h_brin'); T.TokenManager.deleteToken(t.id); });
    await clickSend(dm); await wait(dm, 4500);
    const g = await dmInfo(dm);
    chk('B12-C7', "A hero token the DM deleted from a scene isn't put back there; it stays in the Waiting Room", (!g.banner && g.live === SECRET && !sceneBy(g, SECRET).toks.some(t => t.cf === 'h_brin') && g.scenes.find(s => s.wr).toks.filter(t => t.cf === 'h_brin').length === 1) ? 'Pass' : 'Fail', JSON.stringify({ banner: g.banner, live: g.live, ogre: sceneBy(g, SECRET).toks.map(t => t.name), wr: g.scenes.find(s => s.wr).toks.map(t => t.name) }));
    await W.__ctx.close(); await cx.close(); await ctl('reset');
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }

  // ---------- B2/B3 edges: prep refusals, the mark, Co-DM ----------
  try {
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await host(dm, 'MARK-4821-K7QM'); await wait(dm, 1200);
    const A = await join(b, 'MARK-4821-K7QM', 'Wren');
    const wrName = (await dmInfo(dm)).scenes.find(s => s.wr).name;
    const forge = (p, act) => p.evaluate(a => window.__T.SyncManager.sendPlayerAction(a), act);
    const wrTok = (name) => dm.evaluate(([w, n]) => { const S = window.__T.SceneManager; const sc = S.scenes.find(s => s.name === w); return (sc.snapshot.tokens || []).find(t => t.name === n) || null; }, [wrName, name]);
    // A hidden player token and a monster in the Waiting Room: players can't move them in prep
    await dm.evaluate((w) => { const T = window.__T, S = T.SceneManager; const sc = S.scenes.find(s => s.name === w); const h = T.TokenManager.makeTokenObject({ type: 'player', name: 'Ghost', x: 210, y: 210 }); h.hidden = true; sc.snapshot.tokens.push(h, T.TokenManager.makeTokenObject({ type: 'monster', name: 'Imp', x: 350, y: 210 })); }, wrName);
    const ghost = await wrTok('Ghost'), imp = await wrTok('Imp'), wren = await wrTok('Wren');
    await forge(A, { kind: 'move-token', tokenId: ghost.id, x: 900, y: 500 });
    await forge(A, { kind: 'move-token', tokenId: imp.id, x: 900, y: 500 });
    await forge(A, { kind: 'move-token', tokenId: wren.id, x: 'NaN', y: 100 });
    await forge(A, { kind: 'move-token', tokenId: wren.id, x: 99999, y: -500 }); await wait(dm, 900);
    const g2 = await wrTok('Ghost'), i2 = await wrTok('Imp'), w2 = await wrTok('Wren');
    const wrMap = await dm.evaluate((w) => window.__T.SceneManager.scenes.find(s => s.name === w).snapshot.map, wrName);
    chk('B12-B2-forged', 'In prep, hidden and monster tokens stay put, bad positions are refused, the rest is clamped to the map', (g2.x === ghost.x && i2.x === imp.x && w2.x <= wrMap.width && w2.x > wrMap.width - 70 && w2.y >= 35 && w2.y < 70) ? 'Pass' : 'Fail', JSON.stringify({ ghost: [g2.x, ghost.x], imp: [i2.x, imp.x], wren: [w2.x, w2.y], map: [wrMap.width, wrMap.height] }));
    // Co-DM group move in prep: heroes move, the monster doesn't
    await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
    const key = await dm.evaluate(() => { const c = window.__T.OnlineRoom.connections[0]; return c ? c.__key : null; });
    await dm.click(`[data-codm-make="${key}"]`).catch(() => {}); await wait(dm, 900);
    await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
    const w3 = await wrTok('Wren');
    await forge(A, { kind: 'move-group', moves: [{ tokenId: w3.id, x: 420, y: 420 }, { tokenId: imp.id, x: 560, y: 560 }, { tokenId: ghost.id, x: 630, y: 630 }] }); await wait(dm, 900);
    const w4 = await wrTok('Wren'), i4 = await wrTok('Imp'), g4 = await wrTok('Ghost');
    const notice = await A.evaluate(() => JSON.stringify(window.__rx || []).includes('preparing another scene'));
    chk('B12-B2-codm', "A Co-DM's group move in the Waiting Room during prep moves heroes only", (w4.x === 420 && w4.y === 420 && i4.x === imp.x && g4.x === ghost.x) ? 'Pass' : 'Fail', JSON.stringify({ wren: [w4.x, w4.y], imp: i4.x, ghost: g4.x, notice }));
    // C8: a Co-DM has no Send to players; a made-up action changes nothing
    const coSend = await A.evaluate(() => { const b = document.getElementById('btn-send-scene-live'); return Boolean(b && b.offsetParent); });
    await forge(A, { kind: 'send-scene', sceneId: (await dmInfo(dm)).scenes.find(s => s.name === SECRET).id }); await wait(dm, 600);
    chk('B12-C8', 'Only the DM sends a scene: no Send button for a Co-DM, a forged request does nothing', (!coSend && (await dmInfo(dm)).live === wrName) ? 'Pass' : 'Fail', JSON.stringify({ coSend }));
    // Since B14 moves are checked against the room's walls: across one is refused. Lighting still ends the exception
    await dm.evaluate((w) => { const sc = window.__T.SceneManager.scenes.find(s => s.name === w); sc.snapshot.obstacles.push({ id: 'w_x', type: 'wall', x1: 300, y1: 400, x2: 400, y2: 300 }); }, wrName);
    const w5 = await wrTok('Wren');
    await forge(A, { kind: 'move-token', tokenId: w5.id, x: 280, y: 280 }); await wait(dm, 900);
    const w6 = await wrTok('Wren');
    await dm.evaluate((w) => { const sc = window.__T.SceneManager.scenes.find(s => s.name === w); sc.snapshot.obstacles = []; sc.snapshot.lighting.enabled = true; }, wrName);
    await forge(A, { kind: 'move-token', tokenId: w5.id, x: 280, y: 280 }); await wait(dm, 900);
    const w7 = await wrTok('Wren');
    await dm.evaluate((w) => { const sc = window.__T.SceneManager.scenes.find(s => s.name === w); sc.snapshot.lighting.enabled = false; }, wrName);
    chk('B12-B2-walls', 'In the Waiting Room a prep move across a wall is refused, and any move with lighting on', (w6.x === w5.x && w7.x === w5.x) ? 'Pass' : 'Fail', JSON.stringify({ before: w5.x, wall: w6.x, light: w7.x }));
    // Prep moves on an ordinary live scene are still refused
    await dm.evaluate(async (w) => { const T = window.__T, S = T.SceneManager; const sc = S.scenes.find(s => s.name === w); delete sc.waitingRoom; }, wrName);
    await forge(A, { kind: 'move-token', tokenId: w5.id, x: 280, y: 280 }); await wait(dm, 900);
    const w8 = await wrTok('Wren');
    chk('B12-B2-other', 'On a live scene without the mark, prep moves stay refused', (w8.x === w5.x) ? 'Pass' : 'Fail', JSON.stringify({ before: w5.x, after: w8.x }));
    await dm.evaluate((w) => { window.__T.SceneManager.scenes.find(s => s.name === w).waitingRoom = true; }, wrName);
    // B3: renamed, it's still the Waiting Room; the mark survives a campaign round trip; an invalid mark is refused
    await switchTo(dm, wrName);
    await dm.click('.scene-tab.active .scene-tab-rename'); await wait(dm, 500);
    await dm.fill('#prompt-modal-input', 'Tavern Lobby'); await dm.click('#btn-prompt-confirm'); await wait(dm, 700);
    const rn = await dmInfo(dm);
    const camp = await dm.evaluate(async () => {
      const T = window.__T, S = T.SceneManager; let out = null;
      const oc = URL.createObjectURL; URL.createObjectURL = (blob) => { out = blob; return 'blob:x'; };
      const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () {};
      await S.exportCampaignToFile(); URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = ac;
      return JSON.parse(await out.text());
    });
    const exported = camp.scenes.find(s => s.name === 'Tavern Lobby');
    const bad = JSON.parse(JSON.stringify(camp)); bad.scenes.forEach(s => { if (s.name === 'Tavern Lobby') s.waitingRoom = 'yes'; });
    const r1 = await dm.evaluate(async (c) => { const S = window.__T.SceneManager; await S.importCampaignObject(c); return S.scenes.map(s => [s.name, s.waitingRoom === true]); }, camp);
    const r2 = await dm.evaluate(async (c) => { const S = window.__T.SceneManager; await S.importCampaignObject(c); return S.scenes.map(s => [s.name, s.waitingRoom === true]); }, bad);
    chk('B12-B3-mark', 'Renamed, it is still the Waiting Room; a campaign keeps the mark; an invalid mark is refused', (rn.scenes.find(s => s.name === 'Tavern Lobby')?.wr && exported && exported.waitingRoom === true && JSON.stringify(r1).includes('["Tavern Lobby",true]') && JSON.stringify(r2).includes('["Tavern Lobby",false]')) ? 'Pass' : 'Fail', JSON.stringify({ renamed: rn.scenes.map(s => [s.name, s.wr]), exported: exported && exported.waitingRoom, r1, r2 }));
    // Loading a map into it makes it an ordinary scene
    await dm.evaluate(async (c) => { await window.__T.SceneManager.importCampaignObject(c); }, camp); await wait(dm, 600);
    await switchTo(dm, 'Tavern Lobby');
    const png = L.S + '/fx/map.png';
    const fs = require('fs');
    if (fs.existsSync(png)) {
      const [fc] = await Promise.all([dm.waitForEvent('filechooser'), dm.click('#btn-upload-map')]); await fc.setFiles(png); await wait(dm, 1800);
      if (await dm.evaluate(() => document.getElementById('prompt-modal')?.classList.contains('visible'))) { await dm.click('#btn-prompt-confirm'); await wait(dm, 1800); }
    }
    const ld = await dmInfo(dm);
    chk('B12-B3-load', 'Loading a map into the Waiting Room clears the mark', (fs.existsSync(png) && !ld.scenes.some(s => s.wr)) ? 'Pass' : 'Fail', JSON.stringify({ png: fs.existsSync(png), scenes: ld.scenes.map(s => [s.name, s.wr]) }));
    await A.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }

  // ---------- Watch list: the target changes or is deleted while choosing; a player joins while choosing ----------
  try {
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await host(dm, 'PICK-4821-K7QM'); await wait(dm, 1200);
    const A = await join(b, 'PICK-4821-K7QM', 'Wren');
    const wrName = (await dmInfo(dm)).scenes.find(s => s.wr).name;
    await clickSend(dm);
    await dm.click('#btn-new-scene'); await wait(dm, 1200);
    const s1 = await dmInfo(dm);
    chk('B12-W-switch', 'Changing scene while choosing the spot cancels: nothing is sent', (!s1.banner && s1.live === wrName) ? 'Pass' : 'Fail', JSON.stringify({ banner: s1.banner, live: s1.live }));
    // The target is deleted while choosing
    await switchTo(dm, SECRET); await clickSend(dm);
    await dm.evaluate(async (n) => { const S = window.__T.SceneManager; await S.deleteScene(S.scenes.find(s => s.name === n).id, { _confirmed: true }); }, SECRET); await wait(dm, 1200);
    const s2 = await dmInfo(dm); const pa = await playerInfo(A);
    chk('B12-W-deleted', 'Deleting the target while choosing cancels; players stay in the Waiting Room', (!s2.banner && s2.live === wrName && !pa.leak) ? 'Pass' : 'Fail', JSON.stringify({ banner: s2.banner, live: s2.live, leak: pa.leak }));
    // A player joins while the DM is choosing: they come along too
    await dm.click('#btn-new-scene'); await wait(dm, 1200);
    await prepSecret(dm);
    const target = (await dmInfo(dm)).active;
    await clickSend(dm);
    const B = await join(b, 'PICK-4821-K7QM', 'Lux');
    const pb = await playerInfo(B);
    await pickSpot(dm, 500, 300);
    const s3 = await dmInfo(dm);
    const names = sceneBy(s3, target).toks.filter(t => t.type === 'player').map(t => t.name).sort();
    chk('B12-W-joinpick', 'A player who joins while the DM chooses waits in the Waiting Room, then comes along', (!pb.leak && s3.live === target && JSON.stringify(names) === '["Lux","Wren"]') ? 'Pass' : 'Fail', JSON.stringify({ leak: pb.leak, live: s3.live, names }));
    await A.__ctx.close(); await B.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }

  // ---------- DM reload while players wait; a phone that locks and comes back ----------
  try {
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await host(dm, 'BACK-4821-K7QM'); await wait(dm, 1200);
    const A = await join(b, 'BACK-4821-K7QM', 'Wren', PHONE);
    await dm.evaluate(async () => { await window.__T.AutosaveManager.saveNow(); }); await wait(dm, 600);
    await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await wait(dm, 900);
    const hasRestore = await dm.evaluate(() => /Restore/.test(document.getElementById('prompt-modal-title')?.textContent || ''));
    if (hasRestore) { await dm.click('#btn-prompt-confirm'); await wait(dm, 1500); }
    await host(dm, 'BACK-4821-K7QM'); await wait(dm, 1200);
    // The player's page reconnects by itself
    await A.waitForFunction(() => /BACK-4821-K7QM/.test(document.getElementById('player-sync-text')?.textContent || '') && window.__T.State.tokens.some(t => t.name === 'Wren'), null, { timeout: 45000 }).catch(() => {});
    await wait(A, 2500);
    const r = await dmInfo(dm); const pa = await playerInfo(A); const wr = r.scenes.filter(s => s.wr);
    chk('B12-W-dmreload', 'A DM reload while players wait: still one Waiting Room, live, one token, nothing leaked', (hasRestore && wr.length === 1 && r.live === wr[0].name && wr[0].toks.filter(t => t.name === 'Wren').length === 1 && !pa.leak && pa.toks.filter(t => t.name === 'Wren').length === 1) ? 'Pass' : 'Fail', JSON.stringify({ hasRestore, wr: wr.map(s => s.toks.map(t => t.name)), live: r.live, leak: pa.leak, ptoks: pa.toks.map(t => t.name) }));
    // The phone locks (the page goes away) and comes back
    await A.reload(); await A.waitForFunction(() => window.__T && window.__T.State); await wait(A, 4000);
    const r2 = await dmInfo(dm); const pa2 = await playerInfo(A);
    chk('B12-W-phone', 'A phone that locks and returns: back in the Waiting Room with the same single token', (r2.scenes.filter(s => s.wr).length === 1 && r2.scenes.find(s => s.wr).toks.filter(t => t.name === 'Wren').length === 1 && pa2.toks.filter(t => t.name === 'Wren').length === 1 && !pa2.leak) ? 'Pass' : 'Fail', JSON.stringify({ wr: r2.scenes.find(s => s.wr)?.toks.map(t => t.name), ptoks: pa2.toks.map(t => t.name), leak: pa2.leak }));
    await A.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }

  }
  // ---------- Review fixes ----------
  if (process.env.B12_FIXES_ONLY === '0') { await b.close(); L.save('b12'); return; }
  // F1: a player who names themselves only after the DM sent a scene with no heroes still goes to the Waiting Room
  try {
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await host(dm, 'SLOW-4821-K7QM'); await wait(dm, 1200);
    const pcx = await L.newContext(b, { plainStart: true, nameWindow: true }); const P = await openPage(pcx, '#room=SLOW-4821-K7QM', 'P');
    await P.waitForSelector('#rp-name-modal.visible', { timeout: 15000 });
    const w0 = await dmInfo(dm);
    await clickSend(dm);   // nobody in the party yet: straight live
    const w1 = await dmInfo(dm);
    await P.fill('#rp-name-input', 'Wren'); await P.click('#rp-join'); await wait(P, 2500);
    const w2 = await dmInfo(dm); const wr = w2.scenes.find(s => s.wr); const pw = await playerInfo(P);
    const tok = wr && wr.toks.find(t => t.name === 'Wren');
    chk('B12-F1', 'A slow name after the DM sent a scene with no heroes: the player goes to the Waiting Room, not into the dark', (w0.scenes.some(s => s.wr) && w1.live === SECRET && wr && w2.live === wr.name && tok && !tok.hold && !sceneBy(w2, SECRET).toks.some(t => t.name === 'Wren') && pw.toks.some(t => t.name === 'Wren') && pw.light === false) ? 'Pass' : 'Fail', JSON.stringify({ wrFirst: w0.scenes.some(s => s.wr), sentLive: w1.live, live: w2.live, tok, ogre: sceneBy(w2, SECRET).toks.map(t => t.name) }));
    await pcx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  try {
    // F1 with a running fight: as before (on the live scene)
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await dm.evaluate(() => { const T = window.__T; const m = T.State.tokens.find(t => t.type === 'monster'); T.InitiativeTracker.entries.push({ id: 'ie_1', tokenId: m.id, name: m.name, init: 12, roll: 12 }); });
    await host(dm, 'SLOF-4821-K7QM'); await wait(dm, 1200);
    const P = await join(b, 'SLOF-4821-K7QM', 'Wren');
    const f = await dmInfo(dm);
    chk('B12-F1-fight', 'A named join during a running fight stays on the live scene, no Waiting Room', (!f.scenes.some(s => s.wr) && sceneBy(f, SECRET).toks.some(t => t.name === 'Wren')) ? 'Pass' : 'Fail', JSON.stringify(f.scenes.map(s => [s.name, s.toks.map(t => t.name)])));
    await P.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }

  // F2: a new DM session hosting the same code: the named player goes to the Waiting Room with their token again
  try {
    const cx = await L.newContext(b, { plainStart: true }); let dm = await openPage(cx, '', 'DM1');
    const CODE = 'AGAIN-4821-K7QM';
    await host(dm, CODE); await wait(dm, 1200);
    const P = await join(b, CODE, 'Wren');
    const s1 = await dmInfo(dm);
    await dm.close();
    const reconnected = (p) => p.waitForFunction((c) => /connected|Online Room/i.test(document.getElementById('player-sync-text')?.textContent || '') && window.__T.State.tokens.some(t => t.name === 'Wren') && (window.__rxMark === undefined || window.__rx.length > window.__rxMark), CODE, { timeout: 50000 }).catch(() => {});
    const again = async (label) => {
      await P.evaluate(() => { window.__rx = []; window.__rxMark = 0; });
      const d = await openPage(cx, '', label);
      await prepSecret(d);
      await host(d, CODE); await wait(d, 1200);
      await P.waitForFunction(() => (window.__rx || []).some(m => JSON.stringify(m).includes('dm-state')), null, { timeout: 50000 }).catch(() => {});
      await wait(P, 3500);
      return d;
    };
    dm = await again('DM2');
    const s2 = await dmInfo(dm); const wr = s2.scenes.find(s => s.wr); const p2 = await playerInfo(P);
    const asked = await P.evaluate(() => document.getElementById('rp-name-modal')?.classList.contains('visible'));
    chk('B12-F2', 'A new DM session with the same code: the player goes to the Waiting Room, gets their token again, is not asked for a name', (s1.scenes.some(s => s.wr) && wr && s2.live === wr.name && wr.toks.filter(t => t.name === 'Wren').length === 1 && !sceneBy(s2, SECRET).toks.some(t => t.name === 'Wren') && !p2.leak && p2.toks.some(t => t.name === 'Wren') && !asked) ? 'Pass' : 'Fail', JSON.stringify({ live: s2.live, wr: wr && wr.toks.map(t => t.name), leak: p2.leak, ptoks: p2.toks.map(t => t.name), asked }));
    // The DM deletes that token: a further new session doesn't bring it back by itself
    await dm.evaluate(() => { const T = window.__T, S = T.SceneManager; const w = S.scenes.find(s => s.waitingRoom); S.switchToScene(w.id); });
    await wait(dm, 900);
    await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.name === 'Wren'); T.TokenManager.deleteToken(t.id); });
    await wait(dm, 500);
    await dm.close();
    dm = await again('DM3');
    const s3 = await dmInfo(dm);
    const anyWren = s3.scenes.some(s => s.toks.some(t => t.name === 'Wren'));
    chk('B12-F2-deleted', 'A token the DM deleted is not brought back by a later session', (!anyWren) ? 'Pass' : 'Fail', JSON.stringify(s3.scenes.map(s => [s.name, s.toks.map(t => t.name)])));
    await P.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }

  // F3: choosing the spot: pans, pinches, wheel, right/middle clicks, long presses and Space-drags don't pick
  for (const [vp, touch] of [[1440, false], [390, true]]) {
    try {
      const cx = await L.newContext(b, touch ? { plainStart: true, ...PHONE } : { plainStart: true, viewport: { width: 1440, height: 900 } });
      const dm = await openPage(cx, '', 'DM');
      await prepSecret(dm);
      const code = `GEST-${vp}-K7QM`;
      await host(dm, code); await wait(dm, 1200);
      const A = await join(b, code, 'Wren', touch ? PHONE : {});
      const wrName = (await dmInfo(dm)).scenes.find(s => s.wr).name;
      await clickSend(dm);
      await centreOn(dm, 700, 300); await wait(dm, 300);
      const c = await screenOf(dm, 700, 300);
      const cam0 = await dm.evaluate(() => ({ ...window.__T.State.camera }));
      const tries = [];
      const still = async (what) => { const i = await dmInfo(dm); tries.push([what, i.banner && i.live === wrName]); };
      if (touch) {
        const cdp = await dm.context().newCDPSession(dm);
        const tp = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
        // one-finger drag (pan)
        await tp('touchStart', [c]); for (let i = 1; i <= 8; i++) { await tp('touchMove', [{ x: c.x + i * 12, y: c.y + i * 6 }]); await wait(dm, 30); } await tp('touchEnd', []); await wait(dm, 600);
        const cam1 = await dm.evaluate(() => ({ ...window.__T.State.camera }));
        await still('drag'); tries.push(['panned', Math.abs(cam1.x - cam0.x) > 20]);
        // pinch
        await tp('touchStart', [{ x: c.x - 30, y: c.y }, { x: c.x + 30, y: c.y }]);
        for (let i = 1; i <= 6; i++) { await tp('touchMove', [{ x: c.x - 30 - i * 10, y: c.y }, { x: c.x + 30 + i * 10, y: c.y }]); await wait(dm, 30); }
        await tp('touchEnd', []); await wait(dm, 600); await still('pinch');
        // long press
        await tp('touchStart', [c]); await wait(dm, 900); await tp('touchEnd', []); await wait(dm, 600); await still('long press');
        // a tap picks
        await dm.touchscreen.tap(c.x, c.y); await wait(dm, 1500);
      } else {
        await dm.mouse.click(c.x, c.y, { button: 'right' }); await wait(dm, 400); await still('right click');
        await dm.mouse.click(c.x, c.y, { button: 'middle' }); await wait(dm, 400); await still('middle click');
        await dm.mouse.move(c.x, c.y); await dm.mouse.wheel(0, -300); await wait(dm, 500); await still('wheel');
        await dm.mouse.move(c.x, c.y); await dm.mouse.down({ button: 'right' }); for (let i = 1; i <= 6; i++) await dm.mouse.move(c.x + i * 15, c.y); await dm.mouse.up({ button: 'right' }); await wait(dm, 500); await still('right drag');
        await dm.keyboard.down('Space'); await dm.mouse.move(c.x, c.y); await dm.mouse.down(); for (let i = 1; i <= 6; i++) await dm.mouse.move(c.x + i * 15, c.y + i * 5); await dm.mouse.up(); await dm.keyboard.up('Space'); await wait(dm, 500); await still('space drag');
        await dm.mouse.move(c.x, c.y); await dm.mouse.down(); await wait(dm, 900); await dm.mouse.up(); await wait(dm, 500); await still('long press');
        await dm.mouse.move(c.x, c.y); await dm.mouse.down(); for (let i = 1; i <= 6; i++) await dm.mouse.move(c.x + i * 20, c.y + i * 10); await dm.mouse.up(); await wait(dm, 500); await still('left drag');
        const c2 = await screenOf(dm, 700, 300);
        await dm.mouse.click(c2.x, c2.y); await wait(dm, 1500);
      }
      const fin = await dmInfo(dm);
      chk(`B12-F3@${vp}`, 'Only a short tap or left click picks the spot; pans, pinches, wheel, other buttons and long presses keep choosing', (tries.every(([, ok]) => ok) && !fin.banner && fin.live === SECRET && sceneBy(fin, SECRET).toks.some(t => t.name === 'Wren')) ? 'Pass' : 'Fail', JSON.stringify({ tries, live: fin.live }));
      await A.__ctx.close(); await cx.close();
    } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  }

  // F4: who stayed behind is named; a load over the live scene isn't a deletion (Herobinder heroes come back)
  try {
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await prepSecret(dm);
    await host(dm, 'STAY-4821-K7QM'); await wait(dm, 1200);
    const A = await join(b, 'STAY-4821-K7QM', 'Wren'); const B = await join(b, 'STAY-4821-K7QM', 'Lux');
    const wrName = (await dmInfo(dm)).scenes.find(s => s.wr).name;
    await clickSend(dm); await pickSpot(dm, 700, 300);
    await switchTo(dm, wrName); await clickSend(dm);
    await switchTo(dm, SECRET);
    await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.name === 'Lux'); T.TokenManager.deleteToken(t.id); });
    await clickSend(dm); await wait(dm, 600);
    const g = await dmInfo(dm);
    const said = await dm.evaluate(() => (window.__T.TableChat.entries || []).some(m => m.secret && /Lux stayed behind: you deleted their token/.test(m.text || '')));
    const told = await B.evaluate(() => JSON.stringify(window.__rx || []).includes('stayed behind'));
    chk('B12-F4', 'The DM is told who stayed behind and why (DM only)', (said && !told && g.live === SECRET) ? 'Pass' : 'Fail', JSON.stringify({ said, toldPlayer: told, live: g.live }));
    await A.__ctx.close(); await B.__ctx.close(); await cx.close();
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  try {
    await ctl('reset');
    const cx = await L.newContext(b, { plainStart: true }); const dm = await openPage(cx, '', 'DM');
    await dm.evaluate(async () => { await window.__T.CharForge.createTable('Load table'); });
    await ctl('join', { hero: 'h_brin' }); await wait(dm, 4500);   // no room: the hero is on the live scene
    const live0 = await dm.evaluate(() => window.__T.SceneManager.liveSceneId);
    await dm.click('#btn-campaign-menu'); await wait(dm, 200); await dm.click('#btn-sample-map'); await wait(dm, 900);
    if (await dm.evaluate(() => document.getElementById('prompt-modal')?.classList.contains('visible'))) { await dm.click('#btn-prompt-confirm'); await wait(dm, 1200); }
    await wait(dm, 7000);   // two reads
    const r = await dm.evaluate((id) => { const T = window.__T; return { deleted: (T.CharForge.deleted || []).filter(k => k.startsWith(id + ':')), back: T.State.tokens.filter(t => t.cfHero === 'h_brin').length, sample: T.State.map.isSample }; }, live0);
    chk('B12-F4-load', 'Loading the sample over the live scene is not deleting a Herobinder hero: they come back', (r.sample && r.deleted.length === 0 && r.back === 1) ? 'Pass' : 'Fail', JSON.stringify(r));
    await cx.close(); await ctl('reset');
  } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }


  // F5: while choosing, the map is a neutral pan tool whatever the tool and layer; nothing is left over afterwards
  for (const [vp, touch] of [[1440, false], [390, true]]) {
    try {
      const cx = await L.newContext(b, touch ? { plainStart: true, ...PHONE } : { plainStart: true, viewport: { width: 1440, height: 900 } });
      const dm = await openPage(cx, '', 'DM');
      await prepSecret(dm);
      const code = `TOOL-${vp}-K7QM`;
      await host(dm, code); await wait(dm, 1200);
      const A = await join(b, code, 'Wren', touch ? PHONE : {});
      const wrName = (await dmInfo(dm)).scenes.find(s => s.wr).name;
      const cdp = touch ? await dm.context().newCDPSession(dm) : null;
      const tp = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1 })) });
      const snap = () => dm.evaluate(() => {
        const T = window.__T, S = T.State;
        return { tool: S.activeTool, layer: S.activeLayer, sel: S.selectedTokenId || null, multi: (S.multiSelect.ids || []).length, marquee: !!(S.multiSelect.marquee && S.multiSelect.marquee.active),
          panning: !!S.pointer.isPanning, touchPts: S.touch.pointers.size, pinching: !!S.touch.pinching, stroke: !!(S.drawTool && S.drawTool.activeStroke),
          fx: S.groundEffects.length, notes: S.annotations.length, draws: S.drawings.length, props: S.mapProps.length, obs: S.obstacles.length, lights: S.lights.length,
          ogre: (S.tokens.find(t => t.name === 'Secret Ogre') || {}).x, modal: [...document.querySelectorAll('.modal-backdrop.visible')].map(m => m.id).join(','), cam: [Math.round(S.camera.x), Math.round(S.camera.y)] };
      });
      const pings = () => A.evaluate(() => (window.__rx || []).filter(m => JSON.stringify(m).includes('map-ping')).length);
      const bad = [];
      const cases = [];
      for (const tool of ['select', 'pan', 'ping', 'tap-path', 'ruler', 'aoe', 'draw', 'terrain', 'annotate', 'align-grid']) cases.push({ layer: 'tokens', tool, on: 'empty' });
      cases.push({ layer: 'tokens', tool: 'select', on: 'token' });
      for (const layer of ['walls', 'fog', 'map', 'effects']) cases.push({ layer, tool: 'select', on: 'empty' });
      for (const c of cases) { try {
        // back to: the Waiting Room live with Wren in it, the DM on the Ogre Lair without her
        await dm.evaluate(([layer, tool]) => {
          document.querySelector(`[data-layer="${layer}"]`)?.click();
          document.querySelector(`[data-tool="${tool}"]`)?.click();
          const T = window.__T; T.State.selectedTokenId = null; T.SelectionManager.clear && T.SelectionManager.clear();
          T.UI.renderInspector && T.UI.renderInspector();
        }, [c.layer, c.tool]);
        await wait(dm, 250);
        await centreOn(dm, 315, 315); await wait(dm, 250);
        const at = c.on === 'token' ? await screenOf(dm, 315, 315) : await screenOf(dm, 455, 315);
        const s0 = await snap(); const p0 = await pings();
        await clickSend(dm);
        if (!(await dmInfo(dm)).banner) { throw new Error('no banner'); }
        if (touch) { await tp('touchStart', [at]); await wait(dm, 60); await tp('touchEnd', []); }
        else await dm.mouse.click(at.x, at.y);
        await wait(dm, 1200);
        const s1 = await snap();
        // move with no button held (mouse) / one-finger pan right after the pick (touch)
        if (touch) {
          await tp('touchStart', [{ x: at.x, y: at.y - 70 }]); for (let i = 1; i <= 8; i++) { await tp('touchMove', [{ x: at.x + i * 12, y: at.y - 70 }]); await wait(dm, 25); } await tp('touchEnd', []);
        } else {
          for (let i = 1; i <= 8; i++) { await dm.mouse.move(at.x + i * 20, at.y + i * 12); await wait(dm, 25); }
        }
        await wait(dm, 500);
        const s2 = await snap(); const p2 = await pings();
        const info = await dmInfo(dm);
        // after the pick a finger drag uses the DM's tool as usual (a pen draws): on touch only the pick itself must change nothing
        const same = (k) => s0[k] === s1[k] && (touch || s0[k] === s2[k]);
        const keys = ['tool', 'layer', 'sel', 'multi', 'fx', 'notes', 'draws', 'props', 'obs', 'lights', 'ogre'];
        const diff = keys.filter(k => !same(k));
        const left = ['marquee', 'panning', 'stroke', 'pinching'].filter(k => s1[k] || s2[k]);
        if (s1.touchPts || s2.touchPts) left.push('touchPts');
        if (s1.modal || s2.modal) left.push('modal:' + (s1.modal || s2.modal));
        if (p2 !== p0) left.push('ping');
        if (!touch && (s2.cam[0] !== s1.cam[0] || s2.cam[1] !== s1.cam[1])) left.push('cam moved with no button');
        if (touch && s2.cam[0] === s1.cam[0] && c.layer === 'tokens' && c.tool === 'select') left.push('one-finger pan did not pan');
        const placed = info.live === SECRET && sceneBy(info, SECRET).toks.some(t => t.name === 'Wren');
        if (diff.length || left.length || !placed || info.banner) bad.push([`${c.layer}/${c.tool}/${c.on}`, diff, left, placed]);
        } catch (e) { bad.push([`${c.layer}/${c.tool}/${c.on}`, 'stopped: ' + String(e.message || e).split('\n')[0].slice(0, 80)]); }
        // reset for the next case (a choice still open is cancelled first)
        if ((await dmInfo(dm)).banner) { await dm.keyboard.press('Escape'); await wait(dm, 300); }
        await dm.evaluate(() => { const T = window.__T; T.WaitingRoom.cancelChoose && T.WaitingRoom.cancelChoose(); document.querySelectorAll('.modal-backdrop.visible').forEach(m => m.classList.remove('visible')); });
        if ((await dmInfo(dm)).live !== wrName) { await switchTo(dm, wrName); await clickSend(dm); }
        await switchTo(dm, SECRET);
        await dm.evaluate(() => { const T = window.__T; T.State.tokens = T.State.tokens.filter(t => t.name !== 'Wren'); T.SceneManager.captureCurrentIntoActive(); });
      }
      chk(`B12-F5@${vp}`, 'While choosing the spot no tool acts: nothing drawn, placed, selected, moved, pinged or opened, and no press, pan, box, stroke or touch left over', !bad.length ? 'Pass' : 'Fail', JSON.stringify(bad).slice(0, 900));
      // Esc in the middle of a drag: nothing left over, nothing picked
      await dm.evaluate(() => document.querySelector('[data-tool="select"]')?.click());
      await clickSend(dm);
      const m = await screenOf(dm, 455, 315);
      if (touch) { await tp('touchStart', [m]); for (let i = 1; i <= 4; i++) { await tp('touchMove', [{ x: m.x + i * 15, y: m.y }]); await wait(dm, 25); } }
      else { await dm.mouse.move(m.x, m.y); await dm.mouse.down(); for (let i = 1; i <= 4; i++) await dm.mouse.move(m.x + i * 15, m.y); }
      await dm.keyboard.press('Escape'); await wait(dm, 300);
      if (touch) { await tp('touchMove', [{ x: m.x + 90, y: m.y }]); await tp('touchEnd', []); } else { await dm.mouse.move(m.x + 90, m.y); await dm.mouse.up(); }
      await wait(dm, 400);
      for (let i = 1; i <= 5; i++) { await dm.mouse.move(m.x + i * 20, m.y + 40); await wait(dm, 25); }
      const e1 = await snap(); const ei = await dmInfo(dm);
      chk(`B12-F5-esc@${vp}`, 'Esc in the middle of a drag while choosing: nothing sent, no box, pan or touch left over', (!ei.banner && ei.live === wrName && !e1.marquee && !e1.panning && !e1.touchPts && !e1.sel) ? 'Pass' : 'Fail', JSON.stringify({ banner: ei.banner, live: ei.live, e1 }));
      if (touch) {
        // the map uncovered by the test, so the tap reaches it on any build: no touch pointer or pan left, and the next one-finger pan pans
        await dm.evaluate(() => { document.getElementById('rightbar').style.setProperty('--sheet-h', '60px'); document.querySelector('[data-layer="tokens"]')?.click(); document.querySelector('[data-tool="select"]')?.click(); });
        await wait(dm, 300); await clickSend(dm);
        const q = await screenOf(dm, 455, 315);
        await tp('touchStart', [q]); await wait(dm, 60); await tp('touchEnd', []); await wait(dm, 900);
        const t1 = await snap(); const ti = await dmInfo(dm);
        await tp('touchStart', [{ x: q.x, y: q.y - 70 }]); for (let i = 1; i <= 8; i++) { await tp('touchMove', [{ x: q.x + i * 12, y: q.y - 70 }]); await wait(dm, 25); } await tp('touchEnd', []);
        await wait(dm, 400); const t2 = await snap();
        chk('B12-F5-touch@390', 'A tap picks the spot and leaves no touch pointer or pan; the next one-finger touch pans the map (not a pinch)', (!ti.banner && ti.live === SECRET && !t1.touchPts && !t1.panning && !t1.pinching && !t2.touchPts && !t2.pinching && t2.cam[0] !== t1.cam[0]) ? 'Pass' : 'Fail', JSON.stringify({ banner: ti.banner, live: ti.live, t1, t2 }));
      }
      await A.__ctx.close(); await cx.close();
    } catch (e) { chk('B12-section', 'A section stopped early', 'Fail', String(e.message || e).split('\n')[0].slice(0, 200)); }
  }

  await b.close();
  L.save('b12');
})().catch(e => { console.error(e); L.save('b12'); process.exit(1); });
