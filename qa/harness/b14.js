// B14: the Waiting Room is a tavern. A drawn room with a real door and window into a back room, things to tap
// (fire, bell, mugs), "I'm ready" for players and a count for the DM. The DM is on another scene most of the time.
// B14_ONLY=RMTYVH runs only those sections: R the room, M moves and doors, T things to tap, Y I'm ready,
// V an older page on either side (B14_OLD, default old14-app-cf.html), H a Herobinder hero.
const L = require('./lib.js');
const HOST = 'http://127.0.0.1:8765/';
const BASE = HOST + (process.env.CF_APP || 'app-cf.html');
const OLD = HOST + (process.env.B14_OLD || 'old14-app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ONLY = process.env.B14_ONLY || 'RMTYVH';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const wait = (p, ms = 900) => p.waitForTimeout(ms);
const chk = (id, desc, ok, detail) => L.check(id, 'Tavern', desc, Boolean(ok), 'as described', typeof detail === 'string' ? detail : JSON.stringify(detail));
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const DESK = { viewport: { width: 1440, height: 900 } };
const SECRET = 'Ogre Lair';
const errs = [];

async function openPage(ctx, hash = '', label = 'page', { base = BASE, restore = false } = {}) {
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(`${label}: ${e.message}`));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(base + hash); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 700);
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click(restore ? '#btn-prompt-confirm' : '#btn-prompt-cancel'); await wait(p, 1000); }
  return p;
}
// The DM prepares a scene with its own door, wall and monster
const prepSecret = (dm) => dm.evaluate((scene) => {
  const T = window.__T;
  T.State.tokens.push(T.TokenManager.makeTokenObject({ type: 'monster', name: 'Secret Ogre', x: 315, y: 315 }));
  T.State.obstacles.push({ id: 'w_secret', type: 'wall', x1: 70, y1: 490, x2: 1330, y2: 490 }, { id: 'd_secret', type: 'door', x1: 140, y1: 770, x2: 210, y2: 770, open: false, locked: false, secret: false });
  T.SceneManager.getActiveScene().name = scene; T.SceneManager.getActiveScene().nameChosen = true;
  T.SceneManager.captureCurrentIntoActive(); T.SceneManager.renderSceneBar();
}, SECRET);
async function dmPage(b, code, { ctxOpts = DESK, base = BASE, secret = true } = {}) {
  const cx = await L.newContext(b, { plainStart: true, ...ctxOpts });
  const dm = await openPage(cx, '', 'DM', { base }); dm.__ctx = cx;
  if (secret) await prepSecret(dm);
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), code); await wait(dm, 1000);
  return dm;
}
async function join(b, code, name, ctxOpts = DESK, base = BASE) {
  const cx = await L.newContext(b, { plainStart: true, nameWindow: true, ...ctxOpts });
  const p = await openPage(cx, `#room=${code}`, name || 'watcher', { base }); p.__ctx = cx; p.__touch = Boolean(ctxOpts.hasTouch);
  await p.waitForSelector('#rp-name-modal.visible', { timeout: 15000 });
  if (name) { await p.fill('#rp-name-input', name); await p.click('#rp-join'); } else await p.click('#rp-watch');
  if (name) await p.waitForFunction(n => window.__T.State.tokens.some(t => t.name === n), name, { timeout: 15000 });
  await wait(p, 700);
  return p;
}
const close = async (...ps) => { for (const p of ps) await p.__ctx.close(); };
const room = (dm) => dm.evaluate(() => {
  const T = window.__T, S = T.SceneManager, W = T.WaitingRoom; const sc = S.scenes.find(s => s.waitingRoom === true); if (!sc) return null;
  const here = sc.id === S.activeSceneId; const sn = here ? { map: T.State.map, tokens: T.State.tokens, obstacles: T.State.obstacles, lighting: T.State.lighting } : sc.snapshot;
  return { name: sc.name, live: S.liveSceneId === sc.id, active: here, tavern: Boolean(W.isTavern && W.isTavern(sc)), w: sn.map.width, h: sn.map.height, light: sn.lighting.enabled, kb: Math.round(((sc.snapshot && sc.snapshot.map.dataUrl) || '').length * 0.75 / 1024),
    obs: sn.obstacles.map(o => ({ id: o.id, type: o.type, open: !!o.open, locked: !!o.locked, secret: !!o.secret, at: [o.x1, o.y1, o.x2, o.y2] })), toks: sn.tokens.map(t => ({ id: t.id, name: t.name, x: t.x, y: t.y, hp: t.hp, st: t.statuses, cf: t.cfHero || null })) };
});
const secretScene = (dm) => dm.evaluate((n) => { const T = window.__T, S = T.SceneManager; const sc = S.scenes.find(s => s.name === n); const o = sc.id === S.activeSceneId ? T.State : sc.snapshot; return JSON.stringify({ o: o.obstacles.map(x => [x.id, !!x.open]), t: o.tokens.map(t => [t.name, t.x, t.y]) }); }, SECRET);
const inBack = (t) => t.x < 280 && t.y > 770;
const switchTo = async (dm, name) => { await dm.evaluate(async n => { const S = window.__T.SceneManager; await S.switchToScene(S.scenes.find(s => s.name === n).id); }, name); await wait(dm, 900); };
const campaign = (dm) => dm.evaluate(async () => {
  const S = window.__T.SceneManager; let out = null; const oc = URL.createObjectURL; URL.createObjectURL = (x) => { out = x; return 'blob:x'; };
  const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () {};
  await S.exportCampaignToFile(); URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = ac; return JSON.parse(await out.text());
});

