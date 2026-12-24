// CharForge link B1: linked hero tokens keep their link through scenes, imports and autosave,
// share one HP across scenes, lose the link when copied, and never reach players.
const L = require('./lib.js');
process.env.APP = process.env.APP || 'app-cf.html';
const FORBIDDEN = ['cfHero', 'tempHp', 'ward', 'ac', 'speed'];
const findForbidden = (obj, path = '$', out = []) => {
  if (Array.isArray(obj)) obj.forEach((v, i) => findForbidden(v, `${path}[${i}]`, out));
  else if (obj && typeof obj === 'object') for (const k of Object.keys(obj)) {
    if (FORBIDDEN.includes(k) && /tokens\[\d+\]$/.test(path)) out.push(`${path}.${k}`);
    findForbidden(obj[k], `${path}.${k}`, out);
  }
  return out;
};
(async () => {
  L.setPass('cflink');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const BASE = 'http://127.0.0.1:8765/' + process.env.APP;
  const dm = await ctx.newPage(); dm.__errs = [];
  dm.on('pageerror', e => dm.__errs.push('DM ' + e.message));
  await dm.goto(BASE); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700);
  // Setup: a linked hero on the live scene, a second scene holding another token of the same hero
  const ids = await dm.evaluate(async () => {
    const T = window.__T; T.CharForge.key = 'test-key';
    const hero = T.TokenManager.createToken({ type: 'player', name: 'Brin', x: 400, y: 400, hp: 30, maxHp: 30, cfHero: 'hero_brin', tempHp: 5, ward: 2, ac: 16, speed: 30 });
    T.SceneManager.setLiveScene(T.SceneManager.activeSceneId);
    const liveId = T.SceneManager.activeSceneId;
    T.SceneManager.captureCurrentIntoActive();
    await T.SceneManager.createNewScene();
    const prepId = T.SceneManager.activeSceneId;
    T.TokenManager.createToken({ type: 'player', name: 'Brin', x: 300, y: 300, hp: 30, maxHp: 30, cfHero: 'hero_brin' });
    T.SceneManager.captureCurrentIntoActive();
    await T.SceneManager.switchToScene(liveId);
    return { hero: hero.id, liveId, prepId };
  });
  // L1: the link survives a scene switch (import through importFromObject)
  const l1 = await dm.evaluate((id) => { const t = window.__T.TokenManager.getById(id); return t && [t.cfHero, t.tempHp, t.ward, t.ac, t.speed].join(','); }, ids.hero);
  L.check('CF-L1', 'Hero link', 'Link, temp, ward, AC and speed survive a scene switch', l1 === 'hero_brin,5,2,16,30', 'hero_brin,5,2,16,30', l1);
  // L2: export → import keeps the link and validates bad values
  const l2 = await dm.evaluate(async () => {
    const T = window.__T; const snap = JSON.parse(JSON.stringify(T.SessionManager.serialize({ includeMap: false, includeFog: false })));
    snap.tokens.push({ ...snap.tokens[0], id: 'bad1', cfHero: '<script>', tempHp: -5, ac: 'x' });
    await T.SessionManager.importFromObject(snap);
    const ok = T.State.tokens.find(t => t.cfHero === 'hero_brin'); const bad = T.State.tokens.find(t => t.id === 'bad1');
    return `${ok ? ok.tempHp + '/' + ok.ac : 'lost'} bad=${bad.cfHero},${bad.tempHp},${bad.ac}`;
  });
  L.check('CF-L2', 'Hero link', 'Import keeps the link and rejects invalid hero fields', l2 === '5/16 bad=null,0,null', '5/16 bad=null,0,null', l2);
  // L3: autosave restore keeps the link
  const l3 = await dm.evaluate(async () => {
    const T = window.__T; await T.AutosaveManager.saveNow(); const rec = await T.AutosaveManager.load();
    const json = JSON.stringify(rec); return { linked: /hero_brin/.test(json), key: /test-key/.test(json) };
  });
  L.check('CF-L3', 'Hero link', 'Autosave keeps the hero link but never the table key', l3.linked && !l3.key, 'linked, no key', JSON.stringify(l3));
  await dm.evaluate(async (ids) => { const T = window.__T; await T.SceneManager.switchToScene(ids.liveId); }, ids);
  // Player TV + Online Room
  const [tv] = await Promise.all([ctx.waitForEvent('page'), dm.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  await tv.waitForFunction(() => window.__T && window.__T.State); await tv.waitForTimeout(2000);
  await dm.evaluate(() => window.__T.OnlineRoom.hostRoom('CFTEST'));
  await dm.waitForTimeout(800);
  const ctxB = await L.newContext(b);
  const room = await ctxB.newPage(); await room.goto(BASE + '#room=CFTEST');
  await room.waitForFunction(() => window.__T && window.__T.State); await room.waitForTimeout(2500);
  // L4: one HP across scenes, applied while the DM is prepping another scene
  await dm.evaluate(async (ids) => { await window.__T.SceneManager.switchToScene(ids.prepId); }, ids);
  const l4 = await dm.evaluate((ids) => {
    const T = window.__T; T.CharForge.applyHero('hero_brin', { hp: 17, tempHp: 0, ward: 0, ac: 17, speed: 25, maxHp: 32 });
    const here = T.State.tokens.find(t => t.cfHero === 'hero_brin');
    const live = T.SceneManager.scenes.find(s => s.id === ids.liveId).snapshot.tokens.find(t => t.cfHero === 'hero_brin');
    return `${here.hp}/${here.maxHp} live=${live.hp}/${live.maxHp}`;
  }, ids);
  await tv.waitForTimeout(1200);
  const tvHp = await tv.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Brin'); return t ? `${t.hp}/${t.maxHp}` : 'missing'; });
  const roomHp = await room.evaluate(() => { const t = window.__T.State.tokens.find(t => t.name === 'Brin'); return t ? `${t.hp}/${t.maxHp}` : 'missing'; });
  L.check('CF-L4', 'Hero link', 'One HP in every scene; TV and Room update while the DM preps', l4 === '17/32 live=17/32' && tvHp === '17/32' && roomHp === '17/32', '17/32 everywhere', `${l4} tv=${tvHp} room=${roomHp}`);
  await dm.evaluate(async (ids) => { await window.__T.SceneManager.switchToScene(ids.liveId); }, ids);
  // L5: payloads to players carry none of the hero fields
  await dm.evaluate(() => window.__T.SyncManager.broadcastNow({ includeMap: true, includeFog: true }));
  await tv.waitForTimeout(1500); await room.waitForTimeout(1500);
  const rx = async (pg) => pg.evaluate(() => window.__rx.map(r => r.data));
  const leaks = [...findForbidden(await rx(tv)), ...findForbidden(await rx(room))];
  const tvTok = await tv.evaluate(() => JSON.stringify(window.__T.State.tokens.map(t => [t.cfHero, t.tempHp, t.ac])));
  L.check('CF-L5', 'Leak', 'TV and Room payloads contain no link, temp, ward, AC or speed', leaks.length === 0 && !/hero_brin/.test(tvTok), 'none', leaks.slice(0, 5).join(' ') || 'none');
  // L6: duplicate, copy, paste and the saved clipboard drop the link
  const l6 = await dm.evaluate((id) => {
    const T = window.__T; T.State.activeLayer = 'tokens'; T.SelectionManager.setSelection('tokens', [id]);
    T.SelectionManager.duplicateSelectedTokens();
    const dup = T.State.tokens.find(t => t.name === 'Brin (Copy)');
    T.SelectionManager.setSelection('tokens', [id]); T.TokenManager.copySelected();
    const raw = Object.keys(window.localStorage).filter(k => /token_clipboard/.test(k)).map(k => window.localStorage.getItem(k)).join('');
    const n = T.TokenManager.pasteClipboard();
    const pasted = T.State.tokens.slice(-1)[0];
    return `dup=${dup && dup.cfHero} clip=${/hero_brin/.test(raw)} paste=${n}:${pasted.cfHero},${pasted.tempHp},${pasted.ac}`;
  }, ids.hero);
  L.check('CF-L6', 'Hero link', 'Duplicate, copy, paste and the saved clipboard drop the link', l6 === 'dup=null clip=false paste=1:null,0,null', 'all null', l6);
  // L7: linked inspector: name read-only, max HP disabled, AC/speed shown; with no key: "Not linked" and editable
  const l7 = await dm.evaluate((id) => {
    const T = window.__T; T.State.activeLayer = 'tokens'; T.SelectionManager.setSelection('tokens', [id]); T.UI.renderInspector();
    const a = [document.getElementById('tok-name').readOnly, document.getElementById('tok-max-hp').disabled, /AC\s*17/.test(document.getElementById('tok-cf-info')?.textContent || '')];
    T.CharForge.key = null; T.UI.renderInspector();
    const b = [document.getElementById('tok-name').readOnly, document.getElementById('tok-max-hp').disabled, /Not linked/.test(document.getElementById('tok-cf-info')?.textContent || '')];
    T.CharForge.key = 'test-key';
    return JSON.stringify([a, b]);
  }, ids.hero);
  L.check('CF-L7', 'Inspector', 'Linked: name and max HP read-only, AC shown. No key: "Not linked", editable', l7 === '[[true,true,true],[false,false,true]]', '[[true,true,true],[false,false,true]]', l7);
  // L8: real keyboard: typing into a linked name does nothing
  await dm.click('#tok-name'); await dm.keyboard.type('XYZ'); await dm.waitForTimeout(100);
  const nm = await dm.evaluate((id) => window.__T.TokenManager.getById(id).name, ids.hero);
  L.check('CF-L8', 'Inspector', 'Typing into a linked token name changes nothing', nm === 'Brin', 'Brin', nm);
  const errs = [...dm.__errs];
  L.check('CF-L9', 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
  L.save('cflink');
  await b.close();
})();
