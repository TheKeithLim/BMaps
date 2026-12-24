const L = require('./lib.js'); const { check, setPass } = L; setPass('5');
(async () => {
  const browser = await L.chromium.launch(); const ctx = await L.newContext(browser);
  const dm = await L.open(ctx, '', 'DM'); const pl = await L.open(ctx, '#player', 'PL'); await dm.waitForTimeout(800);
  // locked player pop-out: DM-only label DOM must not exist
  const dom = await pl.evaluate(() => ({ section: !!document.getElementById('note-modal-dm-section'), tip: !!document.getElementById('canvas-link-tooltip'), fallback: !!document.getElementById('input-local-scene-link-fallback'), dmOnlyChk: !!document.getElementById('note-modal-dm-only') }));
  check('P5-46', 'Labels', 'Locked Player pop-out has no DM-only label controls in the DOM (link type, DM-only checkbox, link tooltip, scene file picker)', !dom.section && !dom.tip && !dom.fallback && !dom.dmOnlyChk, 'all absent', JSON.stringify(dom), { severity: 'Medium', source: 'commit 737cd7d' });
  // DM page switched to Player View: annotate modal hides the DM section
  await dm.evaluate(() => { const t = window.__T; t.UI.setViewMode('player'); t.UI.setTool('annotate'); });
  const s = await L.screenPos(dm, 6 * 70, 6 * 70); await dm.mouse.click(s.x, s.y); await dm.waitForTimeout(300);
  const vis = await dm.evaluate(() => { const m = document.getElementById('note-editor-modal'); const sec = document.getElementById('note-modal-dm-section'); return { modal: m.classList.contains('visible'), dmSectionVisible: !!sec && sec.offsetParent !== null, linkTypeVisible: !!document.getElementById('note-modal-link-type')?.offsetParent }; });
  check('P5-47', 'Labels', 'Player View annotate editor hides the DM-only / hyperlink options', vis.modal && !vis.dmSectionVisible && !vis.linkTypeVisible, 'modal open; DM section hidden', JSON.stringify(vis), { severity: 'Medium', source: 'commit de39795' });
  L.save(process.env.APP && process.env.APP !== 'app.html' ? 'pass5b-old' : 'pass5b'); await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
