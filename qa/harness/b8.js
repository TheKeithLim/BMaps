// B8: room players own heroes (CharForge tickets, the DM's panel, a typed name), are called by their hero's name,
// and roll initiative on the sheet or in BMaps. The DM's page decides everything. CharForge is the stand-in.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const calls = async (n) => (await ctl('log')).filter(x => x.name === n);
const CODE = 'HERO-4821-K7QM';
const wait = (p, ms = 900) => p.waitForTimeout(ms);
async function dismiss(p) {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await wait(p, 800); }
}
async function openPage(ctx, hash = '', label = 'page') {
  const p = await ctx.newPage(); p.__errs = []; p.__log = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  p.on('console', m => p.__log.push(m.text()));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 700);
  await dismiss(p);
  return p;
}
const label = (p) => p.evaluate(() => document.getElementById('player-sync-text')?.textContent || '');
const win = (p) => p.evaluate(() => { const m = document.getElementById('rp-name-modal'); return { open: Boolean(m && m.classList.contains('visible')), msg: document.getElementById('rp-name-msg')?.textContent || '' }; });
const tokByName = (p, n) => p.evaluate(n => { const t = window.__T.State.tokens.find(t => t.name === n); return t ? { id: t.id, x: t.x, y: t.y, cf: t.cfHero || null } : null; }, n);
const count = (p, n) => p.evaluate(n => window.__T.State.tokens.filter(t => t.name === n).length, n);
const dmChat = (dm) => dm.evaluate(() => window.__T.TableChat.entries.map(e => `${e.secret ? '[S]' : ''}${e.sender === 'Table' ? '' : e.sender + ': '}${e.text}`));
const pChat = (p) => p.evaluate(() => window.__T.TableChat.entries.map(e => `${e.sender === 'Table' ? '' : e.sender + ': '}${e.playerText || e.text}`));
const pInit = (p) => p.evaluate(() => window.__T.InitiativeTracker.entries.map(e => ({ name: e.name, init: e.init, keys: Object.keys(e).sort().join(',') })));
const dmInit = (dm) => dm.evaluate(() => window.__T.InitiativeTracker.entries.map(e => ({ id: e.id, name: e.name, init: e.init, rollId: e.rollId || null, seen: !!e.seen })));
async function typeName(p, name) {
  await p.waitForSelector('#rp-name-modal.visible', { timeout: 15000 });
  await p.click('#rp-name-input', { clickCount: 3 }); await p.keyboard.press('Backspace');
  await p.keyboard.type(name); await p.click('#rp-join'); await wait(p, 1500);
}
async function waitLinked(p, ms = 12000) { await p.waitForFunction(() => window.__T.RoomPlayers && window.__T.RoomPlayers.me.linked, null, { timeout: ms }).catch(() => {}); }
async function roomPage(b, hash, lbl, opts = {}) {
  const ctx = await L.newContext(b, { nameWindow: true, ...opts });
  const p = await openPage(ctx, hash, lbl);
  return { ctx, p };
}
const initCalls = async () => (await calls('cf_table_initiative')).map(c => c.args.p_heroes);

