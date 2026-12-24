# ArcaneTable (BMaps): brief for agents that manage tasks and features

Written 2026-12-24 at commit `c65d28b` (main). Read this before planning or changing anything, and keep it up to date when a change makes part of it wrong.

## 1. What the product is

ArcaneTable is a D&D 5e virtual tabletop that runs as one HTML file in the browser, with no backend.

The owner is a DM who runs **in-person games**:
- The DM drives the app on a laptop, often in a dim room.
- A **Player TV** window (a second browser window on a TV or monitor) shows the players' view.
- Remote or phone players join through an **Online Room** (WebRTC through PeerJS).

The app's main job is to show players exactly what their characters can see and nothing more. Every feature is judged against that: **a leak of DM-only information to players is the worst kind of bug.**

## 2. Repository, branches, deploy

| Item | Value |
|---|---|
| Repo | `TheKeithLim/BMaps` (GitHub) |
| App | `index.html`: all HTML, CSS and JS, about 26,800 lines and 2.8 MB |
| Other files | `AGENTS.md` (this file); `qa/QA_PROMPT.md` and `qa/harness/` (browser test suite); `tests/storage-scope.test.js` (dependency-free node test); `README.md`; `.github/workflows/pages.yml`; `builds/` (old snapshots from 2026-12-08, now stale) |
| Live | https://thekeithlim.github.io/BMaps/ (built from `main`) |
| Preview | https://thekeithlim.github.io/BMaps/preview/ (built from `preview`) |
| PR builds | https://thekeithlim.github.io/BMaps/pr-N/ for open same-repo PRs |

The `Deploy Live & Preview Pages` workflow runs on every push to `main` or `preview`. It always rebuilds both URLs. The site updates in about 1–2 minutes; check it with `curl <url> | grep <new marker>`.

`claude/nice-feynman-bea8aq` is an old development branch, 25 commits behind main. Its only unique commit adds `QA_PROMPT.md`, which now lives at `qa/QA_PROMPT.md`. Don't build on it.

