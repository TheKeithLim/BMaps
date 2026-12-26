// Stand-in for CharForge's table functions (the cf_table_* RPC contract), for tests only.
// In memory, on 127.0.0.1:8766. Tests drive it through /__ctl/* endpoints.
// The real CharForge database is never contacted by the test suite.
const http = require('http');
const crypto = require('crypto');
const PORT = Number(process.env.CF_PORT || 8766);
let S;
function reset() {
  S = {
    tables: {},          // key -> table
    heroes: {},          // id -> hero (CharForge side)
    parties: {},         // id -> { id, name, heroes: [] }
    log: [],             // every RPC call { name, args, at }
    fail: {},            // name -> { mode: 'drop-reply'|'error'|'down', code, retry_after, times }
    events: {},          // event_key -> event (for idempotency)
    tickets: [],         // { hero, hash, at, showAt }: SHA-256 of "cf-ticket:" + ticket, 10 minutes
    init: {},            // hero -> { hero, roll_id, state, total, die, mode, by }
  };
  // Made-up fixtures only
  const mk = (id, name, extra = {}) => ({ id, name, class: 'Fighter', level: 3, player: 'Test Player', hp: 30, temp: 0, ward: 0, max: 30, ac: 16, speed: 30, darkvision: 0, portrait: null, initiative_bonus: 2, updated_at: new Date().toISOString(), ...extra });
  for (const h of [mk('h_brin', 'Brin Ashfoot'), mk('h_mira', 'Mira Vell', { class: 'Wizard', hp: 18, max: 18, ac: 12, darkvision: 60 }), mk('h_tok', 'Tokk', { class: 'Rogue', hp: 22, max: 22, ac: 14, speed: 35 }),
    mk('h_xss', '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>', { class: '<b>Bard</b>' })]) S.heroes[h.id] = h;
  S.parties.p_wolves = { id: 'p_wolves', name: 'The Grey Wolves', heroes: ['h_brin', 'h_mira'] };
}
reset();
const now = () => new Date().toISOString();
const err = (code, extra = {}) => ({ error: code, ...extra });
const COND_IDS = ['prone', 'poisoned', 'grappled', 'frightened', 'restrained', 'blinded', 'charmed', 'deafened', 'invisible', 'incapacitated', 'stunned', 'paralyzed', 'petrified', 'unconscious'];
// Saved conditions with this table's waiting condition changes applied, oldest first; the last change wins
function projectedConds(t, h) {
  const set = new Set(h.conditions || []); let conc = h.concentration ?? null;
  for (const e of (t.waitingC || []).filter(w => w.hero === h.id)) {
    if (e.condition === 'concentrating') { if (conc === e.spell) conc = null; }
    else if (e.on) set.add(e.condition); else set.delete(e.condition);
  }
  return { conditions: COND_IDS.filter(c => set.has(c)), concentration: conc };
}
const tableByKey = (k) => Object.values(S.tables).find(t => t.key === k) || null;
function projected(t, h) {
  // CharForge saves full HP as null: with a max that's max; without one it's unknown (null)
  if (h.hp == null && h.max == null) return { hp: null, temp: h.temp, ward: h.ward };
  let hp = h.hp == null ? h.max : h.hp, temp = h.temp, ward = h.ward;
  for (const e of t.waiting.filter(w => w.hero === h.id)) {
    if (e.kind === 'damage') { let a = e.amount; const w = Math.min(ward, a); ward -= w; a -= w; const tt = Math.min(temp, a); temp -= tt; a -= tt; hp = Math.max(0, hp - a); }
    else hp = h.max != null ? Math.min(h.max, hp + e.amount) : hp + e.amount;
  }
  return { hp, temp, ward };
}
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const heroTickets = (id) => S.tickets.filter(k => k.hero === id && Date.now() - k.at < 10 * 60e3 && Date.now() >= k.showAt).map(k => k.hash);
const INIT_STATES = ['ask', 'set', 'next', 'turn', 'off'];
const initOut = (id) => { const i = S.init[id]; return i ? { hero: id, roll_id: i.roll_id, state: i.state, total: i.total ?? null, die: i.die ?? null, mode: i.mode ?? null, by: i.by ?? null } : null; };
const RPC = {
  cf_table_initiative(a, t) {
    if (S.oldDb) return { __status: 404, message: 'Could not find the function public.cf_table_initiative' };
    const list = a.p_heroes;
    if (!Array.isArray(list) || !list.length || list.length > 50) return err('cf:bad-payload');
    const ids = new Set();
    for (const x of list) {
      if (!x || typeof x.hero !== 'string' || ids.has(x.hero)) return err('cf:bad-payload');
      ids.add(x.hero);
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(x.roll_id || '')) || !INIT_STATES.includes(x.state)) return err('cf:bad-payload');
      if (x.total !== undefined && x.total !== null && !Number.isInteger(x.total)) return err('cf:bad-payload');
      if (!t.joined.includes(x.hero)) return err('cf:not-joined');
    }
    for (const x of list) {
      let cur = S.init[x.hero];
      if (!cur || cur.roll_id !== x.roll_id) cur = S.init[x.hero] = { roll_id: x.roll_id, state: 'ask', total: null, die: null, mode: null, by: null };  // a new roll id clears the old total
      cur.state = x.state;
      if (Number.isInteger(x.total) && (cur.total == null || (x.state === 'set' && x.force === true))) { cur.total = x.total; cur.by = 'dm'; cur.die = null; cur.mode = null; }
    }
    return { heroes: list.map(x => initOut(x.hero)) };
  },
  cf_table_create({ p_name }) {
    const name = String(p_name || '').trim();
    if (!name || name.length > 60) return err('cf:bad-payload');
    if (S.tablesFull) return err('cf:full');
    const id = 't_' + crypto.randomBytes(5).toString('hex');
    const key = 'tk_' + crypto.randomBytes(18).toString('base64url');
    S.tables[id] = { id, name, key, room: null, channel: null, party: null, invites: [], joined: [], waiting: [], waitingC: [] };
    return { table: { id, name }, key };
  },
  cf_table_search(a, t) {
    const q = String(a.p_query || '').trim().toLowerCase();
    if (q.length < 3) return err('cf:bad-payload');
    return {
      heroes: Object.values(S.heroes).filter(h => h.name.toLowerCase().includes(q)).map(h => ({ id: h.id, name: h.name, class: h.class, level: h.level, player: h.player })),
      parties: Object.values(S.parties).filter(p => p.name.toLowerCase().includes(q)).map(p => ({ id: p.id, name: p.name, size: p.heroes.length })),
    };
  },
  cf_table_invite(a, t) {
    if (!/^[A-Z0-9-]{4,24}$/.test(String(a.p_room || '')) || !['live', 'preview'].includes(a.p_channel)) return err('cf:bad-payload');
    t.room = a.p_room; t.channel = a.p_channel;
    let invited = 0; const skipped = [];
    const exp = new Date(Date.now() + 6 * 3600e3).toISOString();
    for (const id of a.p_heroes || []) {
      if (!S.heroes[id]) { skipped.push({ id, why: 'not-found' }); continue; }
      if (t.joined.includes(id)) { skipped.push({ id, why: 'joined' }); continue; }
      if (S.heroes[id].invitesOff) { skipped.push({ id, why: 'invites-off' }); continue; }
      if (S.heroes[id].invitesFull) { skipped.push({ id, why: 'invites-full' }); continue; }
      t.invites = t.invites.filter(i => i.hero !== id);
      t.invites.push({ id: 'i_' + crypto.randomBytes(4).toString('hex'), hero: id, party: null, name: S.heroes[id].name, status: 'waiting', expires_at: exp }); invited++;
    }
    for (const id of a.p_parties || []) {
      const p = S.parties[id]; if (!p) { skipped.push({ id, why: 'not-found' }); continue; }
      t.invites.push({ id: 'i_' + crypto.randomBytes(4).toString('hex'), hero: null, party: id, name: p.name, status: 'waiting', expires_at: exp }); invited++;
    }
    return { invited, skipped };
  },
  cf_table_room(a, t) { if (!/^[A-Z0-9-]{4,24}$/.test(String(a.p_room || ''))) return err('cf:bad-payload'); t.room = a.p_room; t.channel = a.p_channel; return { ok: true }; },
  cf_table_close_room(a, t) { t.room = null; t.invites.forEach(i => { if (i.status === 'waiting') i.status = 'expired'; }); return { ok: true }; },
  cf_table_new_key(a, t) { t.key = 'tk_' + crypto.randomBytes(18).toString('base64url'); return { key: t.key }; },
  cf_table_party(a, t) {
    if (!t.joined.length || t.joined.every(h => Object.values(S.parties).some(p => p.heroes.includes(h)))) return err('cf:not-joined');
    const id = 'p_' + crypto.randomBytes(4).toString('hex'); S.parties[id] = { id, name: String(a.p_name || '').slice(0, 40), heroes: [...t.joined] };
    t.party = id; return { party: { id, name: S.parties[id].name } };
  },
  cf_table_remove(a, t) { t.joined = t.joined.filter(h => h !== a.p_hero); t.waiting = t.waiting.filter(w => w.hero !== a.p_hero); return { ok: true }; },
  cf_table_portraits(a, t) {
    const out = {};
    for (const h of a.p_hashes || []) { const hero = Object.values(S.heroes).find(x => x.portrait === h); if (hero && S.portraitData && S.portraitData[h]) out[h] = S.portraitData[h]; }
    return out;
  },
  cf_table_hp(a, t) {
    const key = String(a.p_event_key || '');
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return err('cf:bad-key');
    if (!['damage', 'heal'].includes(a.p_kind) || !Number.isInteger(a.p_amount) || a.p_amount < 1 || a.p_amount > 999) return err('cf:bad-payload');
    if (!t.joined.includes(a.p_hero)) return err('cf:not-joined');
    const prev = S.events[key];
    if (prev) {
      if (prev.hero !== a.p_hero || prev.kind !== a.p_kind || prev.amount !== a.p_amount) return err('cf:bad-payload');
      return { id: prev.id, status: prev.status };
    }
    t.today = (t.today || 0) + 1;
    if (t.today > (S.dailyCap ?? 500)) return err('cf:full');
    const ev = { id: 'e_' + crypto.randomBytes(4).toString('hex'), hero: a.p_hero, kind: a.p_kind, amount: a.p_amount, from: 'dm', key, created_at: now(), status: 'waiting' };
    S.events[key] = ev; t.waiting.push(ev);
    return { id: ev.id, status: ev.status };
  },
  // Undo of an earlier cf_table_hp event (contract C8)
  cf_table_undo(a, t) {
    if (S.oldDb || S.noUndo) return { __status: 404, message: 'Could not find the function public.cf_table_undo' };
    const key = String(a.p_event_key || '');
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return err('cf:bad-key');
    if (!t.joined.includes(a.p_hero)) return err('cf:not-joined');
    S.undos = S.undos || {};
    const of = S.events[String(a.p_of || '')];
    if (!of || of.hero !== a.p_hero || !['damage', 'heal'].includes(of.kind)) return err('cf:no-event');
    if (S.tooLate || Date.now() - Date.parse(of.created_at) > 24 * 3600e3) return err('cf:too-late');
    const touched = Array.isArray(S.touched) ? S.touched : [];
    if (of.status === 'waiting') {
      t.waiting = t.waiting.filter(w => w !== of);
      of.status = 'cancelled';
      S.undos[key] = { of: of.key, status: 'cancelled', touched: [] };
      return { status: 'cancelled', touched: [] };
    }
    if (of.status === 'applied') {
      of.status = 'undoing';
      (t.undoing = t.undoing || []).push(of);
      S.undos[key] = { of: of.key, status: 'undoing', touched };
      return { status: 'undoing', touched };
    }
    // A repeat: the state as it is now
    return { status: of.status, touched: (S.undos[key] && S.undos[key].touched) || [] };
  },
  cf_table_condition(a, t) {
    if (S.oldDb) return { __status: 404, message: 'Could not find the function' };
    const key = String(a.p_event_key || '');
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return err('cf:bad-key');
    const c = a.p_condition, on = a.p_on, spell = a.p_spell;
    const ok = (COND_IDS.includes(c) && typeof on === 'boolean' && (spell === null || spell === undefined))
      || (c === 'concentrating' && on === false && typeof spell === 'string' && spell.length >= 1 && spell.length <= 120);
    if (!ok) return err('cf:bad-payload');
    if (!t.joined.includes(a.p_hero)) return err('cf:not-joined');
    const prev = S.events[key];
    if (prev) {
      if (prev.hero !== a.p_hero || prev.condition !== c || prev.on !== on || (prev.spell ?? null) !== (spell ?? null)) return err('cf:bad-payload');
      return { id: prev.id, status: prev.status };
    }
    t.today = (t.today || 0) + 1;
    if (t.today > (S.dailyCap ?? 500)) return err('cf:full');
    const ev = { id: 'c_' + crypto.randomBytes(4).toString('hex'), hero: a.p_hero, condition: c, on, spell: spell ?? null, key, created_at: now(), status: 'waiting' };
    S.events[key] = ev; (t.waitingC = t.waitingC || []).push(ev);
    return { id: ev.id, status: ev.status };
  },
  cf_table_read(a, t) {
    if (S.oldDb) return {
      v: 1,
      table: { id: t.id, name: t.name, room: t.room, channel: t.channel },
      party: t.party ? { id: t.party, name: S.parties[t.party].name } : null,
      invites: t.invites.map(i => ({ ...i })),
      heroes: t.joined.map(id => { const h = S.heroes[id]; return { id: h.id, name: h.name, portrait: h.portrait, joined_at: h.joined_at || now(), updated_at: h.updated_at, hp: h.hp == null ? (h.max == null ? null : h.max) : h.hp, temp: h.temp, ward: h.ward, max: h.max, ac: h.ac, speed: h.speed, darkvision: h.darkvision, now: projected(t, h) }; }),
      waiting: t.waiting.map(w => ({ id: w.id, hero: w.hero, kind: w.kind, amount: w.amount, from: w.from, key: w.key, created_at: w.created_at })),
    };
    return {
      v: 1,
      table: { id: t.id, name: t.name, room: t.room, channel: t.channel },
      party: t.party ? { id: t.party, name: S.parties[t.party].name } : null,
      invites: t.invites.map(i => ({ ...i })),
      heroes: t.joined.map(id => { const h = S.heroes[id]; return { id: h.id, name: h.name, portrait: h.portrait, joined_at: h.joined_at || now(), updated_at: h.updated_at, hp: h.hp == null ? (h.max == null ? null : h.max) : h.hp, temp: h.temp, ward: h.ward, max: h.max, ac: h.ac, speed: h.speed, darkvision: h.darkvision,
        conditions: COND_IDS.filter(c => (h.conditions || []).includes(c)), exhaustion: h.exhaustion || 0, concentration: h.concentration ?? null,
        tickets: heroTickets(h.id), initiative_bonus: Number.isInteger(h.initiative_bonus) ? h.initiative_bonus : null, initiative: initOut(h.id),
        undoing: (t.undoing || []).filter(e => e.hero === h.id).map(e => e.key),
        now: { ...projected(t, h), ...projectedConds(t, h) } }; }),
      waiting: t.waiting.map(w => ({ id: w.id, hero: w.hero, kind: w.kind, amount: w.amount, from: w.from, key: w.key, created_at: w.created_at })),
      waiting_conditions: (t.waitingC || []).map(w => ({ id: w.id, hero: w.hero, condition: w.condition, on: w.on, key: w.key, created_at: w.created_at })),
      ...(S.noUndo ? {} : { undo: true }),
    };
  },
};
// Test controls (not part of the contract)
const CTL = {
  reset() { reset(); return { ok: true }; },
  cap(b) { S.dailyCap = b.n; return { ok: true }; },
  tablesFull(b) { S.tablesFull = Boolean(b.on); return { ok: true }; },
  // CharForge deletes a table nobody has read for 30 days
  dropTable(b) { const t = Object.values(S.tables).find(x => x.name === b.name) || Object.values(S.tables)[0]; delete S.tables[t.id]; return { ok: true }; },
  addHero(b) { S.heroes[b.id] = { id: b.id, name: b.name, class: 'Cleric', level: 1, player: 'Test Player', hp: null, temp: 0, ward: 0, max: null, ac: null, speed: null, darkvision: null, portrait: null, updated_at: now(), ...(b.set || {}) }; return { ok: true }; },
  state() { return { tables: Object.values(S.tables).map(t => ({ ...t, key: t.key })), heroes: S.heroes, events: S.events }; },
  log() { return S.log; },
  fail(b) { S.fail[b.name] = { mode: b.mode, code: b.code, retry_after: b.retry_after, ms: b.ms, times: b.times ?? 1 }; return { ok: true }; },
  join(b) { const t = S.tables[b.table] || Object.values(S.tables).slice(-1)[0]; if (!t.joined.includes(b.hero)) t.joined.push(b.hero); S.heroes[b.hero].joined_at = now(); t.invites.forEach(i => { if (i.hero === b.hero) i.status = 'joined'; }); return { ok: true }; },
  decline(b) { const t = Object.values(S.tables).slice(-1)[0]; t.invites.forEach(i => { if (i.hero === b.hero) i.status = 'declined'; }); return { ok: true }; },
  leave(b) { const t = Object.values(S.tables).slice(-1)[0]; t.joined = t.joined.filter(h => h !== b.hero); return { ok: true }; },
  player(b) { const t = Object.values(S.tables).slice(-1)[0]; const ev = { id: 'e_' + crypto.randomBytes(4).toString('hex'), hero: b.hero, kind: b.kind, amount: b.amount, from: 'player', key: 'pl_' + crypto.randomBytes(6).toString('hex'), created_at: now(), status: 'waiting' }; t.waiting.push(ev); return { ok: true }; },
  // The sheet applies everything waiting into its saved values
  apply() { for (const t of Object.values(S.tables)) { for (const id of t.joined) { const h = S.heroes[id]; const p = projected(t, h); if (p.hp == null) delete p.hp; Object.assign(h, p); h.updated_at = now(); } t.waiting.forEach(w => { w.status = 'applied'; }); t.waiting = [];
    for (const id of t.joined) { const h = S.heroes[id]; const c = projectedConds(t, h); h.conditions = c.conditions; h.concentration = c.concentration; }
    (t.waitingC || []).forEach(w => { w.status = 'applied'; }); t.waitingC = []; } return { ok: true }; },
  // The sheet saves the reversal of every undo in progress
  reverse() { for (const t of Object.values(S.tables)) { for (const e of t.undoing || []) { const h = S.heroes[e.hero]; const max = h.max; let hp = h.hp == null ? max : h.hp;
      if (e.kind === 'damage') hp = max != null ? Math.min(max, hp + e.amount) : hp + e.amount; else hp = Math.max(0, hp - e.amount);
      h.hp = hp; h.updated_at = now(); e.status = 'undone'; } t.undoing = []; } return { ok: true }; },
  // A database without cf_table_undo (no "undo": true in reads)
  undoOff(b) { S.noUndo = Boolean(b.on); return { ok: true }; },
  tooLate(b) { S.tooLate = Boolean(b.on); return { ok: true }; },
  touched(b) { S.touched = Array.isArray(b.list) ? b.list : []; return { ok: true }; },
  // A database without the condition columns (read has no conditions; cf_table_condition missing)
  oldDb(b) { S.oldDb = Boolean(b.on); return { ok: true }; },
  // The sheet opens BMaps with a new ticket; its hash shows in reads after delayMs (late) and lasts 10 minutes
  ticket(b) { const ticket = crypto.randomBytes(16).toString('hex'); S.tickets.push({ hero: b.hero, hash: sha('cf-ticket:' + ticket), at: Date.now() - (b.ageMs || 0), showAt: Date.now() + (b.delayMs || 0) }); return { ticket }; },
  // The player rolls on the sheet for the stored roll id (first total wins)
  sheetRoll(b) { const cur = S.init[b.hero]; if (!cur || (b.roll_id && cur.roll_id !== b.roll_id)) return { ok: false }; if (cur.total == null) Object.assign(cur, { total: b.total, die: b.die ?? null, mode: b.mode || 'normal', by: 'sheet' }); return { ok: true, init: initOut(b.hero) }; },
  init() { return S.init; },
  hero(b) { Object.assign(S.heroes[b.id], b.set || {}); return { ok: true }; },
  portrait(b) { S.portraitData = S.portraitData || {}; S.portraitData[b.hash] = b.data; S.heroes[b.hero].portrait = b.hash; return { ok: true }; },
};
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    let args = {}; try { args = body ? JSON.parse(body) : {}; } catch (_) {}
    const send = (code, obj, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors, ...extra }); res.end(JSON.stringify(obj)); };
    const m = req.url.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    const c = req.url.match(/^\/__ctl\/([A-Za-z]+)$/);
    if (c && CTL[c[1]]) { try { return send(200, CTL[c[1]](args)); } catch (e) { return send(500, { message: String(e && e.message) }); } }
    if (!m || !RPC[m[1]]) return send(404, { message: 'not found' });
    const name = m[1];
    S.log.push({ name, args, at: Date.now(), origin: req.headers.origin || '', apikey: req.headers.apikey || '' });
    const f = S.fail[name];
    const active = Boolean(f && f.times > 0);
    if (active) {
      f.times--;
      if (f.mode === 'down') { req.socket.destroy(); return; }
      if (f.mode === 'http500') return send(500, { message: 'internal error' });
      if (f.mode === 'delay') { const d = f.ms || 2000; f.times++; f.times--; return setTimeout(() => handle(), d); }
      if (f.mode === 'delay-error') return setTimeout(() => send(400, err(f.code)), f.ms || 2000);
      if (f.mode === 'error') return send(f.code === 'cf:rate' ? 429 : 400, err(f.code, f.retry_after ? { retry_after: f.retry_after } : {}));
    }
    handle();
    function handle() {
    let out;
    if (name === 'cf_table_create') out = RPC[name](args);
    else { const t = tableByKey(args.p_key); out = t ? RPC[name](args, t) : err('cf:bad-table'); }
    if (active && f.mode === 'drop-reply') { req.socket.destroy(); return; } // applied, but the reply is lost
    if (out && out.__status) { const st = out.__status; delete out.__status; return send(st, out); }
    send(out && out.error ? 400 : 200, out);
    }
  });
}).listen(PORT, '127.0.0.1', () => console.log('cf-standin on ' + PORT));
