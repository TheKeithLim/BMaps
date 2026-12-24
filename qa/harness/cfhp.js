// CharForge link B3: HP controls on a linked token only queue the raw change.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const hpCalls = async () => (await ctl('log')).filter(x => x.name === 'cf_table_hp').map(x => `${x.args.p_kind}:${x.args.p_amount}`);
async function setup(b, opts = {}) {
  const ctx = await L.newContext(b, opts);
  const dm = await ctx.newPage(); dm.__errs = []; dm.on('pageerror', e => dm.__errs.push(e.message));
  await dm.goto(BASE); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(600);
  await dm.evaluate(() => window.__T.CharForge.createTable('HP table'));
  await ctl('join', { hero: 'h_brin' });
  const ids = await dm.evaluate(() => {
    const T = window.__T;
    const brin = T.TokenManager.createToken({ type: 'player', name: 'Brin Ashfoot', x: 420, y: 420, hp: 30, maxHp: 30, cfHero: 'h_brin' });
    const pc = T.TokenManager.createToken({ type: 'player', name: 'Plain PC', x: 560, y: 420, hp: 25, maxHp: 25 });
    const mon = T.TokenManager.createToken({ type: 'monster', name: 'Ogre', x: 700, y: 420, hp: 59, maxHp: 59 });
    return { brin: brin.id, pc: pc.id, mon: mon.id };
  });
  await dm.waitForTimeout(3500);
  return { ctx, dm, ids };
}
const select = async (dm, id) => { await dm.evaluate((id) => { const T = window.__T; T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [id]); T.State.selectedTokenId = id; T.UI.renderInspector(); T.Renderer.requestRender(); }, id); await dm.waitForTimeout(150); };
const typeHp = async (dm, txt) => { await dm.click('#tok-hp'); await dm.keyboard.press('Control+A'); await dm.keyboard.type(txt); await dm.keyboard.press('Enter'); await dm.waitForTimeout(300); };
const tokHp = (dm, id) => dm.evaluate((id) => window.__T.TokenManager.getById(id).hp, id);
(async () => {
  L.setPass('cfhp');
  await ctl('reset');
  const b = await L.chromium.launch();
  const { dm, ids, ctx } = await setup(b);
  await select(dm, ids.brin);
  // H1: "-12" queues damage 12
  await typeHp(dm, '-12');
  const h1 = await tokHp(dm, ids.brin);
  await dm.waitForTimeout(1500);
  const c1 = await hpCalls();
  L.check('CF-H1', 'HP box', '"-12" on a linked token queues damage 12 and shows 18', h1 === 18 && c1.join() === 'damage:12', 'damage:12, 18', `${h1} ${c1}`);
  // H2: a plain number is refused with a hint
  await typeHp(dm, '20');
  const h2 = await tokHp(dm, ids.brin);
  const toast2 = await dm.evaluate(() => document.getElementById('toast').textContent);
  await dm.waitForTimeout(1500);
  L.check('CF-H2', 'HP box', '"20" is refused with a short hint, nothing sent', h2 === 18 && (await hpCalls()).length === 1 && /-12 or \+8/.test(toast2), 'refused', `${h2} "${toast2}"`);
  // H3: waiting mark while the sheet hasn't applied it yet
  const mark = await dm.evaluate(() => document.getElementById('tok-cf-wait')?.textContent || '');
  L.check('CF-H3', 'HP box', 'A mark shows changes waiting for the sheet', /⧗\s*1/.test(mark), '⧗ 1', mark || 'none');
  await ctl('apply'); await dm.waitForTimeout(3500);
  const mark2 = await dm.evaluate(() => document.getElementById('tok-cf-wait')?.textContent || '');
  L.check('CF-H4', 'HP box', 'The mark goes once the sheet has applied it', mark2 === '', 'none', mark2 || 'none');
  // H5: overkill sends the full amount
  await typeHp(dm, '-50');
  await dm.waitForTimeout(1500);
  const c5 = await hpCalls(); const h5 = await tokHp(dm, ids.brin);
  L.check('CF-H5', 'HP box', 'Overkill (-50 on 18) sends the full 50; shows 0', c5[c5.length - 1] === 'damage:50' && h5 === 0, 'damage:50, 0', `${c5.slice(-1)} ${h5}`);
  // H6: Full heals max minus shown; inspector -5 and quick-bar +5 buttons queue too
  await dm.click('#btn-hp-full'); await dm.waitForTimeout(300);
  await dm.click('[data-hp-delta="-5"]'); await dm.waitForTimeout(300);
  await dm.evaluate(() => window.__T.Renderer.requestRender()); await dm.waitForTimeout(200);
  await dm.click('[data-qbar-hp="5"]'); await dm.waitForTimeout(1500);
  const c6 = (await hpCalls()).slice(-3).join(' ');
  L.check('CF-H6', 'Buttons', 'Full heals 30, inspector -5 and quick bar +5 queue raw changes', c6 === 'heal:30 damage:5 heal:5', 'heal:30 damage:5 heal:5', c6);
  // H7: DM changes logged in chat once each; a change made on the sheet isn't logged
  await ctl('apply'); await dm.waitForTimeout(3500);
  await ctl('hero', { id: 'h_brin', set: { hp: 11 } }); await dm.waitForTimeout(4500);
  const chat = await dm.evaluate(() => window.__T.TableChat.entries.filter(e => e.kind === 'event' && /Brin/.test(e.text || '')).map(e => e.text));
  const h7 = await tokHp(dm, ids.brin);
  L.check('CF-H7', 'Chat', 'DM changes logged once; the sheet’s own change (to 11) not logged', h7 === 11 && chat.length >= 2 && chat.length <= 5 && !chat.some(t => /\b11\b/.test(t) && !/12|50|30|5/.test(t)), '≤ one entry per DM batch, none for 11', `hp=${h7} ${JSON.stringify(chat)}`);
  // H8: ordinary player token and monster behave as before
  await select(dm, ids.pc); await typeHp(dm, '20'); const p1 = await tokHp(dm, ids.pc); await typeHp(dm, '-5'); const p2 = await tokHp(dm, ids.pc);
  const maxOk = await dm.evaluate(() => !document.getElementById('tok-max-hp').disabled);
  await select(dm, ids.mon); await dm.click('[data-hp-delta="-5"]'); const m1 = await tokHp(dm, ids.mon);
  await dm.waitForTimeout(1500);
  const extra = (await hpCalls()).length;
  L.check('CF-H8', 'Ordinary', 'Ordinary PC: "20" sets 20, "-5" → 15, max editable; monster -5 → 54; nothing sent', p1 === 20 && p2 === 15 && maxOk && m1 === 54 && extra === 5, '20 15 true 54, still 5 calls', `${p1} ${p2} ${maxOk} ${m1} calls=${extra}`);
  await ctx.close();
  // H9: phone, touch: tapping the quick bar -5 on a linked token queues damage 5
  await ctl('reset');
  const ph = await setup(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await select(ph.dm, ph.ids.brin);
  await ph.dm.evaluate(() => window.__T.UI.setInspectorCollapsed && window.__T.UI.setInspectorCollapsed(true)); await ph.dm.waitForTimeout(300);
  await ph.dm.tap('[data-qbar-hp="-5"]'); await ph.dm.waitForTimeout(1500);
  const c9 = (await hpCalls()).join(); const h9 = await tokHp(ph.dm, ph.ids.brin);
  await L.shot(ph.dm, 'cfhp-phone');
  L.check('CF-H9', 'Phone', 'Phone tap on quick bar -5 queues damage 5 for a linked hero', c9 === 'damage:5' && h9 === 25, 'damage:5, 25', `${c9} ${h9}`);
  const errs = [...dm.__errs, ...ph.dm.__errs];
  L.check('CF-H10', 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
  L.save('cfhp');
  await b.close();
})();