async function sectionR(b) {
  const dm = await dmPage(b, 'TAVR-4821-K7QM');
  const before = await secretScene(dm);
  const A = await join(b, 'TAVR-4821-K7QM', 'ZZ Test Wren', PHONE);
  const r = await room(dm);
  const p = await A.evaluate(() => { const S = window.__T.State; return { w: S.map.width, h: S.map.height, obs: S.obstacles.length, light: S.lighting.enabled, img: Boolean(S.map.image) }; });
  const doors = r ? r.obs.filter(o => o.type !== 'wall') : [];
  chk('B14-R1', 'A new player joins an empty live map: a live tavern, 700 x 980, 4 walls, a shut door and a shut window', r && r.live && r.tavern && r.w === 700 && r.h === 980 && !r.light && r.obs.length === 6 && doors.length === 2 && doors.every(o => !o.open && !o.locked && !o.secret) && p.w === 700 && p.h === 980 && p.obs === 6 && p.img, { r, p });
  chk('B14-R1-dm', "The DM's own scene is unchanged, and the picture is under 300 KB", (await secretScene(dm)) === before && r.kb > 0 && r.kb < 300, { kb: r && r.kb, after: await secretScene(dm) });
  await L.shot(A, 'b14-room-player-390');
  // A hero already in the back room, then five more: everyone new stands on a free square outside it
  await dm.evaluate(() => { const S = window.__T.SceneManager; const w = S.scenes.find(s => s.waitingRoom).snapshot; w.tokens[0].x = 105; w.tokens[0].y = 875; });
  const others = []; for (const n of ['Lux', 'Brom', 'Ash', 'Mo', 'Cara', 'Finn']) others.push(await join(b, 'TAVR-4821-K7QM', `ZZ Test ${n}`));
  const r2 = await room(dm); const six = r2.toks.slice(1);
  const apart = six.every((t, i) => r2.toks.every((u, j) => j === i + 1 || Math.hypot(t.x - u.x, t.y - u.y) >= 60));
  chk('B14-R2', 'Six joining heroes stand on free squares near the rug, never in the back room', six.length === 6 && apart && six.every(t => !inBack(t) && t.y > 210 && t.x < 596 && (t.x - 35) % 70 === 0 && (t.y - 35) % 70 === 0), six.map(t => [t.name, t.x, t.y]));
  await close(A, ...others);
  // An opened door stays open through a campaign file and an autosave; a made-up mark isn't believed
  await dm.evaluate(() => { const S = window.__T.SceneManager; S.scenes.find(s => s.waitingRoom).snapshot.obstacles.find(o => o.type === 'door').open = true; });
  const camp = await campaign(dm);
  const back = async (c) => { await dm.evaluate(async c => { await window.__T.SceneManager.importCampaignObject(c); }, c); await wait(dm, 500); return room(dm); };
  const c1 = await back(camp);
  const forged = JSON.parse(JSON.stringify(camp)); forged.scenes.forEach(s => { if (s.tavern) s.tavern = 'yes'; });
  const c2 = await back(forged); const c3 = await back(camp);
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm, 500);
  const dm2 = await openPage(dm.__ctx, '', 'DM2', { restore: true });
  const c4 = await room(dm2); await dm2.close();
  const isOpen = (c) => c && c.obs.find(o => o.type === 'door').open === true;
  chk('B14-R3', 'A campaign file and the autosave keep the tavern and its opened door; an invalid mark is refused', c1.tavern && isOpen(c1) && !c2.tavern && c3.tavern && c4 && c4.tavern && isOpen(c4), { c1: [c1.tavern, isOpen(c1)], c2: c2.tavern, c4: c4 && [c4.tavern, isOpen(c4)] });
  // Trouble 5: the plain room of an older session
  const plain = (edit) => dm.evaluate((edit) => {
    const T = window.__T; const c = document.createElement('canvas'); c.width = 1120; c.height = 700; const g = c.getContext('2d'); g.fillStyle = '#e6e1d3'; g.fillRect(0, 0, 1120, 700);
    const sn = T.SceneManager.makeBlankSnapshot('Waiting Room', { dataUrl: c.toDataURL('image/png'), width: 1120, height: 700 }); sn.lighting.enabled = false;
    if (edit === 'hero') sn.tokens.push(T.TokenManager.makeTokenObject({ type: 'player', name: 'ZZ Test Old', x: 350, y: 350 }));
    if (edit === 'drawing') sn.drawings = [{ id: 'dr_1', color: '#ff0000', size: 6, points: [{ x: 100, y: 100 }, { x: 200, y: 200 }] }];
    if (edit === 'wall') sn.obstacles.push({ id: 'w_1', type: 'wall', x1: 70, y1: 70, x2: 140, y2: 70 });
    if (edit === 'prop') sn.mapProps = [{ id: 'p_1', name: 'Barrel', x: 100, y: 100, imageUrl: '' }];
    return { app: 'x', campaignVersion: 1, activeSceneId: 's1', liveSceneId: 's1', scenes: [{ id: 's1', name: 'Prep', snapshot: T.SceneManager.makeBlankSnapshot('Prep') }, { id: 's2', name: 'Waiting Room', snapshot: sn, waitingRoom: true }] };
  }, edit);
  const out = {};
  for (const e of ['', 'hero', 'drawing', 'wall', 'prop']) {
    const c = await plain(e); await back(c);
    await dm.evaluate(() => { const T = window.__T; T.WaitingRoom.open('ZZ Test'); }); await wait(dm, 300);
    const q = await room(dm); out[e || 'empty'] = [q.tavern, q.w, q.toks.length, q.live];
  }
  chk('B14-R4', 'A saved plain room becomes the tavern only when it is empty; one with a hero, drawing, wall or prop is left alone', JSON.stringify(out) === JSON.stringify({ empty: [true, 700, 0, true], hero: [false, 1120, 1, true], drawing: [false, 1120, 0, true], wall: [false, 1120, 0, true], prop: [false, 1120, 0, true] }), out);
  // A map loaded into the tavern makes it an ordinary scene
  await back(camp); await switchTo(dm, 'Waiting Room');
  const t0 = (await room(dm)).tavern;
  await L.shot(dm, 'b14-room-dm-1440');
  const [fc] = await Promise.all([dm.waitForEvent('filechooser'), dm.click('#btn-upload-map')]); await fc.setFiles(L.S + '/fx/map.png'); await wait(dm, 1500);
  if (await dm.evaluate(() => document.getElementById('prompt-modal')?.classList.contains('visible'))) { await dm.click('#btn-prompt-confirm'); await wait(dm, 1500); }
  const any = await dm.evaluate(() => { const T = window.__T; return T.SceneManager.scenes.some(s => T.WaitingRoom.isTavern(s)); });
  chk('B14-R5', 'Loading a map into the tavern makes it an ordinary scene', t0 && !any, { t0, any });
  await close(dm);
}

// ---------- moves and doors while the DM is on another scene ----------
const screenOf = (p, x, y) => p.evaluate(([x, y]) => { const T = window.__T; const r = document.querySelector('.viewport').getBoundingClientRect(); const s = T.Coords.worldToScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const send = (p, act) => p.evaluate(a => window.__T.SyncManager.sendPlayerAction(a), act);
const tapAt = async (p, x, y) => { const s = await screenOf(p, x, y); if (p.__touch) await p.touchscreen.tap(s.x, s.y); else await p.mouse.click(s.x, s.y); await wait(p, 700); };
// A real drag, by mouse or finger, from one world point to another
async function drag(p, a, b, hold = 0) {
  const A = await screenOf(p, a.x, a.y), B = await screenOf(p, b.x, b.y); const at = (i) => ({ x: A.x + (B.x - A.x) * i / 8, y: A.y + (B.y - A.y) * i / 8 });
  if (p.__touch) {
    const cdp = p.__cdp || (p.__cdp = await p.context().newCDPSession(p)); const tp = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q.x, y: q.y, id: 1 }] : [] });
    await tp('touchStart', A); for (let i = 1; i <= 8; i++) { await tp('touchMove', at(i)); await wait(p, 25); } await wait(p, hold); await tp('touchEnd', null);
  } else { await p.mouse.move(A.x, A.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { const q = at(i); await p.mouse.move(q.x, q.y); await wait(p, 25); } await wait(p, hold); await p.mouse.up(); }
  await wait(p, 800);
}
const tokOf = async (dm, name) => (await room(dm)).toks.find(t => t.name === name);
const mine = (p, name) => p.evaluate(n => { const t = window.__T.State.tokens.find(t => t.name === n); return t ? { x: t.x, y: t.y } : null; }, name);
const put = (dm, name, x, y) => dm.evaluate(([n, x, y]) => { const T = window.__T, S = T.SceneManager; const sc = S.scenes.find(s => s.waitingRoom); const l = sc.id === S.activeSceneId ? T.State.tokens : sc.snapshot.tokens; const t = l.find(t => t.name === n); t.x = x; t.y = y; T.SyncManager.broadcastNow({ includeMap: false, includeFog: false }); }, [name, x, y]);
const setObs = (dm, type, f) => dm.evaluate(([type, f]) => { const T = window.__T, S = T.SceneManager; const sc = S.scenes.find(s => s.waitingRoom); const l = sc.id === S.activeSceneId ? T.State.obstacles : sc.snapshot.obstacles; Object.assign(l.find(o => o.type === type), f); T.SyncManager.broadcastNow({ includeMap: false, includeFog: false }); }, [type, f]);
const near = (t, x, y) => Boolean(t) && Math.hypot(t.x - x, t.y - y) < 3;
const count = (p, text) => p.evaluate(t => (window.__rx || []).filter(m => JSON.stringify(m).includes(t)).length, text);
const W = 'ZZ Test Wren', LUX = 'ZZ Test Lux';

