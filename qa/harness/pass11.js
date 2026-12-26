// Pass 11: Player TV pairs with one DM tab (second DM tab must not overwrite it)
const L = require('./lib.js'); const { check, setPass } = L; setPass('11');
(async () => {
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dmB = await L.open(ctx, '', 'DMB');           // forgotten DM tab opened FIRST (worst case)
  const dmA = await L.open(ctx, '', 'DMA');
  const toastsA = []; await dmA.exposeFunction('__tA', t => toastsA.push(t));
  await dmA.evaluate(() => { const T = window.__T; const o = T.UI.showToast.bind(T.UI); T.UI.showToast = (m, ...r) => { window.__tA(m); return o(m, ...r); }; });
  const [tv] = await Promise.all([ctx.waitForEvent('page'), dmA.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  await tv.waitForFunction(() => window.__T && window.__T.State); await tv.waitForTimeout(2000);
  const has = () => tv.evaluate(() => { const T = window.__T; const m = T.State.tokens.find(x => x.name === 'NewMon'); return m ? T.FogEngine.getTokenVisibility(m) : 'ABSENT'; });
  await dmA.evaluate(() => { const T = window.__T; const pc = T.State.tokens.find(t => t.type === 'player'); T.TokenManager.createToken({ type: 'monster', name: 'NewMon', x: pc.x + 140, y: pc.y }); T.SyncManager.scheduleBroadcast({ includeMap: false, includeFog: false }); });
  await tv.waitForFunction(() => window.__T.State.tokens.some(x => x.name === 'NewMon'), null, { timeout: 5000 }).catch(() => {}); await tv.waitForTimeout(300);
  { const v = await has(); const bound = await tv.evaluate(() => window.__T.SyncManager.boundDmId) === await dmA.evaluate(() => window.__T.SyncManager.tabId); check('P11-01', 'Sync', 'TV opened by DM tab A pairs with A (B opened first) and shows A\'s new monster', v === 'color' && bound, 'color, paired to A', `${v}, paired=${bound}`, { severity: 'Critical' }); }
  await dmB.evaluate(() => { const T = window.__T; T.State.tokens[0].x += 70; T.SyncManager.broadcastNow({ includeMap: false, includeFog: true }); });
  await tv.waitForTimeout(800);
  check('P11-02', 'Sync', 'Second DM tab broadcasting does not overwrite the TV', (await has()) === 'color', 'color', await has(), { severity: 'Critical' });
  await tv.waitForTimeout(7000);
  check('P11-03', 'Sync', 'Still correct after 8 s of heartbeats from both DM tabs', (await has()) === 'color', 'color', await has(), { severity: 'High' });
  await tv.reload(); await tv.waitForFunction(() => window.__T && window.__T.State); await tv.waitForTimeout(2500);
  check('P11-04', 'Sync', 'TV reload re-pairs with its opener (A)', (await has()) === 'color', 'color', await has(), { severity: 'High' });
  // player moves a PC on the TV: only A applies it
  const pcId = await dmA.evaluate(() => window.__T.State.tokens.find(t => t.type === 'player').id);
  const bBefore = await dmB.evaluate((id) => window.__T.State.tokens.find(t => t.id === id)?.x, pcId);
  await tv.evaluate((id) => window.__T.SyncManager.sendPlayerAction({ kind: 'move-token', tokenId: id, x: 455, y: 525, path: [] }), pcId);
  await tv.waitForTimeout(800);
  { const ax = await dmA.evaluate((id) => window.__T.State.tokens.find(t => t.id === id).x, pcId); const bSame = bBefore === await dmB.evaluate((id) => window.__T.State.tokens.find(t => t.id === id)?.x, pcId); check('P11-05', 'Sync', 'Player move from the TV is applied by A only', ax === 455 && bSame, 'A=455, B unchanged', `A=${ax}, B unchanged=${bSame}`, { severity: 'High' }); }
  // P11-06: read the warning after waiting, not through a toast listener added after it may have shown.
  // Since B13 it is a lasting notice (#dm-tab-notice) shown in both tabs; an older build only toasts once.
  {
    const warned = async (p) => p.evaluate(() => { const n = document.getElementById('dm-tab-notice'); return Boolean(n && !n.hidden && /Another Dungeonbinder DM tab/.test(n.textContent)); });
    await dmA.waitForFunction(() => { const n = document.getElementById('dm-tab-notice'); return n && !n.hidden; }, null, { timeout: 6000 }).catch(() => {});
    const a = await warned(dmA), bw = await warned(dmB);
    check('P11-06', 'Sync', 'Both DM tabs warn that another DM tab is open', a && bw, 'notice in A and B', `A ${a}, B ${bw}; toasts ${toastsA.filter(t => /Another/.test(t)).join(' | ') || 'none'}`, { severity: 'Low' });
  }
  // close A: TV re-pairs to B after timeout
  await dmA.close(); await tv.waitForTimeout(4500);
  { const bb = await tv.evaluate(() => window.__T.SyncManager.boundDmId) === await dmB.evaluate(() => window.__T.SyncManager.tabId); check('P11-07', 'Sync', 'Closing A: TV re-pairs with the remaining DM tab', bb, 'paired to B', String(bb), { severity: 'Medium' }); }
  check('P11-08', 'Console', 'No page errors on DM tab B', dmB.__errs.length === 0, '0', dmB.__errs.join(' | ') || '0');
  L.save('pass11');
  await b.close();
})();
