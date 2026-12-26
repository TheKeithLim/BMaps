#!/bin/bash
# Run the whole suite. Needs: node, Playwright with Chromium, python3.
# Usage: ./run-all.sh  (REPO defaults to the repo root two levels up)
cd "$(dirname "$0")"
REPO="${REPO:-$(cd ../.. && pwd)}"
export REPO
./build.sh
# b9 needs the build before the rename (117c56c) next to the new one: old-app.html, old-app-cf.html
OLD_REV="${OLD_REV:-117c56c}"
mkdir -p runs/old-src && git -C "$REPO" show "$OLD_REV:index.html" > runs/old-src/index.html && REPO="$PWD/runs/old-src" PREFIX=old- ./build.sh
# b14 needs the build before the tavern (c4bb736): old14-app-cf.html
mkdir -p runs/old14-src && git -C "$REPO" show "${OLD14_REV:-c4bb736}:index.html" > runs/old14-src/index.html && REPO="$PWD/runs/old14-src" PREFIX=old14- ./build.sh
python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 & SRV=$!
node cf-standin.js >/dev/null 2>&1 & CFS=$!
trap 'kill $SRV $CFS' EXIT
sleep 1
mkdir -p runs
for t in pass1 pass2 pass2b pass3 pass4 pass5 pass5b pass6 pass7 pass8 pass9 pass10 pass11 hpstates doors share props vscene layout reconnect cflink cfconn cffix cfhp cfroom cffix2 cfdead cfjoint cfoff cfcond cfcond2 codm codm2 b8 b8sel b8scene b8join b8hold b9 b10 b11 b12 b13 b14; do
  timeout 900 node $t.js > runs/$t.log 2>&1
  echo "$t exit=$? $(grep -oE '^(Pass|Fail|Unknown|Blocked)\b' runs/$t.log | sort | uniq -c | tr -s ' \n' ' ')"
done