async function doorsAndMoves(dm, A, B, tag) {
  const door = { x: 175, y: 770 }, win = { x: 280, y: 875 }, front = { x: 175, y: 735 }, inside = { x: 175, y: 805 }, side = { x: 245, y: 875 }, out = { x: 315, y: 875 };
  await setObs(dm, 'door', { open: false }); await setObs(dm, 'window', { open: false }); await put(dm, W, front.x, front.y); await wait(dm, 500);
  const steps = {};
  await drag(A, front, inside); steps.shut = near(await tokOf(dm, W), front.x, front.y);
  // Sent by hand, straight through, with a made-up path, from a made-up start, and to just beside the door
  const id = (await tokOf(dm, W)).id; const mv = (x, y, path) => send(A, { kind: 'move-token', tokenId: id, x, y, ...(path ? { path } : {}) });
  const tries = [];
  for (const [x, y, path] of [[175, 805], [175, 805, [{ x: 175, y: 735 }, { x: 175, y: 805 }]], [175, 805, [{ x: 105, y: 805 }, { x: 175, y: 805 }]], [175, 805, [{ x: 175, y: 735 }, { x: 105, y: 735 }]], [175, 805, [{ x: 'q' }, null]], [175, 805, 'nope'], [-9999, 99999]]) {
    await A.evaluate(([n, x, y]) => { const t = window.__T.State.tokens.find(t => t.name === n); t.x = x; t.y = y; }, [W, x, y]);   // the player's own copy already moved
    await mv(x, y, path); await wait(dm, 350);
    if (tag === 'on the room') { const t = await tokOf(dm, W); tries.push(!inBack(t) && near(await mine(A, W), t.x, t.y)); await put(dm, W, front.x, front.y); await wait(dm, 250); }   // there a path walks as far as it can
    else tries.push(near(await tokOf(dm, W), front.x, front.y) && near(await mine(A, W), front.x, front.y));
  }
  if (tag !== 'on the room') { await mv(175, 769.9999); await wait(dm, 300); await mv(175, 805); await wait(dm, 300); tries.push((await tokOf(dm, W)).y < 770); await put(dm, W, front.x, front.y); await wait(dm, 300); }
  steps.byHand = tries;
  await tapAt(A, door.x, door.y); steps.opened = (await room(dm)).obs.find(o => o.type === 'door').open && await B.evaluate(() => window.__T.State.obstacles.find(o => o.type === 'door').open);
  await drag(A, front, inside); steps.in = near(await tokOf(dm, W), inside.x, inside.y) && near(await mine(B, W), inside.x, inside.y);
  await tapAt(A, door.x, door.y); steps.shutAgain = !(await room(dm)).obs.find(o => o.type === 'door').open;
  await drag(A, inside, front); await send(A, { kind: 'move-token', tokenId: id, x: 175, y: 735 }); await wait(dm, 500); steps.cantLeave = inBack(await tokOf(dm, W));
  await put(dm, W, side.x, side.y); await wait(dm, 400);
  await tapAt(A, win.x, win.y); steps.window = (await room(dm)).obs.find(o => o.type === 'window').open;
  await drag(A, side, out); steps.out = near(await tokOf(dm, W), out.x, out.y);
  return steps;
}
const allTrue = (o) => Object.values(o).every(v => Array.isArray(v) ? v.every(Boolean) : v === true);

