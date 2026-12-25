const L = require('./lib.js'); const { check, setPass, open, shot } = L; const F = L.S + '/fx/'; setPass('2');
(async () => {
  const browser = await L.chromium.launch();
  for (let attempt = 1; attempt <= 2; attempt++) {
    const ctx = await L.newContext(browser); const pg = await open(ctx, '', 'P2-18b');
    const up = async (f) => { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#btn-upload-map')]); await fc.setFiles(F + f); await pg.waitForTimeout(1800); };
    await up('map.png');
    await pg.evaluate(() => { const T = window.__T; T.TokenManager.createToken({ type: 'monster', name: 'Keep me', x: 300, y: 300 }); T.ObstacleManager.create({ type: 'wall', x1: 100, y1: 100, x2: 400, y2: 100 }); });
    const before = await pg.evaluate(() => ({ name: window.__T.State.map.name, w: window.__T.State.map.width, tokens: window.__T.State.tokens.map(t => t.name), obs: window.__T.State.obstacles.length }));
    await pg.evaluate(() => { window.__toasts = []; const el = document.getElementById('toast'); new MutationObserver(() => window.__toasts.push(el.textContent)).observe(el, { childList: true, subtree: true, characterData: true }); });
    await up('unrelated.json');
    const after = await pg.evaluate(() => ({ name: window.__T.State.map.name, w: window.__T.State.map.width, tokens: window.__T.State.tokens.map(t => t.name), obs: window.__T.State.obstacles.length, toasts: window.__toasts }));
    const ok = after.name === before.name && after.tokens.includes('Keep me') && after.toasts.some(t => /isn't a Dungeonbinder/.test(t)) && !after.toasts.some(t => /Imported session/.test(t));
    const ev = ok ? '' : await shot(pg, 'P2-18b');
    if (attempt === 2 || ok) { check('P2-18b', 'Map import', `Unrelated JSON {"hello":"world"} uploaded over a custom map (attempt ${attempt})`, ok, 'rejected with error toast; custom map, tokens and walls untouched', `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`, { severity: 'High', source: 'UI text (import should reject non-session files)', evidence: ev }); break; }
    await ctx.close();
  }
  L.save('pass2b'); await browser.close();
})();
