const { chromium } = require('playwright');
const URL='http://127.0.0.1:8765/' + (process.env.APP || 'app.html');
const res=[];const check=(id,d,ok,info)=>{res.push(ok);console.log((ok?'Pass':'Fail')+'\t'+id+' '+d+' — '+JSON.stringify(info))};
(async()=>{const b=await chromium.launch();
 const ctx=await b.newContext({viewport:{width:1400,height:900}});
 await require('./lib.js').addSampleStart(ctx);   // the start these checks were written for (B10: the app starts blank)
 const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto(URL);await p.waitForFunction(()=>window.__T&&window.__T.State);await p.waitForTimeout(800);
 const S=()=>p.evaluate(()=>({grid:document.getElementById('btn-toggle-grid').getAttribute('aria-pressed'),snap:document.getElementById('btn-toggle-snap').getAttribute('aria-pressed'),zoom:document.getElementById('zoom-readout').textContent,dice:document.getElementById('dice-panel').classList.contains('open'),init:document.getElementById('init-panel').classList.contains('open'),chat:document.getElementById('chat-panel').classList.contains('open')}));
 const s0=await S();
 await p.click('#btn-toggle-grid');await p.click('#btn-toggle-snap');await p.click('#btn-zoom-in');await p.waitForTimeout(150);
 await p.click('#btn-toggle-dice');await p.click('#btn-toggle-init');await p.click('#btn-toggle-chat');await p.waitForTimeout(250);
 const s1=await S();
 check('L1','Every dock button works',s1.grid!==s0.grid&&s1.snap!==s0.snap&&s1.zoom!==s0.zoom&&s1.dice&&s1.init&&s1.chat,{s0,s1});
 const toks=await p.evaluate(()=>window.__T.State.tokens.length);
 await p.click('#btn-fit-map');await p.waitForTimeout(150);
 check('L2','Clicking the dock does not act on the map',await p.evaluate(()=>window.__T.State.tokens.length)===toks,{toks});
 await p.click('#btn-dock-fold');await p.waitForTimeout(250);
 const hid=await p.evaluate(()=>{const d=document.getElementById('map-dock');return {c:d.classList.contains('collapsed'),chatVis:document.getElementById('btn-toggle-chat').offsetParent!==null,zoomVis:document.getElementById('zoom-readout').offsetParent!==null}});
 await p.reload();await p.waitForFunction(()=>window.__T&&window.__T.State);await p.waitForTimeout(600);
 const kept=await p.evaluate(()=>document.getElementById('map-dock').classList.contains('collapsed'));
 check('L3','Dock collapses to zoom pill and stays collapsed after reload',hid.c&&!hid.chatVis&&hid.zoomVis&&kept,{hid,kept});
 await p.click('#btn-dock-fold');
 // live / prep edge
 const live0=await p.evaluate(()=>({prep:document.getElementById('app-shell').classList.contains('scene-prep'),bg:getComputedStyle(document.getElementById('live-edge')).backgroundColor}));
 await p.click('#btn-new-scene');await p.waitForTimeout(500);
 const prep=await p.evaluate(()=>({prep:document.getElementById('app-shell').classList.contains('scene-prep'),bg:getComputedStyle(document.getElementById('live-edge')).backgroundImage.slice(0,30),pill:document.getElementById('prep-mode-pill').title,send:getComputedStyle(document.getElementById('btn-send-scene-live')).display}));
 await p.click('#btn-send-scene-live');await p.waitForTimeout(500);
 const live1=await p.evaluate(()=>document.getElementById('app-shell').classList.contains('scene-prep'));
 check('L4','Map edge is red when live, dashed while prepping, red again after Send',!live0.prep&&/224, 96, 79/.test(live0.bg)&&prep.prep&&/repeating/.test(prep.bg)&&/Players still see/.test(prep.pill)&&prep.send!=='none'&&!live1,{live0,prep,live1});
 // TV clean mode + player view
 await p.click('#btn-view-player');await p.waitForTimeout(400);
 const pv=await p.evaluate(()=>({dock:getComputedStyle(document.getElementById('map-dock')).display,edge:getComputedStyle(document.getElementById('live-edge')).display}));
 await p.click('#btn-tv-clean-mode');await p.waitForTimeout(300);
 const tv=await p.evaluate(()=>getComputedStyle(document.getElementById('map-dock')).display);
 await p.keyboard.press('Escape');await p.click('#btn-view-dm').catch(()=>{});
 check('L5','Player view keeps the dock, hides the live edge; TV mode hides the dock',pv.dock!=='none'&&pv.edge==='none'&&tv==='none',{pv,tv});
 // single-row topbar at 1400 and 1024
 for (const w of [1400,1024]){await p.setViewportSize({width:w,height:800});await p.waitForTimeout(300);
  const h=await p.evaluate(()=>document.querySelector('.topbar').getBoundingClientRect().height);
  check('L6-'+w,'Top bar is one row at '+w+'px',h<=50,{h});}
 // dock vs bottom overlays
 await p.setViewportSize({width:1024,height:768});await p.waitForTimeout(300);
 const ov=await p.evaluate(()=>{const r=id=>{const e=document.getElementById(id);if(!e||e.offsetParent===null)return null;return e.getBoundingClientRect()};const d=r('map-dock'),h=r('coord-hud'),c=r('controls-hint');const hit=(a,b)=>a&&b&&!(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top);return {hud:hit(d,h),hint:hit(d,c)}});
 check('L7','Dock does not overlap coordinate HUD or hint at 1024px',!ov.hud&&!ov.hint,ov);
 check('L8','No page errors (desktop)',errs.length===0,errs.slice(0,3));
 await ctx.close();
 // mobile
 const m=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await require('./lib.js').addSampleStart(m);
 const q=await m.newPage();const merr=[];q.on('pageerror',e=>merr.push(e.message));
 await q.goto(URL);await q.waitForFunction(()=>window.__T&&window.__T.State);await q.waitForTimeout(800);
 const mb=await q.evaluate(()=>{const lb=document.querySelector('.leftbar').getBoundingClientRect();const vp=document.getElementById('viewport').getBoundingClientRect();return {railTop:Math.round(lb.top),railH:Math.round(lb.height),vpBottom:Math.round(vp.bottom),vpW:Math.round(vp.width),dockCollapsed:document.getElementById('map-dock').classList.contains('collapsed'),toggleVis:(()=>{const r=document.getElementById('btn-toggle-inspector').getBoundingClientRect();return r.right<=innerWidth&&r.left>=0})()}});
 check('M1','Phone: tools along the bottom, map full width, dock folded, inspector button on screen',mb.railTop>=780&&mb.vpW===390&&mb.vpBottom<=mb.railTop+1&&mb.dockCollapsed&&mb.toggleVis,mb);
 await q.tap('#btn-toggle-inspector');await q.waitForTimeout(400);
 const H=()=>q.evaluate(()=>Math.round(document.getElementById('rightbar').getBoundingClientRect().height));
 const h0=await H();
 const g=await q.$('#sheet-grab');const gb=await g.boundingBox();
 const drag=async(dy)=>{await q.mouse.move(gb.x+gb.width/2,gb.y+8);await q.mouse.down();await q.mouse.move(gb.x+gb.width/2,gb.y+8+dy,{steps:10});await q.mouse.up();await q.waitForTimeout(350)};
 await drag(-300);const hUp=await H();const snapUp=await q.$eval('#sheet-grab',e=>e.getAttribute('aria-valuetext'));
 const gb2=await g.boundingBox();Object.assign(gb,gb2);
 await drag(900);await q.waitForTimeout(300);
 const closed=await q.evaluate(()=>document.getElementById('app-shell').classList.contains('inspector-collapsed'));
 check('M2','Phone sheet opens at half, drags up to full, drag down closes it',h0>350&&h0<450&&snapUp==='Full'&&hUp>650&&closed,{h0,hUp,snapUp,closed});
 await q.tap('#btn-toggle-inspector');await q.waitForTimeout(400);
 const reopen=await H();
 check('M3','Sheet reopens at the height you last chose',reopen>650,{reopen});
 check('M4','No page errors (phone)',merr.length===0,merr.slice(0,3));
 await b.close();
 console.log('SUMMARY',res.filter(Boolean).length+'/'+res.length);
})();
