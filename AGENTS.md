# Dungeonbinder: brief for agents that manage tasks and features

Written 2026-12-24 at commit `c65d28b` (main); updated since, last for B14 (the tavern Waiting Room, on `preview`). Read this before planning or changing anything, and keep it up to date when a change makes part of it wrong.

## 1. What the product is

Dungeonbinder (called ArcaneTable until 2026-12) is a D&D 5e virtual tabletop that runs as one HTML file in the browser, with no backend.

**Names (B9):** people see "Dungeonbinder" and "Herobinder" (the character app, called CharForge until 2026-12). Everything stored or sent keeps its old name so nobody loses data: storage keys and database names (`arcanetable_*`, `arcanetable.*`, `ArcaneTableLocalFS`, the `__preview` suffix), the sync channel and window names (`arcanetable-vtt-sync`, `ArcaneTablePlayerScreen`), hash prefixes, room message types, the `app:` markers inside saved files (`ArcaneTable VTT`, `… Campaign`, `… Monster Sets`), and the CharForge database contract, code names (`CharForge`, `CHARFORGE_*`, `cf_*`) and comments. Downloads are named `dungeonbinder-campaign.json` and `dungeonbinder-monster-sets.json`. Never show the old names in new text.

The owner is a DM who runs **in-person games**:
- The DM drives the app on a laptop, often in a dim room.
- A **Player TV** window (a second browser window on a TV or monitor) shows the players' view.
- Remote or phone players join through an **Online Room** (WebRTC through PeerJS).

The app's main job is to show players exactly what their characters can see and nothing more. Every feature is judged against that: **a leak of DM-only information to players is the worst kind of bug.**

## 2. Repository, branches, deploy

| Item | Value |
|---|---|
| Repo | `TheKeithLim/dungeonbinder` (GitHub), called `TheKeithLim/BMaps` until 2026-12. Never create a repository with the old name: that would break the forwarding. Fetch and push through the new address only; the old one only forwards to it. Set an old clone's remote with `git remote set-url origin https://github.com/TheKeithLim/dungeonbinder.git` |
| App | `index.html`: all HTML, CSS and JS, about 31,200 lines and 3.1 MB |
| Herobinder | https://thekeithlim.github.io/herobinder/ (the character app, its own repository and agent) |
| Other files | `AGENTS.md` (this file); `qa/QA_PROMPT.md` and `qa/harness/` (browser test suite); `tests/storage-scope.test.js` (dependency-free node test); `README.md`; `.github/workflows/pages.yml`; `builds/` (old snapshots from 2026-12-08, now stale) |
| Live | https://thekeithlim.github.io/dungeonbinder/ (built from `main`). The old /BMaps/ addresses return 404, with no forwarding pages; the owner accepted that |
| Preview | https://thekeithlim.github.io/dungeonbinder/preview/ (built from `preview`; an open pull request can replace it, see the PR rules below) |
| PR builds | https://thekeithlim.github.io/dungeonbinder/pr-N/ for open same-repo PRs |

Nothing in the app or the workflow names the repository: the scope comes from the last folder of the path (`/preview/`, `/pr-N/`), and Copy Link and the Player TV use the page's own address. Keep it that way.

The `Deploy Live & Preview Pages` workflow runs on every push to `main` or `preview`. It always rebuilds both URLs. The site updates in about 1–2 minutes; check it with `curl <url> | grep <new marker>`.

`claude/nice-feynman-bea8aq` is an old development branch, 25 commits behind main. Its only unique commit adds `QA_PROMPT.md`, which now lives at `qa/QA_PROMPT.md`. Don't build on it.

### Who decides
- **The coordinator** (a separate agent session) plans the work, briefs you, reviews your code and talks to the owner. Questions and reports go to the coordinator; end each piece of work with a report in your own session.
- **You** build and test on `preview`, and stop there. Never merge or push to `main`.
- **The owner** approves every merge to `main`.
- Where this file says to ask or tell the owner something, do it through the coordinator, unless the owner writes to you first.

