// B9: the app is called Dungeonbinder and CharForge is called Herobinder. Nothing a browser kept from the build
// before the rename (old-app-cf.html, built from 117c56c by run-all.sh) is lost; files from either version open in the
// other; old and new pages work together in one room; the longer names fit; no old name is left in visible text.
const L = require('./lib.js');
const ROOT = 'http://127.0.0.1:8765/';
const NEW = ROOT + (process.env.B9_NEW || 'app-cf.html'), OLD = ROOT + 'old-app-cf.html';
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const fs = require('fs');
const wait = (p, ms = 900) => p.waitForTimeout(ms);
const OLDNAME = /ArcaneTable|Arcane\s*Table|CharForge|Char\s*Forge|BMaps/i;
async function dismiss(p, restore) {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click(restore ? '#btn-prompt-confirm' : '#btn-prompt-cancel'); await wait(p, 1500); }
}
async function openPage(ctx, url, hash = '', label = 'page', restore = false) {
  const p = await ctx.newPage(); p.__errs = [];
  p.on('pageerror', e => p.__errs.push(`${label}: ${e.message}`));
  await p.addInitScript(() => { window.open = () => null; });
  await p.goto(url + hash); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 700);
  await dismiss(p, restore);
  return p;
}
async function go(p, url, hash = '', restore = false) {
  await p.goto(url + hash); await p.waitForFunction(() => window.__T && window.__T.State); await wait(p, 900);
  await dismiss(p, restore); await wait(p, 600);
}
async function typeName(p, name) {
  await p.waitForSelector('#rp-name-modal.visible', { timeout: 15000 });
  await p.click('#rp-name-input', { clickCount: 3 }); await p.keyboard.press('Backspace');
  await p.keyboard.type(name); await p.click('#rp-join'); await wait(p, 1800);
}
async function makeTable(dm, name) {
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 300);
  await dm.click('#cf-table-name'); await dm.keyboard.type(name); await dm.click('#cf-create-table'); await wait(dm, 900);
}
const connBy = (dm, prefix) => dm.evaluate((pre) => { const T = window.__T; const c = T.OnlineRoom.connections.find(c => T.RoomPlayers.nameFor(c).startsWith(pre)); return c ? { key: c.__key, coDm: Boolean(T.CoDm.grantFor(c)), name: T.RoomPlayers.nameFor(c) } : null; }, prefix);
async function makeCoDm(dm, prefix) {
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 400);
  const c = await connBy(dm, prefix);
  if (c) await dm.click(`[data-codm-make="${c.key}"]`);
  await wait(dm, 1500); await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
}
const pill = (p) => p.evaluate(() => document.getElementById('player-sync-text')?.textContent || '');
const rawLs = (p) => p.evaluate(() => { const o = {}; for (let i = 0; i < window.localStorage.length; i++) { const k = window.localStorage.key(i); o[k] = window.localStorage.getItem(k); } return o; });
const localFs = (p, put) => p.evaluate((put) => new Promise((res) => {
  const M = window.__T.LocalFolderManager; const rq = indexedDB.open(M.DB_NAME, 1);
  rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains(M.STORE_NAME)) rq.result.createObjectStore(M.STORE_NAME); };
  rq.onsuccess = () => { const db = rq.result; const tx = db.transaction(M.STORE_NAME, put ? 'readwrite' : 'readonly'); const st = tx.objectStore(M.STORE_NAME);
    if (put) { st.put(put, M.KEY); tx.oncomplete = () => { db.close(); res(put); }; } else { const g = st.get(M.KEY); g.onsuccess = () => { db.close(); res(g.result ?? null); }; } };
  rq.onerror = () => res('error');
}), put || null);
async function download(p, fn) {
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), fn()]);
  const path = L.S + '/runs/b9-' + Date.now() + '-' + dl.suggestedFilename(); await dl.saveAs(path);
  return { name: dl.suggestedFilename(), path, json: JSON.parse(fs.readFileSync(path, 'utf8')) };
}
async function saveCampaign(p) { return download(p, async () => { await p.click('#btn-campaign-menu'); await wait(p, 200); await p.click('#btn-menu-save-campaign'); }); }
async function saveScene(p) { return download(p, async () => { await p.click('#btn-campaign-menu'); await wait(p, 200); await p.click('#btn-export-json'); }); }
async function saveSets(p) { return download(p, () => p.evaluate(() => window.__T.MonsterSetManager.exportSetsToFile())); }
async function loadFile(p, path) {
  await p.setInputFiles('#session-file-input', path); await wait(p, 1200);
  for (let i = 0; i < 3; i++) {
    const vis = await p.evaluate(() => document.getElementById('prompt-modal')?.classList.contains('visible'));
    if (!vis) break; await p.click('#btn-prompt-confirm'); await wait(p, 1200);
  }
  await wait(p, 800);
}
const tokNames = (p) => p.evaluate(() => window.__T.State.tokens.map(t => t.name));
const addSet = (p, name) => p.evaluate((name) => { const M = window.__T.MonsterSetManager; M.load(); M.sets.push({ id: M.makeId(), name, monsters: [{ id: M.makeMonsterId(), name: 'Bog Wight', hp: 22, maxHp: 22, size: 1, color: '#556b2f' }], createdAt: Date.now(), updatedAt: Date.now() }); M.persist(); }, name);
const setNames = (p) => p.evaluate(() => { const M = window.__T.MonsterSetManager; M.load(); return M.sets.map(s => s.name); });
// Every bit of text a person can see or hear: body text, titles, labels, placeholders, alt text, the document title
const visibleText = (p) => p.evaluate(() => {
  const out = [document.title, document.body.innerText];
  document.querySelectorAll('[title],[aria-label],[placeholder],[alt],[aria-description]').forEach(el => {
    for (const a of ['title', 'aria-label', 'placeholder', 'alt', 'aria-description']) if (el.getAttribute(a)) out.push(el.getAttribute(a));
  });
  return out.join('\n');
});
const hits = (text) => [...new Set((text.match(new RegExp(OLDNAME.source, 'gi')) || []))];