async function sectionM(b) {
  const dm = await dmPage(b, 'TAVM-4821-K7QM');
  const [A, B] = await Promise.all([join(b, 'TAVM-4821-K7QM', W, PHONE), join(b, 'TAVM-4821-K7QM', LUX)]);
  const before = await secretScene(dm);
  // The first door tap: the DM's scene has a door in the same place
  await dm.evaluate(() => { document.getElementById('toast').textContent = '(quiet)'; });
  await wait(dm, 3000); await put(dm, W, 175, 735); await wait(A, 500);
  const pics0 = await count(A, 'data:image/png'); const cam0 = await A.evaluate(() => { window.__T.State.camera.x += 7; return window.__T.State.camera.x; });
  await tapAt(A, 175, 770);
  const d1 = await room(dm); const log = await dm.evaluate(() => window.__T.TableChat.entries.filter(e => /opened a door/.test(e.text || '')).map(e => e.text)); const toast = await dm.evaluate(() => document.getElementById('toast').textContent);
  chk('B14-M1', "A player's tap opens the tavern's door while the DM's own scene, with a door in the same spot, stays as it was; it's in the event log, no message pops up", d1.obs.find(o => o.type === 'door').open && (await secretScene(dm)) === before && log.length === 1 && log[0].startsWith(W) && toast === '(quiet)', { open: d1.obs.find(o => o.type === 'door').open, log, toast, same: (await secretScene(dm)) === before });
  chk('B14-M1-light', "A door or move doesn't send the picture again or reset the player's view", (await count(A, 'data:image/png')) === pics0 && (await A.evaluate(() => window.__T.State.camera.x)) === cam0, { pics0, now: await count(A, 'data:image/png') });
  const s1 = await doorsAndMoves(dm, A, B, 'prep');
  chk('B14-M2', 'DM on another scene, by touch: the shut door stops drags and moves sent by hand (the token goes back); open, in, shut, no way out, window open, out', allTrue(s1) && (await secretScene(dm)) === before, s1);
  const s1b = await doorsAndMoves(dm, B, A, 'prep').catch(e => ({ e: String(e) }));
  // The DM's own locked, secret or covered door stays shut
  const doorId = (await room(dm)).obs.find(o => o.type === 'door').id, winId = (await room(dm)).obs.find(o => o.type === 'window').id;
  const tryDoor = async (f, obstacleId = doorId) => { await setObs(dm, 'door', { open: false, locked: false, secret: false, ...f }); await send(A, { kind: 'toggle-portal', obstacleId, open: true }); await wait(dm, 450); const r = (await room(dm)).obs; return r.find(o => o.type === 'door').open; };
  const lim = { locked: await tryDoor({ locked: true }), secret: await tryDoor({ secret: true }), unknown: await tryDoor({}, 'd_secret'), wall: await tryDoor({}, (await room(dm)).obs[0].id) };
  await dm.evaluate(() => { const S = window.__T.SceneManager; S.scenes.find(s => s.waitingRoom).snapshot.obstacles.push({ id: 'w_cover', type: 'wall', x1: 70, y1: 770, x2: 280, y2: 770 }); });
  lim.covered = await tryDoor({});
  const sawCover = await A.evaluate((id) => (window.__T.State.obstacles.find(o => o.id === id) || {}).type, doorId);
  await dm.evaluate(() => { const S = window.__T.SceneManager; const sn = S.scenes.find(s => s.waitingRoom).snapshot; sn.obstacles = sn.obstacles.filter(o => o.id !== 'w_cover'); });
  lim.control = await tryDoor({}) === true ? false : 'did not open';
  chk('B14-M3', 'A locked, secret or wall-covered door stays shut in prep, and so do unknown ids and walls; a covered door reaches players as a wall', Object.values(lim).every(v => v === false) && sawCover === 'wall' && (await secretScene(dm)) === before, { lim, sawCover });
  // A Co-DM's group move: blocked tokens stay, the others go
  await setObs(dm, 'door', { open: false }); await setObs(dm, 'window', { open: false }); await put(dm, W, 175, 735); await put(dm, LUX, 385, 595);
  await dm.evaluate(async () => { const T = window.__T; await T.CoDm.grant(T.OnlineRoom.connections.find(c => T.RoomPlayers.nameFor(c) === 'ZZ Test Lux')); }); await wait(dm, 500);
  const ids = Object.fromEntries((await room(dm)).toks.map(t => [t.name, t.id]));
  await send(B, { kind: 'move-group', moves: [{ tokenId: ids[W], x: 175, y: 805 }, { tokenId: ids[LUX], x: 385, y: 525 }] }); await wait(dm, 600);
  const g1 = await tokOf(dm, W), g2 = await tokOf(dm, LUX);
  await send(A, { kind: 'move-group', moves: [{ tokenId: ids[LUX], x: 385, y: 665 }] }); await wait(dm, 500);
  const g3 = await tokOf(dm, LUX);
  chk('B14-M4', "A Co-DM's group move: a hero behind the shut door stays, the other moves; an ordinary player's group move does nothing", near(g1, 175, 735) && near(g2, 385, 525) && near(g3, 385, 525), { g1, g2, g3 });
  // Lighting on: still refused. Then an ordinary live scene: both kinds of action get the notice
  const lit = async (on) => dm.evaluate((on) => { window.__T.SceneManager.scenes.find(s => s.waitingRoom).snapshot.lighting.enabled = on; }, on);
  await lit(true); await setObs(dm, 'door', { open: false }); await send(A, { kind: 'move-token', tokenId: ids[W], x: 105, y: 735 }); await send(A, { kind: 'toggle-portal', obstacleId: doorId, open: true }); await wait(dm, 500);
  const dark = near(await tokOf(dm, W), 175, 735) && !(await room(dm)).obs.find(o => o.type === 'door').open; await lit(false);
  await dm.evaluate(() => { delete window.__T.SceneManager.scenes.find(s => s.waitingRoom).waitingRoom; });
  const plainRoom = () => dm.evaluate(([d, w]) => { const T = window.__T; const sn = T.SceneManager.getLiveScene().snapshot; const t = sn.tokens.find(t => t.id === w); return [t.x, t.y, sn.obstacles.find(o => o.id === d).open]; }, [doorId, ids[W]]);
  const p0 = await plainRoom(); const n0 = await count(A, 'preparing another scene');
  await send(A, { kind: 'move-token', tokenId: ids[W], x: 105, y: 735 }); await wait(dm, 400); const n1 = await count(A, 'preparing another scene');
  await send(A, { kind: 'toggle-portal', obstacleId: doorId, open: true }); await wait(dm, 400); const n2 = await count(A, 'preparing another scene');
  chk('B14-M5', 'With lighting on nothing moves or opens; an ordinary live scene still answers a move and a door with the notice', dark && JSON.stringify(await plainRoom()) === JSON.stringify(p0) && n1 === n0 + 1 && n2 === n1 + 1, { dark, p0, n: [n0, n1, n2] });
  await dm.evaluate(() => { window.__T.SceneManager.getLiveScene().waitingRoom = true; });
  // Players act in the very moment the DM switches onto the live room: nothing of the scene being left goes out
  await A.evaluate(() => { window.__rx = []; }); await put(dm, W, 385, 595); await wait(dm, 300);
  const still = await secretScene(dm);
  await dm.evaluate(async ([wren, door]) => {
    const T = window.__T, S = T.SceneManager; const sc = S.scenes.find(s => s.waitingRoom); const conn = T.OnlineRoom.connections[0];
    const act = (action) => T.SyncManager.handleIncoming({ type: 'player-action', action, __vttSync: true, senderId: 'zz' }, null, conn);
    const going = S.switchToScene(sc.id);
    act({ kind: 'move-token', tokenId: wren, x: 385, y: 525 }); act({ kind: 'toggle-portal', obstacleId: door, open: true }); T.SyncManager.broadcastNow({ includeMap: true, includeFog: true });
    await going;
  }, [ids[W], doorId]); await wait(dm, 900);
  const mid = { leak: await A.evaluate(() => JSON.stringify(window.__rx).includes('Secret Ogre') || JSON.stringify(window.__rx).includes('d_secret')), moved: near(await tokOf(dm, W), 385, 525), door: (await room(dm)).obs.find(o => o.type === 'door').open };
  chk('B14-M7', "A move, a door and a full send during the DM's switch onto the room: players get nothing of the scene being left, and both still count", !mid.leak && mid.moved && mid.door && (await secretScene(dm)) === still, mid);
  await switchTo(dm, SECRET);
  // The same steps with the DM on the Waiting Room itself
  await switchTo(dm, 'Waiting Room');
  const s2 = await doorsAndMoves(dm, A, B, 'on the room');
  chk('B14-M6', 'The same steps work the same with the DM on the Waiting Room', allTrue(s2), s2);
  chk('B14-M2-mouse', 'The same steps by mouse at 1440, DM on another scene', allTrue(s1b), s1b);
  await close(A, B, dm);
}

