# Dungeonbinder QA harness

Playwright scripts for the full QA sweep (see ../QA_PROMPT.md and ../../AGENTS.md) plus targeted
regression tests.

```bash
cd qa/harness && ./run-all.sh
```

`run-all.sh` builds `app.html` (the repo's index.html plus a `window.__T` test hook), serves this
folder on http://127.0.0.1:8765, runs every script, and writes the logs to `runs/`. Each log line
starts with Pass, Fail, Unknown or Blocked. To test a single script, run `./build.sh` and start
`python3 -m http.server 8765 --bind 127.0.0.1` here, then run `node doors.js`.

- Requires Node, the `playwright` package with Chromium, and python3. Nothing is installed by the repo.
- `fx/` holds made-up fixtures only. Never add real campaign or session files.
- `lib.js` fakes PeerJS, so Online Room tests run offline. A real two-device room still needs a
  manual check.
- `APP=other.html` points the scripts at a different build, such as an older commit's file with the
  same hook, so you can confirm a test fails before a fix.
- `REPO=/path` overrides the checkout used by build.sh, pass6 and pass8.
- CharForge (Herobinder) link tests (`cflink`, `cfconn`, `cffix`, `cfhp`, `cfroom`) use `app-cf.html`, which build.sh
  makes with the link switched on and pointed at `cf-standin.js` on http://127.0.0.1:8766: an
  in-memory stand-in for the `cf_table_*` functions with test controls under `/__ctl/`. run-all.sh
  starts it; to run one script alone, also start `node cf-standin.js`. The real CharForge database
  is never contacted.
- `reconnect.js` checks that Online Room players reconnect by themselves (desktop and phone).
- Accepted non-passes at commit 992101c: Unknown P1-PopOut-mapimg, P1-Room-mapimg, P2-21 and P7-05;
  Blocked P8-D1 (needs the deployed site to be reachable).
- Generated files (app.html, app-cf.html, runs/, shots/, results-*.json) are git-ignored.

- `b9` also needs `old-app.html` / `old-app-cf.html` (the build before the rename): `run-all.sh` makes them from `OLD_REV` (default 117c56c) with `PREFIX=old- ./build.sh`.
- Since B10 the app starts with a blank scene. `L.newContext()` loads the Sunken Keep on DM pages right after `init()`, through the app's own `loadSampleDungeon()`, so older tests see the start they were written for; `layout.js` calls `L.addSampleStart(ctx)` for its own contexts. New tests that check the real start pass `{ plainStart: true }` (see `b10.js`).
- `b13.js` uses `app.html` for local tokens and `app-cf.html` with the stand-in (`cf_table_undo`; controls `reverse`, `undoOff`, `tooLate`, `touched`) for Herobinder heroes; `APP` and `CF_APP` pick other builds for a fail-first run. Its two-tab check copies the build into `runs/b13/preview/` and `runs/b13/live/`.
- Since B12 a new room player who joins a live scene with no heroes goes to the Waiting Room. Older tests join on the Sunken Keep, which has heroes, so they see the join they were written for. `b12.js` uses `plainStart` and `app-cf.html` (`CF_APP` picks another build, e.g. one made with `PREFIX=b63-` for a fail-first run).