(async () => {
  L.setPass('b9');
  await ctl('reset');
  const b = await L.chromium.launch();
  const errs = [];

  // ---------- U1–U4: a browser used with the old build, then the new one ----------
  const ctxDm = await L.newContext(b);
  let dm = await openPage(ctxDm, OLD, '', 'oldDM');
  await makeTable(dm, 'Old table');
  await dm.click('#btn-start-host'); await wait(dm, 1400);
  const CODE = await dm.evaluate(() => window.__T.OnlineRoom.roomCode);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  await addSet(dm, 'Marsh Ambush');
  await localFs(dm, 'b9-folder-handle');
  await dm.evaluate(() => { const T = window.__T; const t = T.TokenManager.createToken ? T.TokenManager.createToken({ name: 'Upgrade Marker', type: 'monster', x: 315, y: 315 }) : null; if (t && !T.State.tokens.includes(t)) T.State.tokens.push(t); });
  const ctxA = await L.newContext(b, { nameWindow: true });
  let A = await openPage(ctxA, OLD, '#room=' + CODE, 'oldA');
  await typeName(A, 'Esk');
  await makeCoDm(dm, 'Esk');
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await wait(dm, 600);
  const before = {
    ls: await rawLs(dm), sets: await setNames(dm), toks: await tokNames(dm),
    cf: await dm.evaluate(() => ({ key: window.__T.CharForge.key, table: window.__T.CharForge.table && window.__T.CharForge.table.id, room: window.__T.CharForge.room && window.__T.CharForge.room.code })),
    a: await connBy(dm, 'Esk'), aLs: await rawLs(A), aPill: await pill(A)
  };
  errs.push(...dm.__errs, ...A.__errs);
  // The DM's page moves to the new build in the same browser
  await go(dm, NEW, '', true); await wait(dm, 2500);
  dm.__errs = []; dm.on('pageerror', e => dm.__errs.push('newDM: ' + e.message));
  const after = {
    ls: await rawLs(dm), sets: await setNames(dm), toks: await tokNames(dm), fsv: await localFs(dm),
    cf: await dm.evaluate(() => ({ key: window.__T.CharForge.key, table: window.__T.CharForge.table && window.__T.CharForge.table.id, room: window.__T.CharForge.room && window.__T.CharForge.room.code, status: window.__T.CharForge.status, dead: window.__T.CharForge.dead }))
  };
  const lostKeys = Object.keys(before.ls).filter(k => !(k in after.ls));
  const changedKeys = ['arcanetable_monster_sets_v1', 'arcanetable_charforge_table_v1', 'arcanetable_codm_v1', 'arcanetable_room_players_v1'].filter(k => before.ls[k] !== undefined && JSON.parse(before.ls[k]).key !== undefined ? JSON.parse(before.ls[k]).key !== JSON.parse(after.ls[k] || '{}').key : false);
  L.check('B9-U1', 'Upgrade', 'After the update the DM\'s browser keeps every stored item: autosave (restored), saved monster sets, the folder store, the Herobinder table and key, the room code, Co-DM grants and player links', lostKeys.length === 0 && changedKeys.length === 0 && after.toks.includes('Esk') && JSON.stringify(after.sets) === JSON.stringify(before.sets) && after.sets.includes('Marsh Ambush') && after.fsv === 'b9-folder-handle' && after.cf.key === before.cf.key && after.cf.table && after.cf.table === before.cf.table && after.cf.room === CODE && !after.cf.dead && after.cf.status !== 'stopped' && before.ls['arcanetable_codm_v1'] === after.ls['arcanetable_codm_v1'] && before.ls['arcanetable_room_players_v1'] === after.ls['arcanetable_room_players_v1'], 'all kept', `lost=${lostKeys.join(',')} changed=${changedKeys} toks=${after.toks.length}/${before.toks.length} sets=${after.sets} fs=${after.fsv} cf=${JSON.stringify(after.cf)} keys=${Object.keys(before.ls).length}→${Object.keys(after.ls).length}`, { severity: 'Critical' });
  // The new DM hosts the same code; the player still on the old build comes back as Esk, still Co-DM
  await dm.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), CODE);
  await dm.waitForFunction(() => window.__T.OnlineRoom.connections.length >= 1, null, { timeout: 60000 }).catch(() => {});
  await wait(dm, 3000);
  const a2 = await connBy(dm, 'Esk'); const aPill2 = await pill(A);
  const aToks = await A.evaluate(() => window.__T.State.tokens.map(t => t.name));
  // A Co-DM action from the old page is accepted by the new DM: damage on the hero Esk
  const hp0 = await dm.evaluate(() => window.__T.State.tokens.find(t => t.name === 'Esk').hp);
  await A.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.name === 'Esk'); T.SyncManager.sendPlayerAction({ kind: 'codm-hp', tokenId: t.id, amount: 3, dir: 'damage' }); }); await wait(dm, 1200);
  const hp1 = await dm.evaluate(() => window.__T.State.tokens.find(t => t.name === 'Esk').hp);
  L.check('B9-U2', 'Mixed', 'A player page still on the old build reconnects to the DM on the new build: same name, still Co-DM, gets the map, and its Co-DM damage applies', a2 && a2.name.startsWith('Esk') && a2.coDm && /Esk/.test(aPill2) && aToks.includes('Esk') && hp1 === hp0 - 3, 'Esk, Co-DM, -3', `before=${JSON.stringify(before.a)} after=${JSON.stringify(a2)} pill=${aPill2} toks=${aToks.length} hp ${hp0}→${hp1}`, { severity: 'Critical' });
  // The player's page updates too: its device keeps the link and the Co-DM secret
  errs.push(...A.__errs);
  await go(A, NEW, '#room=' + CODE); await wait(A, 5000);
  const aLs2 = await rawLs(A); const a3 = await connBy(dm, 'Esk'); const nameWin = await A.evaluate(() => document.getElementById('rp-name-modal')?.classList.contains('visible'));
  const aLost = Object.keys(before.aLs).filter(k => !(k in aLs2) || (/codm_secret|room_link|room_device/.test(k) && before.aLs[k] !== aLs2[k]));
  L.check('B9-U3', 'Upgrade', 'The player\'s device on the new build keeps its device id, hero link and Co-DM secret: back as Esk, still Co-DM, no name window', aLost.length === 0 && a3 && a3.name.startsWith('Esk') && a3.coDm && !nameWin && /Esk/.test(await pill(A)), 'Esk, Co-DM', `lost=${aLost} conn=${JSON.stringify(a3)} nameWindow=${nameWin}`, { severity: 'Critical' });
  // The Herobinder table still works on the new build: a hero joins and the panel says Herobinder
  await ctl('join', { hero: 'h_brin' }); await wait(dm, 5000);
  const brin = await dm.evaluate(() => { const t = window.__T.State.tokens.find(t => t.cfHero === 'h_brin'); return t ? t.name : null; });
  L.check('B9-U4', 'Upgrade', 'The table made on the old build still links heroes on the new one (a hero joins and gets a token)', Boolean(brin), 'token', String(brin));

  // ---------- T1: text, at every width ----------
  const report = {};
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(dm, 800);
  const dmHost = await visibleText(dm);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === 'h_brin'); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.UI.renderInspector(); }); await wait(dm, 500);
  const dmInsp = await visibleText(dm);
  report.dm = hits(dmHost + dmInsp);
  const tvCtx = await L.newContext(b); const tv = await openPage(tvCtx, NEW, '#player', 'TV'); report.tv = hits(await visibleText(tv));
  const ctxR = await L.newContext(b, { nameWindow: true }); const R = await openPage(ctxR, NEW, '#room=' + CODE, 'R');
  await R.waitForSelector('#rp-name-modal.visible', { timeout: 15000 }).catch(() => {});
  report.room = hits(await visibleText(R));
  const titles = { dm: await dm.title(), tv: await tv.title(), room: await R.title() };
  const chat = await dm.evaluate(() => (window.__T.TableChat.entries || []).map(m => [m.text, m.message, m.body].filter(Boolean).join(' ') || JSON.stringify(m)).join('\n'));
  report.chat = hits(chat);
  L.check('B9-T1', 'Text', 'No old name in what people see or hear: DM page (Online Room window with the Herobinder panel, a linked hero\'s inspector), Player TV, Room page with the name window, page titles, chat', Object.values(report).every(x => x.length === 0) && /^Dungeonbinder/.test(titles.dm) && /^Dungeonbinder/.test(titles.tv) && /^Dungeonbinder/.test(titles.room) && /Herobinder/.test(dmHost) && /Herobinder/.test(chat), 'none', `${JSON.stringify(report)} titles=${JSON.stringify(titles)}`, { severity: 'High' });

  // ---------- W1: the longer names fit ----------
  // The header name is drawn from 1100 px up (hidden below, as before the rename)
  const widths = [320, 390, 768, 1100, 1200, 1440]; const fit = [];
  for (const w of widths) {
    for (const [p, tag] of [[dm, 'dm'], [R, 'room']]) {
      await p.setViewportSize({ width: w, height: w < 768 ? 800 : 900 }); await wait(p, 400);
      if (tag === 'dm') {
        const brand = await p.evaluate(() => { const s = document.querySelector('.brand span'); const r = s.getBoundingClientRect(); const cs = getComputedStyle(s); return { shown: r.width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden', clip: s.scrollWidth > s.clientWidth + 1, right: r.right, vw: innerWidth, docW: document.documentElement.scrollWidth, text: s.textContent }; });
        await L.shot(p, `b9-header-${w}`);
        await p.evaluate(() => window.__T.UI.showToast("Can't reach Herobinder. Check the connection and try again.")); await wait(p, 300);
        const toast = await p.evaluate(() => { const r = document.getElementById('toast').getBoundingClientRect(); return { l: r.left, r: r.right, vw: innerWidth }; });
        await L.shot(p, `b9-toast-${w}`);
        await p.evaluate(() => window.__T.OnlineRoom.openModal('host')); await wait(p, 600);
        const panel = await p.evaluate(() => { const el = document.getElementById('cf-room-panel'); if (!el) return null; const r = el.getBoundingClientRect(); const over = [...el.querySelectorAll('*')].filter(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'auto' && getComputedStyle(x).overflowX !== 'scroll' && x.clientWidth > 0 && !['INPUT', 'SELECT', 'TEXTAREA'].includes(x.tagName)).map(x => x.className || x.tagName); const head = el.querySelector('.cf-panel-head'); const hr = head.getBoundingClientRect(); return { l: r.left, r: r.right, vw: innerWidth, over, headRight: hr.right, headText: head.textContent }; });
        await p.evaluate(() => document.getElementById('cf-room-panel')?.scrollIntoView({ block: 'start' })); await wait(p, 200);
        await L.shot(p, `b9-invite-${w}`);
        await p.evaluate(() => window.__T.OnlineRoom.closeModal());
        const ok = (w >= 1100 ? (brand.shown && brand.text === 'Dungeonbinder') : true) && (!brand.shown || (!brand.clip && brand.right <= brand.vw)) && brand.docW <= brand.vw && toast.l >= 0 && toast.r <= toast.vw && panel && panel.l >= 0 && panel.r <= panel.vw + 0.5 && panel.over.length === 0 && panel.headRight <= panel.r + 0.5;
        fit.push({ w, tag, ok, brand, toast, panel });
      } else {
        const nm = await p.evaluate(() => { const m = document.querySelector('#rp-name-modal .modal, #rp-name-modal > div') || document.getElementById('rp-name-modal'); const r = m.getBoundingClientRect(); const note = document.querySelector('#rp-name-modal .rp-note'); const nr = note ? note.getBoundingClientRect() : null; return { l: r.left, r: r.right, vw: innerWidth, docW: document.documentElement.scrollWidth, noteR: nr && nr.right, noteText: note && note.textContent }; });
        await L.shot(p, `b9-namewindow-${w}`);
        fit.push({ w, tag, ok: nm.l >= 0 && nm.r <= nm.vw + 0.5 && nm.docW <= nm.vw && (!nm.noteR || nm.noteR <= nm.vw), nm });
      }
    }
  }
  L.check('B9-W1', 'Layout', 'At 320, 390, 768, 1100, 1200 and 1440 px the header name (shown from 1100 px), a Herobinder toast, the Online Room window\'s Herobinder panel and the Room name window fit, with no sideways scroll', fit.every(f => f.ok), 'all fit', JSON.stringify(fit.filter(f => !f.ok)).slice(0, 900) || 'ok');
  errs.push(...dm.__errs, ...A.__errs, ...tv.__errs, ...R.__errs);
  await ctxR.close(); await tvCtx.close(); await ctxA.close(); await ctxDm.close();

  // ---------- M1: a new player page with an old DM ----------
  const ctxO = await L.newContext(b);
  const od = await openPage(ctxO, OLD, '', 'oldDM2');
  await od.evaluate((c) => window.__T.OnlineRoom.hostRoom(c), 'OLDD-4821-K7QM'); await wait(od, 1200);
  const ctxB = await L.newContext(b, { nameWindow: true }); const B = await openPage(ctxB, NEW, '#room=OLDD-4821-K7QM', 'newB');
  await typeName(B, 'Fen');
  await makeCoDm(od, 'Fen');
  const bc = await connBy(od, 'Fen'); const bPill = await pill(B); const bToks = await B.evaluate(() => window.__T.State.tokens.map(t => t.name));
  const f0 = await od.evaluate(() => window.__T.State.tokens.find(t => t.name === 'Fen').hp);
  await B.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.name === 'Fen'); T.SyncManager.sendPlayerAction({ kind: 'codm-hp', tokenId: t.id, amount: 2, dir: 'damage' }); }); await wait(od, 1200);
  const f1 = await od.evaluate(() => window.__T.State.tokens.find(t => t.name === 'Fen').hp);
  L.check('B9-M1', 'Mixed', 'A player page on the new build joins a DM still on the old one: names itself, gets a token and the map, becomes Co-DM and its damage applies', bc && bc.name.startsWith('Fen') && bc.coDm && /Fen/.test(bPill) && bToks.includes('Fen') && f1 === f0 - 2, 'Fen, Co-DM, -2', `conn=${JSON.stringify(bc)} pill=${bPill} toks=${bToks.length} hp ${f0}→${f1}`, { severity: 'Critical' });

  // ---------- F1–F3: files ----------
  await od.evaluate(() => { const T = window.__T; T.State.tokens[0].name = 'Old File Hero'; });
  await addSet(od, 'Old Crypt Set');
  const oCamp = await saveCampaign(od), oScene = await saveScene(od), oSets = await saveSets(od);
  const ctxN = await L.newContext(b); const nd = await openPage(ctxN, NEW, '', 'newDM3');
  await loadFile(nd, oCamp.path); const tc = await tokNames(nd);
  const sc = await nd.evaluate(() => window.__T.SceneManager.scenes.length);
  await loadFile(nd, oScene.path); const ts = await tokNames(nd);
  await loadFile(nd, oSets.path); const ss = await setNames(nd);
  L.check('B9-F1', 'Files', 'Campaign, scene and monster set files saved by the old build open in the new one', /^arcanetable-campaign\.json$/.test(oCamp.name) && /^arcanetable-monster-sets\.json$/.test(oSets.name) && tc.includes('Old File Hero') && sc >= 1 && ts.includes('Old File Hero') && ss.includes('Old Crypt Set'), 'all open', `names=${oCamp.name},${oScene.name},${oSets.name} campaignToks=${tc.includes('Old File Hero')} scenes=${sc} sceneToks=${ts.includes('Old File Hero')} sets=${ss}`, { severity: 'Critical' });
  await nd.evaluate(() => { window.__T.State.tokens[0].name = 'New File Hero'; });
  await addSet(nd, 'New Crypt Set');
  const nCamp = await saveCampaign(nd), nScene = await saveScene(nd), nSets = await saveSets(nd);
  L.check('B9-F2', 'Files', 'The new build names its downloads dungeonbinder-campaign.json and dungeonbinder-monster-sets.json; the files keep the old markers inside', nCamp.name === 'dungeonbinder-campaign.json' && nSets.name === 'dungeonbinder-monster-sets.json' && /-session\.json$/.test(nScene.name) && nCamp.json.app === oCamp.json.app && nSets.json.app === oSets.json.app && nScene.json.app === oScene.json.app, 'new names, same markers', `${nCamp.name} ${nSets.name} ${nScene.name} app=${nCamp.json.app}|${nSets.json.app}|${nScene.json.app}`);
  const ctxO2 = await L.newContext(b); const od2 = await openPage(ctxO2, OLD, '', 'oldDM3');
  await loadFile(od2, nCamp.path); const oc = await tokNames(od2);
  await loadFile(od2, nScene.path); const os = await tokNames(od2);
  await loadFile(od2, nSets.path); const oss = await setNames(od2);
  L.check('B9-F3', 'Files', 'Files saved by the new build open in the old one (campaign, scene, monster sets)', oc.includes('New File Hero') && os.includes('New File Hero') && oss.includes('New Crypt Set'), 'all open', `campaign=${oc.includes('New File Hero')} scene=${os.includes('New File Hero')} sets=${oss}`);
  errs.push(...od.__errs, ...B.__errs, ...nd.__errs, ...od2.__errs);
  L.check('B9-E', 'Errors', 'No page errors on any page (old or new)', errs.length === 0, 'none', errs.slice(0, 5).join(' | '));
  L.save('b9');
  await b.close();
})().catch(e => { console.error(e); L.save('b9'); process.exit(1); });
