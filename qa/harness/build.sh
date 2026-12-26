#!/bin/bash
# Build app.html = the repo's index.html plus a test hook (window.__T) right before init().
# Usage: ./build.sh  (REPO defaults to the repo root two levels up; PREFIX=old- writes old-app.html, old-app-cf.html)
set -euo pipefail
cd "$(dirname "$0")"
REPO="${REPO:-$(cd ../.. && pwd)}"
python3 - "$REPO/index.html" "${PREFIX:-}" <<'PY'
import sys
s = open(sys.argv[1]).read()
hook = ("      window.__T = { State, Coords, SampleDungeon, MapManager, Geometry, ObstacleManager, RulerMath, Movement, "
        "TokenManager, LightManager, EffectsManager, PropManager, DrawManager, SelectionManager, FogEngine, SessionManager, "
        "LocalFolderManager, SceneManager, OnlineRoom, SyncManager, UndoManager, AoEManager, InitiativeTracker, TableChat, "
        "UVTTImporter, FoundryImporter, Viewport, Renderer, UI, MonsterSetManager, DiceRoller, AvatarStore, Bestiary5e, AutosaveManager, CharForge, CoDm: typeof CoDm !== \"undefined\" ? CoDm : null, RoomPlayers: typeof RoomPlayers !== \"undefined\" ? RoomPlayers : null, WaitingRoom: typeof WaitingRoom !== \"undefined\" ? WaitingRoom : null, HpUndo: typeof HpUndo !== \"undefined\" ? HpUndo : null, UndoManager: typeof UndoManager !== \"undefined\" ? UndoManager : null };")
anchor = "\n      init();\n    })();"
assert s.count(anchor) == 1, "init() anchor not found exactly once: update build.sh"
out = s.replace(anchor, "\n" + hook + anchor)
import re
# Tests never reach the real database. app.html keeps the shipped switch but points the
# CharForge URL at 127.0.0.1:8767, where nothing listens (cfoff.js counts any call to it).
url = r'url: "https://[a-z0-9]+\.supabase\.co"'
assert len(re.findall(url, out)) == 1, "CharForge URL not found: update build.sh"
open(sys.argv[2] + "app.html", "w").write(re.sub(url, 'url: "http://127.0.0.1:8767"', out))
# app-cf.html: the link switched on and pointed at the stand-in (cf-standin.js on 127.0.0.1:8766).
on = r"      const CHARFORGE_ON_LIVE = (true|false);"
assert len(re.findall(on, out)) == 1, "CHARFORGE_ON_LIVE switch not found: update build.sh"
cf = re.sub(on, "      const CHARFORGE_ON_LIVE = true;", out)
cf = re.sub(url, 'url: "http://127.0.0.1:8766"', cf)
open(sys.argv[2] + "app-cf.html", "w").write(cf)
print("built " + sys.argv[2] + "app.html, " + sys.argv[2] + "app-cf.html")
PY
