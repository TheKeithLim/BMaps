// B4a: Online Room players reconnect by themselves (DM reload, Stop Hosting, Leave Room).
// Uses the fake PeerJS from lib.js: a reloaded DM page drops its links without a close event,
// as a real browser reload often does.
const L = require('./lib.js');
const W = Number(process.env.RC_WIDTH || 1400);
(async () => {
  L.setPass('reconnect');
  const b = await L.chromium.launch();
  for (const [label, vp] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const ctxA = await L.newContext(b);
    const ctxB = await L.newContext(b, { viewport: vp, hasTouch: label === 'phone', isMobile: label === 'phone' });
    const dm = await L.open(ctxA, '', 'DM');
    await dm.evaluate(() => window.__T.OnlineRoom.hostRoom('WYVERN-9775'));
    await dm.waitForTimeout(800);
    const pl = await L.open(ctxB, '#room=WYVERN-9775', 'Player');
    await pl.waitForTimeout(2500);
    const st = () => pl.evaluate(() => ({ s: window.__T.OnlineRoom.status, txt: document.getElementById('player-sync-text').textContent, green: document.getElementById('player-sync-dot').classList.contains('connected') }));
    const s0 = await st();
    const tag = `${label}`;
    // DM reloads and hosts the same code again
    await dm.reload(); await dm.waitForFunction(() => window.__T && window.__T.State); await dm.waitForTimeout(700);
    const t = await dm.evaluate(() => { const m = document.getElementById('prompt-modal'); return m && m.classList.contains('visible') ? document.getElementById('prompt-modal-title').textContent : ''; });
    if (/Restore Last Session/.test(t)) await dm.click('#btn-prompt-cancel');
    // Before the DM re-hosts, the player must notice and must not show green
    await pl.waitForTimeout(14000);
    const s1 = await st();
    L.check(`RC-1-${tag}`, 'Reconnect', 'DM reloaded: player shows Reconnecting…, never green', ['reconnecting','connecting','loading'].includes(s1.s) && /Reconnecting/.test(s1.txt) && !s1.green, 'reconnecting, not green', JSON.stringify(s1));
    // The DM changes the map on the new page and hosts the same code
    await dm.evaluate(() => { const T = window.__T; T.TokenManager.createToken({ type: 'player', name: 'After Reload', x: 500, y: 500 }); T.OnlineRoom.hostRoom('WYVERN-9775'); });
    await pl.waitForTimeout(20000);
    const s2 = await st();
    const got = await pl.evaluate(() => window.__T.State.tokens.some(t => t.name === 'After Reload'));
    const n2 = await dm.evaluate(() => window.__T.OnlineRoom.connections.length);
    L.check(`RC-2-${tag}`, 'Reconnect', 'Rejoins the same code by itself and gets the full current scene', s0.s === 'connected' && s2.s === 'connected' && s2.green && got, 'connected, new token seen', `${JSON.stringify(s2)} scene=${got}`);
    L.check(`RC-3-${tag}`, 'Reconnect', 'DM counts exactly one connection after the rejoin', n2 === 1, '1', n2);
    // Duplicate guard: the same player page connecting twice counts once
    await pl.evaluate(() => { const O = window.__T.OnlineRoom; O.lostConnection('lost'); O.retryNow(); });
    await pl.waitForTimeout(6000);
    const n3 = await dm.evaluate(() => window.__T.OnlineRoom.connections.length);
    L.check(`RC-4-${tag}`, 'Reconnect', 'A forced reconnect from the same page still counts once', n3 === 1, '1', n3);
    // Stop Hosting: player says the room is closed
    await dm.evaluate(() => window.__T.OnlineRoom.disconnect());
    await pl.waitForTimeout(1500);
    const s5 = await st();
    L.check(`RC-5-${tag}`, 'Reconnect', 'Stop Hosting: player says the room is closed, not green', s5.s === 'closed' && /closed/i.test(s5.txt) && !s5.green, 'closed', JSON.stringify(s5));
    // Leave Room stops retries
    await pl.evaluate(() => { window.__T.OnlineRoom.openModal('join'); });
    await pl.waitForTimeout(300);
    const leave = await pl.$('#btn-leave-room');
    if (leave) await leave.click();
    await dm.evaluate(() => window.__T.OnlineRoom.hostRoom('WYVERN-9775'));
    await pl.waitForTimeout(35000);
    const s6 = await st();
    const n6 = await dm.evaluate(() => window.__T.OnlineRoom.connections.length);
    L.check(`RC-6-${tag}`, 'Reconnect', 'Leave Room stops retrying (no rejoin when the room reopens)', !!leave && s6.s !== 'connected' && n6 === 0, 'not connected, 0 on DM', `leaveBtn=${!!leave} ${JSON.stringify(s6)} dm=${n6}`);
    await L.shot(pl, `reconnect-${label}`);
    const errs = [...dm.__errs, ...pl.__errs].filter(e => !/WebRTC|PeerJS/.test(e));
    L.check(`RC-7-${tag}`, 'Console', 'No page errors', errs.length === 0, '0', errs.join(' | ') || '0');
    await ctxA.close(); await ctxB.close();
  }
  L.save('reconnect');
  await b.close();
})();
