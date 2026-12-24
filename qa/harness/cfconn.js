// CharForge link B2: connection. Reads, retries, the saved queue of unsent changes, and
// no calls from the Player TV or Online Room. Runs against cf-standin.js only.
const L = require('./lib.js');
const APP = process.env.CF_APP || 'app-cf.html';
const BASE = 'http://127.0.0.1:8765/' + APP;
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const openDm = async (ctx, hash = '') => {
  const p = await ctx.newPage(); p.__errs = []; p.__cf = [];
  p.on('pageerror', e => p.__errs.push(e.message));
  p.on('request', r => { if (r.url().startsWith(CF)) p.__cf.push(r.url()); });
  await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(600);
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await p.waitForTimeout(150); }
  return p;
};
const hero = async () => (await ctl('state')).heroes.h_brin;
(async () => {
  L.setPass('cfconn');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  // C1: nothing is called until the DM has a table
  let dm = await openDm(ctx);
  await dm.waitForTimeout(3500);
  L.check('CF-C1', 'Connection', 'No CharForge calls before the DM has a table', dm.__cf.length === 0, '0 calls', dm.__cf.length);
  // Setup: create a table, Brin joins, a linked token
  await dm.evaluate(() => window.__T.CharForge.createTable('Thursday group'));
  await ctl('join', { hero: 'h_brin' });
  await dm.evaluate(() => { const T = window.__T; T.TokenManager.createToken({ type: 'player', name: 'Brin Ashfoot', x: 400, y: 400, hp: 30, maxHp: 30, cfHero: 'h_brin' }); });
  await dm.waitForTimeout(4000);
  const c2 = await dm.evaluate(() => { const T = window.__T; return [T.CharForge.status, T.CharForge.last && T.CharForge.last.heroes.length].join(','); });
  const reads = (await ctl('log')).filter(x => x.name === 'cf_table_read').length;
  L.check('CF-C2', 'Connection', 'Reads about every 3 s while visible', c2 === 'ok,1' && reads >= 1 && reads <= 3, 'ok, 1 hero, 1–3 reads in ~4 s', `${c2} reads=${reads}`);
  // C3: the table key is never in exports or autosaves
  const c3 = await dm.evaluate(async () => {
    const T = window.__T; const k = T.CharForge.key;
    const ex = JSON.stringify(T.SessionManager.serialize({ includeMap: true, includeFog: true }));
    await T.AutosaveManager.saveNow(); const au = JSON.stringify(await T.AutosaveManager.load());
    const chat = JSON.stringify(T.TableChat.serialize ? T.TableChat.serialize({}) : '');
    return [ex.includes(k), au.includes(k), chat.includes(k)].join(',');
  });
  L.check('CF-C3', 'Key', 'Table key is not in exports, autosaves or chat', c3 === 'false,false,false', 'false,false,false', c3);
  // C4: a hit from the DM and a heal from the player at the same moment both show
  await ctl('player', { hero: 'h_brin', kind: 'heal', amount: 0 + 4 });
  await ctl('hero', { id: 'h_brin', set: { hp: 20 } }); // sheet at 20/30, heal 4 waiting
  await dm.evaluate(() => window.__T.CharForge.queueHp('h_brin', 'damage', 7));
  await dm.waitForTimeout(3600);
  const c4 = await dm.evaluate(() => window.__T.State.tokens.find(t => t.cfHero === 'h_brin').hp);
  L.check('CF-C4', 'HP', 'DM hit (-7) and player heal (+4) at the same time both show', c4 === 17, '17 (20 + 4 − 7)', c4);
  await ctl('apply');
  // C5: a lost reply followed by a retry counts once
  await ctl('fail', { name: 'cf_table_hp', mode: 'drop-reply', times: 1 });
  await dm.evaluate(() => window.__T.CharForge.queueHp('h_brin', 'damage', 5));
  await dm.waitForTimeout(9000);
  await ctl('apply');
  const h5 = await hero();
  const ev5 = Object.values((await ctl('state')).events).filter(e => e.amount === 5).length;
  const q5 = await dm.evaluate(() => window.__T.CharForge.queue.length);
  L.check('CF-C5', 'HP', 'Reply lost, then retried with the same key: counted once', h5.hp === 12 && ev5 === 1 && q5 === 0, 'sheet 12, 1 event, queue empty', `hp=${h5.hp} events=${ev5} queue=${q5}`);
  // C6: reload with unsent changes sends each once
  await ctl('fail', { name: 'cf_table_hp', mode: 'down', times: 99 });
  await dm.evaluate(() => { const C = window.__T.CharForge; C.queueHp('h_brin', 'damage', 2); C.queueHp('h_brin', 'heal', 1); C.queueHp('h_brin', 'damage', 3); });
  await dm.waitForTimeout(800);
  const qBefore = await dm.evaluate(() => window.__T.CharForge.queue.map(e => e.key));
  await ctl('fail', { name: 'cf_table_hp', mode: 'down', times: 0 });
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(600);
  const t6 = await dm.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t6)) { await dm.click('#btn-prompt-confirm').catch(() => {}); }
  await dm.waitForTimeout(5000);
  await ctl('apply');
  const st6 = await ctl('state');
  const keys6 = qBefore.map(k => (st6.events[k] ? 1 : 0)).join('');
  const sent = (await ctl('log')).filter(x => x.name === 'cf_table_hp' && qBefore.includes(x.args.p_event_key));
  const perKey = qBefore.map(k => sent.filter(s => s.args.p_event_key === k).length);
  L.check('CF-C6', 'Queue', 'After a reload, unsent changes are sent, each once', keys6 === '111' && st6.heroes.h_brin.hp === 8 && perKey.every(n => n >= 1), 'all 3 applied once, sheet 8', `applied=${keys6} hp=${st6.heroes.h_brin.hp} calls=${perKey}`);
  // C7: retry_after is obeyed
  await ctl('fail', { name: 'cf_table_read', mode: 'error', code: 'cf:rate', retry_after: 8, times: 1 });
  const logStart = (await ctl('log')).length;
  await dm.waitForTimeout(7000);
  const after = (await ctl('log')).slice(logStart).filter(x => x.name === 'cf_table_read').length;
  L.check('CF-C7', 'Connection', 'cf:rate with retry_after 8 s: waits before reading again', after <= 1, '≤ 1 read in 7 s', after);
  // C8: Player TV and Online Room make no CharForge calls even with a stored table key
  const [tv] = await Promise.all([ctx.waitForEvent('page'), dm.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  const tvCf = []; tv.on('request', r => { if (r.url().startsWith(CF)) tvCf.push(r.url()); });
  await tv.waitForTimeout(4000);
  const room = await openDm(ctx, '#room=NOPE-1234');
  await room.waitForTimeout(4000);
  const tvRoute = await tv.evaluate(() => window.__T.CharForge.dmRoute);
  L.check('CF-C8', 'Route', '#player and #room= make no CharForge calls', tvCf.length === 0 && room.__cf.length === 0 && tvRoute === false, '0 / 0', `tv=${tvCf.length} room=${room.__cf.length}`);
  // C9: cf:bad-table stops reading and says so
  await ctl('fail', { name: 'cf_table_read', mode: 'error', code: 'cf:bad-table', times: 1 });
  await dm.waitForTimeout(4500);
  const n0 = (await ctl('log')).length; await dm.waitForTimeout(4000); const n1 = (await ctl('log')).length;
  const c9 = await dm.evaluate(() => [window.__T.CharForge.status, /no longer exists/.test(window.__T.CharForge.statusMsg)].join(','));
  L.check('CF-C9', 'Connection', 'cf:bad-table: stops and tells the DM', c9 === 'stopped,true' && n1 === n0, 'stopped, no more calls', `${c9} calls=${n1 - n0}`);
  // C10: an outage backs off (no more than a few attempts in 20 s)
  await dm.evaluate(() => window.__T.CharForge.start());
  await ctl('fail', { name: 'cf_table_read', mode: 'down', times: 99 });
  const m0 = (await ctl('log')).length; await dm.waitForTimeout(20000); const m1 = (await ctl('log')).length;
  await ctl('fail', { name: 'cf_table_read', mode: 'down', times: 0 });
  L.check('CF-C10', 'Connection', 'During an outage it backs off', m1 - m0 <= 4, '≤ 4 attempts in 20 s (3, 6, 12 s…)', m1 - m0);
  const errs = [...dm.__errs, ...room.__errs];
  L.check('CF-C11', 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
  L.save('cfconn');
  await b.close();
})();
