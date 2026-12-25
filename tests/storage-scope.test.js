// Run with: node --test tests/storage-scope.test.js
// No dependencies. Checks that /preview/ and /pr-N/ builds can never touch the
// live site's saved data, and that the live site still uses its original names.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const START = "// @storage-scope:start";
const END = "// @storage-scope:end";

// Names the live site has always used. These must never change, or existing saves are lost.
const LIVE_NAMES = {
  autosaveDb: "arcanetable_autosave_v1",
  localFsDb: "ArcaneTableLocalFS",
  syncChannel: "arcanetable-vtt-sync",
  playerWindow: "ArcaneTablePlayerScreen"
};

class FakeStorage {
  constructor(seed = {}) { this.map = new Map(Object.entries(seed)); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
  snapshot() { return Object.fromEntries(this.map); }
}

function loadScope(pathname, storage) {
  const i = html.indexOf(START);
  const j = html.indexOf(END);
  assert.ok(i > 0 && j > i, "storage scope markers missing from index.html");
  const block = html.slice(i, j);
  const window = { location: { pathname }, localStorage: storage };
  const ctx = vm.createContext({ window });
  return vm.runInContext(`${block}\n;({ StorageScope, localStorage });`, ctx);
}

const LIVE_PATHS = ["/dungeonbinder/", "/dungeonbinder/index.html", "/dungeonbinder", "/BMaps/", "/BMaps/index.html", "/", "/C:/Users/keith/Desktop/index.html", "/BMaps/builds/BMaps-2026-12-08.html"];
const SCOPED_PATHS = [
  ["/dungeonbinder/preview/", "preview"],
  ["/dungeonbinder/preview/index.html", "preview"],
  ["/dungeonbinder/pr-4/", "pr-4"],
  ["/BMaps/preview/", "preview"],
  ["/BMaps/preview", "preview"],
  ["/BMaps/preview/index.html", "preview"],
  ["/BMaps/pr-7/", "pr-7"],
  ["/BMaps/pr-123/index.html", "pr-123"]
];

test("live paths keep the original storage names", () => {
  for (const p of LIVE_PATHS) {
    const { StorageScope } = loadScope(p, new FakeStorage());
    assert.equal(StorageScope.ns, "", p);
    for (const n of Object.values(LIVE_NAMES)) assert.equal(StorageScope.name(n), n, `${p} ${n}`);
  }
});

test("preview and PR paths get their own names", () => {
  for (const [p, ns] of SCOPED_PATHS) {
    const { StorageScope } = loadScope(p, new FakeStorage());
    assert.equal(StorageScope.ns, ns, p);
    for (const n of Object.values(LIVE_NAMES)) assert.equal(StorageScope.name(n), `${n}__${ns}`, `${p} ${n}`);
  }
});

test("the live site still reads data saved before this change", () => {
  const storage = new FakeStorage({ arcanetable_monster_sets_v1: '[{"name":"Goblins"}]' });
  const { localStorage } = loadScope("/BMaps/", storage);
  assert.equal(localStorage.getItem("arcanetable_monster_sets_v1"), '[{"name":"Goblins"}]');
});

test("a preview build cannot change or delete live localStorage", () => {
  const liveData = {
    arcanetable_monster_sets_v1: '[{"name":"Goblins"}]',
    arcanetable_token_clipboard_v1: '[{"id":"t1"}]',
    arcanetable_chat_log_v1: '[{"text":"hi"}]',
    arcanetable_chat_display_name: "Keith",
    "arcanetable.dockCollapsed": "1"
  };
  const storage = new FakeStorage(liveData);
  for (const p of ["/BMaps/preview/", "/BMaps/pr-9/"]) {
    const { localStorage } = loadScope(p, storage);
    assert.equal(localStorage.getItem("arcanetable_monster_sets_v1"), null, "preview must not see live data");
    for (const k of Object.keys(liveData)) {
      localStorage.setItem(k, "PREVIEW");
      localStorage.removeItem(k);
      localStorage.setItem(k, "PREVIEW AGAIN");
    }
  }
  const after = storage.snapshot();
  for (const [k, v] of Object.entries(liveData)) assert.equal(after[k], v, `live key ${k} changed`);
  assert.equal(after["arcanetable_monster_sets_v1__preview"], "PREVIEW AGAIN");
  assert.equal(after["arcanetable_monster_sets_v1__pr-9"], "PREVIEW AGAIN");
});

// Guard against regressions: every shared browser resource in the app must be named
// through StorageScope, so a new save path can't quietly bring the collision back.
test("every IndexedDB, BroadcastChannel and named window goes through StorageScope", () => {
  const body = html.slice(html.indexOf(END));
  const dbNames = [...body.matchAll(/DB_NAME:\s*([^,\n]+),/g)].map(m => m[1].trim());
  assert.ok(dbNames.length >= 2, "expected the autosave and local-folder databases");
  for (const d of dbNames) assert.match(d, /^StorageScope\.name\("/, `DB_NAME not scoped: ${d}`);
  for (const m of body.matchAll(/indexedDB\.open\(([^,)]+)/g)) assert.equal(m[1].trim(), "this.DB_NAME", `raw indexedDB.open: ${m[0]}`);
  for (const m of body.matchAll(/new BroadcastChannel\(([^)]+)\)/g)) assert.equal(m[1].trim(), "this.CHANNEL_NAME", m[0]);
  const ch = body.match(/CHANNEL_NAME:\s*([^,\n]+),/);
  assert.ok(ch && /^StorageScope\.name\("/.test(ch[1].trim()), "CHANNEL_NAME not scoped");
  for (const m of body.matchAll(/window\.open\([^,]+,\s*([^,)]+)/g)) {
    const name = m[1].trim();
    if (name === '"_blank"') continue;
    assert.match(name, /^StorageScope\.name\("/, `named window not scoped: ${m[0]}`);
  }
  assert.doesNotMatch(body, /window\.localStorage|sessionStorage|document\.cookie|caches\.open|serviceWorker/, "unscoped storage API used");
  for (const name of Object.values(LIVE_NAMES)) assert.ok(body.includes(`StorageScope.name("${name}")`), `${name} not scoped`);
});
