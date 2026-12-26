// CharForge link B4: invites, room code, placing joined heroes on the LIVE scene, portraits.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const calls = async (n) => (await ctl('log')).filter(x => x.name === n);
const pngDataUrl = async (page, w, h) => page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, w, h); return c.toDataURL('image/png'); }, [w, h]);
async function openPage(ctx, hash = '') {
  const p = await ctx.newPage(); p.__errs = []; p.on('pageerror', e => p.__errs.push(e.message));
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(600);
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await p.waitForTimeout(150); }
  return p;
}
const heroTok = (p, id) => p.evaluate((id) => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === id); return t ? { name: t.name, x: t.x, y: t.y, hp: t.hp, dv: t.darkvisionFt, av: (t.avatarDataUrl || '').slice(0, 15), avLen: (t.avatarDataUrl || '').length } : null; }, id);
(async () => {
  L.setPass('cfroom');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await openPage(ctx);
  // R1: room codes
  const r1 = await dm.evaluate(() => { const O = window.__T.OnlineRoom; const c = [O.generateCode(), O.generateCode(), O.generateCode()]; return { c, ok: c.every(x => /^[A-Z]+-\d{4}-[A-HJ-NP-Z2-9]{4}$/.test(x)) && new Set(c).size === 3, old: O.sanitizeCode('dragon-4821') }; });
  L.check('CF-R1', 'Room code', 'New codes have 4 extra secure characters; old typed codes still accepted', r1.ok && r1.old === 'DRAGON-4821', 'WORD-1234-ABCD; DRAGON-4821', JSON.stringify(r1));
  // R2: the panel: make a table, search, tick, send (real mouse and keyboard)
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await dm.waitForTimeout(300);
  const panelBefore = (await calls('cf_table_read')).length + (await calls('cf_table_create')).length;
  await dm.click('#cf-table-name'); await dm.keyboard.type('Thursday group'); await dm.click('#cf-create-table'); await dm.waitForTimeout(800);
  await dm.click('#cf-search'); await dm.keyboard.type('bri'); await dm.waitForTimeout(900);
  const sendDisabled = await dm.evaluate(() => document.getElementById('cf-send-invites')?.disabled);
  await dm.click('[data-cf-pick="h:h_brin"]');
  await dm.click('#btn-start-host'); await dm.waitForTimeout(1200);
  const code = await dm.evaluate(() => window.__T.OnlineRoom.roomCode);
  await dm.click('#cf-send-invites'); await dm.waitForTimeout(800);
  const inv = (await calls('cf_table_invite')).slice(-1)[0];
  const roomCall = (await calls('cf_table_room')).slice(-1)[0];
  await dm.waitForTimeout(3200);
  const status = await dm.evaluate(() => [...document.querySelectorAll('#cf-room-panel .cf-status')].map(x => x.textContent).join(','));
  L.check('CF-R2', 'Panel', 'Make table, search, tick, send: invite carries room code and channel; status shows waiting', panelBefore === 0 && sendDisabled === true && inv && inv.args.p_room === code && inv.args.p_channel === 'live' && inv.args.p_heroes.join() === 'h_brin' && roomCall && roomCall.args.p_room === code && /waiting/.test(status), 'invite ok, waiting', `before=${panelBefore} disabled=${sendDisabled} inv=${inv && JSON.stringify(inv.args.p_heroes)}@${inv && inv.args.p_room} room=${roomCall && roomCall.args.p_room} code=${code} status=${status}`);
  await L.shot(dm, 'cfroom-panel-1440');
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  // TV + Room player
  const [tv] = await Promise.all([ctx.waitForEvent('page'), dm.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  await tv.waitForFunction(() => window.__T && window.__T.State); await tv.waitForTimeout(1500);
  const ctxB = await L.newContext(b);
  const guest = await openPage(ctxB, '#room=' + code); await guest.waitForTimeout(2500);
  const tokCount = () => dm.evaluate(() => window.__T.State.tokens.length);
  const before8 = await tokCount();
  // R3: join while viewing the live scene
  await dm.evaluate(() => { window.__T.State.obstacles.push({ id: 'wall_mid', type: 'wall', x1: 0, y1: 0, x2: 1, y2: 1 }); });
  await ctl('join', { hero: 'h_brin' }); await dm.waitForTimeout(3800);
  const r3 = await heroTok(dm, 'h_brin');
  const geo = await dm.evaluate(() => { const T = window.__T; const c = T.Coords.screenToWorld(T.Viewport.width / 2, T.Viewport.height / 2); return { cx: c.x, cy: c.y, W: T.State.map.width, H: T.State.map.height, cell: T.State.grid.cellSize }; });
  // B8 review: a joining hero goes beside a hero players can see (not the middle of the view), inside the map
  const heroesNow = await dm.evaluate(() => window.__T.State.tokens.filter(t => t.type === 'player' && !t.hidden && t.cfHero !== 'h_brin').map(t => ({ x: t.x, y: t.y })));
  const near = r3 && heroesNow.some(h => Math.hypot(r3.x - h.x, r3.y - h.y) <= geo.cell * 2.9) && r3.x > 0 && r3.y > 0 && r3.x < geo.W && r3.y < geo.H;
  await tv.waitForTimeout(800);
  const tvHas = await tv.evaluate(() => window.__T.State.tokens.some(t => t.name === 'Brin Ashfoot'));
  L.check('CF-R3', 'Placement', 'Hero joins while the DM is on the live scene: one token beside a hero players can see, on the TV', !!near && tvHas, 'placed beside a hero, TV shows it', `${JSON.stringify(r3)} centre=${Math.round(geo.cx)},${Math.round(geo.cy)} tv=${tvHas}`);
  // R4: join while prepping another scene
  const scenes = await dm.evaluate(async () => { const T = window.__T; const live = T.SceneManager.activeSceneId; T.SceneManager.setLiveScene(live); await T.SceneManager.createNewScene(); return { live, prep: T.SceneManager.activeSceneId }; });
  await ctl('join', { hero: 'h_mira' }); await dm.waitForTimeout(3800);
  const r4 = await dm.evaluate((sc) => { const T = window.__T; const inPrep = T.State.tokens.some(t => t.cfHero === 'h_mira'); const live = T.SceneManager.scenes.find(s => s.id === sc.live).snapshot.tokens.find(t => t.cfHero === 'h_mira'); return { inPrep, live: live ? { dv: live.darkvisionFt, hp: live.hp, max: live.maxHp } : null }; }, scenes);
  await tv.waitForTimeout(1000);
  const tvMira = await tv.evaluate(() => window.__T.State.tokens.some(t => t.name === 'Mira Vell'));
  L.check('CF-R4', 'Placement', 'Hero joins while the DM preps: token goes on the LIVE scene (darkvision 60 set once), TV shows it', !r4.inPrep && r4.live && r4.live.dv === 60 && r4.live.max === 18 && tvMira, 'live only, dv 60, on TV', `${JSON.stringify(r4)} tv=${tvMira}`);
  // R11: a Room player who tries to move while the DM preps is told why
  await guest.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.name === 'Mira Vell'); T.SyncManager.postEnvelope({ type: 'player-action', action: { kind: 'move-token', tokenId: t.id, x: t.x + 70, y: t.y } }); });
  await guest.waitForTimeout(900);
  const gToast = await guest.evaluate(() => document.getElementById('toast').textContent);
  L.check('CF-R11', 'Prep notice', 'A Room player moving while the DM preps is told the DM is preparing another scene', /preparing another scene/.test(gToast), 'notice', gToast);
  // R5: join during a scene switch waits for the switch to finish
  await dm.evaluate(() => { window.__T.SceneManager._switching = 1; });
  await ctl('join', { hero: 'h_tok' }); await dm.waitForTimeout(3800);
  const during = await dm.evaluate((sc) => { const T = window.__T; return T.State.tokens.some(t => t.cfHero === 'h_tok') || T.SceneManager.scenes.find(s => s.id === sc.live).snapshot.tokens.some(t => t.cfHero === 'h_tok'); }, scenes);
  await dm.evaluate(async (sc) => { const T = window.__T; T.SceneManager._switching = 0; await T.SceneManager.switchToScene(sc.live); }, scenes);
  await dm.waitForTimeout(600);
  const afterSw = await heroTok(dm, 'h_tok');
  const nTok = await dm.evaluate(() => window.__T.State.tokens.filter(t => t.cfHero === 'h_tok').length);
  L.check('CF-R5', 'Placement', 'Hero joining during a scene switch is placed once, after the switch', !during && afterSw && nTok === 1, 'not during; once after', `during=${during} after=${!!afterSw} count=${nTok}`);
  // R6: a token the DM deletes isn't placed again; "Place token" brings it back
  await dm.evaluate(() => { const T = window.__T; T.UI.setLayer('tokens'); const t = T.State.tokens.find(t => t.cfHero === 'h_brin'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; });
  await dm.mouse.move(700, 400); await dm.keyboard.press('Delete'); await dm.waitForTimeout(300);
  // Since B13 a Herobinder hero asks before it is removed
  const asked = await dm.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (asked) { await dm.click('#btn-prompt-confirm'); await dm.waitForTimeout(300); }
  const gone = !(await heroTok(dm, 'h_brin'));
  await dm.waitForTimeout(7000);
  const stillGone = !(await heroTok(dm, 'h_brin'));
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await dm.waitForTimeout(300);
  const placeBtn = await dm.$('[data-cf-place="h_brin"]');
  if (placeBtn) await dm.click('[data-cf-place="h_brin"]'); // the panel redraws after each read: find it again
  await dm.waitForTimeout(300);
  const back = await heroTok(dm, 'h_brin');
  L.check('CF-R6', 'Placement', 'A deleted hero token stays deleted until the DM presses Place token', gone && stillGone && !!placeBtn && !!back, 'gone, stays gone, back on request', `gone=${gone} still=${stillGone} btn=${!!placeBtn} back=${!!back}`);
  // R7: a script tag as a hero name is shown as text
  await ctl('join', { hero: 'h_xss' }); await dm.waitForTimeout(3800);
  await dm.evaluate(() => { const T = window.__T; T.OnlineRoom.renderModal(); const t = T.State.tokens.find(t => t.cfHero === 'h_xss'); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; T.UI.renderInspector(); T.TableChat.render && T.TableChat.render(); });
  await dm.waitForTimeout(500);
  const r7 = await dm.evaluate(() => ({ xss: window.__xss || 0, imgs: document.querySelectorAll('#cf-room-panel img, .rightbar img[onerror]').length, shown: /<script>/.test(document.getElementById('cf-room-panel').textContent), name: (document.getElementById('tok-name') || {}).value || '' }));
  L.check('CF-R7', 'Escaping', 'A hero named with <script>/<img onerror> shows as text and runs nothing', r7.xss === 0 && r7.imgs === 0 && r7.shown && /<script>/.test(r7.name), 'text only', JSON.stringify(r7));
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  // R8: a guest who opened the room link gets no token
  const after8 = await dm.evaluate(() => window.__T.State.tokens.filter(t => !t.cfHero).length);
  const before8plain = before8;
  L.check('CF-R8', 'Guests', 'A guest by link gets no token', after8 === before8plain, `${before8plain} ordinary tokens`, after8);
  // R9: a hero who leaves: token becomes ordinary with its last values
  await ctl('hero', { id: 'h_tok', set: { hp: 9 } }); await dm.waitForTimeout(3500);
  await ctl('leave', { hero: 'h_tok' }); await dm.waitForTimeout(3800);
  const r9 = await dm.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Tokk'); return t ? `${t.cfHero},${t.hp}` : 'missing'; });
  L.check('CF-R9', 'Leaving', 'A hero who leaves keeps a token, now ordinary, with its last HP', r9 === 'null,9', 'null,9', r9);
  // R12: portraits: PNG shrunk to 256 px; SVG refused
  const big = await pngDataUrl(dm, 600, 400);
  await ctl('portrait', { hero: 'h_brin', hash: 'ph_brin1', data: big });
  await ctl('portrait', { hero: 'h_mira', hash: 'ph_mira1', data: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="window.__xss=3"/>').toString('base64') });
  await dm.waitForTimeout(4500);
  const pb = await heroTok(dm, 'h_brin');
  const dims = pb && pb.avLen ? await dm.evaluate(() => new Promise(r => { const t = window.__T.State.tokens.find(t => t.cfHero === 'h_brin'); const i = new Image(); i.onload = () => r(`${i.naturalWidth}x${i.naturalHeight}`); i.src = t.avatarDataUrl; })) : 'none';
  const mira = await dm.evaluate((sc) => { const T = window.__T; const t = T.SceneManager.scenes.find(s => s.id === sc.prep); const l = T.State.tokens.find(t => t.cfHero === 'h_mira'); return l ? (l.avatarDataUrl || '') : 'missing'; }, scenes);
  L.check('CF-R12', 'Portraits', 'PNG portrait shrunk to 256 px wide; an SVG portrait is refused', dims === '256x171' && mira === '' && (await dm.evaluate(() => window.__xss || 0)) === 0, '256x171, svg refused', `${dims} mira=${mira.slice(0, 20)}`);
  // R10: Stop Hosting closes the CharForge room; reload remembers the code; a busy code gets a new one
  await dm.evaluate(() => window.__T.OnlineRoom.disconnect());
  await dm.waitForTimeout(500);
  const closed = (await calls('cf_table_close_room')).length;
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700);
  const t10 = await dm.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t10)) { await dm.click('#btn-prompt-confirm'); await dm.waitForTimeout(800); }
  const closedAfterReload = (await calls('cf_table_close_room')).length;
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await dm.waitForTimeout(300);
  const suggested = await dm.evaluate(() => document.getElementById('inp-host-code').value);
  // The remembered code is still held by the old page: PeerJS refuses it once
  await dm.evaluate((code) => { const P = window.Peer; let once = true; window.Peer = class extends P { constructor(id, o) { super(id, o); if (once && id && id.endsWith(code)) { once = false; setTimeout(() => this._emit('error', { type: 'unavailable-id' }), 40); } } }; }, code);
  await dm.click('#btn-start-host'); await dm.waitForTimeout(2000);
  const newCode = await dm.evaluate(() => [window.__T.OnlineRoom.roomCode, window.__T.OnlineRoom.status].join(' '));
  const lastRoom = (await calls('cf_table_room')).slice(-1)[0];
  L.check('CF-R10', 'Room code', 'Stop Hosting closes the room; reload suggests the same code; if busy, a new one and cf_table_room', closed === 1 && closedAfterReload === 1 && suggested === code && !newCode.startsWith(code + ' ') && /hosting$/.test(newCode) && lastRoom && newCode.startsWith(lastRoom.args.p_room), 'closed once, same code suggested, new code sent', `closed=${closed}/${closedAfterReload} suggested=${suggested} code=${code} now=${newCode} room=${lastRoom && lastRoom.args.p_room}`);
  await L.shot(dm, 'cfroom-host-after-reload');
  // Screens at the three widths
  for (const [w, h] of [[1440, 900], [1024, 768], [390, 844]]) {
    await dm.setViewportSize({ width: w, height: h }); await dm.waitForTimeout(400);
    await dm.evaluate(() => window.__T.OnlineRoom.renderModal());
    await L.shot(dm, `cfroom-panel-${w}`);
  }
  const overflow = await dm.evaluate(() => { const p = document.getElementById('cf-room-panel'); return p ? p.scrollWidth - p.clientWidth : -1; });
  L.check('CF-R13', 'Layout', 'Panel fits a 390 px phone without sideways scrolling', overflow >= 0 && overflow <= 2, '≤ 2 px', overflow);
  const errs = [...dm.__errs, ...guest.__errs];
  L.check('CF-R14', 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
  L.save('cfroom');
  await b.close();
})();