// ---------- things to tap ----------
const FIRE = [350, 130], BELL = [650, 446], MUG = [140, 350];
const fxOf = (p) => p.evaluate(() => (window.__T.WaitingRoom._fx || []).map(f => [f.what, (window.__T.State.tokens.find(t => t.id === f.tokenId) || {}).name || null]));
const sent = (p) => count(p, '\\"wr-fx\\"');
const quiet = (dm) => dm.evaluate(() => { document.getElementById('toast').textContent = '(quiet)'; });
const toastOf = (p) => p.evaluate(() => document.getElementById('toast').textContent);
// Average brightness of a small patch of the map, to see that something was really drawn there
const patch = (p, x, y, r = 12) => p.evaluate(([x, y, r]) => { const T = window.__T; const c = [...document.querySelectorAll('.viewport canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; const s = T.Coords.worldToScreen(x, y); const k = c.width / c.getBoundingClientRect().width; const d = c.getContext('2d').getImageData(Math.round((s.x - r) * k), Math.round((s.y - r) * k), Math.max(1, Math.round(2 * r * k)), Math.max(1, Math.round(2 * r * k))).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return n / (d.length / 4); }, [x, y, r]);

async function sectionT(b) {
  const code = 'TAVT-4821-K7QM'; const dm = await dmPage(b, code);
  const [A, B] = await Promise.all([join(b, code, W, PHONE), join(b, code, LUX)]);
  await put(dm, W, 385, 595); await put(dm, LUX, 245, 595); await wait(dm, 400); await quiet(dm);
  const before = await secretScene(dm); const seen = {};
  for (const [p, name, tag] of [[A, W, '390'], [B, LUX, '1440']]) {
    for (const [what, at] of [['fire', FIRE], ['bell', BELL], ['cheers', MUG]]) {
      const lit0 = await patch(B, 350, 105, 5);
      const s = await screenOf(p, at[0], at[1]); if (p.__touch) await p.touchscreen.tap(s.x, s.y); else await p.mouse.click(s.x, s.y);
      await wait(p, 450);
      const got = [await fxOf(A), await fxOf(B)];
      seen[`${what}@${tag}`] = got.every(g => g.length === 1 && g[0][0] === what && g[0][1] === name) && (what !== 'fire' || Math.abs(await patch(B, 350, 105, 5) - lit0) > 8);
      await L.shot(p, `b14-${what}-player-${tag}`);
      await wait(p, what === 'bell' ? 3000 : 2100);
      if ((await fxOf(A)).length || (await fxOf(B)).length) seen[`${what}@${tag} ends`] = false;
    }
    await p.click('#btn-tavern-cheers', { timeout: 1500 }).catch(() => {}); await wait(p, 400); const got = [await fxOf(A), await fxOf(B)];
    seen[`button@${tag}`] = got.every(g => g.length === 1 && g[0][0] === 'cheers' && g[0][1] === name); await wait(p, 2100);
  }
  chk('B14-T1', 'Fire, bell, a mug and the Cheers! button: both players see each one, over the right hero, by touch at 390 and mouse at 1440, and it ends', Object.values(seen).every(Boolean), seen);
  const saved = await dm.evaluate(() => JSON.stringify(window.__T.SceneManager.scenes).includes('wr-fx'));
  chk('B14-T1-dm', 'The DM on another scene gets no message, and nothing of it is saved or changes their scene', (await toastOf(dm)) === '(quiet)' && !saved && (await secretScene(dm)) === before, { toast: await toastOf(dm), saved });
  // Trouble 3: a drag or pinch that starts on a thing moves the view only
  let n0 = await sent(B); const cam = (p) => p.evaluate(() => ({ ...window.__T.State.camera })); const c0 = await cam(A), k0 = await cam(B);
  await drag(A, { x: FIRE[0], y: FIRE[1] }, { x: FIRE[0] + 100, y: FIRE[1] + 60 }); const c1 = await cam(A);
  await drag(B, { x: BELL[0], y: BELL[1] }, { x: BELL[0] - 100, y: BELL[1] + 60 }); const k1 = await cam(B);
  const at = await screenOf(A, BELL[0], BELL[1]); const tp = (type, pts) => A.__cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q.x, y: q.y, id: i + 1 })) });
  await tp('touchStart', [at]); await tp('touchStart', [at, { x: at.x - 60, y: at.y }]); for (let i = 1; i <= 5; i++) { await tp('touchMove', [at, { x: at.x - 60 - i * 10, y: at.y }]); await wait(A, 25); } await tp('touchEnd', [at]); await tp('touchEnd', []); await wait(A, 700); const c2 = await cam(A);
  const there = await screenOf(B, FIRE[0], FIRE[1]); await B.mouse.move(there.x, there.y); await B.mouse.down(); await B.mouse.move(there.x + 40, there.y); await B.mouse.move(there.x, there.y); await B.mouse.up(); await wait(B, 600);   // out and back again
  chk('B14-T2', 'A drag or pinch that starts on the fire or bell moves the view and sets nothing off', (await sent(B)) === n0 && c1.x !== c0.x && k1.x !== k0.x && c2.zoom !== c1.zoom, { n: [n0, await sent(B)], c0, c1, c2 });
  await A.evaluate(() => window.__T.Viewport.fitToMap()); await B.evaluate(() => window.__T.Viewport.fitToMap()); await wait(A, 300);
  // A hero on a mug gets the tap; another tool in use: nothing
  await put(dm, W, 140, 350); await wait(A, 500); n0 = await sent(B); await tapAt(A, 140, 350);
  const sel = await A.evaluate(() => (window.__T.TokenManager.getSelected() || {}).name); const n1 = await sent(B);
  await B.click('[data-tool="ruler"]'); await tapAt(B, FIRE[0], FIRE[1]); await B.keyboard.press('Escape'); await B.evaluate(() => window.__T.UI.setTool('select')); await wait(B, 300);
  chk('B14-T3', 'A hero standing on a mug is selected instead; with the ruler in use the fire stays quiet', sel === W && n1 === n0 && (await sent(B)) === n0, { sel, n: [n0, n1, await sent(B)] });
  await put(dm, W, 385, 595);
  // Limits
  await wait(A, 1100); n0 = await sent(B); await A.evaluate(() => { for (let i = 0; i < 10; i++) window.__T.SyncManager.sendPlayerAction({ kind: 'wr-tap', what: 'fire' }); }); await wait(A, 500); const ten = (await sent(B)) - n0;
  await wait(A, 3000); n0 = await sent(B); await send(A, { kind: 'wr-tap', what: 'bell' }); await wait(A, 200); await send(B, { kind: 'wr-tap', what: 'bell' }); await wait(A, 1200); await send(B, { kind: 'wr-tap', what: 'bell' }); await wait(A, 300); const bell1 = (await sent(B)) - n0; await wait(A, 1700); await send(B, { kind: 'wr-tap', what: 'bell' }); await wait(A, 400); const bell2 = (await sent(B)) - n0;
  chk('B14-T4', 'Ten quick taps give one effect; the bell rings once in 3 seconds for the whole room', ten === 1 && bell1 === 1 && bell2 === 2, { ten, bell1, bell2 });
  // Requests that aren't real: unknown things, a watcher, another player's hero named, the Player TV, no connection
  const X = await join(b, code, ''); const watcherSees = await X.evaluate(() => { const e = document.getElementById('tavern-bar'); return Boolean(e && e.offsetParent); });
  await wait(A, 1200); n0 = await sent(B);
  for (const what of ['darts', 'FIRE', '', null, { a: 1 }, '__proto__', 'constructor', ['fire']]) await send(A, { kind: 'wr-tap', what });
  await send(X, { kind: 'wr-tap', what: 'fire', tokenId: (await tokOf(dm, W)).id });
  await dm.evaluate(() => { const T = window.__T; T.SyncManager.handleIncoming({ type: 'player-action', action: { kind: 'wr-tap', what: 'fire' }, __vttSync: true, senderId: 'tv' }, null, null); }); await wait(A, 500); const bad = (await sent(B)) - n0;
  await dm.evaluate(() => { const T = window.__T; T.SceneManager.scenes.find(s => s.waitingRoom).snapshot.tokens.find(t => t.name === 'ZZ Test Wren').hidden = true; }); await send(A, { kind: 'wr-tap', what: 'fire' }); await wait(A, 400); const hid = (await sent(B)) - n0;
  await dm.evaluate(() => { const T = window.__T; T.SceneManager.scenes.find(s => s.waitingRoom).snapshot.tokens.find(t => t.name === 'ZZ Test Wren').hidden = false; T.SyncManager.broadcastNow({ includeMap: false }); }); await wait(A, 400);
  chk('B14-T5', 'Unknown things, a watcher without a hero, a hidden hero and the TV set nothing off; a watcher has no tavern buttons', bad === 0 && hid === 0 && !watcherSees, { bad, hid, watcherSees });
  // A late joiner gets none of it; the TV shows it; less motion
  await send(A, { kind: 'wr-tap', what: 'fire' }); const Y = await join(b, code, 'ZZ Test Late'); const late = await sent(Y); await close(Y, X);
  const tv = await openPage(dm.__ctx, '#player', 'TV'); await wait(tv, 1200); await send(A, { kind: 'wr-tap', what: 'cheers' }); await wait(tv, 400); const onTv = await fxOf(tv); const tvBar = await tv.evaluate(() => { const e = document.getElementById('tavern-bar'); return Boolean(e && e.offsetParent); }); await tv.close();
  await B.emulateMedia({ reducedMotion: 'reduce' }); await wait(A, 1200); await send(A, { kind: 'wr-tap', what: 'fire' }); await wait(B, 300); const f1 = await patch(B, 350, 105, 5); await wait(B, 500); const f2 = await patch(B, 350, 105, 5); await wait(B, 1600); const f3 = await patch(B, 350, 105, 5); await B.emulateMedia({ reducedMotion: null });
  chk('B14-T6', 'A late joiner gets no old effect; the Player TV shows effects but no buttons; with less motion the fire changes without moving, then goes back', late === 0 && onTv.length === 1 && !tvBar && f1 === f2 && Math.abs(f3 - f1) > 5, { late, onTv, tvBar, f: [f1, f2, f3] });
  // Tavern extras off, by the DM's own switch
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const sw = await dm.evaluate(() => { const e = document.getElementById('wr-extras'); if (!e) return { h: 0, on: false }; return { h: e.closest('label').getBoundingClientRect().height, on: e.checked }; });
  await L.shot(dm, 'b14-extras-switch-1440'); await dm.click('#wr-extras', { timeout: 1500 }).catch(() => {}); await wait(dm, 500); await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  const shown = (p) => p.evaluate(() => { const e = document.getElementById('btn-tavern-cheers'); return Boolean(e && e.offsetParent); });
  const off = { cheers: await shown(A) || await shown(B) }; n0 = await sent(B); await tapAt(A, FIRE[0], FIRE[1]); await send(A, { kind: 'wr-tap', what: 'fire' }); await wait(A, 400); off.fx = (await sent(B)) - n0;
  await tapAt(A, 175, 770); off.door = (await room(dm)).obs.find(o => o.type === 'door').open;
  const kept = await dm.evaluate(() => window.localStorage.getItem('arcanetable_tavern_extras_v1')); await dm.evaluate(() => { const T = window.__T; T.WaitingRoom.setExtras && T.WaitingRoom.setExtras(true); }); await wait(A, 500); off.back = await shown(A);
  chk('B14-T7', 'Tavern extras off: no Cheers! button, taps sent by hand do nothing, the door still works; remembered, and back on again', sw.on && sw.h >= 44 && !off.cheers && off.fx === 0 && off.door && kept === '0' && off.back, { sw, off, kept });
  // An ordinary live scene
  await dm.evaluate(() => { const S = window.__T.SceneManager; delete S.scenes.find(s => s.waitingRoom).waitingRoom; window.__T.SyncManager.broadcastNow({ includeMap: false }); }); await wait(A, 1200); n0 = await sent(B);
  await send(A, { kind: 'wr-tap', what: 'fire' }); await tapAt(A, FIRE[0], FIRE[1]);
  chk('B14-T8', 'On an ordinary scene: nothing sent, no tavern buttons', (await sent(B)) === n0 && !(await shown(A)), { n: [n0, await sent(B)] });
  await close(A, B, dm);
}

