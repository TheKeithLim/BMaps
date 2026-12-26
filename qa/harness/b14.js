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

(async () => {
  L.setPass('b14');
  await ctl('reset');
  const b = await L.chromium.launch();
  const sections = { R: sectionR, M: sectionM };
  for (const k of Object.keys(sections)) {
    if (!ONLY.includes(k)) continue;
    try { await sections[k](b); } catch (e) { chk(`B14-${k}-section`, 'The section ran to its end', false, String(e.stack || e).split('\n').slice(0, 3).join(' | ').slice(0, 400)); }
  }
  chk('B14-errors', 'No page errors on any page', !errs.length, errs.slice(0, 5));
  await b.close();
  L.save('b14');
})().catch(e => { console.error(e); L.save('b14'); process.exit(1); });