### Release workflow (agreed with the owner)
0. Other sessions also push to this repo (for example PR #5, merged from a separate branch). Fetch and merge `origin/main` into `preview` before starting, and re-read anything you depend on.
1. Work on `preview`, then commit and push.
2. Tell the owner the preview URL and what to check.
3. **Merge `preview` into `main` only when the owner says so** (they say "Merge preview to main"). Approval for one batch does not carry over to the next.
4. After a merge, check that the live URL serves the new code, and tell the owner to reload open DM, Player TV and Online Room tabs.

### Commit and PR rules
- Don't open pull requests unless asked. Merges to main have been direct (`git merge preview`), with one exception: PR #4, which the owner made.
- Never put AI model names or identifiers in commits, code or docs.
- Write commit messages in plain English that say what changed for the DM or players, then the technical detail.
- **Never commit or publish the owner's own campaign or session files.** The owner has shared real session JSON for debugging. Keep such files out of the repo and out of any shared artifact.

## 3. Working with the owner

- They want blunt, concise answers. Stress-test their ideas and don't agree by default. Don't open with praise or validation.
- They test on the real app and report bugs with screenshots, often mid-session. Reproduce first, find the root cause, then fix. Several "obvious" fixes turned out wrong until their actual file was tested (see 7).
- Ask about decisions one at a time, each with a recommendation.
- Before large or risky changes, show a mockup or plan first. The layout redesign went: mockup, then revisions, then build on preview, then merge.

## 4. Architecture map

Everything lives inside one IIFE in `index.html`. Each module is a `const Name = { ... }` object literal. The line numbers are approximate; search for `const Name = {`.

| Module | ~Line | Role |
|---|---|---|
| `State` | 3889 | The single mutable app state: map, tokens, obstacles, lights, effects, viewMode, activeLayer and so on |
| `Coords` | 4134 | World-to-screen conversion |
| `SampleDungeon` | 4280 | The built-in "Sunken Keep" sample |
| `MapManager` | 4664 | Image and video maps, `attachVideoElement`, `loadVideoFromFile`, `buildGrayscaleBuffer` (capped at 2048 px) |
| `ObstacleManager` | 5403 | Walls, doors, secret doors, windows; carries the `seen` flag for doors and windows |
| `RulerMath` / `Movement` | 5773 / 5867 | 5/10/5 diagonals; difficult terrain counts double |
| `TokenManager` | 5989 | Tokens, HP, statuses, vision |
| `MonsterSetManager` / `Bestiary5e` | 6581 | Saved monster lists in localStorage, plus the 5e bestiary picker |
| `Raycaster` / `LightManager` | 7488 / 7621 | Line of sight and light sources |
| `EffectsManager` / `PropManager` / `DrawManager` | 7714 / 8536 / 8846 | Ground effects, labels, props (with a `seen` flag), drawings |
| `FogEngine` | 9616 | Fog canvases (≤1600 px), a `lookupCanvas` (≤768 px) for visibility lookups, `composeCanvas` for the player frame, `markSeenPortals()`. It re-initialises only when the map's world size changes (`mapW/mapH`). |
| `SessionManager` | 10666 | `serialize()` / `importFromObject()` for session and campaign JSON |
| `SceneManager` | 11734 | Multi-scene tabs, live scene vs. prep scene, `sanitizePayloadForPlayers()` |
| `AutosaveManager` | 12426 | IndexedDB `arcanetable_autosave_v1`, every 120 s, with a restore prompt on load |
| `OnlineRoom` | 12537 | PeerJS 1.5.4 from unpkg or jsdelivr; `sendChunked` (CHUNK_SIZE 46000) |
| `SyncManager` | 12933 | BroadcastChannel and postMessage to the Player TV; pairing; heartbeats; `sendVideoToRoom`; `stopSharing()` |
| `UndoManager`, `PingManager`, `AoEManager`, `DiceRoller`, `InitiativeTracker`, `TableChat` | 13890–14772 | Undo, pings, area-of-effect templates, dice, initiative, chat |
| `UVTTImporter`, `AutoWallTracer`, `FoundryImporter`, `UrlImporter` | 15362–16519 | Map importers |
| `Viewport`, `Renderer` | 16631 / 16710 | Canvas render loop, `drawMapProps` (clipped per pixel to the vision masks in player POV), video loop |
| `TapPath` | 19432 | Touch tap-to-move |
| `UI` | 21771 | Every DOM panel, inspector, toolbar wiring and keyboard shortcut |

### Views and routes
- No hash: the **DM view**, which can toggle into a Player View preview.
- `#player`: the **Player TV**. It pairs with one DM tab (`boundDmId`, `dm-alive`/`dm-bye`).
- `#room=<code>`: an **Online Room** player client.

### Sync messages
- DM to players: `dm-state`, `dm-camera`, `dm-video-blob` (local TV), `dm-video-data` (Online Room, chunked base64 with geometry), `dm-stop-sharing`, `dm-alive`, `dm-bye`.
- Players to DM: `player-hello`, `player-alive` (every 3 s), `player-bye`, `player-action`.
- Every payload to players must go through `sanitizePayloadForPlayers` or `sanitizeForPlayers: true`.

### Browser storage

**Storage scope (PR #5):** the live site, `/preview/` and `/pr-N/` share one browser origin. `StorageScope` (top of the IIFE, between `@storage-scope:start` and `:end`) adds a suffix (`__preview` or `__pr-N`) to every localStorage key, the IndexedDB names, the BroadcastChannel name and the Player TV window name when the page is served from those folders. The live site keeps its original names. Inside the IIFE, `localStorage` is a scoped wrapper that shadows the global, so always call `localStorage`, never `window.localStorage`, and pass new IndexedDB, channel or window names through `StorageScope.name()`. `tests/storage-scope.test.js` guards this: the live names must never change.

The keys below are the base names (DM-side, per browser):
- `arcanetable_chat_log_v1`, `arcanetable_chat_display_name`
- `arcanetable_inspector_w`, `arcanetable_inspector_order_v1`, `arcanetable_inspector_collapsed_v1`
- `arcanetable_token_clipboard_v1`
- `arcanetable_monster_sets_v1`
- `arcanetable_controls_hint_dismissed`, `arcanetable_quickstart_dismissed`
- `arcanetable.dockCollapsed`, `arcanetable.sheetSnap`: from the layout work. They use a dot where every other key uses an underscore; see 8.
- The legacy `arcanetable_assistant_settings_v1` is removed on load.

### Layout (since 2026-12-18)
- **Top bar:** one row from 769 px up.
- **Map dock:** a floating bar inside `.viewport` (`#map-dock`) holding Chat, Dice, Initiative, Grid, Snap and zoom. It folds into a zoom pill. Its pointer events are isolated from the canvas: any new overlay inside `.viewport` must be added to the stopPropagation list in `bindCanvasEvents()`, or clicks on it reach the map.
- **Live/prep edge:** `#live-edge` is 2 px red when the DM views the live scene. While prepping it is dashed grey, controlled by the `scene-prep` class on `#app-shell`, which `renderSceneBar()` sets.
- **Phones (≤768 px):** the tool rail runs along the bottom, and the inspector (`.rightbar`) is a bottom sheet with peek, half and full heights (`#sheet-grab`).
- **Palette:** slate panels with a verdigris accent (`--accent #5fa89a`) for active state and a signal red (`--signal #e0604f`) for live. Amber belongs to walls and light on the canvas only.

## 5. Product rules (don't break these)

1. **Players never get DM-only data.** That covers hidden tokens, exact monster HP (players get a health bar or Healthy/Bloodied/Down), secret or wall-covered doors, hidden effects and props, DM-only labels and links, DM-only chat, unrevealed fog, and prep scenes that aren't live. Check every sync path: the first snapshot, incremental updates, the Player TV and the Online Room.
2. **Exports are DM-only files.** DM data inside an export is correct. No export or save control may be reachable from `#player` or `#room=`.
3. **Memory of what was seen:** doors, windows and props carry `seen`. Ones created during play stay hidden until a PC actually sees them. Older saves without the flag count as seen.
4. **Live vs. prep:** players only ever see the live scene. Editing a prep scene must never leak to the TV or the room. That includes uploading a video map into a prep scene.
5. **Canvas taint:** never draw a non-CORS image into a canvas that is read back. Load web-URL maps with `crossOrigin="anonymous"`, retrying without it on failure. The player compositor uses its own `composeCanvas`.
6. **Video maps:** always send their geometry (width, height and rotation) with the video. The TV must size the map from the scene, not from the raw video.
7. **Only the DM changes HP.** Players roll; the DM applies the result.
8. **Preview builds never touch live saves.** Anything new that persists or syncs goes through `StorageScope`.
9. **No network** except the PeerJS CDNs. The old AI Map Assistant was removed, so there are no OpenAI or Gemini calls, and none should be added without the owner's say-so.

## 6. Testing

`qa/harness/` holds the full Playwright suite (see its README).

```bash
cd qa/harness && ./run-all.sh
```

- **Requirements:** Node, the Playwright package with Chromium, python3.
- **What `run-all.sh` does:** builds `app.html`, a copy of `index.html` with a `window.__T = { State, ... }` hook added before `init()`. It serves it on `127.0.0.1:8765` (use http, not file://, so BroadcastChannel works) and runs every script.
- **Online Room tests:** `lib.js` fakes PeerJS between browser contexts, so these run without the internet. A **real** two-device Online Room has never been tested from the agent environment; ask the owner to check one after any sync change.
- **Expected result at `992101c`:** 0 failures. Accepted non-passes:
  - Unknown: P1-PopOut-mapimg, P1-Room-mapimg, P2-21, P7-05.
  - Blocked: P8-D1 (deployed-site fetch, when that host isn't reachable).
- **Scripts:**
  - `pass1`–`pass11`: the area sweeps.
  - `hpstates`: player HP states.
  - `doors` D1–D7: door memory.
  - `share` S1–S8: share status and Stop Sharing.
  - `props` PR1–PR6: prop clipping.
  - `vscene`: video scene switching.
  - `layout` L1–L8 and M1–M4: dock, live edge, phone sheet.
- **Harness traps:**
  - `page.evaluate()` counts as a user gesture.
  - On the fog layer, lights win clicks.
  - Snap is on by default.
  - Stub `window.open`.
  - Use a fresh page per case.
  - Use real mouse and keyboard for the action under test; use `__T` only for setup and coordinates.
- **For every claimed fix:** run the test against the build before the fix and confirm it fails there.
- **Rules from `QA_PROMPT.md`:**
  - Don't edit repo files while doing QA.
  - Use only made-up fixtures.
  - Never enter real API keys.
- `qa/QA_PROMPT.md` is the full-sweep prompt. It predates three changes: the Map Assistant and token facing were removed (so skip those checks), and the layout changed (add dock, live edge and phone sheet checks).

## 7. History of shipped work (newest first)

- **Agent brief and QA suite** added to the repo (`AGENTS.md`, `CLAUDE.md`, `qa/`).
- **Preview builds keep separate saves** (PR #5): `/preview/` and `/pr-N/` use their own storage, sync channel and TV window names.
- **Layout redesign:**
  - One-row top bar and a foldable map dock.
  - Live/prep edge on the map; Send to players is now the red button.
  - Phone bottom tool strip and resizable inspector sheet.
  - Slate and verdigris palette; panel titles no longer all caps.
- **Props:** clipped per pixel to what the party can see; unseen props stay hidden in explored areas.
- **Share:**
  - The status follows TV heartbeats, with a Stop Sharing button.
  - Online Room players now receive video maps uploaded from a file.
- **Dark Player TV** (root cause found in the owner's own session file):
  - The map was a rotated, scaled MP4. The TV sized it from the raw video and reset the fog.
  - Fixed by sending geometry with the video and re-initialising fog only when the map's world size changes.
- **TV revealing monsters and doors** on web-URL maps: a tainted canvas made visibility fail open. Fixed with a separate compose canvas and CORS loading.
- **Door memory** (`seen` flag). Video maps now sent on Send to Players.
- **Snap button** clarity (magnet icon); Grid and Snap labels kept down to 1200 px.
- **Removed:** token facing and vision cones. Added: Player TV pairing with a single DM tab.
- **Removed:** Map Assistant. Added:
  - autosave to IndexedDB
  - Difficult Terrain costs double in the ruler
  - confirmations on replace and import
  - import hardening
  - dice validation
  - AoE limits and panel fixes

## 8. Known limits and open items

Ordered by priority. None of these is committed work; propose them to the owner before starting.

1. **Real Online Room not verified** since the video-map and share changes. Ask the owner for a two-device test.
2. **Inconsistent storage key names:** `arcanetable.dockCollapsed` and `arcanetable.sheetSnap` should be `arcanetable_dock_collapsed_v1` and `arcanetable_sheet_snap_v1`. Rename with a one-time migration so nobody loses their setting, and keep going through the scoped `localStorage` wrapper.
3. **Partial colour sweep:** about 800 hard-coded hex colours remain in inline styles and JS-built HTML. Some panels still show the old amber or blue accents.
4. **Phone sheet peek** shows only the inspector header, not a quick HP row. The token quick bar on the map covers HP for now.
5. **Doors and props from old saves** count as seen. The owner can reset a door by switching it Wall → Door.
6. **A Player TV opened without a window handle** shows "stopped" after Stop Sharing, but comes back to life when sharing resumes. This is known and was accepted.
7. **Mixed text case:** inspector strings are Title Case ("Hit Points & Status"). The style direction is sentence case, but changing it means a text sweep across many strings.
8. **`builds/`** holds 2026-12-08 snapshots. Ask the owner whether to delete or refresh it.
9. **`README.md`** still says "LIVE player ribbon" and doesn't mention the dock or phone layout. Update it with the next feature batch.

## 9. Definition of done for any change

- Reproduce the bug, or build a mockup of the feature, first.
- Fix it on `preview`, with a test in `qa/harness/` that fails before the fix and passes after (add it to `run-all.sh`).
- The full suite passes with no new Fail, and `node --test tests/storage-scope.test.js` passes.
- If the change touches what players receive, check the leak path through both the TV and the Room.
- Send screenshots at desktop (1440), tablet (1024) and phone (390) for any UI change.
- Push to `preview`, give the owner the preview URL, and wait for "Merge preview to main".