// ---------- I'm ready ----------
const readyBox = (dm) => dm.evaluate(() => {
  const e = document.getElementById('wr-ready'); if (!e || !e.offsetParent) return null;
  const a = e.getBoundingClientRect(), s = document.getElementById('btn-send-scene-live').getBoundingClientRect(), n = document.getElementById('wr-ready-n').getBoundingClientRect();
  const bar = document.getElementById('scenebar').getBoundingClientRect();
  return { text: e.innerText.replace(/\s+/g, ' ').trim(), full: e.title, inView: a.left >= 0 && a.right <= innerWidth && n.width > 0 && a.top >= bar.top - 1 && a.bottom <= bar.bottom + 1, clear: s.width === 0 || a.right <= s.left + 1 || a.left >= s.right - 1, sendIn: s.width === 0 || s.right <= innerWidth };
});
const pressReady = async (p) => { await p.click('#btn-tavern-ready', { timeout: 1500 }).catch(() => {}); await wait(p, 700); };
const readyBtn = (p) => p.evaluate(() => { const e = document.getElementById('btn-tavern-ready'); return e && e.offsetParent ? { t: e.textContent.trim(), on: e.getAttribute('aria-pressed'), h: e.getBoundingClientRect().height } : null; });
const ticked = (p) => p.evaluate(() => window.__T.State.tokens.filter(t => t.wrReady).map(t => t.name).sort());
const has = (b, ...bits) => Boolean(b) && bits.every(x => b.text.includes(x) || b.full.includes(x));