(async () => {
  L.setPass('b8');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await openPage(ctx, '', 'DM');
  // Setup: a CharForge table with Mira and Brin seated; Gob is a monster the heroes can see; Lurker is in the dark
  await dm.evaluate(async () => { await window.__T.CharForge.createTable('B8 table'); });
  await ctl('join', { hero: 'h_mira' }); await ctl('join', { hero: 'h_brin' });
  await dm.waitForFunction(() => window.__T.State.tokens.some(t => t.cfHero === 'h_mira') && window.__T.State.tokens.some(t => t.cfHero === 'h_brin'), null, { timeout: 15000 }).catch(() => {});
  await dm.evaluate(() => {
    const T = window.__T; const pc = T.State.tokens.find(t => t.name.startsWith('Aldric'));
    T.TokenManager.createToken({ type: 'monster', name: 'Gob', x: pc.x + 140, y: pc.y, hp: 7, maxHp: 7 });
    T.TokenManager.createToken({ type: 'monster', name: 'Shade', x: pc.x + 70, y: pc.y + 70, hp: 9, maxHp: 9 });
    T.State.tokens.find(t => t.name === 'Shade').hidden = true;
    // Far corner, behind walls: not seen
    T.TokenManager.createToken({ type: 'monster', name: 'Lurker', x: T.State.map.width - 100, y: 100, hp: 30, maxHp: 30 });
    T.FogEngine.markDirty(true); T.FogEngine.recompute();
    T.SelectionManager.clear();
  });
  const vis0 = await dm.evaluate(() => Object.fromEntries(window.__T.State.tokens.filter(t => t.type === 'monster').map(t => [t.name, window.__T.FogEngine.getTokenVisibility(t)])));
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE); await wait(dm, 1200);
  const tv = await openPage(ctx, '#player', 'TV'); await wait(tv, 1500);

  // ---------- tickets ----------
  const { ticket: tk1 } = await ctl('ticket', { hero: 'h_mira' });
  const P1 = await roomPage(b, `#room=${CODE}&t=${tk1}`, 'P1');
  const hash1 = await P1.p.evaluate(() => window.location.hash);
  await waitLinked(P1.p);
  await wait(P1.p, 1500);
  const l1 = await label(P1.p); const w1 = await win(P1.p);
  const dmStore = await dm.evaluate(() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))));
  const p1Secret = await P1.p.evaluate(() => (JSON.parse(localStorage.getItem('arcanetable_room_link_v1') || '{}').secret) || '');
  L.check('B8-T1', 'Ticket', 'A valid ticket from the sheet links that player to the hero: address bar cleaned at once, called by the hero\'s name, no window; the DM keeps only a hash', !hash1.includes('t=') && /^#room=/.test(hash1) && l1.startsWith('Mira Vell') && !w1.open && /^[0-9a-f]{64}$/.test(p1Secret) && !dmStore.includes(p1Secret) && !dmStore.includes(tk1), 'linked as Mira Vell', `hash=${hash1} label=${l1} win=${JSON.stringify(w1)} secret=${p1Secret.length} dmHasSecret=${dmStore.includes(p1Secret)} dmHasTicket=${dmStore.includes(tk1)}`, { severity: 'Critical' });

  // late (hash appears 6 s after connect), expired, wrong, copied (the same ticket on another device)
  const { ticket: tkLate } = await ctl('ticket', { hero: 'h_brin', delayMs: 6000 });
  const { ticket: tkOld } = await ctl('ticket', { hero: 'h_brin', ageMs: 11 * 60e3 });
  const P2 = await roomPage(b, `#room=${CODE}&t=${tkLate}`, 'P2');
  const PX = await roomPage(b, `#room=${CODE}&t=${tkOld}`, 'PX');
  const PW = await roomPage(b, `#room=${CODE}&t=${'ab'.repeat(16)}`, 'PW');
  const PC = await roomPage(b, `#room=${CODE}&t=${tk1}`, 'PC');
  await waitLinked(P2.p, 15000); await wait(P2.p, 1200);
  const l2 = await label(P2.p);
  L.check('B8-T2', 'Ticket', 'A late ticket (hash in the read 6 s after the player connects) still links', l2.startsWith('Brin Ashfoot'), 'Brin Ashfoot', l2);
  // Each page shows its name window on its own schedule (after the DM's ticket wait): wait for all three
  await Promise.all([PX, PW, PC].map(x => x.p.waitForSelector('#rp-name-modal.visible', { timeout: 40000 }).catch(() => {})));
  await wait(PX.p, 1500);
  const wx = await win(PX.p), ww = await win(PW.p), wc = await win(PC.p);
  const lx = await label(PX.p), lc = await label(PC.p), lw = await label(PW.p);
  const p1still = await label(P1.p);
  L.check('B8-T3', 'Ticket', 'Expired, wrong and copied tickets don\'t link: after the wait each gets the name window with a short message; the real owner keeps the hero', [wx, ww, wc].every(w => w.open && /didn't work/.test(w.msg)) && ![lx, lc, lw].some(l => /Mira|Brin/.test(l)) && p1still.startsWith('Mira Vell'), 'window + message; no link', `X=${JSON.stringify(wx)} W=${JSON.stringify(ww)} C=${JSON.stringify(wc)} labels=${lx}|${lc}|${lw} P1=${p1still}`, { severity: 'Critical' });
  // reused: P1 reloads with the ticket again in the address bar: works only through its remembered link, never the ticket
  await P1.p.goto(BASE + `#room=${CODE}&t=${tk1}`); await P1.p.waitForFunction(() => window.__T && window.__T.State); await waitLinked(P1.p); await wait(P1.p, 2500);
  const l1r = await label(P1.p); const w1r = await win(P1.p);
  L.check('B8-T4', 'Ticket', 'A reload keeps the link (remembered secret), without a window; the used ticket links nobody else', l1r.startsWith('Mira Vell') && !w1r.open, 'Mira Vell', `${l1r} ${JSON.stringify(w1r)}`);
  // nothing secret reaches other players, chat, export, autosave, console
  const others = [await P2.p.evaluate(() => JSON.stringify(window.__rx)), await tv.evaluate(() => JSON.stringify(window.__rx || []))].join('');
  const exp = await dm.evaluate(() => JSON.stringify(window.__T.SessionManager.serialize({ includeMap: false, includeFog: false })));
  const chatAll = (await dmChat(dm)).join('|');
  const logs = [...dm.__log, ...P1.p.__log, ...P2.p.__log].join('|');
  const leakT = [tk1, tkLate, p1Secret].some(x => others.includes(x) || exp.includes(x) || chatAll.includes(x) || logs.includes(x));
  const heroIdsToPlayers = /h_mira|h_brin/.test(others);
  L.check('B8-T5', 'Leak', 'Tickets and link secrets never reach other players, chat, exports or the console; players get no CharForge hero ids', !leakT && !heroIdsToPlayers, 'none', `leak=${leakT} heroIds=${heroIdsToPlayers}`, { severity: 'Critical' });

  // ---------- names ----------
  await typeName(PX.p, 'Cara');
  const lCara = await label(PX.p); const nCara = await count(dm, 'Cara');
  L.check('B8-N1', 'Name', 'A player with no hero types a name: the DM makes one player token with it on the live scene; their screen says Cara', lCara.startsWith('Cara') && nCara === 1 && !(await win(PX.p)).open, 'Cara, 1 token', `${lCara} tokens=${nCara}`);
  const refusals = [];
  for (const n of ['mira vell', 'DM', 'co-dm', 'CARA', 'Player 3']) { await typeName(PW.p, n); refusals.push((await win(PW.p)).msg); }
  L.check('B8-N2', 'Name', 'Names that belong to a CharForge hero or another player, or are DM / Co-DM / Player n, are refused: "choose another"', refusals.every(m => /taken|can't be used/.test(m)) && (await count(dm, 'mira vell')) === 0 && (await count(dm, 'DM')) === 0, 'all refused', refusals.join(' / '));
  await typeName(PW.p, '<img src=x onerror=__xss=1>Zed');
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 400);
  const xss = await Promise.all([dm, PW.p, PX.p, tv].map(p => p.evaluate(() => window.__xss || 0)));
  const zedTok = await dm.evaluate(() => (window.__T.State.tokens.find(t => /Zed/.test(t.name)) || {}).name || '');
  const panelHtml = await dm.evaluate(() => document.getElementById('codm-panel')?.innerHTML || '');
  await L.shot(dm, 'b8-panel-1440');
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  L.check('B8-N3', 'Name', 'HTML in a name is cleaned and escaped everywhere: no script runs on any page, the panel shows text', xss.every(x => !x) && zedTok && !/[<>]/.test(zedTok) && !/<img/i.test(panelHtml), 'no script', `xss=${xss} tok=${zedTok}`, { severity: 'Critical' });
  // an unowned hero token with that name: the DM is asked; no second token
  await typeName(PC.p, '  aldric (FIGHTER) ');
  const askT = await dm.evaluate(() => document.getElementById('prompt-modal').classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : '');
  const waitMsg = (await win(PC.p)).msg;
  await dm.click('#btn-prompt-confirm'); await wait(PC.p, 1500);
  const lAld = await label(PC.p);
  L.check('B8-N4', 'Name', 'A name matching an unowned hero token (case and spaces ignored) asks the DM; Link links it, no second token', /Link Aldric/.test(askT) && /Asking the DM/.test(waitMsg) && lAld.startsWith('Aldric (Fighter)') && (await count(dm, 'Aldric (Fighter)')) === 1 && !(await win(PC.p)).open, 'asked, linked', `ask=${askT} wait=${waitMsg} label=${lAld}`);
  const PG = await roomPage(b, `#room=${CODE}`, 'PG');
  await PG.p.waitForSelector('#rp-name-modal.visible', { timeout: 15000 }).catch(() => {});
  const noteTxt = await PG.p.evaluate(() => document.querySelector('.rp-note')?.textContent || '');
  await PG.p.click('#rp-watch'); await wait(PG.p, 1500);
  const lG = await label(PG.p); const btnG = await PG.p.evaluate(() => !document.getElementById('btn-rp-name').hidden);
  L.check('B8-N5', 'Name', '"Just watching": no token, called "Guest 1", with a button to pick a name later; the window says CharForge players should open the map from their sheet', /^Guest 1/.test(lG) && btnG && /from your hero's sheet/.test(noteTxt), 'Guest 1', `${lG} btn=${btnG} note=${noteTxt}`);
  // the player's chat sender comes from the DM's page
  await PX.p.evaluate(() => { const O = window.__T.OnlineRoom; O.sendChunked(O.hostConn, { type: 'chat-entry', __vttSync: true, senderId: window.__T.SyncManager.tabId, entry: { id: 'chat_forged1', kind: 'chat', ts: Date.now(), sender: 'DM', role: 'dm', text: 'I am the DM' } }); });
  await wait(P1.p, 1200);
  const seen = (await pChat(P1.p)).find(t => /I am the DM/.test(t)) || '';
  L.check('B8-N6', 'Name', 'A player can\'t choose another sender name in room chat: the DM\'s page names them', seen.startsWith('Cara: '), 'Cara: I am the DM', seen, { severity: 'Critical' });
  // rename follows; DM deletes Cara's token: a reload makes no new one; removing the link stops it at once
  await dm.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Cara'); t.name = 'Cara the Bold'; window.__T.SyncManager.broadcastNow({ includeFog: false }); });
  await wait(PX.p, 1500);
  const lRen = await label(PX.p);
  await dm.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Cara the Bold'); window.__T.TokenManager.deleteToken(t.id); window.__T.SyncManager.broadcastNow({ includeFog: false }); });
  await PX.p.reload(); await PX.p.waitForFunction(() => window.__T && window.__T.State); await wait(PX.p, 3500);
  const nAfter = await dm.evaluate(() => window.__T.State.tokens.filter(t => /^Cara/.test(t.name)).length);
  const wAfter = await win(PX.p);
  L.check('B8-N7', 'Name', 'A rename follows to the player\'s name; after the DM deletes the token, a reload makes no new one and shows no window', lRen.startsWith('Cara the Bold') && nAfter === 0 && !wAfter.open, 'renamed; no token', `label=${lRen} tokens=${nAfter} win=${JSON.stringify(wAfter)}`);
  const linkC = await dm.evaluate(() => { const T = window.__T; const c = T.OnlineRoom.connections.find(c => T.RoomPlayers.nameFor(c).startsWith('Aldric')); return T.RoomPlayers.linkFor(c).id; });
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 400);
  await dm.click(`[data-rp-drop="${linkC}"]`); await wait(PC.p, 1500);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  const wDrop = await win(PC.p); const lDrop = await label(PC.p);
  // Cara's device already made a token: after the DM removes its link, a new name makes no second token
  const linkX = await dm.evaluate(() => { const T = window.__T; const l = T.RoomPlayers.links.find(l => l.self && /^Cara/.test(l.self)); return l && l.id; });
  await dm.evaluate((id) => window.__T.RoomPlayers.dropLink(id), linkX); await wait(PX.p, 1200);
  await typeName(PX.p, 'Second Try');
  const msgOne = (await win(PX.p)).msg;
  L.check('B8-N8', 'Name', 'Remove link stops it at once (window again); one self-made token per device', wDrop.open && /removed/.test(wDrop.msg) && !lDrop.startsWith('Aldric') && /already made a token/.test(msgOne) && (await count(dm, 'Second Try')) === 0, 'unlinked; one per device', `win=${JSON.stringify(wDrop)} label=${lDrop} second=${msgOne}`);

  // ---------- panel: the DM picks heroes; several heroes; a hero has one player ----------
  const gKey = await dm.evaluate(() => { const T = window.__T; return T.OnlineRoom.connections.find(c => T.RoomPlayers.nameFor(c).startsWith('Guest')).__key; });
  const lyra = await tokByName(dm, 'Lyra (Elf Ranger)'); const ald = await tokByName(dm, 'Aldric (Fighter)');
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 400);
  await dm.selectOption(`[data-rp-add="${gKey}"]`, lyra.id); await wait(dm, 900);
  await dm.selectOption(`[data-rp-add="${gKey}"]`, ald.id); await wait(PG.p, 1500);
  const lTwo = await label(PG.p);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  L.check('B8-P1', 'Panel', 'The DM gives one player two heroes from the panel: called "Aldric (Fighter) & Lyra (Elf Ranger)" (or the other order)', /Lyra \(Elf Ranger\)/.test(lTwo) && /Aldric \(Fighter\)/.test(lTwo) && lTwo.includes(' & '), 'two names', lTwo);

  // ---------- initiative ----------
  // Select Gob, Lurker (unseen), Mira, Brin, Lyra, Aldric; Shade and Goblin Boss stay out. Auto-roll off.
  await dm.evaluate(() => window.__T.InitiativeTracker.toggle(true)); await wait(dm, 300);
  const pick = await dm.evaluate(() => { const T = window.__T; const ids = T.State.tokens.filter(t => ['Gob', 'Lurker', 'Lyra (Elf Ranger)', 'Aldric (Fighter)'].includes(t.name) || t.cfHero).map(t => t.id); T.SelectionManager.setSelection('tokens', ids); T.InitiativeTracker.updateRollLabel(); return ids.length; });
  const btnTxt = await dm.evaluate(() => document.getElementById('btn-init-roll-sel').textContent);
  await dm.click('#btn-init-roll-sel'); await wait(dm, 2500);
  const selAfter = await dm.evaluate(() => window.__T.SelectionManager.getIds('tokens').length);
  const di1 = await dmInit(dm);
  const ic1 = await initCalls();
  const asks = ic1.flat().filter(x => x.state === 'ask').map(x => x.hero).sort().join(',');
  L.check('B8-I1', 'Initiative', `"Roll for initiative (${pick})" adds the selected tokens only: monsters rolled, heroes waiting; CharForge heroes get "ask"; the panel click keeps the selection`, btnTxt === `Roll for initiative (${pick})` && di1.length === pick && di1.filter(e => ['Gob', 'Lurker'].includes(e.name)).every(e => Number.isInteger(e.init)) && di1.filter(e => !['Gob', 'Lurker'].includes(e.name)).every(e => e.init === null) && !di1.some(e => ['Shade', 'Goblin Boss'].includes(e.name)) && asks === 'h_brin,h_mira' && selAfter === pick, 'monsters rolled, heroes wait', `btn=${btnTxt} init=${JSON.stringify(di1.map(e => [e.name, e.init]))} asks=${asks} sel=${selAfter}`);
  await wait(PG.p, 1500);
  const gi = await pInit(PG.p);
  const gChat = (await pChat(PG.p)).join(' | ');
  const tvi = await tv.evaluate(() => window.__T.InitiativeTracker.entries.map(e => e.name));
  L.check('B8-U1', 'Unseen', 'A monster the heroes haven\'t seen (Lurker) is not in players\' or the TV\'s turn order, data or chat; players get no roll ids', vis0.Lurker === 'hidden' && !gi.some(e => e.name === 'Lurker') && !tvi.includes('Lurker') && !/Lurker/.test(gChat) && gi.every(e => !/rollId|die|seen/.test(e.keys)), 'Lurker masked', `vis=${JSON.stringify(vis0)} players=${gi.map(e => e.name)} tv=${tvi} keys=${gi[0] && gi[0].keys}`, { severity: 'Critical' });
  const dmMark = await dm.evaluate(() => [...document.querySelectorAll('#init-list .init-unseen')].length);
  L.check('B8-U2', 'Unseen', 'The DM sees every combatant, with "not seen yet" on the unseen monster', dmMark === 1 && di1.some(e => e.name === 'Lurker'), '1 mark', `marks=${dmMark}`);

  // Roll buttons beside the player's own heroes only; real click
  const btns = await PG.p.evaluate(() => [...document.querySelectorAll('#init-list .init-row')].map(r => `${r.querySelector('.init-name').textContent.trim().split(/\s+/)[0]}:${r.querySelectorAll('[data-init-roll]').length}`));
  await PG.p.evaluate(() => window.__T.InitiativeTracker.toggle(true));
  const lyraEntry = di1.find(e => e.name === 'Lyra (Elf Ranger)');
  await PG.p.click(`[data-init-roll="${lyraEntry.id}"][data-mode="adv"]`); await wait(dm, 1500);
  const di2 = await dmInit(dm);
  const lyraInit = di2.find(e => e.id === lyraEntry.id).init;
  const chat2 = (await pChat(P1.p)).join(' | ');
  L.check('B8-I2', 'Initiative', 'A player gets Roll / Adv / Dis beside their own heroes only, and a click rolls on the DM\'s page; chat names the hero and total', btns.filter(x => /^(Lyra|Aldric)/.test(x)).every(x => x.endsWith(':3')) && btns.filter(x => !/^(Lyra|Aldric)/.test(x)).every(x => x.endsWith(':0')) && Number.isInteger(lyraInit) && new RegExp(`Lyra \\(Elf Ranger\\) rolled ${lyraInit} for initiative`).test(chat2), 'own heroes only', `btns=${btns} lyra=${lyraInit} chat=${chat2.slice(-120)}`);
  // forged: a roll for someone else's hero, a second roll, a forged mode/total
  const miraEntry = di1.find(e => /Mira/.test(e.name)); const aldEntry = di1.find(e => /Aldric/.test(e.name));
  await PG.p.evaluate((ids) => { for (const id of ids) window.__T.SyncManager.sendPlayerAction({ kind: 'init-roll', entryId: id, mode: 'adv', total: 99, bonus: 50 }); }, [miraEntry.id, lyraEntry.id]);
  await P1.p.evaluate((id) => window.__T.SyncManager.sendPlayerAction({ kind: 'init-roll', entryId: id, mode: 'normal' }), aldEntry.id);
  await wait(dm, 1500);
  const di3 = await dmInit(dm);
  L.check('B8-I3', 'Forgery', 'A roll asked for someone else\'s hero, a second roll for the same request and forged totals are refused', di3.find(e => e.id === miraEntry.id).init === null && di3.find(e => e.id === lyraEntry.id).init === lyraInit && di3.find(e => e.id === aldEntry.id).init === null, 'refused', JSON.stringify(di3.map(e => [e.name, e.init])), { severity: 'Critical' });
  // Mira rolls on her sheet: the total shows on the DM's page; chat says so
  await ctl('sheetRoll', { hero: 'h_mira', total: 17, die: 15 }); await wait(dm, 4500);
  const di4 = await dmInit(dm);
  const chat4 = (await dmChat(dm)).join(' | ');
  L.check('B8-I4', 'Sheet', 'A roll on the CharForge sheet shows on the DM\'s page with the stored total; chat says it was on the sheet', di4.find(e => e.id === miraEntry.id).init === 17 && /Mira Vell rolled 17 for initiative on the Herobinder sheet/.test(chat4), '17', `mira=${di4.find(e => e.id === miraEntry.id).init}`);
  // Sheet and BMaps at the same moment (Brin): one result, the stored one
  const brinEntry = di1.find(e => /Brin/.test(e.name));
  await Promise.all([ctl('sheetRoll', { hero: 'h_brin', total: 4, die: 2 }), dm.evaluate((id) => window.__T.InitiativeTracker.rollFor(window.__T.InitiativeTracker.entries.find(e => e.id === id), { by: { dm: true } }), brinEntry.id)]);
  await wait(dm, 5000);
  const stored = (await ctl('init')).h_brin;
  const brinDm = (await dmInit(dm)).find(e => e.id === brinEntry.id).init;
  L.check('B8-I5', 'Race', 'Sheet and BMaps rolling at the same moment show one result: the one CharForge stored first', stored && stored.total === brinDm, `${stored && stored.total}`, `stored=${JSON.stringify(stored)} dm=${brinDm}`);
  // DM correction (force) and roll again (new roll id)
  await dm.fill(`[data-init-edit="${miraEntry.id}"]`, '21'); await dm.press(`[data-init-edit="${miraEntry.id}"]`, 'Enter'); await dm.click('#init-list', { position: { x: 2, y: 2 } }).catch(() => {}); await wait(dm, 3500);
  const forced = (await ctl('init')).h_mira;
  L.check('B8-I6', 'Force', 'The DM types a number: sent as "set" with force, CharForge stores it', forced && forced.total === 21 && (await dmInit(dm)).find(e => e.id === miraEntry.id).init === 21, '21', JSON.stringify(forced));

  // Turns: Next sends "turn"/"next" for changed CharForge heroes; a hidden/unseen monster between two heroes
  await dm.evaluate((id) => { const T = window.__T.InitiativeTracker; const e = T.entries.find(x => x.id === id); T.setByDm(e, 1); }, aldEntry.id);
  await dm.evaluate(() => { const T = window.__T.InitiativeTracker; for (const e of [...T.entries]) { if (e.name === 'Lurker') T.setByDm(e, 15); if (/Mira/.test(e.name)) T.setByDm(e, 16); if (/Brin/.test(e.name)) T.setByDm(e, 14); if (e.name === 'Gob') T.setByDm(e, 30); if (/Lyra/.test(e.name)) T.setByDm(e, 2); } });
  await dm.evaluate(() => { const T = window.__T.InitiativeTracker; T.activeIndex = T.entries.findIndex(e => e.name === 'Gob'); T.sync(); });
  await wait(dm, 3500);
  const before = (await calls('cf_table_initiative')).length;
  // order: Gob 30, Mira 16, Lurker 15 (unseen), Brin 14, Lyra 2, Aldric 1
  const steps = [];
  for (let i = 0; i < 3; i++) {
    await dm.click('#btn-init-next'); await wait(dm, 3500);
    const st = await ctl('init');
    const pl = await PG.p.evaluate(() => { const T = window.__T.InitiativeTracker; return T.entries[T.activeIndex]?.name || '(nobody)'; });
    steps.push({ dm: await dm.evaluate(() => { const T = window.__T.InitiativeTracker; return T.entries[T.activeIndex].name; }), mira: st.h_mira.state, brin: st.h_brin.state, pl });
  }
  const sent = (await calls('cf_table_initiative')).slice(before).map(c => c.args.p_heroes.map(x => `${x.hero}:${x.state}`).join('+'));
  const s0 = steps[0], s1 = steps[1], s2 = steps[2];
  const order7 = await dm.evaluate(() => window.__T.InitiativeTracker.entries.map(e => e.name.split(' ')[0] + '=' + e.init).join(','));
  L.check('B8-I7', 'Turns', 'Next: Mira "turn" and Brin "next" (unseen Lurker skipped); on Lurker\'s turn Mira gets "set", Brin stays "next", players see nobody highlighted; then Brin "turn"', s0.dm.startsWith('Mira') && s0.mira === 'turn' && s0.brin === 'next' && s1.dm === 'Lurker' && s1.mira === 'set' && s1.brin === 'next' && s1.pl === '(nobody)' && s2.dm.startsWith('Brin') && s2.brin === 'turn', 'turn/next/set', `order=${order7} ${JSON.stringify(steps)} sent=${sent.join(' ; ')}`);
  const turnChat = (await pChat(PG.p)).join(' | ');
  L.check('B8-U3', 'Unseen', 'An unseen monster\'s turn is not in players\' chat', !/Lurker/.test(turnChat), 'no Lurker', turnChat.slice(-160), { severity: 'Critical' });
  // Lurker becomes seen (a hero walks up), stays after going out of sight
  await dm.evaluate(() => { const T = window.__T; const l = T.State.tokens.find(t => t.name === 'Lurker'); const a = T.State.tokens.find(t => t.name.startsWith('Lyra')); a._x = a.x; a._y = a.y; a.x = l.x - 70; a.y = l.y; T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SyncManager.broadcastNow({ includeFog: true }); });
  await wait(PG.p, 1500);
  const seenNow = (await pInit(PG.p)).some(e => e.name === 'Lurker');
  await dm.evaluate(() => { const T = window.__T; const a = T.State.tokens.find(t => t.name.startsWith('Lyra')); a.x = a._x; a.y = a._y; T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SyncManager.broadcastNow({ includeFog: true }); });
  await wait(PG.p, 1500);
  const stays = (await pInit(PG.p)).some(e => e.name === 'Lurker') && (await tv.evaluate(() => window.__T.InitiativeTracker.entries.some(e => e.name === 'Lurker')));
  await dm.evaluate(() => { const T = window.__T; T.State.tokens.find(t => t.name === 'Lurker').hidden = true; T.SyncManager.broadcastNow({ includeFog: true }); T.InitiativeTracker.sync(); });
  await wait(PG.p, 1500);
  const goneHidden = !(await pInit(PG.p)).some(e => e.name === 'Lurker');
  L.check('B8-U4', 'Unseen', 'Once a hero sees the monster it joins the players\' order and stays after going out of sight; marked hidden, it disappears', seenNow && stays && goneHidden, 'seen, stays, hidden gone', `seen=${seenNow} stays=${stays} hidden=${goneHidden}`, { severity: 'Critical' });

  // Reload of the DM keeps the fight and asks nobody again
  const askBefore = (await initCalls()).flat().filter(x => x.state === 'ask').length;
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow && window.__T.AutosaveManager.saveNow());
  await wait(dm, 800);
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await wait(dm, 900);
  const rt = await dm.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore/.test(rt)) { await dm.click('#btn-prompt-confirm'); await wait(dm, 1500); }
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE);
  // A player notices the old page is gone when its link has been silent for 12 s (sooner if the link closes), then
  // rejoins within a retry gap: wait until Mira's player is really connected to the reloaded page (limit 45 s).
  // A fixed wait read the label of the old, dead link, which still said "connected" until the 12 s were up.
  const rejoined = await dm.waitForFunction(() => { const T = window.__T; return T.OnlineRoom.connections.some(c => c.open !== false && T.RoomPlayers.nameFor(c).startsWith('Mira Vell')); }, null, { timeout: 45000 }).then(() => true).catch(() => false);
  await P1.p.waitForFunction(() => window.__T.OnlineRoom.status === 'connected', null, { timeout: 10000 }).catch(() => {});
  await wait(dm, 1200);
  const afterReload = await dmInit(dm);
  const askAfter = (await initCalls()).flat().filter(x => x.state === 'ask').length;
  const p1Back = await label(P1.p);
  L.check('B8-R1', 'Reload', 'A DM reload (autosave restore) keeps the fight with the same numbers and asks no one to roll again; linked players come back by name', afterReload.length === di1.length && afterReload.every(e => e.init !== null) && askAfter === askBefore && rejoined && p1Back.startsWith('Mira Vell'), 'kept', `init=${JSON.stringify(afterReload.map(e => [e.name, e.init]))} asks ${askBefore}->${askAfter} rejoined=${rejoined} P1=${p1Back}`);

  // Clear sends "off" for CharForge heroes
  await dm.evaluate(() => window.__T.InitiativeTracker.clear()); await wait(dm, 3500);
  const st5 = await ctl('init');
  L.check('B8-I8', 'Off', 'Clear sends "off" for every CharForge hero in the fight', st5.h_mira.state === 'off' && st5.h_brin.state === 'off', 'off', JSON.stringify(st5));

  // Auto-roll on: no "ask", one "set" with the new roll id and total
  await dm.evaluate(() => window.__T.InitiativeTracker.toggle(true));
  await dm.click('#chk-init-autoroll'); await wait(dm, 200);
  const nAsk0 = (await initCalls()).flat().filter(x => x.state === 'ask').length;
  await dm.evaluate(() => { const T = window.__T; T.SelectionManager.setSelection('tokens', T.State.tokens.filter(t => t.cfHero || t.name === 'Gob').map(t => t.id)); });
  await dm.click('#btn-init-roll-sel'); await wait(dm, 3500);
  const di6 = await dmInit(dm);
  const after6 = (await initCalls()).flat();
  const nAsk1 = after6.filter(x => x.state === 'ask').length;
  const st6 = await ctl('init');
  const autoStored = await dm.evaluate(() => localStorage.getItem('arcanetable_init_autoroll_v1'));
  const exp6 = await dm.evaluate(() => JSON.stringify(window.__T.SessionManager.serialize({ includeMap: false, includeFog: false })));
  const pData = await PG.p.evaluate(() => JSON.stringify(window.__rx));
  L.check('B8-A1', 'Auto-roll', 'Auto-roll on: heroes rolled at once with their bonus; no "ask" sent; CharForge has the totals; the switch is remembered and never in exports or players\' data', di6.every(e => Number.isInteger(e.init)) && nAsk1 === nAsk0 && st6.h_mira.total === di6.find(e => /Mira/.test(e.name)).init && st6.h_mira.roll_id === di6.find(e => /Mira/.test(e.name)).rollId && autoStored === '1' && !/autoroll/i.test(exp6) && !/autoroll/i.test(pData), 'no ask', `init=${JSON.stringify(di6.map(e => [e.name, e.init]))} asks ${nAsk0}->${nAsk1} stored=${JSON.stringify(st6.h_mira)}`);
  // Roll again always asks
  const miraE6 = di6.find(e => /Mira/.test(e.name));
  await dm.click(`[data-init-again="${miraE6.id}"]`); await wait(dm, 3000);
  const st7 = await ctl('init');
  L.check('B8-A2', 'Auto-roll', '"Roll again" asks the player even with Auto-roll on: a new roll id, "ask", no total', st7.h_mira.state === 'ask' && st7.h_mira.total === null && st7.h_mira.roll_id !== miraE6.rollId, 'ask', JSON.stringify(st7.h_mira));
  await dm.click('#chk-init-autoroll');

  // Nothing selected: nothing happens
  await dm.evaluate(() => window.__T.SelectionManager.clear());
  const n8 = (await dmInit(dm)).length;
  await dm.click('#btn-init-roll-sel'); await wait(dm, 600);
  const toast8 = await dm.evaluate(() => [...document.querySelectorAll('.toast, #toast, .toast-msg')].map(t => t.textContent).join('|'));
  L.check('B8-I9', 'Initiative', 'Nothing selected: Roll for initiative adds and rerolls nothing and says to select the tokens first', (await dmInit(dm)).length === n8 && /Select the tokens in the fight first/.test(toast8), 'nothing', `n=${n8} toast=${toast8.slice(0, 120)}`);

  // Old database: initiative inside BMaps only, no calls, no errors
  await dm.evaluate(() => window.__T.InitiativeTracker.clear()); await wait(dm, 3000);
  await ctl('oldDb', { on: true }); await wait(dm, 4000);
  const c0 = (await calls('cf_table_initiative')).length;
  await dm.evaluate(() => { const T = window.__T; T.SelectionManager.setSelection('tokens', T.State.tokens.filter(t => t.cfHero).map(t => t.id)); });
  await dm.click('#btn-init-roll-sel'); await wait(dm, 500);
  await dm.evaluate(() => window.__T.InitiativeTracker.rollRest()); await wait(dm, 4000);
  const c1 = (await calls('cf_table_initiative')).length;
  const di9 = await dmInit(dm);
  const st9 = await dm.evaluate(() => window.__T.CharForge.status);
  L.check('B8-O1', 'Old DB', 'An older CharForge (no initiative): rolls work inside BMaps (plain d20), no initiative calls, no error shown', c1 === c0 && di9.every(e => Number.isInteger(e.init) && e.init >= 1 && e.init <= 20) && st9 === 'ok', 'BMaps only', `calls ${c0}->${c1} init=${JSON.stringify(di9.map(e => e.init))} status=${st9}`);
  await ctl('oldDb', { on: false });

  const errs = [dm, tv, P1.p, P2.p, PX.p, PW.p, PC.p, PG.p].flatMap(p => p.__errs);
  L.check('B8-E', 'Errors', 'No page errors on any page', errs.length === 0, 'none', errs.slice(0, 5).join(' | '));
  L.save('b8');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
