const L = require('./lib.js'); const { check, setPass, open, shot } = L; setPass('7');
const toastHook = () => { window.__toasts = []; const el = document.getElementById('toast'); new MutationObserver(() => { const t = el.textContent; if (t && window.__toasts[window.__toasts.length - 1] !== t) window.__toasts.push(t); }).observe(el, { childList: true, characterData: true, subtree: true }); };
(async () => {
  const browser = await L.chromium.launch();
  const ctx = await L.newContext(browser);
  const pg = await open(ctx, '', 'P7'); await pg.evaluate(toastHook);
  const T = (fn, arg) => pg.evaluate(fn, arg);
  await T(() => localStorage.clear());
  const pl = await open(ctx, '#player', 'PL'); await pl.evaluate(toastHook); await pg.waitForTimeout(800);
  const lastToast = (p = pg) => p.evaluate(() => window.__toasts[window.__toasts.length - 1] || '');
  const blur = (p = pg) => p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());

  /* ---------- TABLE CHAT ---------- */
  await pg.click('#btn-toggle-chat'); await pl.click('#btn-toggle-chat').catch(() => {}); await pg.waitForTimeout(200);
  const send = async (p, txt) => { await p.fill('#inp-table-chat', txt); await p.press('#inp-table-chat', 'Enter'); await p.waitForTimeout(350); };
  const entries = (p) => p.evaluate(() => window.__T.TableChat.entries.map(e => ({ kind: e.kind, text: e.text, sender: e.sender, role: e.role, emote: !!e.emote, secret: !!e.secret, roll: e.roll ? { total: e.roll.total, formula: e.roll.formula } : null })));
  await send(pg, 'Welcome adventurers');
  await send(pl, 'Hello from the party');
  let dmE = await entries(pg), plE = await entries(pl);
  check('P7-01', 'Chat', 'DM message reaches player; player message reaches DM; roles/senders correct', plE.some(e => e.text === 'Welcome adventurers' && e.role === 'dm') && dmE.some(e => e.text === 'Hello from the party' && e.role === 'player'), 'both directions, roles dm/player', `DM has: ${dmE.map(e => e.sender + ':' + e.text).slice(-3)}; PL has: ${plE.map(e => e.sender + ':' + e.text).slice(-3)}`, { severity: 'High', source: 'UI text (Table Chat)' });
  // display name with HTML + XSS message
  await pl.click('#btn-tchat-speaker'); await pl.waitForTimeout(200);
  await pl.fill('#prompt-modal-input', '<b>Rogue</b>'); await pl.keyboard.press('Enter'); await pl.waitForTimeout(200);
  await send(pl, '<img src=x onerror="window.__xss=(window.__xss||0)+1">pwn');
  await pg.waitForTimeout(400);
  const xss = { dm: await T(() => ({ x: window.__xss || 0, imgs: document.querySelectorAll('#table-chat-feed img').length, bold: document.querySelectorAll('#table-chat-feed b').length })), pl: await pl.evaluate(() => ({ x: window.__xss || 0, imgs: document.querySelectorAll('#table-chat-feed img').length })) };
  check('P7-02', 'Chat', 'Player name "<b>Rogue</b>" and an <img onerror> message render as text on DM and player', xss.dm.x === 0 && xss.dm.imgs === 0 && xss.dm.bold === 0 && xss.pl.x === 0 && xss.pl.imgs === 0, 'no script, no injected elements', JSON.stringify(xss), { severity: 'Critical', source: 'security' });
  // 400 char cap, whitespace, shift+enter
  await send(pg, 'L'.repeat(450));
  dmE = await entries(pg);
  const longLen = dmE.filter(e => /^L+$/.test(e.text)).map(e => e.text.length)[0];
  const n0 = dmE.length; await send(pg, '     '); const n1 = (await entries(pg)).length;
  check('P7-03', 'Chat', '450-char message is cut to 400; whitespace-only message is not sent', longLen === 400 && n1 === n0, '400; count unchanged', `len=${longLen}; ${n0}→${n1}`, { severity: 'Low', source: 'code limit (400)' });
  // slash commands
  const before = (await entries(pg)).length;
  await send(pg, '/r 2d6+3'); await send(pg, '/roll 1d20'); await send(pg, '/me draws a sword'); await send(pg, '/help'); await send(pg, '/gr d20'); await send(pl, '/gr d20');
  await pg.waitForTimeout(400);
  dmE = (await entries(pg)).slice(before); plE = await entries(pl);
  const plToast = await lastToast(pl);
  const rolls = dmE.filter(e => e.kind === 'roll' || e.roll);
  const emote = dmE.find(e => e.emote);
  const help = dmE.find(e => /Commands:/.test(e.text));
  const gmOnPl = plE.filter(e => e.secret).length;
  check('P7-04', 'Chat', '/r, /roll, /me, /help, /gr (DM) work; /gr from a player is refused', rolls.length >= 3 && emote && help && gmOnPl === 0 && /Only the DM/.test(plToast), '3 DM rolls (1 secret), 1 emote, help text; player toast "Only the DM can make secret /gmroll rolls."', `rolls=${rolls.length} [${rolls.map(r => (r.secret ? 'S:' : '') + (r.roll?.formula || r.text)).join(', ')}], emote=${!!emote}, help=${!!help}, secret on player=${gmOnPl}, player toast=${plToast}`, { source: 'code (/help text)' });
  const secretRollOnPl = plE.some(e => e.roll && e.roll.formula === 'd20' && e.secret);
  await send(pg, '/r'); await send(pg, '/foo bar');
  dmE = await entries(pg);
  check('P7-05', 'Chat', '"/r" with no formula and unknown "/foo bar"', !dmE.some(e => e.text === '/r') && !dmE.some(e => e.text === '/foo bar'), 'UNKNOWN: shown as help or error rather than posted as chat', `posted as chat: ${dmE.filter(e => /^\/(r|foo)/.test(e.text || '')).map(e => e.text).join(', ')}`, { severity: 'Low', source: 'UNKNOWN', status: (!dmE.some(e => e.text === '/r') && !dmE.some(e => e.text === '/foo bar')) ? 'Pass' : 'Unknown' });
  // secret DM chat checkbox
  await pg.check('#chk-tchat-secret'); await send(pg, 'DM eyes only xyz'); await pg.uncheck('#chk-tchat-secret');
  await pg.waitForTimeout(400);
  plE = await entries(pl);
  check('P7-06', 'Chat', 'DM chat with "secret" checked does not reach the player', !plE.some(e => /DM eyes only xyz/.test(e.text || '')), 'absent on player', `player has it: ${plE.some(e => /DM eyes only/.test(e.text || ''))}`, { severity: 'Critical', source: 'UI text (secret)' });

  /* ---------- DICE ---------- */
  await pg.click('#btn-toggle-dice'); await pg.waitForTimeout(200);
  const roll = async (f) => { await pg.fill('#inp-dice-formula', f); await pg.click('#btn-dice-roll'); await pg.waitForTimeout(120); return T(() => { const h = window.__T.DiceRoller.history[0]; return h ? { f: h.formula, total: h.total, detail: h.detail, id: h.id } : null; }); };
  const stats = {};
  for (const f of ['1d20+5', '2d6+3', '4d6kh3', '1d4-1', '3d8-2d4+1', 'd%', '1d100']) { const out = []; for (let i = 0; i < 25; i++) out.push((await roll(f))?.total); stats[f] = [Math.min(...out.filter(Number.isFinite)), Math.max(...out.filter(Number.isFinite)), out.filter(x => !Number.isFinite(x)).length]; }
  const inRange = (f, lo, hi) => stats[f][2] === 0 && stats[f][0] >= lo && stats[f][1] <= hi;
  check('P7-07', 'Dice', 'Valid formulas stay in range over 25 rolls each: 1d20+5, 2d6+3, 4d6kh3, 1d4-1, 3d8-2d4+1, 1d100', inRange('1d20+5', 6, 25) && inRange('2d6+3', 5, 15) && inRange('4d6kh3', 3, 18) && inRange('1d4-1', 0, 3) && inRange('3d8-2d4+1', -4, 23) && inRange('1d100', 1, 100), 'all within min/max', JSON.stringify(stats), { severity: 'High', source: '5e dice notation' });
  check('P7-07b', 'Dice', '"d%" (common 5e shorthand for d100)', stats['d%'][2] === 0, 'UNKNOWN: rolls d100 or shows an error', JSON.stringify(stats['d%']), { severity: 'Low', source: 'UNKNOWN', status: stats['d%'][2] === 0 ? 'Pass' : 'Unknown' });
  const inval = {};
  for (const f of ['0d6', '1d0', '999d999', '1d1', 'abc', '2d6+', '1d20+1d', '-', '1d20 + 5 + 2']) {
    await T(() => { window.__toasts = []; });
    const r = await roll(f); const t = await lastToast();
    inval[f] = /Invalid dice/.test(t) ? 'INVALID toast' : (r ? `${r.f}=${r.total} [${r.detail.slice(0, 30)}]` : 'none');
  }
  const silentlyChanged = ['0d6', '1d0', '999d999'].filter(f => !/INVALID/.test(inval[f]));
  check('P7-08', 'Dice', 'Invalid dice 0d6, 1d0, 999d999 are refused (or the change is shown)', silentlyChanged.length === 0, 'Invalid-formula toast (formula label must match what was rolled)', JSON.stringify(inval), { severity: 'Medium', source: 'Prompt (invalid dice) / UNKNOWN for 999d999 cap' });
  check('P7-09', 'Dice', 'Garbage "abc", "2d6+", "1d20+1d", "-" show the invalid-formula toast; spaces are allowed', ['abc', '2d6+', '1d20+1d', '-'].every(f => /INVALID/.test(inval[f])) && !/INVALID/.test(inval['1d20 + 5 + 2']), 'toast for the 4; "1d20 + 5 + 2" rolls', JSON.stringify(inval), { severity: 'Medium', source: 'UI text (toast)' });
  // adv / dis
  await pg.click('[data-dice-mode="adv"]'); const adv = []; for (let i = 0; i < 15; i++) adv.push(await roll('1d20+2'));
  await pg.click('[data-dice-mode="dis"]'); const dis = []; for (let i = 0; i < 15; i++) dis.push(await roll('d20'));
  await pg.click('[data-dice-mode="norm"]');
  const advOk = adv.every(r => { const m = r.detail.match(/\[(\d+), (\d+)\] → (\d+)/); return m && +m[3] === Math.max(+m[1], +m[2]) && r.total === +m[3] + 2; });
  const disOk = dis.every(r => { const m = r.detail.match(/\[(\d+), (\d+)\] → (\d+)/); return m && +m[3] === Math.min(+m[1], +m[2]) && r.total === +m[3]; });
  check('P7-10', 'Dice', 'Advantage keeps the higher of 2d20 (+mod); Disadvantage keeps the lower', advOk && disOk, 'all 30 rolls correct', `adv ok=${advOk}, dis ok=${disOk}; e.g. ${adv[0].detail} = ${adv[0].total}`, { severity: 'High', source: '5e (adv/dis)' });
  // secret DM roll + history persistence + player receives public rolls
  await pg.check('#chk-dice-secret'); const sec = await roll('1d12'); await pg.uncheck('#chk-dice-secret');
  const pub = await roll('1d8');
  await pg.waitForTimeout(500);
  const plHist = await pl.evaluate(() => window.__T.DiceRoller.history.map(h => h.id));
  check('P7-11', 'Dice', 'Secret DM dice roll stays off the player; public roll arrives', !plHist.includes(sec.id) && plHist.includes(pub.id), 'secret absent, public present', `secret on player=${plHist.includes(sec.id)}, public=${plHist.includes(pub.id)}`, { severity: 'Critical', source: 'UI text (secret roll)' });
  const histN = await T(() => window.__T.DiceRoller.history.length);
  await pg.reload(); await pg.waitForFunction(() => window.__T && window.__T.State); await pg.waitForTimeout(800); await pg.evaluate(toastHook);
  const after = await T(() => ({ dice: window.__T.DiceRoller.history.length, chatRolls: window.__T.TableChat.entries.filter(e => e.roll || e.kind === 'roll').length, chat: window.__T.TableChat.entries.length }));
  check('P7-12', 'Dice', 'Roll history survives a reload', after.dice > 0 || after.chatRolls > 0, 'rolls still listed (dice panel or chat log)', `before: ${histN} in dice panel; after reload: dice panel ${after.dice}, chat-log rolls ${after.chatRolls}, chat entries ${after.chat}`, { severity: 'Low', source: 'Prompt (roll history persistence)' });

  // Map Assistant removed by decision (covered by pass9 P9-01..P9-06)
  /* ---------- KEYBOARD SHORTCUTS ---------- */
  await T(() => { const t = window.__T; t.State.tokens = []; t.UI.setLayer('tokens'); t.UI.setTool('select'); t.TokenManager.createToken({ type: 'monster', name: 'KB', x: 420, y: 420 }); t.Renderer.requestRender(); });
  await blur(); await pg.mouse.move(700, 450);
  const toolKeys = { h: 'pan', v: 'select', p: 'tap-path', r: 'ruler', t: 'aoe', e: 'terrain', a: 'annotate', b: 'draw', g: 'align-grid', q: 'ping' };
  const toolRes = {};
  for (const [k, want] of Object.entries(toolKeys)) { await T(() => window.__T.UI.setTool('select')); await pg.keyboard.press(k); await pg.waitForTimeout(60); toolRes[k] = await T(() => window.__T.State.activeTool); if (toolRes[k] !== want) toolRes[k] += '≠' + want; }
  await T(() => window.__T.UI.setTool('select'));
  check('P7-17', 'Shortcuts', 'Tool keys H V P R T E A B G Q', Object.values(toolRes).every(v => !v.includes('≠')), 'each selects its tool', JSON.stringify(toolRes), { source: 'Shortcuts modal' });
  const layerRes = [];
  for (const k of ['1', '2', '3', '4', '5', '6']) { await pg.keyboard.press(k); await pg.waitForTimeout(80); layerRes.push(await T(() => window.__T.State.activeLayer)); }
  check('P7-18', 'Shortcuts', 'Keys 1–5 switch layers; 6 does nothing', layerRes.join() === 'map,tokens,walls,fog,effects,effects', 'map,tokens,walls,fog,effects,effects', layerRes.join(), { source: 'Shortcuts modal' });
  await pg.keyboard.press('3'); const wallKeys = { w: 'draw-wall', i: 'draw-invisible-wall', d: 'draw-door', s: 'draw-secret-door', n: 'draw-window', m: 'draw-opaque-window' }; const wallRes = {};
  for (const [k, want] of Object.entries(wallKeys)) { await T(() => window.__T.UI.setTool('select')); await pg.keyboard.press(k); await pg.waitForTimeout(60); wallRes[k] = await T(() => window.__T.State.activeTool); if (wallRes[k] !== want) wallRes[k] += '≠' + want; }
  await T(() => window.__T.UI.setTool('select'));
  check('P7-19', 'Shortcuts', 'Wall keys W I D S N M (walls layer)', Object.values(wallRes).every(v => !v.includes('≠')), 'each selects its draw tool', JSON.stringify(wallRes), { source: 'Shortcuts modal' });
  // zoom, fit, chat, ?, [ ]
  await pg.keyboard.press('2');
  const z0 = await T(() => window.__T.State.camera.zoom); await pg.keyboard.press('+'); const z1 = await T(() => window.__T.State.camera.zoom); await pg.keyboard.press('-'); await pg.keyboard.press('-'); const z2 = await T(() => window.__T.State.camera.zoom); await pg.keyboard.press('0'); const z3 = await T(() => window.__T.State.camera.zoom);
  const chat0 = await T(() => window.__T.TableChat.isOpen); await pg.keyboard.press('c'); const chat1 = await T(() => window.__T.TableChat.isOpen); const focusAfterC = await T(() => document.activeElement?.id); await blur();
  await pg.keyboard.press('?'); const sc1 = await T(() => document.getElementById('shortcuts-modal').classList.contains('visible'));
  await pg.keyboard.press('Escape'); const sc2 = await T(() => document.getElementById('shortcuts-modal').classList.contains('visible'));
  const misc = { focusAfterC, zoomIn: z1 > z0, zoomOut: z2 < z1, fit: Math.abs(z3 - z0) < 0.01, chatToggled: chat1 !== chat0, help: sc1 && !sc2 };
  check('P7-20', 'Shortcuts', '+ / - zoom, 0 fits, C toggles chat, ? opens shortcuts and Esc closes', misc.zoomIn && misc.zoomOut && misc.fit && misc.chatToggled && misc.help, 'all true', JSON.stringify(misc), { source: 'Shortcuts modal' });
  // O / L on a selected door
  await T(() => { const t = window.__T; t.UI.setLayer('walls'); const d = t.ObstacleManager.create({ type: 'door', x1: 700, y1: 140, x2: 770, y2: 140 }); if (!t.State.obstacles.includes(d)) t.State.obstacles.push(d); t.SelectionManager.setSelection('walls', [d.id]); t.State.selectedObstacleId = d.id; window.__door = d.id; });
  await pg.keyboard.press('o'); const o1 = await T(() => window.__T.State.obstacles.find(o => o.id === window.__door).open);
  await pg.keyboard.press('o'); await pg.keyboard.press('l'); const l1 = await T(() => { const d = window.__T.State.obstacles.find(o => o.id === window.__door); return { open: d.open, locked: d.locked }; });
  check('P7-21', 'Shortcuts', 'O opens the selected door; O closes; L locks', o1 === true && l1.open === false && l1.locked === true, 'open → closed+locked', JSON.stringify({ o1, l1 }), { source: 'Shortcuts modal' });
  // Ctrl+A / Del
  await pg.keyboard.press('2'); await T(() => { const t = window.__T; t.TokenManager.createToken({ type: 'monster', name: 'KB2', x: 560, y: 420 }); t.SelectionManager.clear(); });
  await pg.keyboard.press('Control+a'); const selAll = await T(() => window.__T.SelectionManager.count('tokens'));
  await blur();
  check('P7-22', 'Shortcuts', 'Ctrl+A selects every token on the token layer', selAll === 2, '2', `${selAll}`, { source: 'Shortcuts modal' });
  // typing in a text field must not trigger shortcuts
  await pg.click('#inp-table-chat').catch(async () => { await pg.click('#btn-toggle-chat'); await pg.click('#inp-table-chat'); });
  const tl0 = await T(() => [window.__T.State.activeTool, window.__T.State.activeLayer]);
  await pg.keyboard.type('rv1w3?0'); await pg.keyboard.press('Delete');
  const tl1 = await T(() => [window.__T.State.activeTool, window.__T.State.activeLayer, window.__T.State.tokens.length]);
  check('P7-23', 'Shortcuts', 'Typing "rv1w3?0" + Del in the chat box changes no tool, layer or token', tl0[0] === tl1[0] && tl0[1] === tl1[1] && tl1[2] === 2, 'unchanged', `${tl0} → ${tl1}`, { severity: 'High', source: 'code (text inputs ignored)' });
  await pg.fill('#inp-table-chat', ''); await blur();
  // shortcuts while a modal is open
  await T(() => { const t = window.__T; t.SelectionManager.setSelection('tokens', [t.State.tokens[0].id]); });
  await pg.keyboard.press('?'); await pg.waitForTimeout(100);
  await pg.keyboard.press('Delete'); await pg.keyboard.press('4'); await pg.waitForTimeout(150);
  const behind = await T(() => ({ toks: window.__T.State.tokens.length, layer: window.__T.State.activeLayer, modal: document.getElementById('shortcuts-modal').classList.contains('visible') }));
  await pg.keyboard.press('Escape');
  check('P7-24', 'Shortcuts', 'With the shortcuts modal open, Del and "4" do not act on the canvas behind it', behind.toks === 2 && behind.layer === 'tokens', 'token kept, layer unchanged', JSON.stringify(behind), { severity: 'Medium', source: 'UNKNOWN → modal convention (keys go to the modal)' });
  if (behind.toks < 2) { await T(() => window.__T.UndoManager.undo()); }
  await T(() => window.__T.UI.setLayer('tokens'));
  // player: DM-only keys do nothing
  await pl.mouse.move(700, 450);
  const plBefore = await pl.evaluate(() => [window.__T.State.activeLayer, window.__T.State.activeTool]);
  for (const k of ['1', '3', 'w', 'g', 'd']) await pl.keyboard.press(k);
  const plAfter = await pl.evaluate(() => [window.__T.State.activeLayer, window.__T.State.activeTool]);
  check('P7-25', 'Shortcuts', 'Player pop-out: DM-only keys 1, 3, W, G, D do nothing', !['draw-wall', 'align-grid', 'draw-door'].includes(plAfter[1]) && plAfter[0] === plBefore[0], 'no DM tool or layer', `${plBefore} → ${plAfter}`, { severity: 'High', source: 'UI (DM-only tools hidden for players)' });

  /* ---------- Esc ORDER ---------- */
  await T(() => { const t = window.__T; t.UI.setLayer('tokens'); t.UI.setTool('ruler'); t.SelectionManager.setSelection('tokens', [t.State.tokens[0].id]); });
  await blur();
  await pg.click('#btn-tchat-speaker').catch(() => {}); await pg.waitForTimeout(150);
  const s0 = await T(() => ({ modal: document.getElementById('prompt-modal').classList.contains('visible'), tool: window.__T.State.activeTool, sel: window.__T.SelectionManager.count('tokens') }));
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
  const s1 = await T(() => ({ modal: document.getElementById('prompt-modal').classList.contains('visible'), tool: window.__T.State.activeTool, sel: window.__T.SelectionManager.count('tokens') }));
  await blur();
  // start a ruler drag, Esc cancels the drag only
  { const a = await L.screenPos(pg, 140, 140); await pg.mouse.move(a.x, a.y); await pg.mouse.down(); await pg.mouse.move(a.x + 100, a.y + 40, { steps: 4 }); }
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(80);
  const s2 = await T(() => ({ ruler: window.__T.State.ruler.active, tool: window.__T.State.activeTool, sel: window.__T.SelectionManager.count('tokens') }));
  await pg.mouse.up();
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(80);
  const s3 = await T(() => ({ tool: window.__T.State.activeTool, sel: window.__T.SelectionManager.count('tokens') }));
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(80);
  const s4 = await T(() => ({ tool: window.__T.State.activeTool, sel: window.__T.SelectionManager.count('tokens') }));
  const escOk = s0.modal && !s1.modal && s1.tool === 'ruler' && s1.sel === 1 && !s2.ruler && s2.tool === 'ruler' && s3.tool === 'select' && s3.sel === 1 && s4.sel === 0;
  check('P7-26', 'Esc order', 'Esc: closes modal → cancels ruler drag → exits tool → clears selection (one step each)', escOk, 'modal, then drag, then tool, then selection', JSON.stringify({ s0, s1, s2, s3, s4 }), { severity: 'Medium', source: 'Prompt (Esc order)' });

  /* ---------- INSPECTOR CHROME ---------- */
  await T(() => window.__T.UI.setLayer('tokens', { openInspector: true }));
  const rz = await pg.$eval('#inspector-resizer', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const w0 = await T(() => document.querySelector('.inspector, #inspector, .rightbar')?.getBoundingClientRect().width);
  await pg.mouse.move(rz.x, rz.y); await pg.mouse.down(); await pg.mouse.move(rz.x - 2000, rz.y, { steps: 5 }); await pg.mouse.up();
  const wMax = await T(() => document.documentElement.style.getPropertyValue('--rightbar-w'));
  const rz2 = await pg.$eval('#inspector-resizer', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await pg.mouse.move(rz2.x, rz2.y); await pg.mouse.down(); await pg.mouse.move(rz2.x + 3000, rz2.y, { steps: 5 }); await pg.mouse.up();
  const wMin = await T(() => document.documentElement.style.getPropertyValue('--rightbar-w'));
  await pg.dblclick('#inspector-resizer'); await pg.waitForTimeout(100);
  const wReset = await T(() => ({ v: document.documentElement.style.getPropertyValue('--rightbar-w'), ls: localStorage.getItem('arcanetable_inspector_w') }));
  check('P7-27', 'Inspector', 'Resizer clamps (max 60% of 1400 = 680? / min 240) and double-click resets', parseInt(wMax) <= 680 && parseInt(wMin) === 240 && (!wReset.v || wReset.v !== wMin), 'max ≤ 680px, min 240px, reset clears', JSON.stringify({ w0, wMax, wMin, wReset }), { severity: 'Low', source: 'code limits / tooltip "double-click to reset"' });
  // collapse + toggle all + reorder (drag)
  const card = await pg.$eval('[data-collapse-card]', e => e.dataset.collapseCard);
  await pg.click(`[data-collapse-card="${card}"]`); await pg.waitForTimeout(100);
  const col = await T((c) => window.__T.UI.collapsedCards && window.__T.UI.collapsedCards[c], card);
  await pg.click('#btn-inspector-toggle-all').catch(() => {}); await pg.waitForTimeout(100);
  const allCol = await T(() => Object.values(window.__T.UI.collapsedCards || {}).filter(Boolean).length);
  await pg.click('#btn-inspector-reset-layout').catch(() => {}); await pg.waitForTimeout(100);
  const reset = await T((c) => ({ cardCollapsed: !!window.__T.UI.collapsedCards[c], visibleCollapsed: [...document.querySelectorAll('#inspector-body .card')].filter(x => x.classList.contains('collapsed')).length }), card);
  check('P7-28', 'Inspector', 'Collapse a card, Collapse/Expand all, Reset layout', !!col && allCol >= 1 && !reset.cardCollapsed, 'collapsed; toggled; reset expands the token-layer card', JSON.stringify({ card, col, allCol, reset }), { severity: 'Low', source: 'UI buttons' });
  const handles = await pg.$$eval('[data-card-drag], .card-drag-handle, [draggable="true"]', els => els.length);
  check('P7-29', 'Inspector', 'Inspector cards can be reordered (drag handle present)', handles > 0, 'drag handles present', `${handles} handles`, { severity: 'Low', source: 'Prompt (reorder)', status: handles > 0 ? 'Pass' : 'Unknown' });
  // quick-start strip on an empty scene & dismissal
  await pg.click('#btn-new-scene'); await pg.waitForTimeout(700);
  const qsVis = await T(() => { const e = document.getElementById('quickstart-strip') || document.querySelector('[data-qs-action]')?.closest('div[id]'); return e ? getComputedStyle(e).display !== 'none' && e.offsetParent !== null : null; });
  await T(() => document.getElementById('btn-dismiss-quickstart')?.click());
  const qsAfter = await T(() => { const e = document.querySelector('[data-qs-action]'); return e ? e.offsetParent !== null : false; });
  check('P7-30', 'Quick-start', 'Quick-start strip shows on a blank scene and hides when dismissed', qsVis === true && qsAfter === false, 'shown then hidden', JSON.stringify({ qsVis, qsAfter }), { severity: 'Low', source: 'UI' });
  await shot(pg, 'p7-chrome');

  const errs = [...pg.__errs, ...pl.__errs];
  check('P7-errors', 'Console', 'No page/console errors during Pass 7', errs.length === 0, 'none', errs.slice(0, 5).join(' || '), { severity: 'Medium' });
  const net = [...pg.__net, ...pl.__net].filter(x => !/unpkg|jsdelivr/.test(x));
  check('P7-network', 'Network', 'No unexpected external requests', net.length === 0, 'none', net.slice(0, 5).join(' || '), { severity: 'Medium' });
  L.save('pass7'); await browser.close();
})().catch(e => { console.error('HARNESS ERROR', e); L.save('pass7'); process.exit(1); });
