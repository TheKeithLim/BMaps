const L = require('./lib.js');
(async () => {
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const res = []; const ck = (id, d, ok, det) => res.push(`${ok?'Pass':'Fail'}\t${id} ${d} — ${det}`);
  const dm = await L.open(ctx, '', 'DM');
  const errs=[]; dm.on('pageerror', e=>errs.push('DM '+e.message));
  const ui = () => dm.evaluate(() => ({ tv: document.getElementById('dm-sync-dot').classList.contains('connected'), share: document.getElementById('share-live-dot').classList.contains('connected'), stop: document.getElementById('btn-stop-sharing').style.display, count: document.getElementById('share-count-badge').textContent }));
  // S1 handle TV
  const [tv] = await Promise.all([ctx.waitForEvent('page'), dm.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  await tv.waitForFunction(() => window.__T && window.__T.State); await tv.waitForTimeout(2500);
  let u = await ui(); ck('S1','TV open: green + Stop Sharing shown', u.tv && u.stop==='block', JSON.stringify(u));
  await tv.close(); await dm.waitForTimeout(2500);
  u = await ui(); ck('S2','TV closed: no longer green, Stop hidden', !u.tv && !u.share && u.stop==='none', JSON.stringify(u));
  // S3 handle-less TV (opened directly, e.g. before DM reload)
  const tv2 = await ctx.newPage(); tv2.on('pageerror', e=>errs.push('TV2 '+e.message)); await tv2.goto('http://127.0.0.1:8765/app.html#player');
  await tv2.waitForFunction(() => window.__T && window.__T.State); await tv2.waitForTimeout(4000);
  u = await ui(); ck('S3','Handle-less TV: green via heartbeat', u.tv && u.stop==='block', JSON.stringify(u));
  await tv2.close(); await dm.waitForTimeout(2500);
  u = await ui(); ck('S4','Handle-less TV closed: not green', !u.tv && u.stop==='none', JSON.stringify(u));
  // S5 heartbeat timeout without goodbye: freeze TV's heartbeat
  const tv3 = await ctx.newPage(); await tv3.goto('http://127.0.0.1:8765/app.html#player');
  await tv3.waitForFunction(() => window.__T && window.__T.State); await tv3.waitForTimeout(4000);
  await tv3.evaluate(() => { const S = window.__T.SyncManager; S.postEnvelope = () => {}; });
  await dm.waitForTimeout(12500);
  u = await ui(); ck('S5','TV that stops answering goes grey within ~12s', !u.tv, JSON.stringify(u));
  await tv3.close();
  // S6 Stop Sharing: handle TV closes, handle-less TV blanks
  const [tv4] = await Promise.all([ctx.waitForEvent('page'), dm.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  await tv4.waitForFunction(() => window.__T && window.__T.State); await tv4.waitForTimeout(2500);
  const tv5 = await ctx.newPage(); await tv5.goto('http://127.0.0.1:8765/app.html#player');
  await tv5.waitForFunction(() => window.__T && window.__T.State); await tv5.waitForTimeout(4000);
  await dm.click('#btn-share-menu'); await dm.waitForTimeout(300);
  await dm.click('#btn-stop-sharing'); await dm.waitForTimeout(1500);
  const tv4closed = tv4.isClosed();
  const ov = tv5.isClosed() ? 'closed' : await tv5.evaluate(() => document.getElementById('sharing-stopped-overlay')?.textContent || 'none');
  await dm.waitForTimeout(1500);
  u = await ui(); ck('S6','Stop Sharing closes TV, blanks the other, status grey', tv4closed && ov !== 'none' && !u.tv && u.stop==='none', `tv4closed=${tv4closed} tv5=${ov} ${JSON.stringify(u)}`);
  // S7 re-open after stop works
  const [tv6] = await Promise.all([ctx.waitForEvent('page'), dm.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  await tv6.waitForFunction(() => window.__T && window.__T.State); await tv6.waitForTimeout(2500);
  const ok7 = await tv6.evaluate(() => !document.getElementById('sharing-stopped-overlay') && window.__T.State.tokens.length > 0);
  u = await ui(); ck('S7','Re-opening the TV after Stop works', ok7 && u.tv, JSON.stringify(u));
  ck('S8','No page errors', errs.length===0, errs.join(' | ')||'none');
  console.log(res.join('\n'));
  await b.close();
})();
