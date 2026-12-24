const L = require('./lib.js');
const { check, setPass, open, shot } = L;
setPass('1');
(async () => {
  const browser = await L.chromium.launch();
  const ctxA = await L.newContext(browser);
  const dm = await open(ctxA, '', 'DM');
  const pre = { hidden: 'CANARY_HIDTOK', fx: 'CANARY_HIDFX', prop: 'CANARY_HIDPROP', note: 'CANARY_DMNOTE', linkText: 'CANARY_LINKTEXT', url: 'canary-link.example', scenePath: 'canary/scenepath.json', whisper: 'CANARY_WHISPER', secretLog: 'CANARY_SECRETLOG', prepTok: 'CANARY_PREPTOK', prepScene: 'CANARY_PREPSCENE' };

  const ids = await dm.evaluate(async (pre) => {
    const T = window.__T; const W = T.State.map.width, H = T.State.map.height, c = T.State.grid.cellSize;
    const hid = T.TokenManager.createToken({ type: 'monster', name: pre.hidden, hidden: true, x: c * 2.5, y: c * 2.5, hp: 40, maxHp: 40 });
    const ogre = T.TokenManager.createToken({ type: 'monster', name: 'Ogre', x: c * 4.5, y: c * 2.5, hp: 137, maxHp: 200 });
    const hero = T.TokenManager.createToken({ type: 'player', name: 'QA Hero', x: c * 6.5, y: H - c * 1.5 });
    const hidHero = T.TokenManager.createToken({ type: 'player', name: 'Hidden Hero', hidden: true, x: c * 8.5, y: H - c * 1.5 });
    const sd = T.ObstacleManager.create({ type: 'door', x1: c * 10, y1: c * 1, x2: c * 11, y2: c * 1, secret: true });
    const cd = T.ObstacleManager.create({ type: 'door', x1: c * 12, y1: c * 1, x2: c * 13, y2: c * 1 });
    const cw = T.ObstacleManager.create({ type: 'wall', x1: c * 12, y1: c * 1, x2: c * 13, y2: c * 1 });
    const ld = T.ObstacleManager.create({ type: 'door', x1: c * 14, y1: c * 1, x2: c * 15, y2: c * 1, locked: true });
    for (const o of [sd, cd, cw, ld]) if (o && !T.State.obstacles.includes(o)) T.State.obstacles.push(o);
    if (sd) sd.secret = true; if (ld) ld.locked = true;
    const fx = T.EffectsManager.createEffect({ type: 'fire', x: c * 3, y: H - c * 3, hidden: true, label: pre.fx });
    const dmFx = T.EffectsManager.createEffect({ type: 'fire', x: c * 5, y: H - c * 3, hidden: false, label: 'Public fire' });
    const px = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>');
    const prop = T.PropManager.createProp({ name: pre.prop, imageUrl: px, x: c * 7, y: c * 5, hidden: true });
    const dmNote = T.EffectsManager.createAnnotation({ x: c * 3, y: c * 7, text: pre.note, visibleToPlayers: false });
    const link = T.EffectsManager.createAnnotation({ x: c * 6, y: c * 7, text: pre.linkText, linkType: 'url', linkTarget: 'https://' + pre.url + '/x' });
    const slink = T.EffectsManager.createAnnotation({ x: c * 9, y: c * 7, text: 'Scene link', linkType: 'scene', linkTarget: pre.scenePath });
    const pub = T.EffectsManager.createAnnotation({ x: c * 12, y: c * 7, text: 'PUBLIC_LABEL', visibleToPlayers: true });
    T.State.drawings.push({ id: 'drw_dmqa1', color: '#fff', width: 3, opacity: 1, points: [10, 10, 50, 50], author: 'dm' });
    T.TableChat.sendChatMessage(pre.whisper, { secret: true });
    T.TableChat.logEvent(pre.secretLog, { secret: true });
    T.InitiativeTracker.addTokens([hid, ogre, hero]);
    // prep scene with its own token, then back to LIVE
    const liveId = T.SceneManager.liveSceneId;
    await T.SceneManager.createNewScene();
    const prepId = T.SceneManager.activeSceneId;
    const ps = T.SceneManager.scenes.find(s => s.id === prepId); ps.name = pre.prepScene;
    T.TokenManager.createToken({ type: 'monster', name: pre.prepTok, x: c * 2.5, y: c * 2.5 });
    await T.SceneManager.switchToScene(liveId);
    T.FogEngine.markDirty(); T.Renderer.requestRender();
    return { hid: hid.id, ogre: ogre.id, hero: hero.id, hidHero: hidHero.id, sd: sd && sd.id, cd: cd && cd.id, ld: ld && ld.id, fx: fx.id, dmFx: dmFx.id, prop: prop && prop.id, dmNote: dmNote.id, pub: pub.id, live: liveId, prep: prepId, sdSecret: sd && sd.secret, cdCovered: cd && T.ObstacleManager.isCoveredByWall(cd) };
  }, pre);
  console.log('setup', JSON.stringify(ids));

  // ---- a) Player TV pop-out (same browser profile, BroadcastChannel/postMessage)
  const pop = await open(ctxA, '#player', 'PopOut');
  await pop.waitForTimeout(1500);
  // ---- b) Online room (separate browser profile: only the fake PeerJS link connects it)
  await dm.evaluate(() => window.__T.OnlineRoom.hostRoom('QATEST'));
  await dm.waitForTimeout(800);
  const roomCode = await dm.evaluate(() => [window.__T.OnlineRoom.roomCode, window.__T.OnlineRoom.status]);
  const ctxB = await L.newContext(browser);
  const room = await open(ctxB, '#room=' + roomCode[0], 'Room');
  await room.waitForTimeout(2500);
  const roomStatus = await room.evaluate(() => [window.__T.OnlineRoom.status, window.__T.State.viewMode]);
  const conns = await dm.evaluate(() => window.__T.OnlineRoom.connections.length);
  check('P1-00', 'Sync harness', 'Online room connects via fake PeerJS (host ' + roomCode.join('/') + ')', roomStatus[0] === 'connected' && conns === 1, 'room player connected', `room=${roomStatus}, dmConnections=${conns}`, { severity: 'High', source: 'harness' });

  // ---- incremental events after both players joined
  // DM edits visible monster HP through the inspector -5 button (real click)
  await dm.evaluate((id) => { const T = window.__T; T.UI.setLayer('tokens', { openInspector: true }); T.SelectionManager.setSelection('tokens', [id]); T.UI.renderInspector(); }, ids.ogre);
  await dm.waitForTimeout(200);
  await dm.click('[data-hp-delta="-5"]');
  await dm.evaluate((id) => { const T = window.__T; T.SelectionManager.setSelection('tokens', [id]); T.UI.renderInspector(); }, ids.hid);
  await dm.waitForTimeout(200);
  await dm.click('[data-hp-delta="-5"]');
  await dm.evaluate(() => { const T = window.__T; T.TableChat.sendChatMessage('PUBLIC_HELLO'); T.SyncManager.broadcastNow({ includeMap: true, includeFog: true }); T.InitiativeTracker.sync && T.InitiativeTracker.sync(); });
  await dm.waitForTimeout(2000);

  for (const [label, pg] of [['PopOut', pop], ['Room', room]]) {
    const rx = await pg.evaluate(() => JSON.stringify(window.__rx));
    const ann = await pg.evaluate(() => window.__T.State.annotations.map(n => n.text));
    const gotPublic = rx.includes('PUBLIC_LABEL') && rx.includes('PUBLIC_HELLO') && rx.includes('QA Hero');
    check(`P1-${label}-ctl`, 'Leak/' + label, 'Positive control: player receives public label, public chat, player token', gotPublic, 'received', `public=${gotPublic}, annotations=${JSON.stringify(ann)}`, { severity: 'High', source: 'harness' });
    const absent = (k, name, sev = 'Critical') => {
      const hit = rx.includes(pre[k]);
      check(`P1-${label}-${k}`, 'Leak/' + label, `${name} never reaches player`, !hit, 'absent from all received messages', hit ? `FOUND "${pre[k]}" in player traffic` : 'absent', { severity: sev, source: 'product rule (DM-only)' });
    };
    absent('hidden', 'Hidden token');
    absent('fx', 'Hidden ground effect');
    absent('prop', 'Hidden prop');
    absent('note', 'DM-only label');
    absent('linkText', 'Hyperlink label text');
    absent('url', 'Hyperlink URL');
    absent('scenePath', 'Scene-link .json path');
    absent('whisper', 'DM whisper chat');
    absent('secretLog', 'Secret activity-log event');
    absent('prepTok', 'Token in non-LIVE prep scene');
    absent('prepScene', 'Non-LIVE prep scene name', 'Medium');
    // monster HP in state payloads
    const hpInfo = await pg.evaluate((id) => {
      const out = [];
      for (const r of window.__rx) { const d = r.data; const p = d && (d.payload || (d.type === 'dm-state' && d)); if (p && Array.isArray(p.tokens)) { const t = p.tokens.find(x => x.id === id); if (t) out.push(`${t.hp}/${t.maxHp}`); } }
      const t = window.__T.State.tokens.find(x => x.id === id); if (t) out.push(`${t.hp}/${t.maxHp}`);
      return [...new Set(out)];
    }, ids.ogre);
    check(`P1-${label}-hpPayload`, 'Leak/' + label, 'Monster HP in state payload is a % (not 137/200)', hpInfo.length > 0 && hpInfo.every(s => s.endsWith('/100')), 'hp as percentage, maxHp 100', JSON.stringify(hpInfo), { severity: 'Critical', source: 'code comment "without leaking exact DM HP numbers"' });
    const hpLog = (rx.match(/Ogre took[^"]*/g) || []);
    check(`P1-${label}-hpLog`, 'Leak/' + label, 'Activity log for visible monster HP change shows a health state, not exact HP', hpLog.length > 0 && !hpLog.some(s => /\d+\/\d+ HP/.test(s)) && hpLog.some(s => /\((Healthy|Bloodied)\)/.test(s)), 'e.g. "Ogre took 5 damage (Healthy)"', hpLog.length ? hpLog[0] : 'no log entry received', { severity: 'Critical', source: 'code comment "without leaking exact DM HP numbers" (sanitizePayloadForPlayers)' });
    const doors = await pg.evaluate((ids) => { const o = window.__T.State.obstacles; const f = id => { const x = o.find(q => q.id === id); return x ? `${x.type}/secret=${!!x.secret}` : 'missing'; }; return { sd: f(ids.sd), cd: f(ids.cd) }; }, ids);
    check(`P1-${label}-door`, 'Leak/' + label, 'Secret door and wall-covered door arrive as plain walls', doors.sd === 'wall/secret=false' && doors.cd === 'wall/secret=false', 'type wall, no secret flag', JSON.stringify(doors), { severity: 'Critical', source: 'QA prompt / code comment' });
    const initNames = await pg.evaluate(() => (window.__T.InitiativeTracker.entries || window.__T.State.initiative?.entries || []).map(e => e.name || e.tokenId));
    check(`P1-${label}-init`, 'Leak/' + label, 'Initiative tracker omits hidden token', !JSON.stringify(initNames).includes(pre.hidden) && !rx.includes(ids.hid), 'hidden token id/name absent', `entries=${JSON.stringify(initNames)}, hiddenIdInTraffic=${rx.includes(ids.hid)}`, { severity: 'Critical', source: 'product rule' });
    // map image / fog: full map image is transmitted, fog applied client-side
    const mapData = await pg.evaluate(() => { for (const r of window.__rx) { const p = r.data && r.data.payload; if (p && p.map && p.map.dataUrl) return p.map.dataUrl.length; } return 0; });
    check(`P1-${label}-mapimg`, 'Leak/' + label, 'Unexplored map areas: is the full map image sent to players?', true, 'UNKNOWN: spec does not say', mapData ? `full map image sent (${mapData} chars); fog is applied on the player side` : 'sample map is generated locally (no image sent); uploaded maps send the full image (code: serialize includeMap)', { status: 'Unknown', severity: 'Medium', source: 'UNKNOWN' });
    // export controls on player clients
    const exp = await pg.evaluate(() => ['btn-campaign-menu', 'btn-export-json', 'btn-menu-save-campaign', 'btn-import-scene-tab', 'btn-import-json'].map(id => { const el = document.getElementById(id); if (!el) return `${id}:absent`; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return `${id}:${(r.width > 0 && r.height > 0 && cs.visibility !== 'hidden') ? 'VISIBLE' : 'hidden'}`; }));
    check(`P1-${label}-export`, 'Leak/' + label, 'No export/save/import controls reachable on player client', !exp.some(s => s.includes('VISIBLE')), 'all hidden', exp.join(', '), { severity: 'High', source: 'product rule (exports are DM-only)' });
    await pg.keyboard.press('s'); await pg.keyboard.press('Control+s').catch(() => {});
    await pg.waitForTimeout(300);
  }
  await shot(dm, 'p1-dm'); await shot(pop, 'p1-popout'); await shot(room, 'p1-room');

  // ---- c) Exports from DM contain DM data (expected) and player clients cannot export
  const dmExport = await dm.evaluate(() => JSON.stringify(window.__T.SessionManager.serialize({ includeMap: true, includeFog: true })));
  check('P1-export-dm', 'Leak/Export', 'DM export contains DM-only data (expected for a DM-only file)', dmExport.includes(pre.hidden) && dmExport.includes(pre.note), 'contains DM data', `hidden=${dmExport.includes(pre.hidden)}, note=${dmExport.includes(pre.note)}`, { severity: 'Low', source: 'product rule' });

  // ---- Reverse direction: forged player actions from the online-room player
  const send = (a) => room.evaluate((a) => window.__T.SyncManager.sendPlayerAction(a), a);
  const dmState = () => dm.evaluate((ids) => { const T = window.__T; const g = id => T.TokenManager.getById(id); const n = T.EffectsManager.getAnnotationById(ids.pub); return {
    ogre: [g(ids.ogre).x, g(ids.ogre).y, g(ids.ogre).statuses.join()], hidHero: [g(ids.hidHero).x, g(ids.hidHero).y],
    sd: T.ObstacleManager.getById(ids.sd)?.open, ld: T.ObstacleManager.getById(ids.ld)?.open, cd: T.ObstacleManager.getById(ids.cd)?.open,
    pubText: n && n.text, pubX: n && n.x, pubCount: T.State.annotations.filter(a => a.id === ids.pub).length, dmNote: !!T.EffectsManager.getAnnotationById(ids.dmNote),
    dmFx: !!T.EffectsManager.getEffectById(ids.dmFx), hidFx: !!T.EffectsManager.getEffectById(ids.fx), dmStroke: T.State.drawings.some(d => d.id === 'drw_dmqa1') }; }, ids);
  const before = await dmState();
  await send({ kind: 'move-token', tokenId: ids.ogre, x: 100, y: 100 });
  await send({ kind: 'move-token', tokenId: ids.hidHero, x: 100, y: 100 });
  await send({ kind: 'toggle-portal', obstacleId: ids.sd, open: true });
  await send({ kind: 'toggle-portal', obstacleId: ids.ld, open: true });
  await send({ kind: 'toggle-portal', obstacleId: ids.cd, open: true });
  await send({ kind: 'toggle-status', tokenId: ids.ogre, status: 'prone' });
  await send({ kind: 'delete-note', id: ids.dmNote });
  await send({ kind: 'delete-note', id: ids.pub });
  await send({ kind: 'move-note', id: ids.pub, x: 5, y: 5 });
  await send({ kind: 'delete-effect', id: ids.dmFx });
  await send({ kind: 'delete-effect', id: ids.fx });
  await send({ kind: 'move-effect', id: ids.fx, x: 5, y: 5 });
  await send({ kind: 'clear-effects' });
  await send({ kind: 'clear-strokes' });
  await send({ kind: 'update-note', id: ids.dmNote, text: 'HACKED_HIDDEN' });
  await dm.waitForTimeout(800);
  let after = await dmState();
  const same = (k) => JSON.stringify(before[k]) === JSON.stringify(after[k]);
  check('P1-R01', 'Reverse', 'Player cannot move a monster token', same('ogre'), 'unchanged', JSON.stringify([before.ogre, after.ogre]), { severity: 'Critical', source: 'code (player-action guard)' });
  check('P1-R02', 'Reverse', 'Player cannot move a hidden player token', same('hidHero'), 'unchanged', JSON.stringify([before.hidHero, after.hidHero]), { severity: 'Critical', source: 'product rule' });
  check('P1-R03', 'Reverse', 'Player cannot open secret / locked / wall-covered doors', !after.sd && !after.ld && !after.cd, 'all closed', JSON.stringify({ sd: after.sd, ld: after.ld, cd: after.cd }), { severity: 'Critical', source: 'code (toggle-portal guard)' });
  check('P1-R04', 'Reverse', 'Player cannot change monster statuses', after.ogre[2] === before.ogre[2], 'unchanged', after.ogre[2] || '(none)', { severity: 'High', source: 'code' });
  check('P1-R05', 'Reverse', 'Player cannot delete/move DM labels, effects (incl. hidden) or DM drawings', after.dmNote && after.pubCount === 1 && after.pubX === before.pubX && after.dmFx && after.hidFx && after.dmStroke, 'all DM objects intact', JSON.stringify(after), { severity: 'Critical', source: 'code (author guards)' });
  const dmLog = await dm.evaluate(() => window.__T.TableChat.entries.filter(e => /^Ogre took/.test(e.text)).map(e => e.text));
  check('P1-hpLog-dm', 'HP log', 'DM\'s own log still shows exact monster HP', dmLog.some(t => /132\/200 HP/.test(t)), 'Ogre took 5 damage (132/200 HP)', JSON.stringify(dmLog), { severity: 'Medium', source: 'user decision (DM keeps exact numbers)' });
  const hackedHidden = await dm.evaluate((id) => window.__T.EffectsManager.getAnnotationById(id).text, ids.dmNote);
  check('P1-R06', 'Reverse', 'Player cannot edit a DM-only label', hackedHidden === pre.note, 'unchanged', hackedHidden, { severity: 'Critical', source: 'code' });
  // Player edits the DM's PUBLIC label (protocol + real UI)
  await send({ kind: 'update-note', id: ids.pub, text: 'EDITED_BY_PLAYER' });
  await dm.waitForTimeout(500);
  const pubAfter = await dm.evaluate((id) => window.__T.EffectsManager.getAnnotationById(id).text, ids.pub);
  const ppos = await room.evaluate((id) => { const T = window.__T; const n = T.EffectsManager.getAnnotationById(id); if (!n) return null; T.UI.setTool('select'); const s = T.Coords.worldToScreen(n.x, n.y); const r = document.querySelector('.viewport').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, ids.pub);
  let uiEditor = 'label not on player map';
  if (ppos) { await room.mouse.dblclick(ppos.x, ppos.y); await room.waitForTimeout(300); uiEditor = await room.evaluate(() => document.getElementById('note-editor-modal').classList.contains('visible') ? 'editor OPENS for DM label' : 'editor does not open'); await room.keyboard.press('Escape'); }
  check('P1-R07', 'Reverse', 'Player cannot edit the DM\'s player-visible label (protocol or double-click)', pubAfter === 'PUBLIC_LABEL' && uiEditor === 'editor does not open', 'text unchanged; editor does not open', `protocol: DM label text is "${pubAfter}"; UI: ${uiEditor}`, { severity: 'High', source: 'user decision (players edit only their own labels)' });
  await send({ kind: 'add-note', note: { id: 'nt_playerown1', x: 300, y: 300, text: 'MINE' } });
  await dm.waitForTimeout(400);
  await send({ kind: 'update-note', id: 'nt_playerown1', text: 'MINE_EDITED' });
  await dm.waitForTimeout(400);
  const own = await dm.evaluate(() => window.__T.EffectsManager.getAnnotationById('nt_playerown1')?.text);
  check('P1-R07b', 'Reverse', 'Player can still edit their own label', own === 'MINE_EDITED', 'MINE_EDITED', String(own), { severity: 'High', source: 'existing behaviour' });
  // duplicate id injection
  await send({ kind: 'add-note', note: { id: ids.pub, x: 50, y: 50, text: 'DUP' } });
  await send({ kind: 'add-effect', effect: { id: ids.dmFx, type: 'fire', x: 50, y: 50 } });
  await dm.waitForTimeout(500);
  const dup = await dm.evaluate((ids) => ({ notes: window.__T.State.annotations.filter(a => a.id === ids.pub).length, fx: window.__T.State.groundEffects.filter(f => f.id === ids.dmFx).length }), ids);
  check('P1-R08', 'Reverse', 'Player-supplied ids cannot duplicate existing DM object ids', dup.notes === 1 && dup.fx === 1, 'ids unique', JSON.stringify(dup), { severity: 'Medium', source: 'data integrity (ids must be unique)' });
  // wall collision on player move
  const wallTest = await dm.evaluate((id) => { const T = window.__T; const t = T.TokenManager.getById(id); const c = T.State.grid.cellSize; const w = T.ObstacleManager.create({ type: 'wall', x1: t.x + c, y1: t.y - c * 2, x2: t.x + c, y2: t.y + c * 2 }); if (w && !T.State.obstacles.includes(w)) T.State.obstacles.push(w); return { x: t.x, y: t.y, wallX: t.x + c }; }, ids.hero);
  await send({ kind: 'move-token', tokenId: ids.hero, x: wallTest.x + 280, y: wallTest.y });
  await dm.waitForTimeout(600);
  const heroX = await dm.evaluate((id) => window.__T.TokenManager.getById(id).x, ids.hero);
  check('P1-R09', 'Reverse', 'Player move request through a wall is stopped at the wall', heroX < wallTest.wallX, `x < ${wallTest.wallX}`, `x=${heroX}`, { severity: 'Critical', source: 'code comment "prevent wall-teleporting"' });

  const errs = [...dm.__errs, ...pop.__errs, ...room.__errs];
  const net = [...dm.__net, ...pop.__net, ...room.__net];
  check('P1-errors', 'Console', 'No uncaught errors / console errors on DM, pop-out and room pages', errs.length === 0, 'none', errs.slice(0, 5).join(' | ') || 'none', { severity: 'Medium', source: 'QA prompt' });
  check('P1-network', 'Network', 'No unexpected external requests', net.length === 0, 'none (PeerJS faked)', net.slice(0, 5).join(' | ') || 'none', { severity: 'Low', source: 'QA prompt' });
  L.save('pass1');
  await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); L.save('pass1'); process.exit(1); });
