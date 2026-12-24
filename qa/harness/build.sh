#!/bin/bash
# Build app.html = the repo's index.html plus a test hook (window.__T) right before init().
# Usage: ./build.sh  (REPO defaults to the repo root two levels up)
set -euo pipefail
cd "$(dirname "$0")"
REPO="${REPO:-$(cd ../.. && pwd)}"
python3 - "$REPO/index.html" <<'PY'
import sys
s = open(sys.argv[1]).read()
hook = ("      window.__T = { State, Coords, SampleDungeon, MapManager, Geometry, ObstacleManager, RulerMath, Movement, "
        "TokenManager, LightManager, EffectsManager, PropManager, DrawManager, SelectionManager, FogEngine, SessionManager, "
        "LocalFolderManager, SceneManager, OnlineRoom, SyncManager, UndoManager, AoEManager, InitiativeTracker, TableChat, "
        "UVTTImporter, FoundryImporter, Viewport, Renderer, UI, MonsterSetManager, DiceRoller, AvatarStore, Bestiary5e, AutosaveManager, CharForge };")
anchor = "\n      init();\n    })();"
assert s.count(anchor) == 1, "init() anchor not found exactly once: update build.sh"
out = s.replace(anchor, "\n" + hook + anchor)
open("app.html", "w").write(out)
# app-cf.html: the same build with the CharForge link switched on and pointed at the
# stand-in server (cf-standin.js on 127.0.0.1:8766). Tests never reach the real database.
on = "      const CHARFORGE_ON_LIVE = false;"
assert out.count(on) == 1, "CHARFORGE_ON_LIVE switch not found: update build.sh"
cf = out.replace(on, "      const CHARFORGE_ON_LIVE = true;")
import re
cf, n = re.subn(r'url: "https://[a-z0-9]+\.supabase\.co"', 'url: "http://127.0.0.1:8766"', cf)
assert n == 1, "CharForge URL not found: update build.sh"
open("app-cf.html", "w").write(cf)
print("built app.html, app-cf.html")
PY
