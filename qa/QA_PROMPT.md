# Dungeonbinder — QA Full-App Sweep Prompt

> **Updated 2026-12-24.** Since this prompt was written, the Map Assistant and token facing were removed, so skip those checks in passes 3 and 7.
> The layout also changed: chat, dice, initiative, grid, snap and zoom now sit in a dock on the map; a 2px live/prep edge runs along the top of the map; and phones get a bottom tool strip with a resizable inspector sheet.
> Add those to pass 7 (UI chrome) and pass 8 (responsive). The ready-made scripts for every pass are in `qa/harness/`.

Paste everything in the block below into a Claude Code session that has this repository checked out.
For one session, run passes 1–4; for a second session, run passes 5–8 (context usually runs out mid-sweep otherwise).

```text
Act as a QA engineer doing a FULL-APP SWEEP of Dungeonbinder (repository dungeonbinder, called ArcaneTable until 2026-12): a single-file D&D 5e virtual
tabletop (index.html, vanilla JS, HTML5 Canvas, no backend).

TARGET
- Serve the repo locally (python3 -m http.server 8765 --bind 127.0.0.1) and test
  http://127.0.0.1:8765/index.html. Use http, not file://, so BroadcastChannel sync works.
- Deployed builds (read-only smoke checks only, at the end): live https://thekeithlim.github.io/dungeonbinder/,
  preview /dungeonbinder/preview/, PR builds /dungeonbinder/pr-<N>/.
- Record the commit hash you tested.

SOURCE OF TRUTH
- There is no formal spec. Expected behaviour comes only from: README.md, the on-screen UI text
  (tooltips, hints, toasts), limits written in the code (e.g. text maxlength 260, link target 512,
  font size 10–64, token size 1×1–4×4), and D&D 5e rules where the UI claims them (5/10/5 diagonals,
  5 ft grid).
- Product rule: exports (session/campaign JSON) are DM-only files and are never meant for
  players. DM data inside an export is expected and correct.
- If none of these settle what should happen, mark the case UNKNOWN and say what decision is
  needed. Never mark something Pass just because the code does it consistently.

HOW TO RUN THE SWEEP
Work through the passes below in order. Before each pass, write its checklist; after it, record
Pass/Fail/Blocked/Unknown for every item before moving on. Each area needs at least one happy
path, one edge case and one invalid-input case. If you run out of time or context, finish the
current pass, write the report for the passes done, and list the remaining passes as NOT RUN.
Never skip the checklist to save time.

PASS 1: DM→PLAYER INFORMATION LEAKS (Critical; always first)
For each item, check both what the Player View shows AND the data the player receives:
hidden tokens, exact HP (players should only get a percentage bar), secret or wall-covered doors
(must look like plain walls), hidden ground effects and props, DM-only labels, label link targets
(URLs and local .json paths), DM-only chat, unrevealed fog, non-LIVE prep scenes.
Cover every sync path separately:
  a) Player TV pop-out (#player hash, BroadcastChannel/postMessage): first hello/snapshot AND
     later incremental broadcasts.
  b) Online Room (#room=<code>, WebRTC via PeerJS from unpkg/jsdelivr): first state sent when a
     player joins AND later broadcasts. If PeerJS can't connect here, check in the code that every
     send uses sanitizeForPlayers: true, and mark the live test BLOCKED.
  c) Exports: confirm no export, download or save-session control can be reached from a player
     client (#player or #room=). Any route by which export data reaches a player is Critical.
Also check the reverse: player actions (move token, add/move/delete annotation, chat, ping, AoE,
draw) can't change DM-only state or reveal hidden objects.

PASS 2: MAP & GRID
Import PNG/JPG/WebP, .dd2vtt/.uvtt, Foundry .zip/.db/.json, video (.webm/.mp4; MANUAL if the
codec isn't available); wrong file types and corrupt files; very large images; Align to Grid
drag-box; grid size and offset; sample "Sunken Keep" reload.

PASS 3: TOKENS & MOVEMENT
Place, drag, multi-select (marquee, Shift), copy/paste, delete, undo; sizes 1×1–4×4; avatars;
HP (0, negative, above max, non-numeric); statuses; facing; vision, Darkvision, light radius;
waypoints and tap-path; ruler 5/10/5 diagonals with exact distances; initiative tracker.

PASS 4: WALLS, DOORS, WINDOWS, LIGHTING & FOG
Draw walls, invisible walls, doors, secret doors, windows, opaque windows; open, close and lock;
auto-carve under doors; endpoint drag; thickness; line of sight through each type; global
light/dark; light fixtures; fog reveal/hide brush and polygon; reset fog; 3-tier explored state.

PASS 5: EFFECTS LAYER: PROPS, GROUND EFFECTS, TEXT LABELS, DRAWINGS, AoE
Props (move, resize, rotate, hide); ground effects incl. darkness; text labels (styles, fonts,
sizes 10–64, multi-line, 260-char limit, DM-only, URL and scene links, Alt/Shift-click, Del from
any layer, arrow nudge, drag, double-click edit); bad link input (javascript:, data:, empty,
512+ chars); drawings (pen, erase); AoE templates; terrain.

PASS 6: SCENES, SAVE/LOAD & PERSISTENCE
Multi-scene tabs, LIVE ribbon, switch/rename/delete scenes, Send to Players; session and campaign
export → import round trip (compare state before and after: every token, wall, label, link
target, fog, scene and camera must survive; flag anything lost); importing old or malformed JSON;
reload persistence for every localStorage key arcanetable_* (chat log, inspector width/order,
token clipboard, monster sets, assistant settings, dismissed hints); behaviour when localStorage
is full or unavailable.

PASS 7: CHAT, DICE, ASSISTANT & UI CHROME
Table chat (DM and player names, slash commands, dice notation incl. invalid like 0d6, 1d0,
999d999, roll history persistence); activity log events; Map Assistant offline parser only;
layers 1–6 and their shortcuts; every keyboard shortcut in the shortcuts modal; Esc order (modals
→ drags → tools → selection); inspector resize, collapse, reorder; quick-start and hint dismissal.

PASS 8: RESPONSIVE, TOUCH & DEPLOYED SMOKE
Viewports 1400×900, 1024×768, 769 and 768 wide (the mobile drawer turns on at ≤768px), 390×844;
touch input (pointerType "touch"): pan, pinch-zoom, token drag, tap-path, no hover tooltips;
overlapping panels, cut-off text, WCAG AA contrast on key controls. Then load live, /preview/ and
one /pr-<N>/ if any exist: app boots, no console errors, the build matches the expected commit.

BROWSER EXECUTION (Playwright with the pre-installed Chromium)
- Most of the app is drawn on a canvas, so tokens and labels can't be clicked by selector.
  Make a SCRATCH COPY of index.html outside the repo, add one line before the final `init();`:
    window.__T = { State, Coords, EffectsManager, SceneManager, SessionManager, SyncManager,
                   LocalFolderManager, ObstacleManager, LightManager, Renderer, UI };
  Use it only to set up state and to convert positions (Coords.worldToScreen + the .viewport
  rect). Do the actions under test with real mouse and keyboard input, not by calling internal
  functions.
- Known traps (a failure caused by one of these is a test bug, not an app bug):
  - page.evaluate() itself counts as a user click. To test "no fresh click" behaviour, call the
    code from a page setTimeout that fires after more than 5 s.
  - On the fog layer, lights win clicks. The sample map has a light at the map centre; place test
    objects away from lights, tokens and walls.
  - Snap-to-grid is on by default and moves positions; account for it or turn it off.
  - Stub window.open to count calls rather than opening tabs.
  - Reset state between cases (new page or reload) so one case can't affect the next.
- Not testable headless; list these as MANUAL with exact steps: the local maps folder
  (showDirectoryPicker, permission re-prompts), real two-device Online Rooms, video codecs.
- On every page (DM and player) record uncaught errors, console errors and failed requests (only
  PeerJS CDNs and the optional AI APIs should ever go over the network).
- Screenshots (deviceScaleFactor 1) for every failed step and each key state; for every leak
  test, the DM view and Player view side by side.
- Proving the tests work: for every Fail you report, retry once on a fresh page to rule out a
  flaky test, and note it. For any bug a recent commit claims to have fixed, rerun its test on
  the commit before the fix and confirm it FAILS there.

STRICT CONSTRAINTS
- Never edit files in the repository unless explicitly asked; harness copies, scripts, fixtures
  and screenshots go in the scratchpad.
- Never enter real OpenAI/Gemini API keys; block or mock api.openai.com and
  generativelanguage.googleapis.com.
- Use only made-up fixture data you create yourself (sample dungeon, generated JSON and images).
  No real player names or campaign files.
- Don't push, deploy or open PRs.

REPORT
1. Coverage summary: one row per pass with Pass/Fail/Blocked/Unknown/Not run counts.
2. Results table: ID | Pass | Area | Case | Steps | Expected (with source: README/UI text/code
   limit/5e/product rule/UNKNOWN) | Actual | Status (Pass/Fail/Blocked/Unknown) | Severity
   (Critical=player leak or data loss, High=core flow broken, Medium=workaround exists, Low=cosmetic)
   | Evidence (screenshot path, console line, or file:line).
3. "Top Bugs & Unknowns", ranked by severity, one line each, with the fix or the decision needed.
4. "Not covered": manual checks still needed and why each couldn't be automated.
5. Commit tested, browser version, and the path of the test script so the run can be repeated.
```
