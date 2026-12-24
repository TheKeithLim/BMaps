// The shipped build (app.html: switch as in index.html, URL pointed at a dead local port):
// with no table, a DM who opens and hosts the Online Room, the Player TV and a Room player
// make no CharForge calls at all.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/app.html';
(async () => {
  L.setPass('cfoff');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const calls = [];
  await ctx.route('http://127.0.0.1:8767/**', (r) => { calls.push(r.request().url()); r.abort(); });
  const errs = [];
  const open = async (hash) => {
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => { window.open = () => null; });
    await p.goto(BASE + hash); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(700);
    return p;
  };
  const dm = await open('');
  const on = await dm.evaluate(() => window.__T.CharForge.enabled === true);
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await dm.waitForTimeout(400);
  const panel = await dm.evaluate(() => !!document.getElementById('cf-create-table'));
  await dm.evaluate(() => window.__T.OnlineRoom.hostRoom('OFFT-1234-ABCD')); await dm.waitForTimeout(1500);
  await dm.evaluate(() => { window.__T.OnlineRoom.closeModal(); window.__T.OnlineRoom.disconnect(); }); await dm.waitForTimeout(500);
  L.check('CF-O1', 'Live', 'Shipped build: link on for the live site; the DM sees Make table', on && panel, 'on, panel', `enabled=${on} panel=${panel}`);
  const tv = await open('#player');
  const room = await open('#room=OFFT-1234-ABCD');
  await dm.waitForTimeout(7000);
  const routes = await Promise.all([tv, room].map(p => p.evaluate(() => window.__T.CharForge.dmRoute)));
  L.check('CF-O2', 'Live', 'No table: DM (panel open, host, stop), Player TV and Room player make no CharForge calls', calls.length === 0 && routes.every(r => r === false), '0 calls', `${calls.length} ${calls.slice(0, 3).join(' ')} routes=${routes}`);
  L.check('CF-O3', 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
  L.save('cfoff');
  await b.close();
})();