### Release workflow (agreed with the owner)
0. Other sessions also push to this repo (for example PR #5, merged from a separate branch). Fetch and merge `origin/main` into `preview` before starting, and re-read anything you depend on.
1. Work on `preview`, then commit and push.
2. Report to the coordinator: the commit, the test results, the preview URL and what to check. The coordinator reviews it.
3. **`preview` is merged into `main` only when the owner approves it**, and not by you. Approval for one batch does not carry over to the next.
4. After a merge, the live URL has to be checked for the new code, and open DM, Player TV and Online Room tabs reloaded.

### Commit and PR rules
- Don't open a pull request unless your brief asks for one: opening or updating a same-repo PR to `main` also puts its build at `/preview/`, in place of the `preview` branch, until the next build from a push or a closed PR. Merges to main have been direct (`git merge preview`), with one exception: PR #4, which the owner made.
- Never put AI model names or identifiers in commits, code or docs.
- Write commit messages in plain English that say what changed for the DM or players, then the technical detail.
- **Never commit or publish the owner's own campaign or session files.** The owner has shared real session JSON for debugging. Keep such files out of the repo and out of any shared artifact.

## 3. Working with the owner

- They want blunt, concise answers. Stress-test their ideas and don't agree by default. Don't open with praise or validation.
- They test on the real app and report bugs with screenshots, often mid-session. Reproduce first, find the root cause, then fix. Several "obvious" fixes turned out wrong until their actual file was tested (see 7).
- Ask about decisions one at a time, each with a recommendation.
- Before large or risky changes, show a mockup or plan first. The layout redesign went: mockup, then revisions, then build on preview, then merge.

## 4. Architecture map

Everything lives inside one IIFE in `index.html`. Nearly every module is a `const Name = { ... }` object literal, so search for `const Name = {` (`StorageScope` is `const StorageScope = (() => {`).

| Module | Role |
|---|---|
| `State` | The single mutable app state: map, tokens, obstacles, lights, effects, viewMode, activeLayer and so on |
| `Coords` | World-to-screen conversion |
| `SampleDungeon` | The built-in "Sunken Keep" sample: only from Campaign > Load Sample Dungeon or the Map inspector, never at start (B10) |
| `MapManager` | Image and video maps, `attachVideoElement`, `loadVideoFromFile`, `buildGrayscaleBuffer` (capped at 2048 px) |
| `ObstacleManager` | Walls, doors, secret doors, windows; carries the `seen` flag for doors and windows |
| `RulerMath` / `Movement` | 5/10/5 diagonals; difficult terrain counts double |
| `TokenManager` | Tokens, HP, statuses, vision |
| `MonsterSetManager` / `Bestiary5e` | Saved monster lists in localStorage, plus the 5e bestiary picker |
| `Raycaster` / `LightManager` | Line of sight and light sources |
| `EffectsManager` / `PropManager` / `DrawManager` | Ground effects, labels, props (with a `seen` flag), drawings |
| `FogEngine` | Fog canvases (≤1600 px), a `lookupCanvas` (≤768 px) for visibility lookups, `composeCanvas` for the player frame, `markSeenPortals()`. It re-initialises only when the map's world size changes (`mapW/mapH`). |
| `SessionManager` | `serialize()` / `importFromObject()` for session and campaign JSON |
| `SceneManager` | Multi-scene tabs, live scene vs. prep scene, `sanitizePayloadForPlayers()` |
| `AutosaveManager` | IndexedDB `arcanetable_autosave_v1`, every 120 s, with a restore prompt on load |
| `OnlineRoom` | PeerJS 1.5.4 from unpkg or jsdelivr; `sendChunked` (CHUNK_SIZE 46000) |
| `SyncManager` | BroadcastChannel and postMessage to the Player TV; pairing; heartbeats; `sendVideoToRoom`; `stopSharing()` |
| `UndoManager`, `PingManager`, `AoEManager`, `DiceRoller`, `InitiativeTracker`, `TableChat` | Undo, pings, area-of-effect templates, dice, initiative, chat |
| `UVTTImporter`, `AutoWallTracer`, `FoundryImporter`, `UrlImporter` | Map importers |
| `Viewport`, `Renderer` | Canvas render loop, `drawMapProps` (clipped per pixel to the vision masks in player POV), video loop |
| `TapPath` | Touch tap-to-move |
| `UI` | Every DOM panel, inspector, toolbar wiring and keyboard shortcut |
| `CoDm` | Co-DM roles (see "Co-DM" below): player numbers, grants, the DM-side checks of every Co-DM action, the player-side quick bar controls |
| `WaitingRoom` | The tavern where players wait (see "Waiting Room" below): its picture, walls, door and window, moves and doors while the DM is on another scene, things to tap, who is ready, and Send to players |
| `CharForge` | The CharForge link (see "CharForge link" below): linked hero tokens, the `cf_table_*` calls, the queue of unsent HP changes, the invite panel in the Online Room window, placing joined heroes |

### Views and routes
- **Start (B10):** the DM's page starts with one blank scene, "Scene 1", the same as "+ New Scene" (`MapManager.loadBlankMap`, built from `SceneManager.makeBlankSnapshot`): no undo step, nothing unsaved, not counted as work (`describeSceneContent`), so an untouched page never autosaves over earlier work. The Player TV and Room pages show the same empty map, unnamed, until the DM's first snapshot. `MapManager.isBlankMap()` tells that map from a picture the DM chose (a Foundry import replaces it rather than drawing on it). "Reset Sample Walls" shows only on the sample.
- **Scene names (B11):** the active tab has a pencil button (`.scene-tab-rename`, "Rename scene <name>") that opens the same Rename Scene window as a double-click. A renamed scene carries `nameChosen: true` (scene object, autosave, campaign file; older files have none and older builds ignore it). Loaders name a scene through `SceneManager.autoName()`, which never replaces a chosen name: image, video and URL loads only replace automatic names ("Scene n", the sample's), the UVTT and Foundry imports and undo replace any unchosen name. A rename sets `hasUnsavedChanges` and counts as work for autosave. On phones (≤768 px) the scene bar is 40 px tall, the pencil comes first on the tab (36×32), the scroll arrows and the Prepping pill are hidden, and the buttons read "Send", "+" and "Import" (with full aria-labels). The prompt window ignores a backdrop click within 400 ms of opening, so a double-click on the pencil doesn't close it again.
- No hash: the **DM view**, which can toggle into a Player View preview.
- `#player`: the **Player TV**. It pairs with one DM tab (`boundDmId`, `dm-alive`/`dm-bye`).
- `#room=<code>`: an **Online Room** player client. It reconnects by itself: it keeps trying the same code (gaps up to 15 s, at once when visible or back online) until Leave Room. Both sides send `room-ping` every 4 s; a link silent for 12 s counts as lost (on the player's side also before its first ping arrives). New room codes look like `DRAGON-4821-K7QM`; older typed codes still work.

### CharForge link
- Links tokens to heroes on CharForge (the owner's character-sheet app). HP changes made at the table go to the hero's sheet, and the sheet's own changes come back.
- **Switch:** `CHARFORGE_ON_LIVE` near the top of the IIFE, `true` since the owner turned it on for the live site. `/preview/` always has the link; `/pr-N/` builds never do. To turn it off on live, set it to `false`: table keys and tokens stay saved. Change it only when the owner says so.
- **Who calls:** only the DM's own page (`CharForge.dmRoute`: not `#player`, not `#room=`), and only once the DM has made a table or opens the panel with one. URL and publishable key in `CHARFORGE_CFG` (from CharForgeII's `cloud-config.js`).
- **Calls:** `POST {url}/rest/v1/rpc/cf_table_*`: create, search, invite, room, close_room, new_key, party, remove, portraits, hp, condition, read. Errors arrive as `{error:"cf:..."}` or a non-2xx `{message:"cf:..."}`. `cf:bad-table` stops the link; `cf:bad-payload`, `cf:bad-key` (malformed event key) and `cf:not-joined` drop that one change; `cf:rate` waits `retry_after`; `cf:full` keeps the change queued.
- **Reads:** every 3 s visible, 15 s hidden, and right after a send; backs off to 60 s on errors. Shown HP = the read's `now` + our own unsent or just-accepted changes not yet in `waiting` (matched by event key). Damage uses ward, then temp, then HP. HP null from the sheet means full when max is known, otherwise "not known yet": the token shows 1/1 with a note, never 0. A table CharForge deleted (`cf:bad-table`) can be replaced from the panel ("Make a new table").
- **Conditions (B6):** the 14 synced conditions (`CF_CONDITIONS`, by CharForge id) follow the sheet. The DM's change is its own queued event (`kind: "condition"`, sent with `cf_table_condition`, same keys and retries as HP); the last change wins. Shown conditions = the read's `now.conditions` + our unsent or just-accepted changes not yet in `waiting_conditions`. Concentration starts on the sheet; the DM can end it (`p_condition: "concentrating"`, `p_on: false`, the read's spell name). Exhaustion is read-only and shown to the DM above 0. Blessed and Dead stay on the map. Room players can't toggle synced conditions or Concentrating on a synced hero: `CharForge.roomMayToggle()` is checked on the DM's page. Players get one mark, `sheetConds: true`, so their button says "Change this on your sheet". If a read has no `now.conditions` (CharForge not updated yet), conditions work as before and nothing is sent. Whether the table's reads carry conditions is remembered with the table record (`condSync`), so before the first read after a reload conditions still follow the sheet; a new table resets it. Unsent condition changes over 24 h old are dropped.
- **Token fields:** `cfHero`, `tempHp`, `ward`, `ac`, `speed`, `cfDvPending`, `cfSpell` (the sheet's concentration spell, untrusted text, shown escaped), `cfExhaustion` (`heroFields()` validates them on create and import). `cfDvPending` marks a hero placed while the sheet had no darkvision: the first value a read gives (0 included) fills it in once, and a DM change clears it. One HP per hero in every scene: `CharForge.applyHero()` writes onto `State.tokens` and every scene snapshot, then `broadcastNow`. Copies (duplicate, copy, paste, clipboard) drop the link. On a linked token, name and max HP are read-only and the HP controls only queue raw changes (`linkedDelta`). Without the table key a token shows "Not linked" and works as an ordinary one.
- **Joining:** a hero who joins gets one token on the LIVE scene, even while the DM preps another scene, and only after a scene switch finishes. Where it goes: `CharForge.joinPlace` (shared with self-named room players). It goes on a free square beside a hero players can see, reachable without crossing a wall or closed door, in an area players see now, or on a hero's own spot if none is free. With lighting on, its vision is tried on the live scene and kept only if nothing new is explored or seen (`tryVision` restores the explored canvas and `seen` flags otherwise). If that fails, or no hero is in view (then it goes near the middle of the DM's view), its vision stays off until the DM moves it or turns its vision on, and the DM gets a notice. A join during prep is tried when the DM returns to the live scene. A held token carries `joinHold` ("held", or "check" for a join during prep, tried once the DM is on the live scene, also after a reload or a load). It is kept on the DM's page through autosave, reload, scene switches and session files, stripped in `sanitizePayloadForPlayers` and never sent to CharForge. Moving it (the DM's drag, tap path, arrow keys or group drag, or a Co-DM's move or group move; not an ordinary player's move) or the Vision box clears it. Moving a token never turns on vision the DM turned off by hand. Copies drop the hold and get vision on. A token the DM deleted is not placed again until "Place token". A hero who leaves keeps an ordinary token. Guests by link get no token. With a room hosted and no heroes on the live scene, a join goes to the Waiting Room first (below).
- **Room code:** remembered per table; `cf_table_room` after hosting; `cf_table_close_room` on Stop Hosting and Stop Sharing only, never on tab close.

### Co-DM
- The DM can make an Online Room player a **Co-DM** from the Online Room window ("Players in the room": Make Co-DM / Remove Co-DM). More than one is allowed; the Player TV never is one. Both changes are announced in chat.
- **Numbers:** each room player gets "Player n" (their own status pill shows it first, and the DM's panel lists it). It follows a random device id (`arcanetable_room_device_v1`, sent in `player-hello` as `device`) and gives no rights.
- **The role:** granting sends that one connection a 256-bit secret (`codm-grant`, from `crypto.getRandomValues`). The device keeps it (`arcanetable_codm_secret_v1`, with the room code) and presents it on every new connection (`codm-auth`). The DM's page stores only its SHA-256 hash (`arcanetable_codm_v1`, with the room code, numbers and grants) and binds the role to that connection. Nothing else (senderId, number, device id, a flag the page sets) gives the role. Removing it drops the grant at once, also on an open connection.
- **Ends** on Remove Co-DM, Stop Hosting, Stop Sharing, or hosting under another code. It survives the Co-DM's reload or lost connection and the DM's reload into the same code (the Host window offers that code again while Co-DMs are waiting for it).
- **What a Co-DM can do** (`player-action` kinds `codm-hp` {amount 1–999, dir damage|heal}, `codm-status` {status, on}, `codm-delete`, plus `move-token` for monsters): damage, heal, change conditions and move heroes; the same plus delete for monsters the party can see right now (`FogEngine.getTokenVisibility` on the live scene). Never hidden tokens, hero deletion, hide, walls, fog, scenes or roles. Deltas, not values, so the DM's and a Co-DM's changes both count. Delete uses `TokenManager.deleteToken` (undo works; the initiative entry stays, as with the DM's own delete).
- **CharForge heroes:** HP through `CharForge.linkedDelta`, conditions through `CharForge.toggleCondition` (the DM's own path). A Co-DM can end concentration but not start it, and never gets the spell name.
- **Prep:** while the DM prepares another scene, monster moves and monster changes are refused with the prep notice (visibility can't be checked there); hero HP and conditions apply to the live scene. A Co-DM's group move of heroes is allowed only in the Waiting Room (`WaitingRoom.prepGroupMove`, heroes only, same checks as a player's move there).
- **Chat:** the public lines are exactly those of the same change by the DM; the DM also gets a DM-only line, e.g. "Co-DM (Player 2): 8 damage to Gob".
- **Data:** a Co-DM receives exactly what other players do. The player's page keeps a Co-DM's selection across the DM's updates, less tokens deleted or no longer allowed (ordinary players' selection still clears on each update, as before). Losing the role clears it at once.
- **Group selection:** Shift+drag, double-click and drag, or double tap and drag draws a box; Shift+click adds or removes one. Both pick only `CoDm.picks()` tokens (heroes, monsters players can see now). A plain drag on empty map pans. A group drag sends `move-group` {moves:[{tokenId,x,y}] ≤100}; `CoDm.handleGroupMove` checks role, visibility and walls per token before anything moves, then records one undo step and one DM-only chat line.
- **Initiative:** a Co-DM gets "Roll for initiative" (`init-start` {ids ≤100}; the DM's page drops hidden, unseen and unknown ids and follows the DM's Auto-roll switch) and Next (`init-next` {stamp}). Everything else in the panel stays with the DM.

### Room players and heroes (`RoomPlayers`, before `OnlineRoom`)
- **Who plays which hero:** a link holds the heroes one room player plays: CharForge heroes by id, other hero tokens by id or name. A hero has one player at a time. `RoomPlayers.ownsHero(conn, tok)` is the one ownership check. Players can still move any hero (8.2).
- **Linking:** (1) the sheet opens `#room=CODE&t=TICKET` (32 hex); the player's page strips the ticket from the address bar at once and sends it only to the DM (`hero-ticket`). The DM's page hashes `"cf-ticket:"+TICKET`, matches it to a hero's `tickets` in `cf_table_read` (waits up to 30 s), and marks the hash used on first sight, so a copy or reuse fails. (2) The DM picks heroes in the Online Room window ("+ Hero…", ✕, Remove link). (3) The name window: a player with no ticket and no link types a name (1–30 characters, cleaned, escaped). The DM's page makes a 10/10 player token on the live scene, or asks the DM to link an unowned hero token with that name. A bracketed note at the end is ignored when matching ("aldric" matches "Aldric (Fighter)"). If several unowned tokens match, the DM picks one in the prompt. Names of other players, CharForge heroes, DM/Co-DM/GM/Player n/Guest n are refused. In the panel's hero list a hero someone plays shows "(now Player n)". One self-made token per device, 12 per room. "Just watching" gives "Guest n". A deleted token or a removed link is not made again on reload.
- **Link memory:** like the Co-DM role: a 256-bit secret on the device (`arcanetable_room_link_v1` {code, secret}, via `hero-link`), only its SHA-256 hash (`"arcanetable-link:"+secret`) on the DM's page, presented with `hero-auth` and bound to that connection. It ends with the room (Stop Hosting, Stop Sharing, another code).
- **Names:** the hero's name (or "A & B", or the typed name, or "Guest n", else "Player n") shows in the pill, the DM's panel, chat and Co-DM lines. It comes from the DM's page (`room-you` {name, heroes, guest, linked}); chat senders, dice rollers and ping labels from a room player are overwritten with it.
- **Secrets:** tickets, hashes and link secrets never reach other players, chat, exports, autosaves or the console. Players never get CharForge hero ids or other heroes' bonuses.

### Waiting Room (B12, `WaitingRoom`, before `OnlineRoom`)
- **Why:** a player who joins a map with no heroes would see black, or a map the DM is still preparing.
- **Going there:** with a room hosted, a NEW room player joining while the live scene has no player-type tokens (hidden ones count) and no fight running (`initiative.entries`) is put in a scene marked `waitingRoom: true` ("Waiting Room"; the session's existing one is reused). It is made live; the DM stays on their own scene, nothing on it changes, and gets a toast plus a DM-only chat line. Later joiners go there while it is live. The same check runs in `CharForge.placeJoined` before a joined Herobinder hero is placed, and in `RoomPlayers.placeOwn` before a self-named token is made (so a slow name after the DM sent a scene with no heroes still lands in the Waiting Room). Never for a returning device, the Player TV, a running fight, or no hosted room. Returning means seen in the room since this page began hosting (`WaitingRoom._here`, memory only, cleared on hosting), not the stored `CoDm.devices`: a new DM session hosting the same code treats everyone as new.
- **Coming back after a new DM session:** a typed-name player whose link is presented again (`hero-auth`) and whose token is on no scene gets it again under the same name (`RoomPlayers.restoreSelf`, outside the one-per-device and 12-per-room limits), in the Waiting Room when it's needed. A token the DM deleted (`RoomPlayers.gone`, per room) is not brought back.
- **No map before the decision:** on a new connection (`conn.on("open")`) the DM's page sends nothing about the map (`conn.__wrHold`; `OnlineRoom.sendChunked` drops `dm-state`, `dm-camera` and `dm-video-data` for it) until its `player-hello` says whether the device is new; a page that never says hello is treated as new after 6 s. During a scene switch the decision waits for it to finish.
- **The room (B14):** a tavern, 10 x 14 squares (`WaitingRoom.TAVERN`, 700 x 980 px). `drawTavern` draws everything that never changes; the back room's door and window are real obstacles drawn by the app, never in the picture. Lighting off, the app's grid hidden (the picture has its own). `makeSnapshot` builds the obstacles with `ObstacleManager.make`, which doesn't touch the DM's map. Joining tokens go on or near the rug (`arriveSpot`), never in the back room; with lighting on, as on any map. The dartboard and slate are only a picture for now.
- **The tavern mark:** `tavern: 1` beside `waitingRoom` on the scene (campaign files, autosave; only `1` is accepted, and only with `waitingRoom`). `isTavern(sc)` needs both, so a map loaded into the room ends it. A plain room saved before B14 becomes the tavern in `open()` or when its session is loaded, only if it holds nothing (`upgradePlain`), and never while the DM is on it.
- **Moves and doors in prep:** while the DM is on another scene, a player's `move-token` and `toggle-portal` are applied only if the live scene is the marked room and its lighting is off, and only to that scene's snapshot, never to `State`. A move (`prepMove`, and `prepGroupMove` for a Co-DM) needs a visible player token and is checked from the token's own saved position along the sent path (or a straight line) to the clamped target against the room's walls and shut doors (`walkable`, `Movement.canTraverseSegment` with `opts`); if anything blocks it the token stays and the state is sent again. A door (`prepPortal`) has the live path's limits: not locked, secret or wall-covered. It writes one event log line and shows the DM no message. Everything else in prep, and every other scene, is refused with the prep notice.
- **The picture in prep:** an update without the map leaves the picture out, unless it was last sent less than 3 s ago (`SceneManager._pictureSentAt`): a page still loading it would otherwise put its older tokens back last.
- **Things to tap:** fire, bell, mugs and the Cheers! button. The player's page sends `player-action` `wr-tap` {what: fire|bell|cheers}; `onTap` on the DM's page drops it unless the tavern is live, extras are on and that connection plays a visible hero there (`heroIn`), at most one a second per connection and one bell in 3 s for the room, then sends `wr-fx` {what, tokenId} to everyone, the TV included. Effects last 2 s, are never saved and never sent to late joiners. A press counts only with the select tool, when no door, token or anything else is under it, and when it's lifted within 8 px (`pressThing`, `movePress`, `releasePress`). No motion with `prefers-reduced-motion`.
- **Tavern extras:** the DM's switch in the Online Room window (`arcanetable_tavern_extras_v1`, on by default). Off stops the things to tap; the door, the window and I'm ready stay. Players learn of the tavern and the switch from `tavern` and `tavernExtras` in `dm-state` (`markPayload`), only while it's live.
- **I'm ready:** `player-action` `wr-ready` {on}. Ticks are kept by player link (`_ready`, memory only), so a lost connection or a reload keeps them; they clear when any scene goes live and when hosting starts (`clearReady`). Players' tokens carry `wrReady: true` only in what is sent while the tavern is live. The DM sees "1 of 2 ready, Waiting for Lux" beside Send to players (`#wr-ready`, `readyCount`): connected players with a visible hero in the room, never the TV or a Co-DM. Send to players ignores the count.
- **The mark:** `waitingRoom: true` on the scene object, kept in autosave and campaign files, accepted on import only as `true`. A rename keeps it. Loading a map into the scene (image, video, URL, UVTT, Foundry, a session file into that scene) clears it.
- **Send to players (`WaitingRoom.send`, DM only):** the party = tokens on the outgoing live scene that are joined Herobinder heroes or linked to a room player (connected or not). If any is missing from the scene being sent, the DM clicks or taps where the party starts (`#party-spot-banner`; Esc or Cancel: nothing is sent). While choosing, the map acts as a neutral pan tool whatever the tool and layer: the map's own handlers get no press, move or release (capture listeners in `bindCanvasEvents`), a drag of one finger or any button (also Space-drag) pans, two fingers pinch, the wheel zooms, and only a left click or a one-finger tap that ends within a few pixels of where it began, within about half a second, picks. Nothing is drawn, placed, selected, moved, pinged or opened. `WaitingRoom.settleMapInput()` clears any press, pan, box, stroke or touch pointer when choosing starts and ends (also on Esc mid-drag); a press begun while choosing is swallowed through its release. On phones the inspector sheet folds to its peek while choosing and comes back afterwards. They go on free squares around that spot, not across a wall from it, vision on, no `joinHold`, as deep copies keeping id, HP, conditions, portrait, name, hidden, `cfHero` and ownership. Tokens already there keep their position and take the current HP and conditions. Only then does the scene go live. Sending the Waiting Room needs no click. The party's tokens leave the Waiting Room (and its `CharForge._seenOnLive` entry, so leaving is never a deletion); other scenes keep theirs. Switching or deleting a scene during the choice cancels it; the plan is made again at the click, so someone who joined meanwhile comes along.
- **Deleted:** a hero token the DM deletes from a scene is recorded on that scene (`partyGone`, and `CharForge.deleted` for a Herobinder hero), so neither Send to players nor a later read puts it back there; "Place token" clears it. Send to players names who stayed behind and why (toast and a DM-only chat line). Loading the sample, a session file or a fresh scene over a scene replaces its tokens without deleting them (`WaitingRoom.tokensReplaced` forgets that scene's `CharForge._seenOnLive`), so its heroes come along or are placed again.

### Undo and delete (B13, `HpUndo`, after `UndoManager`)
- **The message (`#undo-bar`):** after the DM changes a token's HP (quick bar, inspector buttons, the typed box with a relative or absolute value, Full; not Max HP) or deletes a token, "Gob: 5 damage" / "Gob: healed 3" / "Deleted Gob" shows for 8 s with Undo (≥44 px on touch; `role="status"`; the button never takes focus, and the field that had it keeps it). `HpUndo.place()` puts it at the bottom, middle or top of the map, clear of the quick bar, the dock, the party-spot banner, the two-tab notice and the phone sheet. Ctrl+Z runs the same step through `UndoManager` (entries carry `meta {id, by, kind: "hp"|"delete"}`).
- **Joining:** presses on the same token by the same person on the same scene within 2 s are one step; the net counts, and a net of zero removes the step, for local tokens only. A Herobinder hero's step holds real events (`keys`), so it is never removed, and its label states only what was sent ("Brin Ashfoot: 5 damage sent", "+5 −5 HP sent"): the sheet decides what that did. `diff` is what the change really did after clamping; Undo takes it back and clamps again, so a later change stays. A token that's gone: "Gob is gone: nothing to undo". HP steps keep the selection.
- **Delete undo** puts the token (deep copy: owner, HP, conditions, portrait) back on the scene it was deleted from, also after a switch (a scene switch keeps HP and delete steps, `UndoManager.clear({keepSceneAware})`, and clears the others as before); it clears that scene's `partyGone`, `CharForge.deleted` and `RoomPlayers.gone` for it. The initiative entry is kept on delete, as before.
- **Chat:** one line per undo ("Undone: …") with the same visibility as the original, so players still get Healthy/Bloodied/Down for monsters.
- **Co-DM:** the DM's page answers a Co-DM's HP change or delete with `codm-undo-id` {id, label, can} (or {id, gone:true}) to that connection only; the Co-DM's Undo sends `player-action` `codm-undo` {id}. It is applied only if the step is still on the stack and its `by` is that grant (`codm:<grant id>`); anything else is dropped. The DM's Ctrl+Z can undo a Co-DM's step. Ordinary players never get an undo. A Co-DM's delete keeps its confirm.
- **Delete rule (`TokenManager.requestDelete`):** the quick bar's bin (`#qbar-delete`, "Delete token", set apart by a separator), Del on the token layer and the inspector's Delete. A token someone plays (`TokenManager.isOwned`: a Herobinder hero, or a hero any room link matches) asks "Remove Cara from this map?" (Remove / Cancel); anything else goes at once, with Undo. Several at once are one step.
- **Herobinder heroes (C8):** `cf_table_undo(p_key, p_hero, p_of, p_event_key)`: `p_of` is the original event's key, `p_event_key` the undo's own, reused on retry. Answers `cancelled` (still pending, no sheet applies it), `undoing` (a sheet applied it and will reverse it), `undone`; `touched` ("concentration", "death-saves") is told to the DM in a toast and a DM-only line ("Concentration isn't restored"). `cf:no-event` and `cf:too-late`: "That change can't be undone any more", not retried. An event not sent yet is dropped here (no call). A sent one gets a queued `kind: "undo"` event (same queue, retries and saving as HP, in order, also across a reload). An event whose send was tried but unanswered (`tried`) is undone on the database, never dropped here. An undo pressed while that event's call is on its way marks it `undone`, so its answer never adds it back to `accepted`; `flush` takes events off the queue by identity (`dropEv`), never by position. The read's top-level `undo: true` turns the Undo button on (`undoSync`, kept with the table record, reset by a new table); without it the message has no Undo button and nothing opposite is ever sent. The hero's `undoing` keys show the waiting mark like `waiting`; shown HP comes from the sheet. An older database (404/PGRST202) turns undo off.

### Two DM tabs (B13)
- `#dm-tab-notice`, a slim bar at the top of the map under the scene bar, shows in each DM tab that hears another DM tab's `dm-alive` (`SyncManager._otherDms`, by senderId). It goes on `dm-bye` or 8 s of silence; × hides it until a tab it hasn't seen appears. It replaced the one-off toast. Preview, `/pr-N/` and live use separate channels, so they don't see each other. Each tab also sends one `dm-alive` 300 ms after start, so a new tab is seen at once.

### Guildbinder (B13)
- The Campaign menu ends with "Guildbinder ↗" (https://guildbinder.github.io/, new tab, `rel="noopener"`). DM page only.

### Initiative
- **Roll for initiative (n)** adds the DM's selected tokens not yet in the order: monsters roll at once; heroes wait for their player ("waiting"), or roll at once with **Auto-roll for heroes** (DM-only switch, `arcanetable_init_autoroll_v1`, never in exports or players' data; a CharForge hero without `initiative_bonus` rolls a plain d20 and the DM is told). Nothing selected: "Select the tokens in the fight first". Tokens already in the order keep their place (reinforcements). **Roll the rest** rolls every waiting hero; **Reroll all** asks, keeps the combatants and goes back to round 1; ↻ lets one hero roll again (new roll id, always asks).
- **Players** get Roll / Adv / Dis beside their own heroes only (`init-roll` {entryId, mode}); the DM's page checks ownership (or a Co-DM grant), makes the roll (d20 + bonus for CharForge heroes) and refuses a second roll for the same request. Waiting heroes have no turn until they have a number.
- **CharForge:** `cf_table_initiative(p_key, p_heroes)` with one item per hero per call: "ask" when a hero waits, "set" with the total, "turn"/"next" when the turn moves (only heroes that changed), "set" when a hero's turn ends, "off" on Clear, removing a row, leaving, or another scene going live (resent with the same roll id if that fight goes live again). The first stored total for a roll id wins; the DM's typed number is "set" with force. Queue and sent state in `arcanetable_charforge_init_v1`. An older database (no function: 404/PGRST202) turns this off quietly; initiative then works inside Dungeonbinder only.
- **Unseen monsters:** a monster the heroes haven't seen on the live scene (`FogEngine.getTokenVisibility`; with lighting off only `hidden` counts) is left out of players' and Co-DMs' order, chat and "next", filtered on the DM's page (`InitiativeTracker.masked`). Once seen (`e.seen`, kept in saves, never sent) it stays for the fight; hidden makes it disappear again. In prep the last answer is kept. The DM sees "not seen yet".
- **Turn stamp:** players get a random `stamp` that changes only when the turn they can see changes (never per hidden turn). A Co-DM's Next carries it back; a stale stamp is refused, so two presses at once move the turn once (during hidden turns a second press within 0.8 s is also dropped). In prep, a Co-DM's Next moves the live scene's fight (`withLiveFight`).

### Touch selection (DM, token layer, Select tool)
- One finger on empty map pans and keeps the selection; a tap clears it. Double tap and drag draws the box (a ring shows when the second press lands); a second finger cancels the box. The first one-finger pan shows "Double-tap and drag to select tokens" once (`arcanetable_touch_box_hint_v1`). Mouse and pen are unchanged, as are the other layers.

### Sync messages
- DM to players: `dm-state`, `dm-camera`, `dm-video-blob` (local TV), `dm-video-data` (Online Room, chunked base64 with geometry), `dm-stop-sharing`, `dm-alive`, `dm-bye`, `dm-notice` (fixed text, e.g. "the DM is preparing another scene" when a player tries to move then).
- Online Room only, both ways: `room-ping` (every 4 s); host to players: `room-closed` (Stop Hosting). To one player only: `room-you` {num, coDm, name, heroes, guest, linked}, `codm-grant` {secret}, `codm-revoked`, `hero-link` {secret}, `hero-unlinked`, `hero-ask` {why}, `hero-wait`, `hero-name-refused` {why}, `hero-ticket-failed`; from a player: `codm-auth` {secret}, `hero-auth` {secret}, `hero-ticket` {ticket}, `player-name` {name}, `player-watch`.
- B14: `player-action` `wr-tap` and `wr-ready`; DM to all `wr-fx`; `tavern`, `tavernExtras` and tokens' `wrReady` in `dm-state` (see "Waiting Room"). While the DM is switching scenes (`SceneManager._switching`), players' actions wait, and what players are sent comes from the live scene's snapshot, never from the map being replaced.
- `player-action` kinds added by B8: `init-roll`, `init-next`, `init-start`, `move-group`. B12 adds no message: a connection waiting for its hello simply gets no map state yet. B13 adds `codm-undo` {id} (Co-DM to DM) and `codm-undo-id` {id, label, can | gone} (DM to that Co-DM only).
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
- `arcanetable_room_players_v1` (DM: room code, hero links with secret hashes only, self-made token devices, used ticket hashes); on room players' devices `arcanetable_room_link_v1`.
- `arcanetable_init_autoroll_v1`, `arcanetable_charforge_init_v1` (initiative queue and sent states, with the table id), `arcanetable_touch_box_hint_v1`, `arcanetable_tavern_extras_v1`.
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
7. **Dungeonbinder players can't change HP.** Players roll; the DM applies the result. The one other source is a linked CharForge hero's own sheet, whose changes come back through the CharForge link.
8. **Preview builds never touch live saves.** Anything new that persists or syncs goes through `StorageScope`.
9. **No network** except the PeerJS CDNs and two exceptions: the CharForge link, called only from the DM's own page (never `#player` or `#room=`), and only behind its switch; and the map importers, which may fetch an address the DM enters and the download address inside a module manifest the DM imported. The old AI Map Assistant was removed, so there are no OpenAI or Gemini calls, and none should be added without the owner's say-so.

## 6. Testing

`qa/harness/` holds the full Playwright suite (see its README).

```bash
cd qa/harness && ./run-all.sh
```

- **Requirements:** Node, the Playwright package with Chromium, python3.
- **What `run-all.sh` does:** builds `app.html`, a copy of `index.html` with a `window.__T = { State, ... }` hook added before `init()` and the CharForge URL pointed at a dead local port (127.0.0.1:8767), and `app-cf.html`, the same with the switch on and pointed at `cf-standin.js`. It serves them on `127.0.0.1:8765` (use http, not file://, so BroadcastChannel works), starts the stand-in on `127.0.0.1:8766`, and runs every script.
- **CharForge tests never touch the real database.** `cf-standin.js` is an in-memory copy of the `cf_table_*` contract with test controls under `/__ctl/` (join, leave, player heal, sheet apply, failures).
- **Online Room tests:** `lib.js` fakes PeerJS between browser contexts, so these run without the internet. A **real** two-device Online Room has never been tested from the agent environment; ask the owner to check one after any sync change.
- **Expected result at `c4bb736` (B13):** 43 scripts, no new failures. Known results that aren't a pass:
  - Unknown: P1-PopOut-mapimg, P1-Room-mapimg, P2-21, P7-05.
  - Blocked: P8-D1 where the network is limited (it fetches the deployed site).
  - Come and go between runs: P7-22, P7-24.
  - Fails on Windows: P8-D2.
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
  - `b8` B8-T/N/P/I/U/A/R/O: tickets (valid, late, expired, wrong, copied, reused), names (window, refused names, HTML, DM prompt, Just watching, rename, deleted token, Remove link), two heroes, initiative (selection, ownership, forged and second rolls, sheet roll, simultaneous rolls, force, turn/next/set past an unseen monster, unseen monsters in Room/TV/chat, DM reload, Clear, Auto-roll, Roll again, old database).
  - `b8sel` SEL-T/P/C: the DM's touch box at 1024 and 390 (box, pan keeps selection, hint once, pinch cancels, quick pans, slow tap, token drag); Co-DM box by mouse at 1440 and touch at 390, Shift+click, init start and Next (simultaneous, hidden turn, prep, forged), group moves (wall, hidden mid-drag, forged), role removal; ordinary players unchanged.
  - `b8scene` B8-S1: "off" when another scene goes live, resent with the same roll id when it's live again.
  - `b8join` B8-J1–J7, N9–N11: a self-named player and a CharForge hero join (live, during prep, no hero in view, lighting off) without changing the explored area or the monsters players see (DM, Room, TV); bracketed names; "(now Player n)".
  - `b8hold` B8-H1–H8: a held token stays held through a DM reload and autosave restore, a session file, and a prep join with a reload before going live; DM drag, arrow keys and a Co-DM's move release it, an ordinary player's move doesn't; vision turned off by hand stays off; copies aren't blind; the flag never reaches the Room or TV.
  - `b8` waits: B8-T3 waits for each ticket page's name window; B8-R1 waits (up to 45 s) until Mira's player has really rejoined the reloaded DM page. In the fake PeerJS a player learns the old page is gone only from the 12 s silence, so a fixed wait read the dead link's "connected" label.
  - `b10` B10-S1–S6, C1–C4b: the blank start compared with "+ New Scene"; the sample from the menu and the Map inspector, with undo; Reset Sample Walls only on the sample; undo right after start; Quick Start and the first view at 1440/1024/390; TV and Room waiting on an empty map; hosting the blank start (self-named player, Herobinder hero); a late joiner after the DM loads the sample; old autosaves and files with the sample; importing as the first action; an untouched page never autosaves over earlier work. `lib.js` loads the sample through `loadSampleDungeon()` after `init()` on DM pages for every older test; B10 tests pass `{ plainStart: true }`.
  - `b11` B11-K1–K3, N-*, U1, R1–R2, E1, W1, P1: the pencil (only on the active tab, label, keyboard, double-click and double tap), each loader keeps a chosen name (also one that looks automatic, "Scene 2") and still renames automatic ones, undo, unsaved and autosave restore, campaign round trip and scene switching, an old file without the mark, the build before B11 opening a new file (`old-app.html`), escaping, a 36-character name with four scenes at 1440 and 390, no pencil for the TV or Room. `B11_RENAME=dblclick` renames by double-click and skips K1–K3, to run the loader checks on a build without the button.
  - `b12` B12-A1–A6, B1–B3, C1–C8, W-*: the Waiting Room at 1440 and 1024 (mouse) and 390 (touch): two players at once, nothing of the DM's scene in a waiting player's data, moves, chat, dice and pings during prep, forged and Co-DM prep moves, a move across a wall and lighting refused, the mark (rename, campaign, invalid mark, map load), the party's spot (Esc, walls, values, ownership), breaks and returns, a deleted hero, reads during the choice, the target switched or deleted, a joiner during the choice, a DM reload and a phone that comes back; the never-triggered cases (returning player, fight, TV, hidden hero, no room). Review fixes F1–F5: a slow name, a new DM session with the same code (and a deleted token), only taps and clicks pick the spot (1440 and 390), no tool acts while choosing and nothing is left over afterwards (every tool and layer, a token and empty map, mouse at 1440 and touch at 390, Esc mid-drag, a one-finger pan right after a tap pick), who stayed behind, a sample load over the live scene. `B12_FIXES_ONLY=1` runs only those, `=0` only the others.
  - `b13` B13-U1–U12 at 1440, 1024 (mouse) and 390 (touch): every HP path undone by the button and Ctrl+Z, joined presses, a net of zero, at 0 and at max, after a later change, deletes with HP, conditions and initiative, Del, the played-hero question, the token gone, a scene switch, placement; F1–F3 focus, the bin's gap and reach at 390 and 320, a tap on empty map; R1–R5 a Co-DM's own undo, the DM's step refused to a Co-DM and a forged player undo, the DM's Ctrl+Z of a Co-DM step, no monster HP to players; H1–H10 Herobinder (stand-in): unsent, cancelled, undoing then reversed with `touched`, joined keys, a lost undo answer, a lost HP answer, a reload, too late, an old database; X1–X7 (review): a hero's +5/−5 at 28/30 and −5/+5 at 2/30 stay one step undone by both keys, a single press's label, undo during a delayed `cf_table_hp` (the damage never comes back), a refused in-flight hit doesn't drop another hero's queued change (stand-in mode `delay-error`), a Co-DM's +5/−5 on a hero; T1–T8 the two-tab notice (one tab, both, hidden, a third tab, closed, silent, preview vs live); G1 the Guildbinder link. `B13_ONLY=UFRHXTG` runs only those sections.
  - `b14` B14-R1–R5 the room (joining, arrivals, saving, a plain room from an older session, a map loaded into it); M1–M7 moves and doors with the DM on another scene and on the room, by touch and mouse, sent by hand, locked, secret and covered doors, a Co-DM's group move, an ordinary scene, the moment the DM switches; T1–T8 things to tap (390 touch, 1440 mouse, drags and pinches, a hero on a mug, limits, made-up requests, late joiner, TV, less motion, extras off); Y1–Y8 I'm ready; V1–V2 a page from before B14 on either side (`old14-app-cf.html`, built by `run-all.sh` from `OLD14_REV`, default c4bb736); H1–H2 a Herobinder hero, and 1024. `B14_ONLY=RMTYVH` runs only those sections.
  - `pass11` P11-06 reads the two-tab notice in both tabs after waiting for it (it used to listen for a toast that may already have shown).
  - `b9` B9-U1–U4, T1, W1, M1, F1–F3: a browser used with 117c56c (autosave, monster sets, folder store, Herobinder table, room code, a Co-DM, a player link) keeps everything on the new build; an old player page with a new DM and a new player page with an old DM (name, token, Co-DM, damage); old and new files open in both; no old name in visible text; the names fit at 320/390/768/1100/1200/1440. `run-all.sh` builds `old-app*.html` from `OLD_REV` (default 117c56c) for it.
  - `cfoff` CF-O1–O3: the shipped build (switch as in `index.html`) has the link on, and with no table the DM, Player TV and Room player make no CharForge calls.
- **Harness traps:**
  - `page.evaluate()` counts as a user gesture.
  - On the fog layer, lights win clicks.
  - Snap is on by default.
  - Stub `window.open`.
  - Use a fresh page per case.
  - Use real mouse and keyboard for the action under test; use `__T` only for setup and coordinates.
  - `L.newContext(b)` hides the B8 name window (`#rp-name-modal`) so older room tests aren't blocked; B8 tests pass `{ nameWindow: true }`.
  - Real touch: use CDP `Input.dispatchTouchEvent` (see `b8sel.js`); the DM's one-finger drag on empty map now pans.
- **For every claimed fix:** run the test against the build before the fix and confirm it fails there.
- **Rules from `QA_PROMPT.md`:**
  - Don't edit repo files while doing QA.
  - Use only made-up fixtures.
  - Never enter real API keys.
- `qa/QA_PROMPT.md` is the full-sweep prompt. It predates three changes: the Map Assistant and token facing were removed (so skip those checks), and the layout changed (add dock, live edge and phone sheet checks).

## 7. History of shipped work (newest first)

- **B14** (preview): the Waiting Room is a tavern: a back room with a door and window that work while the DM prepares, a fire, a bell and mugs to tap, and "I'm ready" with a count for the DM. Also: players are no longer sent the scene the DM is leaving if they act during a scene switch.
- **B13** (live): an Undo message after HP changes and deletes (also on phones and for a Co-DM's own changes); Herobinder heroes undone by event (`cf_table_undo`); the quick bar's ✕ is a bin, and played heroes ask before they are removed; a lasting notice in both DM tabs while two are open; a Guildbinder link in the Campaign menu.
- **B12** (live): the Waiting Room for players who join while the DM prepares; Send to players brings the party along; prep moves are refused for real outside the Waiting Room.
- **B11** (live): a rename button on the active scene tab; a name the DM chose survives loading a map.
- **B10** (live): the DM's page starts with a blank scene instead of the Sunken Keep; the TV and Room wait on an empty map; the sample stays in the menu.
- **B9** (live): renamed to Dungeonbinder; CharForge shown as Herobinder; new download names; new web addresses. Stored data, saved files, room messages and the CharForge contract keep their old names (see 1, Names). Test `b9` checks an old browser's data after the update, files both ways, old and new pages in one room, widths and leftover names.
- **B8** (live): room players play their own heroes (CharForge ticket, the DM's panel or a typed name) and go by their hero's name; initiative rolls by selection, with players' Roll buttons, CharForge sync, Auto-roll and unseen monsters kept from players; Co-DM group selection, group moves, initiative start and Next; the DM's touch box is now double tap and drag.
- **Co-DM** (live): the DM can let Online Room players help run a fight; every action is checked on the DM's page.
- `.claude/settings.json` lets agent sessions message the coordinating session without a prompt each time.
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

Ordered by priority. None of these is committed work; propose them to the coordinator before starting.

1. **Real Online Room not verified** since the video-map and share changes. Ask the owner for a two-device test, including a DM reload and a phone that locks (reconnect).
2. **Room players can move any visible hero token**, not only their own. Since B8 the room knows who plays which hero (`RoomPlayers.ownsHero`), so this is a choice, not a technical limit; the owner accepted it for now.
3. **The CharForge link is on for the live site.** Watch the first real sessions; the off switch is `CHARFORGE_ON_LIVE = false`.
4. **Inconsistent storage key names:** `arcanetable.dockCollapsed` and `arcanetable.sheetSnap` should be `arcanetable_dock_collapsed_v1` and `arcanetable_sheet_snap_v1`. Rename with a one-time migration so nobody loses their setting, and keep going through the scoped `localStorage` wrapper.
5. **Partial colour sweep:** about 800 hard-coded hex colours remain in inline styles and JS-built HTML. Some panels still show the old amber or blue accents.
6. **Phone sheet peek** shows only the inspector header, not a quick HP row. The token quick bar on the map covers HP for now.
7. **Doors and props from old saves** count as seen. The owner can reset a door by switching it Wall → Door.
8. **A Player TV opened without a window handle** shows "stopped" after Stop Sharing, but comes back to life when sharing resumes. This is known and was accepted.
9. **Mixed text case:** inspector strings are Title Case ("Hit Points & Status"). The style direction is sentence case, but changing it means a text sweep across many strings.
10. **`builds/`** holds 2026-12-08 snapshots. Ask the owner whether to delete or refresh it.

## 9. Definition of done for any change

- Reproduce the bug, or build a mockup of the feature, first.
- Fix it on `preview`, with a test in `qa/harness/` that fails before the fix and passes after (add it to `run-all.sh`).
- The full suite passes with no new Fail, and `node --test tests/storage-scope.test.js` passes.
- If the change touches what players receive, check the leak path through both the TV and the Room.
- Send screenshots at desktop (1440), tablet (1024) and phone (390) for any UI change.
- Push to `preview`, report to the coordinator with the commit and the preview URL, and stop there.
