// CharForge link, second fixes: null HP from the sheet, a dead table can be replaced,
// Replace key doesn't stop the link, skipped invites and party/table errors say why.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const calls = async (n) => (await ctl('log')).filter(x => x.name === n);
async function openPage(ctx) {
  const p = await ctx.newPage(); p.__errs = []; p.on('pageerror', e => p.__errs.push(e.message));
  await p.goto(BASE); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(600);
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click('#btn-prompt-cancel'); await p.waitForTimeout(150); }
  return p;
}
const tok = (p, id) => p.evaluate((id) => { const t = window.__T.State.tokens.find(t => t.cfHero === id); return t ? { hp: t.hp, max: t.maxHp, dv: t.darkvisionFt, name: t.name } : null; }, id);
const panelText = (p) => p.evaluate(() => (document.getElementById('cf-room-panel') || {}).textContent || '');
(async () => {
  L.setPass('cffix2');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  let dm = await openPage(ctx);
  await dm.evaluate(() => window.__T.CharForge.createTable('Null table'));
  // N1: hp and max both null: never shown as 0
  await ctl('addHero', { id: 'h_new', name: 'Ness' });
  await ctl('join', { hero: 'h_new' }); await dm.waitForTimeout(3800);
  const n1 = await tok(dm, 'h_new');
  await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === 'h_new'); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; T.UI.renderInspector(); T.OnlineRoom.openModal('host'); });
  await dm.waitForTimeout(300);
  const info = await dm.evaluate(() => (document.getElementById('tok-cf-info') || {}).textContent || '');
  const pt = await panelText(dm);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal()); await dm.waitForTimeout(150);
  await dm.click('#btn-hp-full'); await dm.waitForTimeout(1200);
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host'));
  const fullSent = (await calls('cf_table_hp')).length;
  L.check('CF-N1', 'Null HP', 'Sheet HP unknown (null, no max): token 1/1 with a waiting note, never 0; Full sends nothing', n1 && n1.hp === 1 && n1.max === 1 && /waiting for the sheet/i.test(info) && !/\b0\/|\b0 HP/.test(pt) && fullSent === 0, '1/1, note, no 0', `${JSON.stringify(n1)} info="${info.replace(/\s+/g, ' ').trim()}" panel0=${/\b0\/|\b0 HP/.test(pt)} sent=${fullSent}`);
  // N2: darkvision null: set to 0 and the DM is told
  L.check('CF-N2', 'Null HP', 'Darkvision unknown: 0, and the token info says to set it by hand', n1 && n1.dv === 0 && /darkvision/i.test(info), 'dv 0 + note', `dv=${n1 && n1.dv} info="${info.replace(/\s+/g, ' ').trim()}"`);
  // N3: after the sheet saves real HP, the token follows
  await ctl('hero', { id: 'h_new', set: { hp: 14, max: 20, darkvision: 60 } }); await dm.waitForTimeout(3800);
  const n3 = await tok(dm, 'h_new');
  await ctl('hero', { id: 'h_new', set: { hp: null } }); await dm.waitForTimeout(3800);
  const n3b = await tok(dm, 'h_new');
  L.check('CF-N3', 'Null HP', 'Sheet saves 14/20 → token 14/20; later null with max 20 means full: 20/20', n3 && n3.hp === 14 && n3.max === 20 && n3b && n3b.hp === 20, '14/20 then 20/20', `${JSON.stringify(n3)} ${JSON.stringify(n3b)}`);
  // N4: Replace key while a read with the old key is in flight doesn't stop the link
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  await dm.waitForFunction(() => !window.__T.CharForge._busy);
  await ctl('fail', { name: 'cf_table_read', mode: 'delay', ms: 2000, times: 1 });
  await dm.evaluate(async () => { const C = window.__T.CharForge; C.schedule(0); await new Promise(r => setTimeout(r, 300)); await C.replaceKey(); });
  await dm.waitForTimeout(5000);
  const n4 = await dm.evaluate(() => [window.__T.CharForge.status, window.__T.CharForge.running].join(','));
  L.check('CF-N4', 'Key', 'Replace key during an in-flight read: the link keeps running', n4 === 'ok,true', 'ok,true', n4);
  // N5: skipped invites say why, by name
  await ctl('hero', { id: 'h_mira', set: { invitesOff: true } });
  await dm.evaluate(() => window.__T.OnlineRoom.hostRoom('NULL-1234-ABCD')); await dm.waitForTimeout(1000);
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await dm.waitForTimeout(300);
  await dm.click('#cf-search'); await dm.keyboard.type('ness'); await dm.waitForTimeout(900);
  await dm.click('[data-cf-pick="h:h_new"]');
  await dm.click('#cf-search', { clickCount: 3 }); await dm.keyboard.type('mira'); await dm.waitForTimeout(900);
  await dm.click('[data-cf-pick="h:h_mira"]');
  await dm.click('#cf-send-invites'); await dm.waitForTimeout(900);
  const n5 = await panelText(dm);
  L.check('CF-N5', 'Invites', 'Skipped invites name the hero and the reason', /Ness[^.]*already at the table/i.test(n5) && /Mira Vell[^.]*(not taking invites|turned invites off)/i.test(n5), 'Ness: already at the table; Mira: not taking invites', n5.slice(n5.indexOf('Sent'), n5.indexOf('Sent') + 200));
  // N6: party error when every joined hero is already in a party
  await ctl('join', { hero: 'h_brin' }); await dm.waitForTimeout(3600); // h_brin is in The Grey Wolves
  await dm.evaluate(async () => { const C = window.__T.CharForge; try { await C.createParty('X'); } catch (e) { C.ui.msg = C.errorText(e, 'party'); C.renderPanel(); } });
  await ctl('leave', { hero: 'h_new' }); await dm.waitForTimeout(3600);
  await dm.evaluate(async () => { const C = window.__T.CharForge; try { await C.createParty('X'); } catch (e) { C.ui.msg = C.errorText(e, 'party'); C.renderPanel(); } });
  const n6 = await panelText(dm);
  L.check('CF-N6', 'Party', 'cf:not-joined from Make party explains joined heroes may already be in a party', /already in a party/i.test(n6), 'explains', n6.slice(-160));
  // N7: a table CharForge deleted: the panel offers "Make a new table", even after a reload
  await dm.evaluate(() => window.__T.CharForge.queueHp('h_brin', 'damage', 3));
  await ctl('fail', { name: 'cf_table_hp', mode: 'down', times: 0 });
  await ctl('dropTable', {});
  await dm.waitForTimeout(4500);
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow());
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700);
  const t7 = await dm.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t7)) { await dm.click('#btn-prompt-confirm'); await dm.waitForTimeout(800); }
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await dm.waitForTimeout(3500);
  const hasNew = !!(await dm.$('#cf-create-table'));
  const st7 = await dm.evaluate(() => window.__T.CharForge.status);
  // N8: cf:full on Make table says CharForge has no room for more tables
  await ctl('tablesFull', { on: true });
  if (hasNew) { await dm.click('#cf-table-name'); await dm.keyboard.type('Second table'); await dm.click('#cf-create-table'); await dm.waitForTimeout(900); }
  const n8 = await panelText(dm);
  await ctl('tablesFull', { on: false });
  L.check('CF-N8', 'Table', 'cf:full on Make table: no room for more tables', /no room for more tables/i.test(n8), 'explains', n8.slice(-140));
  if (hasNew) { await dm.click('#cf-create-table'); await dm.waitForTimeout(4500); }
  const after = await dm.evaluate(() => { const C = window.__T.CharForge; const t = window.__T.State.tokens.find(t => t.name === 'Brin Ashfoot'); return { status: C.status, table: C.table && C.table.name, q: C.queue.length, room: C.room, brin: t ? t.cfHero : 'missing' }; });
  const sentOld = Object.values((await ctl('state')).events).some(e => e.amount === 3);
  L.check('CF-N7', 'Table', 'Dead table: "Make a new table" after a reload; new table forgets old key, room and queue; old heroes ordinary', hasNew && st7 === 'stopped' && after.status === 'ok' && after.table === 'Second table' && after.q === 0 && !after.room && after.brin === null && !sentOld, 'offered, replaced cleanly', `offered=${hasNew} was=${st7} ${JSON.stringify(after)} sentOld=${sentOld}`);
  const errs = dm.__errs;
  L.check('CF-N9', 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
  L.save('cffix2');
  await b.close();
})();