async function sectionY(b) {
  for (const [vp, opts] of [[1440, DESK], [390, PHONE]]) {
    const code = `TAVY-${vp}-K7QM`; const dm = await dmPage(b, code, { ctxOpts: opts });
    const none = await readyBox(dm);
    const [A, B] = await Promise.all([join(b, code, W, PHONE), join(b, code, LUX, opts)]); await wait(dm, 500);
    const r0 = await readyBox(dm); const b0 = await readyBtn(A);
    await pressReady(A); const r1 = await readyBox(dm), b1 = await readyBtn(A), t1 = [await ticked(A), await ticked(B)];
    await L.shot(dm, `b14-ready-dm-${vp}`); await L.shot(A, `b14-ready-player-390-dm${vp}`); if (vp === 1440) await L.shot(B, 'b14-ready-player-1440');
    await pressReady(A); const r2 = await readyBox(dm), t2 = await ticked(B);
    chk(`B14-Y1@${vp}`, 'Two players, one ready: 1 of 2 and the other named, beside Send to players without covering it; a tick on the hero for everyone; tap again to undo', !none && has(r0, '0 of 2 ready') && b0 && b0.t === "I'm ready" && b0.h >= 44 && has(r1, '1 of 2 ready', LUX) && !r1.full.includes(W) && r1.inView && r1.clear && r1.sendIn && b1.on === 'true' && b1.t === 'Ready (tap to undo)' && t1.every(t => JSON.stringify(t) === JSON.stringify([W])) && has(r2, '0 of 2 ready') && !t2.length, { none, r0, b0, r1, b1, t1, r2, t2 });
    if (vp === 1440) {
      // Trouble 4: a ready player loses the connection and comes back
      await pressReady(A); await A.reload(); await A.waitForFunction(() => window.__T && window.__T.State && window.__T.State.tokens.some(t => t.name === 'ZZ Test Wren'), null, { timeout: 20000 }); await wait(A, 2500);
      const back = await readyBox(dm), bBack = await readyBtn(A);
      chk('B14-Y2', 'A ready player who reloads is counted once and still ticked', has(back, '1 of 2 ready', LUX) && bBack && bBack.on === 'true', { back, bBack });
      // A Co-DM and the TV don't count; a watcher doesn't either
      const tv = await openPage(dm.__ctx, '#player', 'TV'); const X = await join(b, code, ''); await wait(dm, 700); const c0 = await readyBox(dm); const xBtn = await readyBtn(X); const tvBtn = await readyBtn(tv);
      await dm.evaluate(async () => { const T = window.__T; await T.CoDm.grant(T.OnlineRoom.connections.find(c => T.RoomPlayers.nameFor(c) === 'ZZ Test Lux')); }); await wait(dm, 600); const c1 = await readyBox(dm);
      await dm.evaluate(() => { const T = window.__T; T.CoDm.revoke(T.CoDm.grants[0].id); }); await wait(dm, 600); const c2 = await readyBox(dm); await tv.close();
      chk('B14-Y3', 'The Player TV, a watcher and a Co-DM are not counted', has(c0, '1 of 2 ready') && !xBtn && !tvBtn && has(c1, '1 of 1 ready') && !c1.full.includes(LUX) && has(c2, '1 of 2 ready', LUX), { c0, xBtn, tvBtn, c1, c2 });
      // Made-up requests
      const n0 = await readyBox(dm); await send(X, { kind: 'wr-ready', on: true }); for (const on of ['false', 0, null, {}, undefined]) await send(A, { kind: 'wr-ready', on });
      await dm.evaluate(() => { const T = window.__T; T.SyncManager.handleIncoming({ type: 'player-action', action: { kind: 'wr-ready', on: true }, __vttSync: true, senderId: 'tv' }, null, null); }); await wait(dm, 500);
      // Extras off: ready still works
      await dm.evaluate(() => window.__T.WaitingRoom.setExtras(false)); await wait(B, 500); const bOff = await readyBtn(B); await pressReady(B); const both = await readyBox(dm); await dm.evaluate(() => window.__T.WaitingRoom.setExtras(true)); await wait(B, 400);
      chk('B14-Y4', "A watcher's or made-up request changes nothing; I'm ready works with extras off; all ready says so", n0.text === c2.text && bOff && has(both, '2 of 2 ready') && !/Waiting for/.test(both.full), { n0, c2, bOff, both });
      // Leaving drops from the total
      await B.evaluate(() => window.__T.OnlineRoom.disconnect()); await wait(dm, 900); const left = await readyBox(dm);
      chk('B14-Y5', 'A player who leaves drops out of the count', has(left, '1 of 1 ready') && !left.full.includes(LUX), left);
      const saved = await dm.evaluate(() => { const T = window.__T; T.SceneManager.captureCurrentIntoActive(); return JSON.stringify(T.SceneManager.scenes).includes('wrReady'); });
      await switchTo(dm, 'Waiting Room'); await wait(dm, 400); const onRoom = await readyBox(dm); await L.shot(dm, 'b14-ready-dm-on-room-1440'); await switchTo(dm, SECRET);
      const B2 = await join(b, code, 'ZZ Test Ash'); await wait(dm, 500);
      chk('B14-Y6', "The count also shows with the DM on the room; ticks aren't written into the scene", has(onRoom, '1 of 1 ready') && !saved, { onRoom, saved });
      // Send works with someone missing, and clears the ticks
      await A.evaluate(() => { window.__rx = []; }); await dm.click('#btn-send-scene-live'); await wait(dm, 600);
      if (await dm.evaluate(() => document.getElementById('party-spot-banner').classList.contains('visible'))) { const q = await screenOf(dm, 700, 300); await dm.mouse.click(q.x, q.y); await wait(dm, 1500); }
      const live = await dm.evaluate(() => window.__T.SceneManager.getLiveScene().name); const after = { box: await readyBox(dm), ticks: await ticked(A), rx: await count(A, '\\"wrReady\\"'), tav: await count(A, '\\"tavern\\"'), btn: await readyBtn(A), here: await A.evaluate(() => window.__T.State.tokens.some(t => t.name === 'ZZ Test Wren')) };
      await switchTo(dm, 'Waiting Room'); await dm.click('#btn-send-scene-live'); await wait(dm, 1200); const again = await readyBox(dm);
      chk('B14-Y7', 'Send to players works whatever the count; the ticks clear, and nothing about them or the tavern reaches the next map', live === SECRET && !after.box && !after.ticks.length && after.rx === 0 && after.tav === 0 && !after.btn && after.here && has(again, '0 of 2 ready'), { live, after, again });
      // Hosting again clears them too
      await pressReady(A); const y0 = await readyBox(dm); await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), code); await wait(dm, 900); const cleared = await dm.evaluate(() => window.__T.WaitingRoom._ready.size);
      chk('B14-Y8', 'Ticks clear when hosting starts', has(y0, '1 of 2 ready') && cleared === 0, { y0, cleared });
      await close(B2, X);
    } else {
      // Undone at 0 of 2 the DM still sends
      await dm.click('#btn-send-scene-live'); await wait(dm, 600); const ask = await dm.evaluate(() => document.getElementById('party-spot-banner').classList.contains('visible'));
      chk('B14-Y7@390', 'On a phone the DM can press Send to players beside the count, at 0 of 2', ask, { ask });
    }
    await close(A, B, dm);
  }
}

