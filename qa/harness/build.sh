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
        "UVTTImporter, FoundryImporter, Viewport, Renderer, UI, MonsterSetManager, DiceRoller, AvatarStore, Bestiary5e, AutosaveManager };")
anchor = "\n      init();\n    })();"
assert s.count(anchor) == 1, "init() anchor not found exactly once: update build.sh"
open("app.html", "w").write(s.replace(anchor, "\n" + hook + anchor))
print("built app.html")
PY
