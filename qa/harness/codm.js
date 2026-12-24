// B7 Co-DM: the DM makes an Online Room player a Co-DM. The DM's page checks every action.
// Players: A (made Co-DM), B (ordinary). Fake PeerJS from lib.js; CharForge is the stand-in.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const CODE = 'CODM-4821-K7QM';
async function dismiss(p, restore) {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click(restore ? '#btn-prompt-confirm' : '#btn-prompt-cancel'); await p.waitForTimeout(800); }
}
async function openPage(ctx, hash = '', label = 'page') {
  const p = await ctx.newPage(); p.__errs = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(700);
  await dismiss(p, false);
  return p;
}
const tok = (p, name) => p.evaluate(n => { const t = window.__T.State.tokens.find(t => t.name === n); return t ? { id: t.id, x: Math.round(t.x), y: Math.round(t.y), hp: t.hp, maxHp: t.maxHp, st: (t.statuses || []).join(','), hidden: !!t.hidden } : null; }, name);
const send = (p, a) => p.evaluate(a => window.__T.SyncManager.sendPlayerAction(a), a);
const me = (p) => p.evaluate(() => ({ num: window.__T.CoDm ? window.__T.CoDm.me.num : 0, co: window.__T.CoDm ? window.__T.CoDm.isCoDmClient() : false, label: document.getElementById('player-sync-text')?.textContent || '' }));
const dmChat = (dm) => dm.evaluate(() => window.__T.TableChat.entries.map(e => `${e.secret ? '[S]' : ''}${e.text}`));
const playerChat = (p) => p.evaluate(() => window.__T.TableChat.entries.map(e => e.playerText || e.text));
const rx = (p) => p.evaluate(() => JSON.stringify(window.__rx));
const wait = (p, ms = 900) => p.waitForTimeout(ms);
// Select a token on a room page with a real click on it
async function clickTok(p, name) {
  const t = await tok(p, name); if (!t) return false;
  const s = await L.screenPos(p, t.x, t.y);
  await p.mouse.click(s.x, s.y); await wait(p, 400);
  return p.evaluate(id => window.__T.SelectionManager.isSelected('tokens', id), t.id);
}
async function tapTok(p, name) {
  const t = await tok(p, name); if (!t) return false;
  const s = await L.screenPos(p, t.x, t.y);
  await p.touchscreen.tap(s.x, s.y); await wait(p, 500);
  return p.evaluate(id => window.__T.SelectionManager.isSelected('tokens', id), t.id);
}
// Put the selected token near the middle of a room page's view (camera only, for clicks)
const centreOn = (p, name) => p.evaluate(n => { const T = window.__T; const t = T.State.tokens.find(t => t.name === n); const z = T.State.camera.zoom; T.State.camera.x = T.Viewport.width / 2 - t.x * z; T.State.camera.y = T.Viewport.height / 2 - t.y * z; T.Renderer.requestRender(); }, name);
async function grantByClick(dm, num) {
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const key = await dm.evaluate((n) => { const c = window.__T.OnlineRoom.connections.find(c => c.__num === n && !window.__T.CoDm.grantFor(c)); return c ? c.__key : null; }, num);
  if (!key) return false;
  await dm.click(`[data-codm-make="${key}"]`); await wait(dm, 900);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  return true;
}
async function removeByClick(dm, num) {
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const gid = await dm.evaluate((n) => (window.__T.CoDm.grants.find(g => g.num === n) || {}).id, num);
  if (!gid) return false;
  await dm.click(`[data-codm-remove="${gid}"]`);
  return true;
}
(async () => {
  L.setPass('codm');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await openPage(ctx, '', 'DM');
  // Setup: a monster the party can see (Gob), one in unexplored fog (Ogre Brute), one hidden (Shade)
  await dm.evaluate(() => {
    const T = window.__T; const pc = T.State.tokens.find(t => t.type === 'player');
    T.TokenManager.createToken({ type: 'monster', name: 'Gob', x: pc.x + 140, y: pc.y, hp: 21, maxHp: 21 });
    const s = T.TokenManager.createToken({ type: 'monster', name: 'Shade', x: pc.x + 70, y: pc.y + 70, hp: 9, maxHp: 9 }); if (s) s.hidden = true;
    const g = T.State.tokens.find(t => t.name === 'Gob'); g.hp = 21; g.maxHp = 21;
    const sh = T.State.tokens.find(t => t.name === 'Shade'); sh.hidden = true;
    T.InitiativeTracker.addTokens([g]);
    T.FogEngine.markDirty(true); T.FogEngine.recompute();
  });
  const vis = await dm.evaluate(() => { const T = window.__T; return Object.fromEntries(T.State.tokens.filter(t => t.type === 'monster').map(t => [t.name, T.FogEngine.getTokenVisibility(t)])); });
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE); await wait(dm, 900);
  const ctxA = await L.newContext(b); const A = await openPage(ctxA, '#room=' + CODE, 'A');
  const ctxB = await L.newContext(b); const B = await openPage(ctxB, '#room=' + CODE, 'B');
  await wait(A, 2500);
  // TV (local window) for the TV check
  const ctxTV = ctx; const tv = await openPage(ctxTV, '#player', 'TV'); await wait(tv, 2000);

  // CD-1 numbers on each screen and in the DM's panel; same number after a reload
  const a1 = await me(A), b1 = await me(B);
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const panel1 = await dm.evaluate(() => document.getElementById('codm-panel')?.innerText || '');
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  await B.reload(); await B.waitForFunction(() => window.__T && window.__T.State); await wait(B, 3000);
  const b1r = await me(B);
  L.check('CD-1', 'Numbers', 'Each room player gets a number on their own screen and in the DM\'s panel; a reload keeps it', a1.num > 0 && b1.num > 0 && a1.num !== b1.num && a1.label.includes(`Player ${a1.num}`) && b1.label.includes(`Player ${b1.num}`) && panel1.includes(`Player ${a1.num}`) && panel1.includes(`Player ${b1.num}`) && b1r.num === b1.num && !/Make Co-DM[\s\S]*Make Co-DM[\s\S]*Make Co-DM/.test(panel1), 'distinct numbers, kept on reload, TV not listed', `A=${JSON.stringify(a1)} B=${JSON.stringify(b1)} Breload=${b1r.num} panel=${panel1.replace(/\n/g, ' / ').slice(0, 160)}`);

  // CD-2 grant by a real click: A becomes Co-DM, chat announces it, A keeps the secret, DM stores only a hash
  const okGrant = await grantByClick(dm, a1.num);
  await A.waitForFunction(() => window.__T.CoDm.isCoDmClient(), null, { timeout: 5000 }).catch(() => {});
  const a2 = await me(A);
  const secretA = await A.evaluate(() => (JSON.parse(localStorage.getItem('arcanetable_codm_secret_v1') || '{}').secret) || '');
  const dmStore = await dm.evaluate(() => localStorage.getItem('arcanetable_codm_v1') || '');
  await wait(B, 600);
  const bChat2 = await playerChat(B);
  L.check('CD-2', 'Grant', 'Make Co-DM: A\'s screen says Co-DM, chat announces it, A keeps a 64-hex secret, the DM stores only its hash', okGrant && a2.co && a2.label.includes('Co-DM') && /^[0-9a-f]{64}$/.test(secretA) && !dmStore.includes(secretA) && /"hash":"[0-9a-f]{64}"/.test(dmStore) && bChat2.some(t => t === `Player ${a1.num} is now a Co-DM`), 'granted', `grant=${okGrant} A=${JSON.stringify(a2)} secret=${secretA.length} dmHasSecret=${dmStore.includes(secretA)} chatB=${bChat2.slice(-2).join('|')}`);

  // CD-3 an ordinary player forging every new action is refused (also with A's senderId, A's number, a wrong secret)
  const g0 = await tok(dm, 'Gob'); const hero0 = await tok(dm, 'Aldric (Fighter)');
  const forge = async (p) => {
    await send(p, { kind: 'codm-hp', tokenId: g0.id, amount: 5, dir: 'damage' });
    await send(p, { kind: 'codm-status', tokenId: g0.id, status: 'Prone', on: true });
    await send(p, { kind: 'codm-hp', tokenId: hero0.id, amount: 5, dir: 'damage' });
    await send(p, { kind: 'move-token', tokenId: g0.id, x: g0.x + 70, y: g0.y, path: [] });
    await send(p, { kind: 'codm-delete', tokenId: g0.id });
  };
  await forge(B); await wait(dm);
  await B.evaluate((n) => { const O = window.__T.OnlineRoom; O.sendChunked(O.hostConn, { type: 'player-hello', __vttSync: true, senderId: 'tab_forged', num: n, coDm: true }); }, a1.num); await wait(dm, 400); await forge(B); await wait(dm);
  await B.evaluate(() => { const O = window.__T.OnlineRoom; O.hostConn.send({ __raw: JSON.stringify({ type: 'codm-auth', secret: 'ab'.repeat(32) }) }); }); await wait(dm, 600); await forge(B); await wait(dm);
  await B.evaluate(() => { const O = window.__T.OnlineRoom; O.hostConn.send({ __raw: JSON.stringify({ type: 'room-you', num: 1, coDm: true }) }); window.__T.CoDm.me.coDm = true; }); await forge(B); await wait(dm);
  // Last: B copies A's senderId (the DM then drops one of the two connections, as before B7)
  const aSender = await A.evaluate(() => window.__T.SyncManager.tabId);
  const bSender = await B.evaluate(() => window.__T.SyncManager.tabId);
  await B.evaluate((sid) => { window.__T.SyncManager.tabId = sid; }, aSender); await forge(B); await wait(dm, 400);
  await B.evaluate((sid) => { window.__T.SyncManager.tabId = sid; }, bSender);
  const g3 = await tok(dm, 'Gob'); const hero3 = await tok(dm, 'Aldric (Fighter)');
  L.check('CD-3', 'Forgery', 'An ordinary player forging damage, conditions, hero damage, a monster move and delete is refused (also with A\'s senderId, A\'s number, a wrong secret, a self-set flag)', g3 && g3.hp === 21 && g3.st === '' && g3.x === g0.x && g3.y === g0.y && hero3.hp === hero0.hp, 'nothing changes', `gob=${JSON.stringify(g3)} hero=${hero3.hp}/${hero0.hp}`, { severity: 'Critical' });
  await B.reload(); await B.waitForFunction(() => window.__T && window.__T.State); await wait(B, 3000);
  await A.waitForFunction(() => window.__T.CoDm.isCoDmClient(), null, { timeout: 30000 }).catch(() => {});
  await B.waitForFunction(() => window.__T.OnlineRoom.status === 'connected', null, { timeout: 30000 }).catch(() => {});

  // CD-4 A damages Gob with the real quick bar: right on the DM's side, no exact HP to any player
  await centreOn(A, 'Gob'); await wait(A, 300);
  const pickA = await clickTok(A, 'Gob');
  if (process.env.DBG) console.log('DBG4', pickA, JSON.stringify(await A.evaluate(() => { const T = window.__T; const g = T.State.tokens.find(t => t.name === 'Gob'); return { co: T.CoDm.isCoDmClient(), me: T.CoDm.me, st: T.OnlineRoom.status, vis: g && T.FogEngine.getTokenVisibility(g), tool: T.State.activeTool, sel: T.SelectionManager.getIds('tokens'), cam: T.State.camera, g: g && [g.x, g.y] }; })));
  const barA = await A.evaluate(() => { const v = (id) => { const e = document.getElementById(id); return e ? getComputedStyle(e).display !== 'none' && e.offsetParent !== null : false; }; return { dmg: v('qbar-codm-dmg'), heal: v('qbar-codm-heal'), del: v('qbar-codm-del'), amt: v('qbar-codm-amt'), hp: document.getElementById('qbar-codm-hp')?.textContent, dmOnly: v('qbar-hp') }; });
  await A.click('#qbar-codm-amt'); await A.keyboard.type('8'); await A.click('#qbar-codm-dmg'); await wait(dm, 1400);
  const g4 = await tok(dm, 'Gob');
  await wait(B, 1200);
  const dmC4 = await dmChat(dm);
  const bC4 = (await playerChat(B)).join(' | '); const aC4 = (await playerChat(A)).join(' | ');
  const aGob = await tok(A, 'Gob'); const bGob = await tok(B, 'Gob');
  const leak4 = [aC4, bC4].some(t => /13\/21|13 HP|\(13/.test(t)) || [aGob, bGob].some(t => !t || t.maxHp !== 100 || t.hp === 13);
  L.check('CD-4', 'Monster HP', 'Co-DM picks a visible monster by click, types 8, Damage: DM has 13/21; chat says who; players get no exact HP', pickA && barA.dmg && barA.heal && barA.del && barA.amt && !barA.dmOnly && barA.hp === 'Healthy' && g4.hp === 13 && dmC4.some(t => t === `[S]Co-DM (Player ${a1.num}): 8 damage to Gob`) && dmC4.some(t => /^Gob took 8 damage \(13\/21 HP\)/.test(t)) && /Gob took 8 damage \(Healthy\)/.test(bC4) && !leak4, '13/21, attributed, no leak', `pick=${pickA} bar=${JSON.stringify(barA)} hp=${g4.hp} dmChat=${dmC4.slice(-3).join('|')} B=${bC4.slice(-80)} gobA=${JSON.stringify(aGob)} leak=${leak4}`, { severity: 'Critical' });

  // CD-5 heal and a condition on the monster, by the real quick bar and popover
  await A.click('#qbar-codm-amt'); await A.keyboard.type('3'); await A.click('#qbar-codm-heal'); await wait(dm, 900);
  await A.click('#qbar-status-btn'); await wait(A, 300);
  await A.click('[data-qbar-status="Prone"]'); await wait(dm, 900);
  const g5 = await tok(dm, 'Gob');
  const bad5 = [];
  for (const amt of [0, 1000, 2.5, -4, '7', null]) { await send(A, { kind: 'codm-hp', tokenId: g5.id, amount: amt, dir: 'damage' }); }
  await send(A, { kind: 'codm-hp', tokenId: g5.id, amount: 2, dir: 'drain' });
  await send(A, { kind: 'codm-status', tokenId: g5.id, status: 'Flying', on: true });
  await send(A, { kind: 'codm-status', tokenId: 'tok_nope', status: 'Prone', on: true });
  await wait(dm, 900);
  const g5b = await tok(dm, 'Gob');
  L.check('CD-5', 'Monster', 'Heal 3 and Prone from the popover apply; bad amounts (0, 1000, 2.5, -4, "7", null), a bad direction, unknown condition and unknown token are refused', g5.hp === 16 && /Prone/.test(g5.st) && g5b.hp === 16 && g5b.st === g5.st, '16, Prone; then unchanged', `after=${JSON.stringify(g5)} bad=${JSON.stringify(g5b)}`);

  // CD-6 move the monster with a real drag; a move through a wall stops at it
  const s6 = await L.screenPos(A, g5b.x, g5b.y);
  await A.mouse.move(s6.x, s6.y); await A.mouse.down(); await A.mouse.move(s6.x + 30, s6.y + 2, { steps: 6 }); await A.mouse.move(s6.x + 70 * (await A.evaluate(() => window.__T.State.camera.zoom)), s6.y, { steps: 6 }); await A.mouse.up(); await wait(dm, 1200);
  const g6 = await tok(dm, 'Gob');
  const far = await dm.evaluate(() => { const T = window.__T; const o = T.State.tokens.find(t => t.name === 'Ogre Brute'); return { x: Math.round(o.x), y: Math.round(o.y) }; });
  await send(A, { kind: 'move-token', tokenId: g6.id, x: far.x, y: far.y, path: [{ x: g6.x, y: g6.y }, { x: far.x, y: far.y }] }); await wait(dm, 1200);
  const g6b = await tok(dm, 'Gob');
  const dmC6 = await dmChat(dm);
  L.check('CD-6', 'Move', 'A real drag moves the monster on the DM\'s side; a move through walls to another room stops short', (g6.x !== g5b.x || g6.y !== g5b.y) && Math.hypot(g6b.x - far.x, g6b.y - far.y) > 70 && dmC6.some(t => t === `[S]Co-DM (Player ${a1.num}): moved Gob`), 'moved, then blocked', `start=${g5b.x},${g5b.y} drag=${g6.x},${g6.y} far=${far.x},${far.y} after=${g6b.x},${g6b.y}`);

  // CD-7 a hero: damage and a condition work; no Delete button; a forged delete is refused
  await centreOn(A, 'Aldric (Fighter)'); await wait(A, 300);
  await A.keyboard.press('Escape');
  const pickH = await clickTok(A, 'Aldric (Fighter)');
  const delVis = await A.evaluate(() => { const e = document.getElementById('qbar-codm-del'); return getComputedStyle(e).display !== 'none'; });
  const hpText = await A.evaluate(() => document.getElementById('qbar-codm-hp')?.textContent);
  await A.click('#qbar-codm-amt'); await A.keyboard.type('5'); await A.click('#qbar-codm-dmg'); await wait(dm, 900);
  await A.click('#qbar-status-btn'); await wait(A, 300); await A.click('[data-qbar-status="Poisoned"]'); await wait(dm, 900);
  await send(A, { kind: 'codm-delete', tokenId: hero0.id }); await wait(dm, 700);
  const h7 = await tok(dm, 'Aldric (Fighter)');
  L.check('CD-7', 'Hero', 'Co-DM on a hero: shows its HP, damage 5 and Poisoned apply, no Delete button, a forged delete is refused', pickH && !delVis && hpText === `${hero0.hp}/${hero0.maxHp}` && h7 && h7.hp === hero0.hp - 5 && /Poisoned/.test(h7.st), 'applied, not deleted', `pick=${pickH} del=${delVis} hpText=${hpText} hero=${JSON.stringify(h7)}`);

  // CD-8 delete Gob (asks first) then the DM's Undo restores it with its initiative entry
  await centreOn(A, 'Gob'); await wait(A, 300);
  await clickTok(A, 'Gob');
  await A.click('#qbar-codm-del'); await wait(A, 300);
  const asked = await A.evaluate(() => document.getElementById('prompt-modal')?.classList.contains('visible') && /Delete Gob/.test(document.getElementById('prompt-modal-title').textContent));
  const stillThere = !!(await tok(dm, 'Gob'));
  await A.click('#btn-prompt-confirm'); await wait(dm, 1200);
  const gone = !(await tok(dm, 'Gob'));
  const goneB = !(await tok(B, 'Gob'));
  await dm.click('canvas#main-canvas, .viewport canvas', { position: { x: 5, y: 5 } }).catch(() => {});
  await dm.keyboard.press('Escape');
  await dm.keyboard.press('Control+z'); await wait(dm, 900);
  const back = await tok(dm, 'Gob');
  const init8 = await dm.evaluate(() => { const T = window.__T; const g = T.State.tokens.find(t => t.name === 'Gob'); return g ? T.InitiativeTracker.entries.filter(e => e.tokenId === g.id).length : -1; });
  L.check('CD-8', 'Delete', 'Delete asks first, removes the monster for everyone, and the DM\'s Ctrl+Z brings it back with its initiative entry', asked && stillThere && gone && goneB && back && back.hp === 16 && init8 === 1, 'asked, gone, undone', `asked=${asked} beforeConfirm=${stillThere} gone=${gone}/${goneB} back=${JSON.stringify(back)} init=${init8}`, { severity: 'High' });
  await dm.evaluate(() => window.__T.SyncManager.broadcastNow({ includeMap: false, includeFog: true })); await wait(A, 900);

  // CD-9 refused: a hidden monster, a monster in unexplored fog
  const ogre = await tok(dm, 'Ogre Brute'); const shade = await tok(dm, 'Shade');
  for (const t of [ogre, shade]) {
    await send(A, { kind: 'codm-hp', tokenId: t.id, amount: 4, dir: 'damage' });
    await send(A, { kind: 'codm-status', tokenId: t.id, status: 'Prone', on: true });
    await send(A, { kind: 'move-token', tokenId: t.id, x: t.x + 70, y: t.y, path: [] });
    await send(A, { kind: 'codm-delete', tokenId: t.id });
  }
  await wait(dm, 1200);
  const ogre9 = await tok(dm, 'Ogre Brute'); const shade9 = await tok(dm, 'Shade');
  const aHasShade = !!(await tok(A, 'Shade'));
  const pickOgre = await A.evaluate(() => { const T = window.__T; const o = T.State.tokens.find(t => t.name === 'Ogre Brute'); return T.CoDm.picks(o); });
  L.check('CD-9', 'Visibility', 'A monster in unexplored fog and a hidden monster: every Co-DM action is refused; the hidden one never reaches the Co-DM', vis.Gob !== 'hidden' && vis['Ogre Brute'] === 'hidden' && ogre9 && ogre9.hp === ogre.hp && ogre9.st === '' && ogre9.x === ogre.x && shade9 && shade9.hp === 9 && !aHasShade && !pickOgre, 'refused', `vis=${JSON.stringify(vis)} ogre=${JSON.stringify(ogre9)} shade=${JSON.stringify(shade9)} AhasShade=${aHasShade} pickOgre=${pickOgre}`, { severity: 'Critical' });

  // CD-10 the DM and the Co-DM damage the same token at the same moment: both count
  const g10 = await tok(dm, 'Gob');
  await dm.evaluate((id) => { const T = window.__T; T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [id]); T.State.selectedTokenId = id; T.UI.updateTokenQuickBar(); }, g10.id); await wait(dm, 300);
  await centreOn(A, 'Gob'); await wait(A, 300); await clickTok(A, 'Gob');
  await A.click('#qbar-codm-amt'); await A.keyboard.type('4');
  await Promise.all([dm.click('[data-qbar-hp="-5"]'), A.click('#qbar-codm-dmg')]); await wait(dm, 1500);
  const g10b = await tok(dm, 'Gob');
  L.check('CD-10', 'Together', 'DM -5 and Co-DM 4 damage on the same monster at the same moment: both count', g10b.hp === g10.hp - 9, `${g10.hp - 9}`, `${g10.hp} -> ${g10b.hp}`);

  // CD-11 Remove Co-DM mid-fight: the very next action is refused, the old secret is useless
  const g11 = await tok(dm, 'Gob');
  await removeByClick(dm, a1.num);
  await send(A, { kind: 'codm-hp', tokenId: g11.id, amount: 3, dir: 'damage' }); await wait(dm, 1000);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  const g11b = await tok(dm, 'Gob'); const a11 = await me(A);
  const secretAfter = await A.evaluate(() => localStorage.getItem('arcanetable_codm_secret_v1'));
  await A.evaluate((s) => { const O = window.__T.OnlineRoom; O.hostConn.send({ __raw: JSON.stringify({ type: 'codm-auth', secret: s }) }); }, secretA); await wait(dm, 700);
  await send(A, { kind: 'codm-hp', tokenId: g11.id, amount: 3, dir: 'damage' }); await wait(dm, 900);
  const g11c = await tok(dm, 'Gob');
  const bC11 = await playerChat(B);
  L.check('CD-11', 'Remove', 'Remove Co-DM: the very next action is refused, A\'s screen drops the role and the secret, the old secret is refused, chat announces it', g11b.hp === g11.hp && g11c.hp === g11.hp && !a11.co && !/Co-DM/.test(a11.label) && !secretAfter && bC11.some(t => t === `Player ${a1.num} is no longer a Co-DM`), 'refused', `hp ${g11.hp}->${g11b.hp}->${g11c.hp} A=${JSON.stringify(a11)} secret=${secretAfter}`, { severity: 'Critical' });

  // CD-12 reloads keep the role: A's reload, then the DM's reload into the same room code; a new code doesn't
  await grantByClick(dm, a1.num); await A.waitForFunction(() => window.__T.CoDm.isCoDmClient(), null, { timeout: 5000 }).catch(() => {});
  await A.reload(); await A.waitForFunction(() => window.__T && window.__T.State);
  await A.waitForFunction(() => window.__T.CoDm && window.__T.CoDm.isCoDmClient(), null, { timeout: 15000 }).catch(() => {});
  const a12 = await me(A);
  const g12 = await tok(dm, 'Gob');
  await send(A, { kind: 'codm-hp', tokenId: g12.id, amount: 1, dir: 'damage' }); await wait(dm, 900);
  const g12b = await tok(dm, 'Gob');
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm, 300);
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await wait(dm, 700); await dismiss(dm, true); await wait(dm, 600);
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const suggested = await dm.evaluate(() => document.getElementById('inp-host-code')?.value);
  await dm.click('#btn-start-host');
  // Both players reconnect by themselves; A shows its secret again
  await dm.waitForFunction(() => { const O = window.__T.OnlineRoom; return O.connections.length >= 2 && O.connections.some(c => window.__T.CoDm.grantFor(c)); }, null, { timeout: 60000 }).catch(() => {});
  await A.waitForFunction(() => window.__T.CoDm.isCoDmClient(), null, { timeout: 10000 }).catch(() => {});
  await wait(dm, 1200);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  const a12b = await me(A);
  const g12c = await tok(dm, 'Gob');
  await send(A, { kind: 'codm-hp', tokenId: g12c.id, amount: 1, dir: 'damage' }); await wait(dm, 900);
  const g12d = await tok(dm, 'Gob');
  L.check('CD-12', 'Reload', 'Co-DM survives the Co-DM\'s reload and the DM\'s reload into the same room code (the code is offered again)', a12.co && g12b.hp === g12.hp - 1 && suggested === CODE && a12b.co && g12d.hp === g12c.hp - 1, 'kept both times', `A reload=${JSON.stringify(a12)} hp ${g12.hp}->${g12b.hp}; suggested=${suggested} after DM reload=${JSON.stringify(a12b)} hp ${g12c.hp}->${g12d.hp}`, { severity: 'High' });

  // CD-13 while the DM prepares another scene: moves and monster changes refused with the notice; hero HP applies to the live scene
  const heroLive = await tok(dm, 'Aldric (Fighter)'); const gLive = await tok(dm, 'Gob');
  await dm.evaluate(async () => { const T = window.__T; T.SceneManager.setLiveScene(T.SceneManager.activeSceneId); T.SceneManager.captureCurrentIntoActive(); await T.SceneManager.createNewScene(); });
  await wait(dm, 800);
  const toasts = []; await A.exposeFunction('__toastA', t => toasts.push(t));
  await A.evaluate(() => { const T = window.__T; const o = T.UI.showToast.bind(T.UI); T.UI.showToast = (m, ...r) => { window.__toastA(m); return o(m, ...r); }; });
  await send(A, { kind: 'move-token', tokenId: gLive.id, x: gLive.x + 70, y: gLive.y, path: [] });
  await send(A, { kind: 'codm-hp', tokenId: gLive.id, amount: 2, dir: 'damage' });
  await send(A, { kind: 'codm-delete', tokenId: gLive.id });
  await send(A, { kind: 'codm-hp', tokenId: heroLive.id, amount: 2, dir: 'damage' });
  await wait(dm, 1200);
  const snap13 = await dm.evaluate((ids) => { const T = window.__T; const s = T.SceneManager.getLiveScene().snapshot.tokens; const g = s.find(t => t.id === ids[0]); const h = s.find(t => t.id === ids[1]); return { g: g ? { x: Math.round(g.x), hp: g.hp } : null, h: h ? h.hp : null, prepHas: T.State.tokens.some(t => t.id === ids[0]) }; }, [gLive.id, heroLive.id]);
  await wait(B, 900);
  const bHero13 = await tok(B, 'Aldric (Fighter)');
  L.check('CD-13', 'Prep', 'DM prepares another scene: monster move, damage and delete refused with the prep notice; hero damage applies to the live scene and reaches players', snap13.g && snap13.g.x === gLive.x && snap13.g.hp === gLive.hp && snap13.h === heroLive.hp - 2 && !snap13.prepHas && bHero13 && bHero13.hp === heroLive.hp - 2 && toasts.some(t => /preparing another scene/.test(t)), 'refused / applied', `${JSON.stringify(snap13)} B hero=${bHero13 && bHero13.hp} toasts=${toasts.join('|')}`);
  await dm.evaluate(async () => { const T = window.__T; const live = T.SceneManager.getLiveScene(); await T.SceneManager.switchToScene(live.id); }).catch(() => {});
  await wait(dm, 1200);

  // CD-14 the Player TV is never listed and its forged Co-DM actions are refused
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  const rows14 = await dm.evaluate(() => document.querySelectorAll('#codm-panel .codm-row').length);
  const nConn = await dm.evaluate(() => window.__T.OnlineRoom.connections.length);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  const g14 = await tok(dm, 'Gob');
  await send(tv, { kind: 'codm-hp', tokenId: g14.id, amount: 3, dir: 'damage' }); await wait(dm, 900);
  const g14b = await tok(dm, 'Gob');
  L.check('CD-14', 'TV', 'The Player TV is not in the Co-DM list and its forged Co-DM actions are refused', rows14 === nConn && g14 && g14b.hp === g14.hp, `${nConn} rows, unchanged`, `rows=${rows14} conns=${nConn} hp ${g14 && g14.hp}->${g14b && g14b.hp}`);

  // CD-15 ordinary player unchanged: can't pick a monster, no Co-DM controls, own hero status toggle still works
  await centreOn(B, 'Gob'); await wait(B, 300);
  const bPick = await clickTok(B, 'Gob');
  await centreOn(B, 'Lyra (Elf Ranger)'); await wait(B, 300);
  const bPickHero = await clickTok(B, 'Lyra (Elf Ranger)');
  const bCtl = await B.evaluate(() => ['qbar-codm-dmg', 'qbar-codm-heal', 'qbar-codm-amt', 'qbar-codm-del'].map(id => getComputedStyle(document.getElementById(id)).display).join(','));
  await B.click('#qbar-status-btn'); await wait(B, 300); await B.click('[data-qbar-status="Blessed"]'); await wait(dm, 900);
  const lyra = await tok(dm, 'Lyra (Elf Ranger)');
  L.check('CD-15', 'Players', 'An ordinary player still can\'t pick a monster, sees no Co-DM controls, and still toggles a status on a hero', !bPick && bPickHero && bCtl === 'none,none,none,none' && /Blessed/.test(lyra.st), 'unchanged', `pickMonster=${bPick} pickHero=${bPickHero} ctl=${bCtl} lyra=${lyra.st}`);

  // CD-16 leaks: the secret never reaches another player, chat, export or autosave; Co-DM data is the players' data
  const secretNow = await A.evaluate(() => (JSON.parse(localStorage.getItem('arcanetable_codm_secret_v1') || '{}').secret) || '');
  const bRx = await rx(B); const tvRx = await rx(tv); const aRx = await rx(A);
  const exp = await dm.evaluate(() => JSON.stringify(window.__T.SessionManager.serialize({ includeMap: false, includeFog: false })));
  const chatAll = JSON.stringify(await dm.evaluate(() => window.__T.TableChat.entries));
  const auto = await dm.evaluate(async () => { const T = window.__T; await T.AutosaveManager.saveNow(); return new Promise((res) => { const r = indexedDB.open(T.AutosaveManager.DB_NAME || 'arcanetable_autosave_v1'); r.onsuccess = () => { try { const db = r.result; const names = [...db.objectStoreNames]; const tx = db.transaction(names, 'readonly'); const out = []; let left = names.length; if (!left) res(''); names.forEach(n => { const q = tx.objectStore(n).getAll(); q.onsuccess = () => { out.push(JSON.stringify(q.result)); if (--left === 0) res(out.join('')); }; q.onerror = () => { if (--left === 0) res(out.join('')); }; }); } catch (e) { res('ERR ' + e.message); } }; r.onerror = () => res('ERR'); }); });
  const secrets = [secretA, secretNow].filter(Boolean);
  const leakS = secrets.some(sx => bRx.includes(sx) || tvRx.includes(sx) || exp.includes(sx) || chatAll.includes(sx) || auto.includes(sx));
  const aGobNow = await A.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Gob'); return t ? { hp: t.hp, maxHp: t.maxHp } : null; });
  const aShade = /"Shade"/.test(aRx);
  const aHero = /"cfHero"|"cfSpell"|"cfExhaustion"|"tempHp"/.test(aRx);
  L.check('CD-16', 'Leak', 'The secret is in no other player\'s or TV\'s data, chat, export or autosave; the Co-DM gets no exact monster HP, hidden tokens or hero link', secrets.length >= 1 && !leakS && aGobNow && aGobNow.maxHp === 100 && !aShade && !aHero && auto.length > 10 && !auto.startsWith('ERR'), 'no leak', `secrets=${secrets.length} leak=${leakS} gobA=${JSON.stringify(aGobNow)} shade=${aShade} hero=${aHero} autosave=${auto.slice(0, 20)}`, { severity: 'Critical' });

  // CD-17 Stop Hosting ends the role; a new room code starts without it
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  await dm.click('#btn-stop-host'); await wait(dm, 800);
  const store17 = await dm.evaluate(() => JSON.parse(localStorage.getItem('arcanetable_codm_v1') || '{}'));
  const NEW = 'CODM-9999-ZZZZ';
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), NEW); await wait(dm, 900);
  await A.goto(BASE + '#room=' + NEW); await A.waitForFunction(() => window.__T && window.__T.State); await wait(A, 3500);
  const a17 = await me(A); const g17 = await tok(dm, 'Gob');
  await send(A, { kind: 'codm-hp', tokenId: g17.id, amount: 2, dir: 'damage' }); await wait(dm, 900);
  const g17b = await tok(dm, 'Gob');
  L.check('CD-17', 'End', 'Stop Hosting clears every Co-DM; in a new room the player is not a Co-DM and their actions are refused', (store17.grants || []).length === 0 && !a17.co && g17b.hp === g17.hp, 'ended', `store=${JSON.stringify(store17)} A=${JSON.stringify(a17)} hp ${g17.hp}->${g17b.hp}`);
  await grantByClick(dm, a17.num); await A.waitForFunction(() => window.__T.CoDm.isCoDmClient(), null, { timeout: 5000 }).catch(() => {});

  // CD-18 another room opened under a different code also ends it (no Stop Hosting)
  const OTHER = 'CODM-1111-AAAA';
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), OTHER); await wait(dm, 900);
  await A.goto(BASE + '#room=' + OTHER); await A.waitForFunction(() => window.__T && window.__T.State); await wait(A, 3500);
  const a18 = await me(A);
  L.check('CD-18', 'End', 'Hosting under a different code without Stop Hosting: the player is not a Co-DM there', !a18.co && (await dm.evaluate(() => window.__T.CoDm.grants.length)) === 0, 'not Co-DM', JSON.stringify(a18));

  L.check('CD-19', 'Console', 'No page errors on the DM, players or TV', [dm, A, B, tv].every(p => p.__errs.length === 0), '0', [dm, A, B, tv].flatMap(p => p.__errs).join(' | ') || '0');
  L.save('codm');
  await b.close();
})().catch(e => { console.error(e); L.save('codm'); process.exit(1); });
