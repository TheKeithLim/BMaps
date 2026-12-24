// "off" when another scene goes live; resend with the same roll id when the fight goes live again
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/app-cf.html';
const CF = 'http://127.0.0.1:8766';
const ctl = async (n, b = {}) => (await fetch(`${CF}/__ctl/${n}`, { method: 'POST', body: JSON.stringify(b) })).json();
(async () => {
  L.setPass('b8scene');
  await ctl('reset');
  const b = await L.chromium.launch(); const ctx = await L.newContext(b);
  const p = await ctx.newPage(); await p.addInitScript(() => { window.open = () => null; });
  await p.goto(BASE); await p.waitForFunction(() => window.__T && window.__T.State); await p.waitForTimeout(800);
  if (await p.evaluate(() => document.getElementById('prompt-modal').classList.contains('visible'))) await p.click('#btn-prompt-cancel');
  await p.evaluate(async () => { await window.__T.CharForge.createTable('Scene test'); });
  await ctl('join', { hero: 'h_mira' });
  await p.waitForFunction(() => window.__T.State.tokens.some(t => t.cfHero === 'h_mira'), null, { timeout: 15000 });
  await p.evaluate(() => { const T = window.__T; T.SceneManager.setLiveScene(T.SceneManager.activeSceneId); T.SelectionManager.setSelection('tokens', T.State.tokens.filter(t => t.cfHero).map(t => t.id)); T.InitiativeTracker.rollSelected(); });
  await p.waitForTimeout(4000);
  const s1 = (await ctl('init')).h_mira;
  const sceneA = await p.evaluate(() => window.__T.SceneManager.activeSceneId);
  await p.evaluate(async () => { const T = window.__T; T.SceneManager.captureCurrentIntoActive(); await T.SceneManager.createNewScene(); T.SceneManager.setLiveScene(T.SceneManager.activeSceneId); T.SyncManager.broadcastNow({}); });
  await p.waitForTimeout(5000);
  const s2 = (await ctl('init')).h_mira;
  await p.evaluate(async (id) => { const T = window.__T; await T.SceneManager.switchToScene(id); T.SceneManager.setLiveScene(id); T.SyncManager.broadcastNow({}); }, sceneA);
  await p.waitForTimeout(5000);
  const s3 = (await ctl('init')).h_mira;
  L.check('B8-S1', 'Scenes', 'Another scene going live sends "off" for a waiting CharForge hero (total kept); when the fight goes live again its state is sent again with the same roll id', s1 && s1.state === 'ask' && s2 && s2.state === 'off' && s2.roll_id === s1.roll_id && s3 && s3.state === 'ask' && s3.roll_id === s1.roll_id, 'ask, off, ask (same roll id)', JSON.stringify({ s1, s2, s3 }));
  L.save('b8scene');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
