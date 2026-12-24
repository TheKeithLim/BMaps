const L = require('./lib.js');
(async () => {
  const b = await L.chromium.launch();
  const ctx = await L.newContext(b);
  const dm = await L.open(ctx, '', 'DM');
  const [tv] = await Promise.all([ctx.waitForEvent('page'), dm.evaluate(() => window.__T.SyncManager.openPlayerWindow())]);
  await tv.setViewportSize({ width: 1400, height: 900 });
  await tv.waitForFunction(() => window.__T && window.__T.State); await tv.waitForTimeout(2500);
  const errs=[]; tv.on('pageerror', e=>errs.push('TV '+e.message)); dm.on('pageerror', e=>errs.push('DM '+e.message));
  const res=[]; const ck=(id,d,ok,det)=>res.push(`${ok?'Pass':'Fail'}\t${id} ${d} — ${det}`);
  const addProp = (extra) => dm.evaluate((extra) => { const T=window.__T; const c=document.createElement('canvas'); c.width=c.height=64; const g=c.getContext('2d'); g.fillStyle='#ff0000'; g.fillRect(0,0,64,64);
    const pc=T.State.tokens.find(t=>t.type==='player'); const cell=T.State.grid.cellSize;
    const p=T.PropManager.createProp({ name:'Red', imageUrl:c.toDataURL(), x: pc.x + cell*5, y: pc.y, widthCells: 14, heightCells: 3, ...extra });
    T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SyncManager.broadcastNow({includeMap:false, includeFog:true}); return p.id; }, extra);
  // sample screen pixels at world points; find a visible + an unexplored point inside the prop rect
  const probe = (id) => tv.evaluate((id) => { const T=window.__T, F=T.FogEngine; F.markDirty(true); F.recompute(); T.Viewport.fitToMap(); T.Renderer.draw();
    const p=T.State.mapProps.find(q=>q.id===id); const cell=T.State.grid.cellSize; const hw=p.widthCells*cell/2, hh=p.heightCells*cell/2;
    const cv=document.getElementById('vtt-canvas'); const g=cv.getContext('2d'); const dpr=T.Viewport.dpr, cam=T.State.camera;
    const out={visibleRed:0, visibleN:0, hiddenRed:0, hiddenN:0, exploredRed:0, exploredN:0};
    for (let i=0;i<60;i++) for (let j=0;j<5;j++) { const wx=p.x-hw+ (i+0.5)*(2*hw/60), wy=p.y-hh+(j+0.5)*(2*hh/5);
      const v=F.getVisibilityAt(wx,wy); const sx=(wx*cam.zoom+cam.x)*dpr, sy=(wy*cam.zoom+cam.y)*dpr; const d=g.getImageData(Math.round(sx),Math.round(sy),1,1).data;
      const red = d[0]>120 && d[1]<80 && d[2]<80; const k = v==='color'||v==='darkvision' ? 'visible' : v==='explored' ? 'explored' : 'hidden';
      out[k+'N']++; if (red) out[k+'Red']++; }
    return out; }, id);
  const id1 = await addProp({}); await tv.waitForTimeout(1500);
  let r = await probe(id1);
  ck('PR1','Prop shows where the PC can see', r.visibleN>0 && r.visibleRed >= r.visibleN*0.8, JSON.stringify(r));
  ck('PR2','No prop pixels in unexplored fog / behind walls', r.hiddenN>0 && r.hiddenRed===0, JSON.stringify(r));
  const seen1 = await tv.evaluate((id) => window.__T.State.mapProps.find(q=>q.id===id).seen, id1);
  ck('PR3','Prop becomes seen once partly in vision', seen1===true, 'seen='+seen1);
  // PC leaves: seen prop remains in explored memory (dimmed, not bright red)
  await dm.evaluate(() => { const T=window.__T; const pc=T.State.tokens.find(t=>t.type==='player'); window.__px=pc.x; pc.x += 0; T.State.tokens.filter(t=>t.type==='player').forEach(t=>t.hidden=true); T.FogEngine.markDirty(true); T.FogEngine.recompute(); T.SyncManager.broadcastNow({includeMap:false, includeFog:true}); });
  await tv.waitForTimeout(1500);
  const dim = await tv.evaluate((id) => { const T=window.__T, F=T.FogEngine; F.markDirty(true); F.recompute(); T.Viewport.fitToMap(); T.Renderer.draw();
    const p=T.State.mapProps.find(q=>q.id===id); const cam=T.State.camera, dpr=T.Viewport.dpr; const cv=document.getElementById('vtt-canvas'); const g=cv.getContext('2d');
    const cell=T.State.grid.cellSize; let best=null; for (let i=-6;i<=6;i++){ const wx=p.x+i*cell*0.5, wy=p.y; if (F.getVisibilityAt(wx,wy)==='explored'){ const d=g.getImageData(Math.round((wx*cam.zoom+cam.x)*dpr),Math.round((wy*cam.zoom+cam.y)*dpr),1,1).data; best=[...d.slice(0,3)]; break; } } return best; }, id1);
  ck('PR4','Seen prop stays dimmed in explored memory after PCs leave', dim && dim[0] > dim[1] + 20 && dim[0] < 200, JSON.stringify(dim));
  // new prop in explored area, never seen: invisible
  await dm.evaluate((id) => { const T=window.__T; T.State.mapProps = T.State.mapProps.filter(q=>q.id!==id); }, id1);
  const id2 = await addProp({}); await tv.waitForTimeout(1500);
  const r2 = await probe(id2); console.log('seen2', await dm.evaluate((id)=>{const T=window.__T; const p=T.State.mapProps.find(q=>q.id===id); return [p.seen, p.x, p.y, T.FogEngine.getVisibilityAt(p.x,p.y), T.State.tokens.filter(t=>t.type==='player').map(t=>t.hidden)];}, id2), await tv.evaluate((id)=>window.__T.State.mapProps.find(q=>q.id===id).seen, id2));
  ck('PR5','New prop in explored area the PCs never saw stays hidden', r2.exploredN>0 && r2.exploredRed===0 && r2.visibleRed===0, JSON.stringify(r2));
  ck('PR6','No page errors', errs.length===0, errs.join(' | ')||'none');
  await tv.screenshot({ path: 'shots/props-tv.png' });
  console.log(res.join('\n'));
  await b.close();
})();
