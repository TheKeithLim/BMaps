// CharForge link, fixes from the joint test: darkvision fills in once from a later read
// (also after a reload, also when the value is 0), the quick bar's ⧗ clears, panel
// success messages aren't red.
const L = require('./lib.js');
const BASE = 'http://127.0.0.1:8765/' + (process.env.CF_APP || 'app-cf.html');
const CF = 'http://127.0.0.1:8766';
const ctl = async (name, body = {}) => (await fetch(`${CF}/__ctl/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
const dismissRestore = async (p, accept) => {
  const t = await p.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
  if (/Restore Last Session/.test(t)) { await p.click(accept ? '#btn-prompt-confirm' : '#btn-prompt-cancel'); await p.waitForTimeout(800); }
};
const select = (p, id) => p.evaluate((id) => { const T = window.__T; const t = T.State.tokens.find(t => t.cfHero === id); T.UI.setLayer('tokens'); T.SelectionManager.setSelection('tokens', [t.id]); T.State.selectedTokenId = t.id; T.UI.renderInspector(); T.UI.updateTokenQuickBar(); T.Renderer.requestRender(); }, id);
const info = (p) => p.evaluate(() => (document.getElementById('tok-cf-info') || {}).textContent || '');
const dv = (p, id) => p.evaluate((id) => window.__T.State.tokens.find(t => t.cfHero === id).darkvisionFt, id);
(async () => {
  L.setPass('cfjoint');
  await ctl('reset');
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await ctx.newPage(); dm.__errs = []; dm.on('pageerror', e => dm.__errs.push(e.message));
  await dm.goto(BASE); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(600); await dismissRestore(dm, false);
  // J5: success messages are not red, errors are
  await dm.evaluate(() => window.__T.OnlineRoom.openModal('host')); await dm.waitForTimeout(300);
  await dm.click('#cf-table-name'); await dm.keyboard.type('Joint'); await dm.click('#cf-create-table'); await dm.waitForTimeout(1200);
  const colour = (p) => p.evaluate(() => { const el = document.getElementById('cf-msg'); return el ? [el.textContent.slice(0, 30), getComputedStyle(el).color] : null; });
  const okC = await colour(dm);
  const red = await dm.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--signal').trim());
  await ctl('fail', { name: 'cf_table_search', mode: 'error', code: 'cf:rate', times: 1 });
  await dm.click('#cf-search'); await dm.keyboard.type('mira'); await dm.waitForTimeout(1000);
  const badC = await colour(dm);
  const rgb = (hex) => { const h = hex.replace('#', ''); return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`; };
  L.check('CF-J5', 'Panel', '"Table made" is not red; an error is', okC && okC[1] !== rgb(red) && badC && badC[1] === rgb(red), 'ok not red, error red', `${JSON.stringify(okC)} ${JSON.stringify(badC)} red=${rgb(red)}`);
  await dm.evaluate(() => window.__T.OnlineRoom.closeModal());
  // J1: darkvision unknown at placement, a later read with 60 fills it in and drops the note
  await ctl('addHero', { id: 'h_dw', name: 'Dagna', set: { hp: 11, max: 11 } });
  await ctl('join', { hero: 'h_dw' }); await dm.waitForTimeout(3800);
  await select(dm, 'h_dw');
  const i0 = await info(dm);
  await ctl('hero', { id: 'h_dw', set: { darkvision: 60 } }); await dm.waitForTimeout(3800);
  const d1 = await dv(dm, 'h_dw'); const i1 = await info(dm);
  L.check('CF-J1', 'Darkvision', 'Placed at 0 with a note; a read with 60 sets 60 and drops the note', /Darkvision isn't on the sheet/.test(i0) && d1 === 60 && !/Darkvision isn't/.test(i1), '60, no note', `dv=${d1} before="${/Darkvision isn't/.test(i0)}" after="${i1.replace(/\s+/g, ' ')}"`);
  // J2: after that it is the DM's: a later sheet value doesn't overwrite the DM's choice
  await dm.fill('#tok-darkvision', '30'); await dm.dispatchEvent('#tok-darkvision', 'change');
  await ctl('hero', { id: 'h_dw', set: { darkvision: 120 } }); await dm.waitForTimeout(3800);
  L.check('CF-J2', 'Darkvision', 'Once filled in, a later sheet value leaves the DM\'s setting alone', (await dv(dm, 'h_dw')) === 30, '30', String(await dv(dm, 'h_dw')));
  // J3: a read saying 0 drops the note too
  await ctl('addHero', { id: 'h_hu', name: 'Hal', set: { hp: 9, max: 9 } });
  await ctl('join', { hero: 'h_hu' }); await dm.waitForTimeout(3800);
  await ctl('hero', { id: 'h_hu', set: { darkvision: 0 } }); await dm.waitForTimeout(3800);
  await select(dm, 'h_hu');
  const i3 = await info(dm);
  L.check('CF-J3', 'Darkvision', 'A read with darkvision 0 drops the note', !/Darkvision isn't/.test(i3) && (await dv(dm, 'h_hu')) === 0, 'no note, 0', i3.replace(/\s+/g, ' '));
  // J4: unknown at placement, page reloaded, then a read with 60 → 60
  await ctl('addHero', { id: 'h_el', name: 'Elowen', set: { hp: 8, max: 8 } });
  await ctl('join', { hero: 'h_el' }); await dm.waitForTimeout(3800);
  const id0 = await dm.evaluate(() => window.__T.State.tokens.find(t => t.cfHero === 'h_el').id);
  await dm.evaluate(() => window.__T.AutosaveManager.saveNow()); await dm.waitForTimeout(300);
  await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700); await dismissRestore(dm, true);
  const id1 = await dm.evaluate(() => (window.__T.State.tokens.find(t => t.cfHero === 'h_el') || {}).id);
  await select(dm, 'h_el');
  const i4a = (id0 === id1 ? '' : 'NOT RESTORED ') + await info(dm);
  await ctl('hero', { id: 'h_el', set: { darkvision: 60 } }); await dm.waitForTimeout(3800);
  const i4 = await info(dm);
  L.check('CF-J4', 'Darkvision', 'Placed at null, reload (note still there), then a read with 60 → 60', /^Darkvision|Herobinder/.test(i4a) && /Darkvision isn't/.test(i4a) && (await dv(dm, 'h_el')) === 60 && !/Darkvision isn't/.test(i4), '60', `dv=${await dv(dm, 'h_el')} before=${/Darkvision isn't/.test(i4a)} after=${/Darkvision isn't/.test(i4)}`);
  // J6: the quick bar's ⧗ clears once the sheet applies the change, with no HP change on that read
  await select(dm, 'h_el');
  await dm.click('[data-qbar-hp="-1"]').catch(async () => { await dm.evaluate(() => window.__T.CharForge.linkedDelta(window.__T.TokenManager.getSelected(), -1)); });
  await dm.waitForTimeout(1500);
  const q0 = await dm.evaluate(() => document.getElementById('qbar-hp').textContent);
  await ctl('apply'); await dm.waitForTimeout(3800);
  const q1 = await dm.evaluate(() => document.getElementById('qbar-hp').textContent);
  L.check('CF-J6', 'Quick bar', '⧗ shows while waiting and clears when the sheet applies it', /⧗/.test(q0) && !/⧗/.test(q1), 'shown, then gone', `${q0} → ${q1}`);
  // Players never get the new field
  const leak = await dm.evaluate(() => { const p = window.__T.SceneManager.sanitizePayloadForPlayers(window.__T.SessionManager.serialize()); return JSON.stringify(p).includes('cfDvPending'); });
  L.check('CF-J7', 'Leak', 'The darkvision-pending flag never reaches players', !leak, 'absent', String(leak));
  L.check('CF-J8', 'Console', 'No page errors', dm.__errs.length === 0, '0', dm.__errs.join(' | ') || '0');
  L.save('cfjoint');
  await b.close();
})();
