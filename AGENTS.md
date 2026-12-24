# ArcaneTable (BMaps): brief for agents that manage tasks and features

Written 2026-12-24 at commit `c65d28b` (main); CharForge link and room reconnect added on `preview`. Read this before planning or changing anything, and keep it up to date when a change makes part of it wrong.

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
| `CoDm` | before `OnlineRoom` | Co-DM roles (see "Co-DM" below): player numbers, grants, the DM-side checks of every Co-DM action, the player-side quick bar controls |
| `CharForge` | ~14100 | The CharForge link (see "CharForge link" below): linked hero tokens, the `cf_table_*` calls, the queue of unsent HP changes, the invite panel in the Online Room window, placing joined heroes |

### Views and routes
- No hash: the **DM view**, which can toggle into a Player View preview.
- `#player`: the **Player TV**. It pairs with one DM tab (`boundDmId`, `dm-alive`/`dm-bye`).
- `#room=<code>`: an **Online Room** player client. It reconnects by itself: it keeps trying the same code (gaps up to 15 s, at once when visible or back online) until Leave Room. Both sides send `room-ping` every 4 s; a link silent for 12 s counts as lost. New room codes look like `DRAGON-4821-K7QM`; older typed codes still work.

### CharForge link
- Links tokens to heroes on CharForge (the owner's character-sheet app). HP changes made at the table go to the hero's sheet, and the sheet's own changes come back.
- **Switch:** `CHARFORGE_ON_LIVE` near the top of the IIFE, `true` since the owner turned it on for the live site. `/preview/` always has the link; `/pr-N/` builds never do. To turn it off on live, set it to `false`: table keys and tokens stay saved. Change it only when the owner says so.
- **Who calls:** only the DM's own page (`CharForge.dmRoute`: not `#player`, not `#room=`), and only once the DM has made a table or opens the panel with one. URL and publishable key in `CHARFORGE_CFG` (from CharForgeII's `cloud-config.js`).
- **Calls:** `POST {url}/rest/v1/rpc/cf_table_*`: create, search, invite, room, close_room, new_key, party, remove, portraits, hp, condition, read. Errors arrive as `{error:"cf:..."}` or a non-2xx `{message:"cf:..."}`. `cf:bad-table` stops the link; `cf:bad-payload`, `cf:bad-key` (malformed event key) and `cf:not-joined` drop that one change; `cf:rate` waits `retry_after`; `cf:full` keeps the change queued.
- **Reads:** every 3 s visible, 15 s hidden, and right after a send; backs off to 60 s on errors. Shown HP = the read's `now` + our own unsent or just-accepted changes not yet in `waiting` (matched by event key). Damage uses ward, then temp, then HP. HP null from the sheet means full when max is known, otherwise "not known yet": the token shows 1/1 with a note, never 0. A table CharForge deleted (`cf:bad-table`) can be replaced from the panel ("Make a new table").
- **Conditions (B6):** the 14 synced conditions (`CF_CONDITIONS`, by CharForge id) follow the sheet. The DM's change is its own queued event (`kind: "condition"`, sent with `cf_table_condition`, same keys and retries as HP); the last change wins. Shown conditions = the read's `now.conditions` + our unsent or just-accepted changes not yet in `waiting_conditions`. Concentration starts on the sheet; the DM can end it (`p_condition: "concentrating"`, `p_on: false`, the read's spell name). Exhaustion is read-only and shown to the DM above 0. Blessed and Dead stay on the map. Room players can't toggle synced conditions or Concentrating on a synced hero: `CharForge.roomMayToggle()` is checked on the DM's page. Players get one mark, `sheetConds: true`, so their button says "Change this on your sheet". If a read has no `now.conditions` (CharForge not updated yet), conditions work as before and nothing is sent. Whether the table's reads carry conditions is remembered with the table record (`condSync`), so before the first read after a reload conditions still follow the sheet; a new table resets it. Unsent condition changes over 24 h old are dropped.
- **Token fields:** `cfHero`, `tempHp`, `ward`, `ac`, `speed`, `cfDvPending`, `cfSpell` (the sheet's concentration spell, untrusted text, shown escaped), `cfExhaustion` (`heroFields()` validates them on create and import). `cfDvPending` marks a hero placed while the sheet had no darkvision: the first value a read gives (0 included) fills it in once, and a DM change clears it. One HP per hero in every scene: `CharForge.applyHero()` writes onto `State.tokens` and every scene snapshot, then `broadcastNow`. Copies (duplicate, copy, paste, clipboard) drop the link. On a linked token, name and max HP are read-only and the HP controls only queue raw changes (`linkedDelta`). Without the table key a token shows "Not linked" and works as an ordinary one.
- **Joining:** a hero who joins gets one token on the LIVE scene near the middle of its view, away from walls, even while the DM preps another scene, and only after a scene switch finishes. A token the DM deleted is not placed again until "Place token". A hero who leaves keeps an ordinary token. Guests by link get no token.
- **Room code:** remembered per table; `cf_table_room` after hosting; `cf_table_close_room` on Stop Hosting and Stop Sharing only, never on tab close.

### Co-DM
- The DM can make an Online Room player a **Co-DM** from the Online Room window ("Players in the room": Make Co-DM / Remove Co-DM). More than one is allowed; the Player TV never is one. Both changes are announced in chat.
- **Numbers:** each room player gets "Player n" (their own status pill shows it first, and the DM's panel lists it). It follows a random device id (`arcanetable_room_device_v1`, sent in `player-hello` as `device`) and gives no rights.
- **The role:** granting sends that one connection a 256-bit secret (`codm-grant`, from `crypto.getRandomValues`). The device keeps it (`arcanetable_codm_secret_v1`, with the room code) and presents it on every new connection (`codm-auth`). The DM's page stores only its SHA-256 hash (`arcanetable_codm_v1`, with the room code, numbers and grants) and binds the role to that connection. Nothing else (senderId, number, device id, a flag the page sets) gives the role. Removing it drops the grant at once, also on an open connection.
- **Ends** on Remove Co-DM, Stop Hosting, Stop Sharing, or hosting under another code. It survives the Co-DM's reload or lost connection and the DM's reload into the same code (the Host window offers that code again while Co-DMs are waiting for it).
- **What a Co-DM can do** (`player-action` kinds `codm-hp` {amount 1–999, dir damage|heal}, `codm-status` {status, on}, `codm-delete`, plus `move-token` for monsters): damage, heal, change conditions and move heroes; the same plus delete for monsters the party can see right now (`FogEngine.getTokenVisibility` on the live scene). Never hidden tokens, hero deletion, hide, walls, fog, scenes or roles. Deltas, not values, so the DM's and a Co-DM's changes both count. Delete uses `TokenManager.deleteToken` (undo works; the initiative entry stays, as with the DM's own delete).
- **CharForge heroes:** HP through `CharForge.linkedDelta`, conditions through `CharForge.toggleCondition` (the DM's own path). A Co-DM can end concentration but not start it, and never gets the spell name.
- **Prep:** while the DM prepares another scene, monster moves and monster changes are refused with the prep notice (visibility can't be checked there); hero HP and conditions apply to the live scene.
- **Chat:** the public lines are exactly those of the same change by the DM; the DM also gets a DM-only line, e.g. "Co-DM (Player 2): 8 damage to Gob".
- **Data:** a Co-DM receives exactly what other players do. The player's page keeps a Co-DM's selected token across the DM's updates (ordinary players' selection still clears on each update, as before).

### Sync messages
- DM to players: `dm-state`, `dm-camera`, `dm-video-blob` (local TV), `dm-video-data` (Online Room, chunked base64 with geometry), `dm-stop-sharing`, `dm-alive`, `dm-bye`, `dm-notice` (fixed text, e.g. "the DM is preparing another scene" when a player tries to move then).
- Online Room only, both ways: `room-ping` (every 4 s); host to players: `room-closed` (Stop Hosting). To one player only: `room-you` {num, coDm}, `codm-grant` {secret}, `codm-revoked`; from a player: `codm-auth` {secret}.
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
- `arcanetable_charforge_table_v1` (table key, table, remembered room code, deleted hero tokens) and `arcanetable_charforge_queue_v1` (unsent HP changes, each with its table id). The table key never goes into exports, autosaves, chat, the clipboard or anything sent to players.
- `arcanetable_codm_v1` (DM: room code, player numbers by device, Co-DM grants as hashes); on room players' devices `arcanetable_room_device_v1` and `arcanetable_codm_secret_v1`. The secret never goes into broadcasts, chat, exports, autosaves or links.
- `arcanetable.dockCollapsed`, `arcanetable.sheetSnap`: from the layout work. They use a dot where every other key uses an underscore; see 8.4.
- The legacy `arcanetable_assistant_settings_v1` is removed on load.

### Layout (since 2026-12-18)
- **Top bar:** one row from 769 px up.
- **Map dock:** a floating bar inside `.viewport` (`#map-dock`) holding Chat, Dice, Initiative, Grid, Snap and zoom. It folds into a zoom pill. Its pointer events are isolated from the canvas: any new overlay inside `.viewport` must be added to the stopPropagation list in `bindCanvasEvents()`, or clicks on it reach the map.
- **Live/prep edge:** `#live-edge` is 2 px red when the DM views the live scene. While prepping it is dashed grey, controlled by the `scene-prep` class on `#app-shell`, which `renderSceneBar()` sets.
- **Phones (≤768 px):** the tool rail runs along the bottom, and the inspector (`.rightbar`) is a bottom sheet with peek, half and full heights (`#sheet-grab`).
- **Palette:** slate panels with a verdigris accent (`--accent #5fa89a`) for active state and a signal red (`--signal #e0604f`) for live. Amber belongs to walls and light on the canvas only.

## 5. Product rules (don't break these)

1. **Players never get DM-only data.** That covers the CharForge hero link, temp HP, ward, AC, speed, concentration spell and exhaustion (stripped in `sanitizePayloadForPlayers`), hidden tokens, exact monster HP (players get a health bar or Healthy/Bloodied/Down), secret or wall-covered doors, hidden effects and props, DM-only labels and links, DM-only chat, unrevealed fog, and prep scenes that aren't live. Check every sync path: the first snapshot, incremental updates, the Player TV and the Online Room.
2. **Exports are DM-only files.** DM data inside an export is correct. No export or save control may be reachable from `#player` or `#room=`.
3. **Memory of what was seen:** doors, windows and props carry `seen`. Ones created during play stay hidden until a PC actually sees them. Older saves without the flag count as seen.
4. **Live vs. prep:** players only ever see the live scene. Editing a prep scene must never leak to the TV or the room. That includes uploading a video map into a prep scene.
5. **Canvas taint:** never draw a non-CORS image into a canvas that is read back. Load web-URL maps with `crossOrigin="anonymous"`, retrying without it on failure. The player compositor uses its own `composeCanvas`.
6. **Video maps:** always send their geometry (width, height and rotation) with the video. The TV must size the map from the scene, not from the raw video.
7. **BMaps players can't change HP.** Players roll; the DM applies the result. The one other source is a linked CharForge hero's own sheet, whose changes come back through the CharForge link.
8. **Preview builds never touch live saves.** Anything new that persists or syncs goes through `StorageScope`.
9. **No network** except the PeerJS CDNs and one exception: the CharForge link, called only from the DM's own page (never `#player` or `#room=`), and only behind its switch. The old AI Map Assistant was removed, so there are no OpenAI or Gemini calls, and none should be added without the owner's say-so.

## 6. Testing

`qa/harness/` holds the full Playwright suite (see its README).

```bash
cd qa/harness && ./run-all.sh
```

- **Requirements:** Node, the Playwright package with Chromium, python3.
- **What `run-all.sh` does:** builds `app.html`, a copy of `index.html` with a `window.__T = { State, ... }` hook added before `init()` and the CharForge URL pointed at a dead local port (127.0.0.1:8767), and `app-cf.html`, the same with the switch on and pointed at `cf-standin.js`. It serves them on `127.0.0.1:8765` (use http, not file://, so BroadcastChannel works), starts the stand-in on `127.0.0.1:8766`, and runs every script.
- **CharForge tests never touch the real database.** `cf-standin.js` is an in-memory copy of the `cf_table_*` contract with test controls under `/__ctl/` (join, leave, player heal, sheet apply, failures).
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
  - `reconnect` RC-1–RC-7 (desktop and phone): Online Room players reconnect by themselves.
  - `cflink` CF-L1–L9: linked tokens through scenes, import, autosave, copies; no hero fields to players.
  - `cfconn` CF-C1–C11: reads, backoff, retry_after, saved queue, no calls from `#player`/`#room=`.
  - `cffix` CF-F1–F7: event-level errors, accepted events, one stuck event, table ids, daily cap.
  - `cfhp` CF-H1–H10: HP box, buttons, Full, overkill, waiting mark, chat, phone tap.
  - `cfroom` CF-R1–R14: room code, invite panel, placing joined heroes, deleted tokens, escaping, portraits.
  - `cffix2` CF-N1–N9: HP not known yet (null), darkvision note, dead table replaced, Replace key mid-read, skipped-invite reasons.
  - `cfdead` CF-D1–D3: after CharForge deletes the table, linked tokens are ordinary straight away.
  - `cfjoint` CF-J1–J8: darkvision filled in once from a later read (also after a reload, also 0), quick bar ⧗ clears, panel success messages not red.
  - `cfcond` CF-K1–K21: conditions synced with the sheet: DM set/clear sent once (also across a reload), sheet changes on every scene copy, forged room toggles refused, no flicker, old database, no spell/exhaustion/link to players, old saves, the 17-chip list at 1440/1024/390.
  - `codm` CD-1–19 and `codm2` CDC-1–10: Co-DM numbers, grant and removal, forged actions (also with another player's senderId or number, a wrong or removed secret), monster and hero changes by real mouse and touch, delete and the DM's undo, fog and hidden tokens, the DM and a Co-DM at once, both reloads, prep, the TV, leaks, CharForge heroes (also unreachable), layout at 1440/1024/390.
  - `cfcond2` CF-R2-1–6: before the first read after a reload (CharForge unreachable), conditions still queue, room toggles are refused and players keep the mark; the phone quick-bar popover shows all 17.
  - `cfoff` CF-O1–O3: the shipped build (switch as in `index.html`) has the link on, and with no table the DM, Player TV and Room player make no CharForge calls.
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

- **Co-DM** (on preview): the DM can let Online Room players help run a fight; every action is checked on the DM's page.
- **CharForge link** (on for the live site after a joint test against the real CharForge): linked hero tokens, invites from the Online Room window, HP changes sent to the hero's sheet. Online Room players now reconnect by themselves and room codes are longer.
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

1. **Real Online Room not verified** since the video-map and share changes. Ask the owner for a two-device test, including a DM reload and a phone that locks (reconnect).
2. **Room players can move any visible hero token**, not only their own: the room doesn't know which hero a player is. The owner accepted this for now.
3. **The CharForge link is on for the live site.** Watch the first real sessions; the off switch is `CHARFORGE_ON_LIVE = false`.
4. **Inconsistent storage key names:** `arcanetable.dockCollapsed` and `arcanetable.sheetSnap` should be `arcanetable_dock_collapsed_v1` and `arcanetable_sheet_snap_v1`. Rename with a one-time migration so nobody loses their setting, and keep going through the scoped `localStorage` wrapper.
5. **Partial colour sweep:** about 800 hard-coded hex colours remain in inline styles and JS-built HTML. Some panels still show the old amber or blue accents.
6. **Phone sheet peek** shows only the inspector header, not a quick HP row. The token quick bar on the map covers HP for now.
7. **Doors and props from old saves** count as seen. The owner can reset a door by switching it Wall → Door.
8. **A Player TV opened without a window handle** shows "stopped" after Stop Sharing, but comes back to life when sharing resumes. This is known and was accepted.
9. **Mixed text case:** inspector strings are Title Case ("Hit Points & Status"). The style direction is sentence case, but changing it means a text sweep across many strings.
10. **`builds/`** holds 2026-12-08 snapshots. Ask the owner whether to delete or refresh it.
11. **`README.md`** still says "LIVE player ribbon" and doesn't mention the dock or phone layout. Update it with the next feature batch.

## 9. Definition of done for any change

- Reproduce the bug, or build a mockup of the feature, first.
- Fix it on `preview`, with a test in `qa/harness/` that fails before the fix and passes after (add it to `run-all.sh`).
- The full suite passes with no new Fail, and `node --test tests/storage-scope.test.js` passes.
- If the change touches what players receive, check the leak path through both the TV and the Room.
- Send screenshots at desktop (1440), tablet (1024) and phone (390) for any UI change.
- Push to `preview`, give the owner the preview URL, and wait for "Merge preview to main".