// ---------- a page that hasn't been reloaded, on either side ----------
async function sectionV(b) {
  // The live version before the tavern, as the player, with a new DM page
  const dm = await dmPage(b, 'TAVV-4821-K7QM'); const O = await join(b, 'TAVV-4821-K7QM', W, PHONE, OLD); const N = await join(b, 'TAVV-4821-K7QM', LUX);
  const old = await O.evaluate(() => ({ w: window.__T.State.map.width, obs: window.__T.State.obstacles.length, isOld: !window.__T.WaitingRoom.isTavern, bar: Boolean(document.getElementById('tavern-bar')) }));
  await put(dm, W, 175, 735); await wait(O, 500); await drag(O, { x: 175, y: 735 }, { x: 175, y: 805 }); const shut = near(await tokOf(dm, W), 175, 735);
  await tapAt(O, 175, 770); const open = (await room(dm)).obs.find(o => o.type === 'door').open; await drag(O, { x: 175, y: 735 }, { x: 175, y: 805 }); const inside = near(await tokOf(dm, W), 175, 805) && near(await mine(N, W), 175, 805);
  await tapAt(N, FIRE[0], FIRE[1]); await pressReady(N); const box = await readyBox(dm); const still = await mine(O, W);
  chk('B14-V1', 'An older player page with a new DM page: sees the room, is stopped by the shut door, opens it and walks in; others\' taps and ticks do it no harm', old.isOld && !old.bar && old.w === 700 && old.obs === 6 && shut && open && inside && has(box, '1 of 2 ready', W) && near(still, 175, 805), { old, shut, open, inside, box, still });
  await close(O, N, dm);
  // A new player page with the old DM page: the plain room, as it was
  const od = await dmPage(b, 'TAVW-4821-K7QM', { base: OLD }); const P = await join(b, 'TAVW-4821-K7QM', W, PHONE);
  const st = await P.evaluate(() => { const e = document.getElementById('tavern-bar'); return { w: window.__T.State.map.width, bar: Boolean(e && e.offsetParent) }; });
  const a = await mine(P, W); await drag(P, a, { x: a.x + 140, y: a.y }); const moved = await od.evaluate(n => { const S = window.__T.SceneManager; const t = S.scenes.find(s => s.waitingRoom).snapshot.tokens.find(t => t.name === n); return { x: t.x, y: t.y }; }, W);
  await send(P, { kind: 'wr-tap', what: 'fire' }); await send(P, { kind: 'wr-ready', on: true }); await wait(P, 400);
  chk('B14-V2', 'A new player page with an older DM page: the plain room, moving works, no tavern buttons', st.w === 1120 && !st.bar && near(moved, a.x + 140, a.y), { st, a, moved });
  await close(P, od);
}

// ---------- a hero from Herobinder waits, taps, gets ready and is sent to a map ----------
async function sectionH(b) {
  await ctl('reset'); await ctl('addHero', { id: 'h_zz', name: 'ZZ Test Hild', set: { hp: 17, max: 25, temp: 3, ac: 15, speed: 30, darkvision: 0 } });
  const code = 'TAVH-4821-K7QM'; const dm = await dmPage(b, code, { ctxOpts: { viewport: { width: 1024, height: 768 } } });
  await dm.evaluate(async () => { await window.__T.CharForge.createTable('ZZ Test table'); });
  await ctl('join', { hero: 'h_zz' }); const { ticket } = await ctl('ticket', { hero: 'h_zz' });
  const cx = await L.newContext(b, { plainStart: true, nameWindow: true, viewport: { width: 1024, height: 768 } }); const P = await openPage(cx, `#room=${code}&t=${ticket}`, 'Hild'); P.__ctx = cx;
  await P.waitForFunction(() => window.__T.State.tokens.some(t => t.name === 'ZZ Test Hild') && window.__T.RoomPlayers.me.heroes.length, null, { timeout: 25000 }); await wait(P, 800);
  const n0 = (await ctl('log')).filter(x => /_(hp|condition|undo|initiative)$/.test(x.name)).length;
  const hero = async () => (await ctl('state')).heroes.h_zz; const h0 = await hero(), t0 = await tokOf(dm, 'ZZ Test Hild');
  await P.click('#btn-tavern-cheers'); await wait(P, 1200); await tapAt(P, FIRE[0], FIRE[1]); await pressReady(P); await put(dm, 'ZZ Test Hild', 175, 735); await wait(P, 400); await tapAt(P, 175, 770); await drag(P, { x: 175, y: 735 }, { x: 175, y: 805 });
  const tick = [await ticked(P), await readyBtn(P)]; await L.shot(P, 'b14-open-player-1024'); await L.shot(dm, 'b14-ready-dm-1024');
  const box = await readyBox(dm), t1 = await tokOf(dm, 'ZZ Test Hild'); const layout = await P.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); const a = r('tavern-bar'), d = r('map-dock'); return { clear: a.left >= d.right || a.top >= d.bottom || a.bottom <= d.top, in: a.right <= innerWidth && a.bottom <= innerHeight }; });
  await dm.click('#btn-send-scene-live'); await wait(dm, 600); const q = await screenOf(dm, 700, 300); await dm.mouse.click(q.x, q.y); await wait(dm, 4500);
  const t2 = await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.filter(t => t.cfHero === 'h_zz'); return { n: t.length, hp: t[0] && t[0].hp, max: t[0] && t[0].maxHp, st: t[0] && t[0].statuses, live: T.SceneManager.getLiveScene().name }; });
  const h1 = await hero(); const n1 = (await ctl('log')).filter(x => /_(hp|condition|undo)$/.test(x.name)).length; const rx = await P.evaluate(() => /cfHero|joinHold/.test(JSON.stringify(window.__rx)));
  chk('B14-H1', 'A Herobinder hero joins the tavern, taps, gets ready, opens the door and is sent to a map: HP, conditions and the sheet are untouched, no link data reaches the player', has(box, '1 of 1 ready') && tick[0].length === 1 && tick[1].on === 'true' && near(t1, 175, 805) && t0.hp === 17 && t2.n === 1 && t2.live === SECRET && t2.hp === 17 && t2.max === 25 && !t2.st.length && JSON.stringify(h0) === JSON.stringify(h1) && n1 === 0 && n0 === 0 && !rx, { box, tick, t1, t2, n: [n0, n1], rx });
  chk('B14-H2', "At 1024 the player's buttons are on screen and clear of the dock; the DM's count is clear of Send to players", layout.clear && layout.in && box && box.inView && box.clear, { layout, box });
  await close(P, dm); await ctl('reset');
}

(async () => {
  L.setPass('b14');
  await ctl('reset');
  const b = await L.chromium.launch();
  const sections = { R: sectionR, M: sectionM, T: sectionT, Y: sectionY, V: sectionV, H: sectionH };
  for (const k of Object.keys(sections)) {
    if (!ONLY.includes(k)) continue;
    try { await sections[k](b); } catch (e) { chk(`B14-${k}-section`, 'The section ran to its end', false, String(e.stack || e).split('\n').slice(0, 3).join(' | ').slice(0, 400)); }
  }
  chk('B14-errors', 'No page errors on any page', !errs.length, errs.slice(0, 5));
  await b.close();
  L.save('b14');
})().catch(e => { console.error(e); L.save('b14'); process.exit(1); });
