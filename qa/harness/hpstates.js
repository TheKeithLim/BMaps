const L = require('./lib.js'); const { check, setPass } = L; setPass('1');
(async () => {
  const b = await L.chromium.launch(); const ctx = await L.newContext(b);
  const dm = await L.open(ctx, '', 'DM'); const pl = await L.open(ctx, '#player', 'Player'); await pl.waitForTimeout(1200);
  const id = await dm.evaluate(() => { const T = window.__T; const t = T.TokenManager.createToken({ type: 'monster', name: 'Troll', x: 315, y: 175, hp: 20, maxHp: 20 }); T.UI.setLayer('tokens', { openInspector: true }); return t.id; });
  const setHp = async (v) => { await dm.evaluate((id) => { const T = window.__T; T.SelectionManager.setSelection('tokens', [id]); T.UI.renderInspector(); }, id); await dm.fill('#tok-hp', v); await dm.press('#tok-hp', 'Enter'); await dm.waitForTimeout(1300); };
  await setHp('-11'); await setHp('-9'); await setHp('+4'); await setHp('+16');
  const plLog = await pl.evaluate(() => window.__T.TableChat.entries.filter(e => /^Troll/.test(e.text)).map(e => e.text));
  const dmLog = await dm.evaluate(() => window.__T.TableChat.entries.filter(e => /^Troll/.test(e.text)).map(e => e.text));
  const want = ['Troll took 11 damage (Bloodied)', 'Troll took 9 damage — DOWN!', 'Troll healed 4 HP (Bloodied)', 'Troll healed 16 HP (Healthy)'];
  check('P1-hpStates', 'HP log', 'Player log health states: 20→9 Bloodied, →0 DOWN, →4 Bloodied, →20 Healthy', JSON.stringify(plLog) === JSON.stringify(want), JSON.stringify(want), JSON.stringify(plLog), { severity: 'High', source: 'user decision (health state)' });
  check('P1-hpStates-dm', 'HP log', 'DM log keeps exact HP for the same changes', dmLog.length === 4 && dmLog.every(t => /\d+\/20 HP/.test(t)), 'exact x/20 HP', JSON.stringify(dmLog), { severity: 'Medium', source: 'user decision' });
  L.save('hpstates'); await b.close();
})();
