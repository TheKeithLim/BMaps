// CharForge link: once CharForge has deleted the table, linked tokens really are ordinary.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
(async () => {
  L.setPass('cfdead');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await ctx.newPage(); dm.__errs = []; dm.on('pageerror', e => dm.__errs.push(e.message));
  await dm.goto(BASE); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(600);
  await dm.evaluate(() => window.__T.CharForge.createTable('Doomed'));
  await ctl('join', { hero: 'h_brin' }); await dm.waitForTimeout(3800);
  await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === 'h_brin'); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; T.UI.renderInspector(); T.Renderer.requestRender(); });
  await dm.waitForTimeout(300);
  const before = await dm.evaluate(() => [document.getElementById('tok-name').readOnly, document.getElementById('tok-max-hp').disabled].join(','));
  await ctl('dropTable', {}); await dm.waitForTimeout(4500);
  // The open inspector changes by itself
  const label = await dm.evaluate(() => [(document.getElementById('tok-cf-info') || {}).textContent || '', document.getElementById('tok-name').readOnly, document.getElementById('tok-max-hp').disabled].join('|'));
  L.check('CF-D1', 'Dead table', 'Inspector redraws to "Not linked"; name and max HP editable again', before === 'true,true' && /Not linked/.test(label) && /\|false\|false$/.test(label), 'Not linked, editable', `before=${before} after=${label.replace(/\s+/g, ' ')}`);
  const hp0 = await dm.evaluate(() => window.__T.State.tokens.find(t => t.cfHero === 'h_brin').hp);
  await dm.click('[data-hp-delta="-5"]'); await dm.waitForTimeout(300);
  const hp1 = await dm.evaluate(() => window.__T.State.tokens.find(t => t.cfHero === 'h_brin').hp);
  await dm.click('#tok-hp'); await dm.keyboard.press('Control+A'); await dm.keyboard.type('20'); await dm.keyboard.press('Enter'); await dm.waitForTimeout(300);
  const hp2 = await dm.evaluate(() => window.__T.State.tokens.find(t => t.cfHero === 'h_brin').hp);
  await dm.click('#tok-name'); await dm.keyboard.press('End'); await dm.keyboard.type(' II'); await dm.waitForTimeout(200);
  const r = await dm.evaluate(() => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === 'h_brin'); return { q: T.CharForge.queue.length, name: t.name, mark: document.getElementById('qbar-hp').textContent }; });
  L.check('CF-D2', 'Dead table', '-5 and "20" change HP directly, nothing queued, name editable, no ⧗', hp1 === hp0 - 5 && hp2 === 20 && r.q === 0 && /II$/.test(r.name) && !/⧗/.test(r.mark), `${hp0 - 5}, 20, queue 0`, `${hp0}→${hp1}→${hp2} ${JSON.stringify(r)}`);
  L.check('CF-D3', 'Console', 'No page errors', dm.__errs.length === 0, '0', dm.__errs.join(' | ') || '0');
  L.save('cfdead');
  await b.close();
})();
