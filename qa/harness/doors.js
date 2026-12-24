const L = require('./lib.js');
(async () => {
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await L.open(ctx, '', 'DM');
  const [tv] = await Promise.all([ctx.waitForEvent('page'), dm.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  await tv.waitForFunction(() => window.__T && window.__T.State); await tv.waitForTimeout(2500);
  const errs=[]; tv.on('pageerror', e=>errs.push('TV '+e.message)); dm.on('pageerror', e=>errs.push('DM '+e.message));
  const dmDo = async (code) => { await dm.evaluate((c) => { const T = window.__T; new Function('T', c)(T); T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SyncManager.broadcastNow({ includeMap: false, includeFog: true }); }, code); await tv.waitForTimeout(1300); };
  const vis = () => tv.evaluate(() => { const T=window.__T; const d=T.State.obstacles.find(o=>o.id==='door_test'); if(!d) return 'missing'; T.FogEngine.markDirty(true); T.FogEngine.recompute(); return T.FogEngine.getPortalVisibility(d)+' seen='+d.seen; });
  const res = [];
  const ck = (id, desc, ok, detail) => { res.push(`${ok?'Pass':'Fail'}\t${id} ${desc} — ${detail}`); };
  // setup: no walls, darkness, PC with 20/20 light, no darkvision; only one PC
  await dmDo(`T.State.obstacles=[]; T.State.lighting.globalMode='darkness'; const pcs=T.State.tokens.filter(t=>t.type==='player'); pcs.forEach((p,i)=>{p.darkvisionFt=0;p.brightLightFt=20;p.dimLightFt=20; if(i>0)p.hidden=true;}); const p=pcs[0]; p.x=300; p.y=300; T.State.lights=[];`);
  // explore region around (1000,300) then leave
  await dmDo(`const p=T.State.tokens.find(t=>t.type==='player'&&!t.hidden); p.x=1000; p.y=300;`);
  await dmDo(`const p=T.State.tokens.find(t=>t.type==='player'&&!t.hidden); p.x=300; p.y=300;`);
  // DM adds door in explored-but-not-visible area
  await dmDo(`const d=T.ObstacleManager.create({type:'door',x1:1000,y1:260,x2:1000,y2:340}); d.id='door_test';`);
  let v = await vis(); ck('D1','New door in explored area the PCs left stays hidden', v.startsWith('unexplored'), v);
  await dmDo(`const p=T.State.tokens.find(t=>t.type==='player'&&!t.hidden); p.x=960; p.y=300;`);
  v = await vis(); ck('D2','Door becomes visible once in live vision', v.startsWith('color') && v.endsWith('true'), v);
  await dmDo(`const p=T.State.tokens.find(t=>t.type==='player'&&!t.hidden); p.x=300; p.y=300;`);
  v = await vis(); ck('D3','Seen door stays in explored memory after PCs leave', v.startsWith('explored'), v);
  // TV reload keeps it
  await tv.reload(); await tv.waitForFunction(() => window.__T && window.__T.State); await tv.waitForTimeout(3000);
  v = await vis(); ck('D4','After TV reload the seen door is still remembered', v.startsWith('explored'), v);
  // wall converted to door mid-game
  await dmDo(`const w=T.ObstacleManager.create({type:'wall',x1:1000,y1:400,x2:1000,y2:480}); w.id='door_test2';`);
  const conv = await dm.evaluate(() => { const T=window.__T; const w=T.State.obstacles.find(o=>o.id==='door_test2'); T.SelectionManager.setSelection('walls',[w.id]); T.State.activeLayer='walls'; T.UI.renderInspector(); const sel=document.getElementById('obs-type-sel'); if(!sel) return 'no select'; sel.value='door'; sel.dispatchEvent(new Event('change')); T.SyncManager.broadcastNow({includeMap:false,includeFog:true}); return w.type+' seen='+w.seen; });
  await tv.waitForTimeout(1300);
  const v2 = await tv.evaluate(() => { const T=window.__T; const d=T.State.obstacles.find(o=>o.id==='door_test2'); T.FogEngine.markDirty(true); T.FogEngine.recompute(); return d ? T.FogEngine.getPortalVisibility(d)+' seen='+d.seen : 'missing'; });
  ck('D5','Wall turned into a door in explored area stays hidden', conv.endsWith('false') && v2.startsWith('unexplored'), `${conv} / TV ${v2}`);
  // legacy save: doors without seen flag behave as before
  const leg = await tv.evaluate(async () => { const T=window.__T; const p=T.SessionManager.serialize({includeMap:false,includeFog:true,forceManualFog:true}); p.obstacles.forEach(o=>delete o.seen); await T.SessionManager.importFromObject(p,{fromSync:true}); const d=T.State.obstacles.find(o=>o.id==='door_test2'); T.FogEngine.markDirty(true); T.FogEngine.recompute(); return T.FogEngine.getPortalVisibility(d)+' seen='+d.seen; });
  ck('D6','Old saves (no flag) keep showing explored doors', leg.startsWith('explored'), leg);
  ck('D7','No page errors', errs.length===0, errs.join(' | ')||'none');
  console.log(res.join('\n'));
  await b.close();
})();
