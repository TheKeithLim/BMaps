// CharForge link B2 fixes: cf:bad-key drops one event, accepted events stay in the shown HP until
// a newer read lands, one refused event doesn't stop reads, and events belong to one table.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const hpOf = (p) => p.evaluate(() => window.__T.State.tokens.find(t => t.cfHero === 'h_brin').hp);
(async () => {
  L.setPass('cffix');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await ctx.newPage(); dm.__errs = []; dm.on('pageerror', e => dm.__errs.push(e.message));
  await dm.goto(BASE); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(600);
  await dm.evaluate(() => window.__T.CharForge.createTable('Fix table'));
  await ctl('join', { hero: 'h_brin' });
  await dm.evaluate(() => window.__T.TokenManager.createToken({ type: 'player', name: 'Brin', x: 400, y: 400, hp: 30, maxHp: 30, cfHero: 'h_brin' }));
  await dm.waitForTimeout(3500);
  // F1: cf:bad-key (a malformed event key) drops that one event; the link keeps going
  const f1 = await dm.evaluate(async () => {
    const C = window.__T.CharForge;
    C.queue.push({ hero: 'h_brin', kind: 'damage', amount: 4, key: 'bad key!', at: Date.now(), table: C.table && C.table.id });
    C.queueHp('h_brin', 'damage', 2);
    await new Promise(r => setTimeout(r, 4000));
    return [C.status, C.queue.length].join(',');
  });
  await ctl('apply');
  await dm.waitForTimeout(3500);
  const st1 = (await ctl('state')).heroes.h_brin.hp;
  L.check('CF-F1', 'Queue', 'cf:bad-key drops only that event; the link keeps running', f1 === 'ok,0' && st1 === 28, 'ok, queue empty, sheet 28', `${f1} sheet=${st1}`);
  // F2: an accepted event stays in the shown HP until a read that started after it lands
  await ctl('fail', { name: 'cf_table_read', mode: 'delay', ms: 2500, times: 3 });
  await dm.evaluate(() => window.__T.CharForge.queueHp('h_brin', 'damage', 5));
  await dm.waitForTimeout(900); // accepted; the read is still on its way
  const accepted = await dm.evaluate(() => window.__T.CharForge.queue.length === 0);
  await dm.evaluate(() => window.__T.CharForge.queueHp('h_brin', 'damage', 3));
  const seen = [await hpOf(dm)];
  for (let i = 0; i < 12; i++) { await dm.waitForTimeout(500); seen.push(await hpOf(dm)); }
  const bad = seen.filter(v => v > 20 && seen.indexOf(v) > 0);
  L.check('CF-F2', 'HP', 'Hit 5 accepted, then hit 3: shows 20, never jumps back', accepted && seen[0] === 20 && seen[seen.length - 1] === 20 && bad.length === 0, '28 → 20 throughout', `accepted=${accepted} seen=${seen.join(' ')}`);
  await ctl('apply');
  // F3: an event the server keeps refusing (HTTP 500) doesn't stop reads
  await ctl('fail', { name: 'cf_table_hp', mode: 'http500', times: 3 });
  await dm.evaluate(() => window.__T.CharForge.queueHp('h_brin', 'heal', 1));
  await dm.waitForTimeout(500);
  await ctl('hero', { id: 'h_mira', set: {} });
  await ctl('player', { hero: 'h_brin', kind: 'heal', amount: 6 }); // the sheet heals 6 meanwhile
  await dm.waitForTimeout(4500);
  const f3a = await hpOf(dm);
  await dm.waitForTimeout(20000);
  await ctl('apply');
  await dm.waitForTimeout(3500);
  const f3b = (await ctl('state')).heroes.h_brin.hp;
  const q3 = await dm.evaluate(() => window.__T.CharForge.queue.length);
  L.check('CF-F3', 'Queue', 'HTTP 500 on an event: reads go on, the event is retried later', f3a === 27 && f3b === 27 && q3 === 0, 'shows 27 while failing; sheet 27 after', `while=${f3a} after=${f3b} queue=${q3}`);
  // F4: unsent events of an old table are never sent to a new one
  await ctl('fail', { name: 'cf_table_hp', mode: 'down', times: 99 });
  await dm.evaluate(() => { const C = window.__T.CharForge; C.queueHp('h_brin', 'damage', 9); });
  await dm.waitForTimeout(800);
  await ctl('fail', { name: 'cf_table_hp', mode: 'down', times: 0 });
  const toast = await dm.evaluate(async () => { const C = window.__T.CharForge; await C.createTable('New table'); return document.getElementById('toast')?.textContent || document.querySelector('.toast')?.textContent || ''; });
  const st = await ctl('state');
  const newT = st.tables.find(t => t.name === 'New table');
  await ctl('join', { table: newT.id, hero: 'h_brin' });
  await dm.waitForTimeout(5000);
  const st4 = await ctl('state');
  const sentNine = Object.values(st4.events).some(e => e.amount === 9);
  const q4 = await dm.evaluate(() => window.__T.CharForge.queue.length);
  L.check('CF-F4', 'Queue', "A new table doesn't receive the old table's unsent hits; the DM is told", !sentNine && q4 === 0 && /discard|not sent/i.test(toast), 'not sent, toast', `sent=${sentNine} queue=${q4} toast="${toast}"`);
  // F6: daily cap (cf:full): the change waits in the queue, reads go on, the DM is told
  await ctl('cap', { n: 0 });
  await dm.evaluate(() => window.__T.CharForge.queueHp('h_brin', 'damage', 1));
  await dm.waitForTimeout(4000);
  const f6 = await dm.evaluate(() => { const C = window.__T.CharForge; return [C.queue.length, /daily limit/.test(C.statusMsg), Date.now() - C.lastReadAt < 4000].join(','); });
  await ctl('cap', { n: 500 });
  L.check('CF-F6', 'Queue', 'cf:full: the change waits, reads go on, the DM is told', f6 === '1,true,true', '1,true,true', f6);
  // F7: same event key with different details is refused (cf:bad-payload) and dropped
  const f7 = await dm.evaluate(async () => { const C = window.__T.CharForge; await new Promise(r => setTimeout(r, 6500)); const k = Object.keys(C).length; return C.queue.length; });
  const st7 = await ctl('state'); const ev = Object.values(st7.events).find(e => e.amount === 1);
  const r7 = await fetch(`${CF}/rest/v1/rpc/cf_table_hp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: st7.tables.find(t => t.name === 'New table').key, p_hero: 'h_brin', p_kind: 'heal', p_amount: 2, p_event_key: ev ? ev.key : 'none_key_1' }) }).then(r => r.json());
  L.check('CF-F7', 'Stand-in', 'Reused event key with other details → cf:bad-payload; the queued change got through after the cap', f7 === 0 && r7.error === 'cf:bad-payload', 'queue 0, cf:bad-payload', `queue=${f7} ${JSON.stringify(r7)}`);
  L.check('CF-F5', 'Console', 'No page errors', dm.__errs.length === 0, '0', dm.__errs.join(' | ') || '0');
  L.save('cffix');
  await b.close();
})();
