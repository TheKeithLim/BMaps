const L = require('./lib.js'); const { check, setPass, shot } = L; setPass('8');
// The repository from the git remote, so the check follows a rename (fallback: the name before the rename)
const GH_REPO = (() => { try { const u = require('child_process').execSync('git remote get-url origin', { cwd: __dirname }).toString().trim(); const m = u.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/) || u.match(/\/git\/([^/]+\/[^/.]+?)(?:\.git)?$/); return m ? m[1] : 'TheKeithLim/BMaps'; } catch (_) { return 'TheKeithLim/BMaps'; } })();
const { execSync } = require('child_process');
const openAt = async (browser, opts, hash = '', label = 'P8') => { const ctx = await L.newContext(browser, opts); const p = await L.open(ctx, hash, label); return { ctx, p }; };
const layoutProbe = () => {
  const vw = innerWidth, vh = innerHeight;
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && e.offsetParent !== null; };
  const topbar = document.querySelector('.topbar');
  const tbScroll = topbar.scrollWidth > topbar.clientWidth + 1;
  let lastReachable = null; if (tbScroll) { topbar.scrollLeft = topbar.scrollWidth; const btns = [...topbar.querySelectorAll('button')].filter(b => b.offsetParent !== null); const last = btns[btns.length - 1]; const r = last.getBoundingClientRect(); lastReachable = r.right <= innerWidth + 1; topbar.scrollLeft = 0; }
  const clipped = [...document.querySelectorAll('.topbar button, .leftbar button')].filter(vis).filter(b => { const r = b.getBoundingClientRect(); const tr = (b.closest('.topbar') || b.closest('.leftbar')).getBoundingClientRect(); return r.right > Math.min(vw, tr.right) + 1 || r.bottom > Math.min(vh, tr.bottom) + 1; }).map(b => b.id || b.className + '|' + (b.getAttribute('aria-label') || b.title || b.textContent.trim().slice(0, 14)));
  const cut = [...document.querySelectorAll('button, .layer-pill, .scene-tab span, .field-label')].filter(vis).filter(b => { const cs = getComputedStyle(b); return (cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis') && b.scrollWidth > b.clientWidth + 1 && b.textContent.trim().length > 2; }).map(b => (b.id || b.className.split(' ')[0]) + ':' + b.textContent.trim().slice(0, 18));
  const vp = document.querySelector('.viewport').getBoundingClientRect();
  const rb = document.getElementById('rightbar'); const rbs = getComputedStyle(rb); const rbr = rb.getBoundingClientRect();
  return { hOverflow: document.documentElement.scrollWidth > vw + 1, tbScroll, lastReachable, clipped, cut: cut.slice(0, 8), cutN: cut.length, canvas: { w: Math.round(vp.width), h: Math.round(vp.height) }, inspector: { pos: rbs.position, visibleW: Math.max(0, Math.min(vw, rbr.right) - Math.max(0, rbr.left)) } };
};
// WCAG contrast of key controls
const contrastProbe = () => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = (el) => { const stack = []; let e = el; let img = false; while (e) { const cs = getComputedStyle(e); if (cs.backgroundImage && cs.backgroundImage !== 'none') img = true; const c = parse(cs.backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } e = e.parentElement; } let col = { r: 11, g: 13, b: 18, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) col = blend(stack[i], col); return { col, img }; };
  const sels = { 'topbar .btn': '.topbar .btn', 'tool-btn': '.leftbar .tool-btn', 'field-label': '#inspector-body .field-label', 'muted hint': '#inspector-body [style*="text-muted"]', 'scene tab': '.scene-tab span', 'layer-pill': '.layer-pill', 'card-title': '#inspector-body .card-title span' };
  const out = {};
  for (const [k, s] of Object.entries(sels)) {
    const els = [...document.querySelectorAll(s)].filter(e => e.offsetParent !== null && e.textContent.trim()).slice(0, 12);
    let worst = null;
    for (const e of els) { const cs = getComputedStyle(e); const fg = parse(cs.color); if (!fg) continue; const { col, img } = bgOf(e); const fgB = blend({ ...fg, a: fg.a * (Number(cs.opacity) || 1) }, col); const L1 = lum(fgB), L2 = lum(col); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 700; const glyph = !/[A-Za-z0-9]/.test(e.textContent); const need = (glyph || size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5; if (!worst || ratio / need < worst.ratio / worst.need) worst = { ratio: +ratio.toFixed(2), need, size, text: e.textContent.trim().slice(0, 20), img }; }
    out[k] = worst;
  }
  return out;
};
(async () => {
  const browser = await L.chromium.launch();
  /* ---------- VIEWPORTS ---------- */
  const sizes = [[1400, 900], [1024, 768], [769, 900], [768, 900], [390, 844]];
  const lay = {};
  for (const [w, h] of sizes) {
    const { ctx, p } = await openAt(browser, { viewport: { width: w, height: h } });
    await p.waitForTimeout(400);
    lay[`${w}`] = await p.evaluate(layoutProbe);
    // open chat + dice panels: they must fit on screen
    await p.click('#btn-toggle-chat').catch(() => {}); await p.click('#btn-toggle-dice').catch(() => {}); await p.waitForTimeout(300);
    lay[`${w}`].panels = await p.evaluate(() => ['chat-panel', 'dice-panel'].map(id => { const e = document.getElementById(id); if (!e || e.offsetParent === null) return id + ':hidden'; const r = e.getBoundingClientRect(); return `${id}:${r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 ? 'fits' : `OFF(${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`}`; }));
    lay[`${w}`].overlap = await p.evaluate(() => { const a = document.getElementById('chat-panel').getBoundingClientRect(), b = document.getElementById('dice-panel').getBoundingClientRect(); const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)), iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); return Math.round(100 * ix * iy / Math.max(1, Math.min(a.width * a.height, b.width * b.height))); });
    lay[`${w}`].leftbarHidden = await p.evaluate(() => { const lb = document.querySelector('.leftbar'); return [...lb.querySelectorAll('button')].filter(x => x.offsetParent && x.getBoundingClientRect().bottom > innerHeight + 1).map(x => x.getAttribute('aria-label')); });
    lay[`${w}`].shot = await shot(p, `p8-${w}x${h}`);
    if (w === 1400) lay.contrast = await p.evaluate(contrastProbe);
    lay[`${w}`].errs = p.__errs.length;
    await ctx.close();
  }
  for (const [w, h] of sizes) {
    const r = lay[`${w}`];
    const ok = !r.hOverflow && (r.clipped.filter(x => !/^tool-btn/.test(x)).length === 0 || (r.tbScroll && r.lastReachable)) && r.overlap < 25 && r.canvas.w > 200 && r.canvas.h > 200 && r.panels.every(x => !/OFF/.test(x)) && r.errs === 0;
    check(`P8-${w}`, 'Responsive', `${w}×${h}: no page overflow, no clipped bar buttons, canvas usable, chat/dice panels on screen`, ok, 'all true; chat/dice overlap < 25%', JSON.stringify({ ...r, shot: undefined }), { severity: 'Medium', source: 'Prompt (viewports)', evidence: r.shot });
  }
  const hiddenTools = sizes.map(([w]) => [w, lay[`${w}`].leftbarHidden]).filter(([, v]) => v.length);
  check('P8-leftbar', 'Responsive', 'Every left-rail tool is visible without scrolling the rail', hiddenTools.length === 0, 'all tools on screen', JSON.stringify(hiddenTools) + ' (rail scrolls; no visible scroll cue)', { severity: 'Low', source: 'Prompt (cut-off / overlapping UI)' });
  const drawer768 = lay['768'].inspector.pos === 'fixed', drawer769 = lay['769'].inspector.pos === 'fixed';
  check('P8-drawer', 'Responsive', 'Inspector becomes a fixed drawer at ≤768 px and stays docked at 769 px', drawer768 && !drawer769, '768: fixed; 769: docked', `768=${lay['768'].inspector.pos}, 769=${lay['769'].inspector.pos}`, { source: 'CSS @media (max-width:768px)' });
  const cutAny = sizes.map(([w]) => `${w}:${lay[`${w}`].cutN}`).join(' ');
  check('P8-cut', 'Responsive', 'Text cut off with ellipsis in buttons/labels', sizes.every(([w]) => lay[`${w}`].cutN === 0), 'none', `${cutAny}; e.g. ${JSON.stringify(lay['390'].cut)} ${JSON.stringify(lay['1024'].cut)}`, { severity: 'Low', source: 'Prompt (cut-off text)', status: sizes.every(([w]) => lay[`${w}`].cutN === 0) ? null : 'Unknown' });
  const bad = Object.entries(lay.contrast).filter(([, v]) => v && v.ratio < v.need);
  check('P8-contrast', 'Accessibility', 'WCAG AA contrast on topbar buttons, tool buttons, labels, hints, tabs, layer pill, card titles', bad.length === 0, '≥ 4.5:1 (≥ 3:1 large)', JSON.stringify(lay.contrast), { severity: 'Low', source: 'WCAG 2.1 AA' });

  /* ---------- TOUCH ---------- */
  const { ctx: tctx, p: tp } = await openAt(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }, '', 'TOUCH');
  const cdp = await tctx.newCDPSession(tp);
  const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1, radiusX: 2, radiusY: 2, force: 1 })) });
  const swipe = async (from, to, steps = 8) => { await touch('touchStart', [from]); for (let i = 1; i <= steps; i++) { await touch('touchMove', [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }]); await tp.waitForTimeout(16); } await touch('touchEnd', []); await tp.waitForTimeout(200); };
  const T = (fn, a) => tp.evaluate(fn, a);
  const hoverNone = await T(() => matchMedia('(hover: none)').matches);
  await T(() => { const t = window.__T; t.State.tokens = []; t.UI.setLayer('tokens'); t.UI.setTool('select'); t.Viewport.fitToMap(); if (!document.getElementById('app-shell').classList.contains('inspector-collapsed')) t.UI.setInspectorCollapsed(true); });
  await tp.waitForTimeout(300);
  const vpR = await T(() => { const r = document.querySelector('.viewport').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const mid = { x: vpR.x + vpR.w / 2, y: vpR.y + vpR.h / 2 };
  // pan: 1 finger in tap-path tool, 2 fingers in select tool, 1 finger in select tool (DM)
  const camNow = () => T(() => ({ ...window.__T.State.camera }));
  await T(() => window.__T.UI.setTool('tap-path'));
  let cam0 = await camNow(); await swipe({ x: mid.x - 60, y: mid.y }, { x: mid.x + 40, y: mid.y + 60 }); let cam1 = await camNow();
  const panTap = [Math.round(cam1.x - cam0.x), Math.round(cam1.y - cam0.y)];
  await T(() => window.__T.UI.setTool('select'));
  cam0 = await camNow();
  await touch('touchStart', [{ x: mid.x - 30, y: mid.y, id: 1 }, { x: mid.x + 30, y: mid.y, id: 2 }]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: mid.x - 30 + i * 10, y: mid.y + i * 5, id: 1 }, { x: mid.x + 30 + i * 10, y: mid.y + i * 5, id: 2 }]); await tp.waitForTimeout(16); }
  await touch('touchEnd', []); await tp.waitForTimeout(200);
  cam1 = await camNow(); const pan2 = [Math.round(cam1.x - cam0.x), Math.round(cam1.y - cam0.y)];
  cam0 = await camNow(); await swipe({ x: mid.x - 60, y: mid.y }, { x: mid.x + 40, y: mid.y + 60 }); cam1 = await camNow();
  const pan1sel = [Math.round(cam1.x - cam0.x), Math.round(cam1.y - cam0.y)];
  check('P8-T1', 'Touch', 'Pan: 1-finger drag (tap-path tool) and 2-finger drag (select tool) move the view by the drag distance', Math.abs(panTap[0] - 100) < 15 && Math.abs(panTap[1] - 60) < 15 && Math.abs(pan2[0] - 80) < 15 && Math.abs(pan2[1] - 40) < 15, 'Δ≈(100,60) and Δ≈(80,40)', `tap-path 1-finger=${panTap}; select 2-finger=${pan2}; select 1-finger=${pan1sel} (marquee instead of pan)`, { source: 'code (1-finger pan in tap tools, 2-finger pan)' });
  await T(() => window.__T.SelectionManager.clear());
  // pinch
  const z0 = await T(() => window.__T.State.camera.zoom);
  await touch('touchStart', [{ x: mid.x - 40, y: mid.y, id: 1 }, { x: mid.x + 40, y: mid.y, id: 2 }]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: mid.x - 40 - i * 10, y: mid.y, id: 1 }, { x: mid.x + 40 + i * 10, y: mid.y, id: 2 }]); await tp.waitForTimeout(16); }
  await touch('touchEnd', []); await tp.waitForTimeout(200);
  const z1 = await T(() => window.__T.State.camera.zoom);
  check('P8-T2', 'Touch', 'Two-finger pinch out (80 → 240 px) zooms in ≈3×', z1 / z0 > 2.2 && z1 / z0 < 3.6, 'zoom × ~3 (or clamped)', `${z0.toFixed(2)} → ${z1.toFixed(2)} (×${(z1 / z0).toFixed(2)})`, { source: 'code (pinch-to-zoom)' });
  // token drag
  await T(() => { const t = window.__T; t.Viewport.fitToMap(); const c = t.State.grid.cellSize; t.TokenManager.createToken({ type: 'player', name: 'TouchHero', x: c * 3.5, y: c * 3.5 }); t.Renderer.requestRender(); });
  await tp.waitForTimeout(200);
  const tok0 = await T(() => { const k = window.__T.State.tokens.find(x => x.name === 'TouchHero'); return { x: k.x, y: k.y }; });
  const a = await L.screenPos(tp, tok0.x, tok0.y); const c = await T(() => window.__T.State.grid.cellSize);
  const b = await L.screenPos(tp, tok0.x + c * 2, tok0.y);
  await swipe(a, b, 10);
  const tok1 = await T(() => { const k = window.__T.State.tokens.find(x => x.name === 'TouchHero'); return { x: k.x, y: k.y }; });
  check('P8-T3', 'Touch', 'Touch-drag a token 2 squares right', tok1.x === tok0.x + c * 2 && tok1.y === tok0.y, `x+${c * 2}`, `Δx=${tok1.x - tok0.x}, Δy=${tok1.y - tok0.y}`, { source: 'README (mobile)' });
  // tap-path: select token, tap 2 cells
  await T(() => { const t = window.__T; const k = t.State.tokens.find(x => x.name === 'TouchHero'); t.SelectionManager.setSelection('tokens', [k.id]); t.UI.setTool('tap-path'); });
  const tap = async (pt) => { await touch('touchStart', [pt]); await tp.waitForTimeout(40); await touch('touchEnd', []); await tp.waitForTimeout(250); };
  await tap(await L.screenPos(tp, tok1.x, tok1.y));
  await tap(await L.screenPos(tp, tok1.x, tok1.y + c * 2));
  await tap(await L.screenPos(tp, tok1.x + c * 2, tok1.y + c * 2));
  const tpPts = await T(() => window.__T.State.tapPath.points.length);
  const bar = await T(() => { const b = document.querySelector('#touch-move-bar, .touch-move-bar'); return b ? getComputedStyle(b).display !== 'none' && b.offsetParent !== null : null; });
  check('P8-T4', 'Touch', 'Tap-to-Move: tap token then 2 cells → path with 3 points and the move bar shows', tpPts === 3 && bar !== false, '3 points; bar visible', `points=${tpPts}, bar=${bar}`, { source: 'Tooltip (Tap-to-Move Path — Mobile)' });
  await tp.keyboard.press('Enter').catch(() => {}); await tp.waitForTimeout(300);
  const tok2 = await T(() => { const k = window.__T.State.tokens.find(x => x.name === 'TouchHero'); return { x: k.x, y: k.y }; });
  check('P8-T5', 'Touch', 'Committing the tap path moves the token to the last point', tok2.x === tok1.x + c * 2 && tok2.y === tok1.y + c * 2, `(${tok1.x + c * 2}, ${tok1.y + c * 2})`, `(${tok2.x}, ${tok2.y})`, { source: 'code (TapPath.commit)' });
  // no hover tooltips on touch
  await T((c) => { const t = window.__T; t.UI.setTool('select'); t.EffectsManager.createAnnotation({ x: c * 6.5, y: c * 6.5, text: 'Touch link', linkType: 'url', linkTarget: 'https://example.com/t' }); window.open = () => null; t.Renderer.requestRender(); }, c);
  await tp.waitForTimeout(200);
  const lp = await L.screenPos(tp, c * 6.5, c * 6.5);
  await touch('touchStart', [lp]); await tp.waitForTimeout(80); await touch('touchMove', [{ x: lp.x + 1, y: lp.y }]); await tp.waitForTimeout(150);
  const tipShown = await T(() => { const e = document.getElementById('canvas-link-tooltip'); return !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).opacity !== '0' && e.classList.contains('visible'); });
  await touch('touchEnd', []);
  const railTip = await T(() => { const e = document.querySelector('.rail-tooltip'); return e ? getComputedStyle(e).display : 'n/a'; });
  check('P8-T6', 'Touch', 'No hover tooltips with touch: link tooltip not shown while pressing a link label; rail tooltips hidden', hoverNone && !tipShown && (railTip === 'none' || railTip === 'n/a'), '(hover:none) true; tooltip hidden', `hover:none=${hoverNone}, linkTip=${tipShown}, railTip=${railTip}`, { severity: 'Low', source: 'CSS @media (hover:none)' });
  // drawer opens / Esc closes
  await tp.click('#btn-toggle-inspector').catch(() => {}); await tp.waitForTimeout(300);
  const drawerOpen = await T(() => !document.getElementById('app-shell').classList.contains('inspector-collapsed'));
  const covers = await T(() => { const r = document.getElementById('rightbar').getBoundingClientRect(); return Math.round(r.width) + 'px of ' + innerWidth; });
  await tp.keyboard.press('Escape'); await tp.waitForTimeout(300);
  const drawerClosed = await T(() => document.getElementById('app-shell').classList.contains('inspector-collapsed'));
  check('P8-T7', 'Touch', 'At 390 px the inspector drawer opens from its button and Esc closes it', drawerOpen && drawerClosed, 'open then closed', `open=${drawerOpen} (${covers}), closed after Esc=${drawerClosed}`, { source: 'code (Esc closes mobile inspector)', evidence: await shot(tp, 'p8-touch') });
  check('P8-T-errors', 'Console', 'No errors during touch tests', tp.__errs.length === 0, 'none', tp.__errs.slice(0, 4).join(' || '), { severity: 'Medium' });
  await tctx.close();

  /* ---------- DEPLOYED ---------- */
  check('P8-D1', 'Deployed', 'Load live, /preview/ and a PR build; app boots with no console errors', false, 'boots', 'thekeithlim.github.io is not on this environment\'s network allowlist (proxy 403) — not reachable from here', { severity: 'Medium', source: 'Prompt', status: 'Blocked' });
  let runs = '';
  try { runs = execSync(`gh api "repos/${GH_REPO}/actions/runs?per_page=10" --jq '.workflow_runs[] | select(.name=="Deploy Live & Preview Pages") | [.head_branch, .head_sha[0:7], .event, .conclusion] | @tsv'`, { cwd: process.env.REPO || require('path').resolve(__dirname, '..', '..') }).toString(); } catch (e) { runs = 'gh error: ' + e.message; }
  const main = execSync('git rev-parse --short origin/main', { cwd: process.env.REPO || require('path').resolve(__dirname, '..', '..') }).toString().trim();
  const prev = execSync('git rev-parse --short origin/preview', { cwd: process.env.REPO || require('path').resolve(__dirname, '..', '..') }).toString().trim();
  const okMain = new RegExp(`main\\t${main}\\tpush\\tsuccess`).test(runs), okPrev = new RegExp(`preview\\t${prev}\\tpush\\tsuccess`).test(runs);
  let prs = ''; try { prs = execSync(`gh api "repos/${GH_REPO}/pulls?state=open&per_page=100" --jq 'length'`).toString().trim(); } catch (e) { prs = '?'; }
  check('P8-D2', 'Deployed', `Pages deploy ran for main ${main} and preview ${prev} (GitHub API; substitute for loading the sites)`, okMain && okPrev, 'success for both heads', `${runs.trim().split('\n').slice(0, 4).join(' | ')}; open PRs=${prs}`, { severity: 'Medium', source: '.github/workflows/pages.yml' });
  L.save('pass8'); await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); L.save('pass8'); process.exit(1); });
