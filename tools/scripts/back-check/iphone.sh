#!/usr/bin/env bash
# The iPhone's swipe back and arrows, on a simulator (.github/workflows/back-check.yml):
# installs the given simulator build with a first run already done, runs
# iphone/BackCheck.swift over it, and films one of its tests to look at.
#
#   tools/scripts/back-check/iphone.sh <App.app for the simulator> <output folder>
set -euo pipefail

APP="${1:?simulator app}"
OUT="${2:?output folder}"
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

# GitHub's Macs index all that is new on them for their own search, for as long as this runs, and leave
# the simulator hardly any time. (Never on somebody's own Mac.)
if [ -n "${CI:-}" ]; then sudo mdutil -a -i off || true; fi
# And the keyboard on the glass, not the Mac's.
if [ -n "${CI:-}" ]; then defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false || true; fi

DEVICE=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; a=[x for group in d.values() for x in group if x["name"] in ("iPhone 17 Pro", "iPhone 16 Pro")]; a.sort(key=lambda x: x["name"] != "iPhone 17 Pro"); print(a[0]["udid"] if a else "")')
test -n "$DEVICE" || { echo "No iPhone simulator"; exit 1; }
xcrun simctl boot "$DEVICE" || true
xcrun simctl bootstatus "$DEVICE" -b
# In Arabic, as the app is used: the swipe back then starts at the right edge.
xcrun simctl spawn "$DEVICE" defaults write "Apple Global Domain" AppleLanguages -array ar
xcrun simctl spawn "$DEVICE" defaults write "Apple Global Domain" AppleLocale -string ar_EG

# The first run done, and a mark that says where the page is (read by the check).
# A file of its own: the page's policy lets no other script in.
cp "$HERE/iphone/mark.js" "$APP/public/back-check.js"
INDEX="$APP/public/index.html" python3 - <<'PY'
import os
index = os.environ["INDEX"]
html = open(index, encoding="utf-8").read()
if "back-check.js" not in html:
    assert "</head>" in html
    open(index, "w", encoding="utf-8").write(html.replace("</head>", '<script src="/back-check.js"></script></head>', 1))
PY
xcrun simctl uninstall "$DEVICE" com.athar.adhkar 2>/dev/null || true
xcrun simctl install "$DEVICE" "$APP"

# A simulator that has just been set up works for minutes on its own. Asked anything meanwhile, it may
# answer too late, or not start the app at all: the tests begin once the machine has come to rest.
rest() {
  local said idle=0
  # (Two minutes at most: a small machine may never be at rest.)
  for _ in $(seq 1 18); do
    said=$(top -l 2 -s 3 -n 0 | grep "CPU usage" | tail -1 || true)
    idle=$(echo "$said" | sed -nE 's/.* ([0-9]+)(\.[0-9]+)?% idle.*/\1/p')
    if [ "${idle:-0}" -ge 40 ]; then break; fi
    sleep 3
  done
  echo "$(date -u +%H:%M:%S) $1: $said"
  ps -Ao %cpu,comm -r 2>/dev/null | head -5 | rev | cut -c1-90 | rev || true
}

cd "$HERE/iphone"
xcodegen generate --quiet
xcodebuild build-for-testing -project BackCheck.xcodeproj -scheme BackCheck -destination "id=$DEVICE" -derivedDataPath "$OUT/derived" -quiet
rest "the simulator is up"
# The first start of all takes longest.
xcrun simctl launch "$DEVICE" com.athar.adhkar || true
sleep 20
xcrun simctl terminate "$DEVICE" com.athar.adhkar || true
rest "the app has been started once"
xcodebuild test-without-building -project BackCheck.xcodeproj -scheme BackCheck -destination "id=$DEVICE" -derivedDataPath "$OUT/derived" -resultBundlePath "$OUT/result.xcresult" >"$OUT/test.log" 2>&1 &
TESTS=$!
# What the tests say, as they say it (a run that is cut off has told that much). And one of them asks for the app
# to be closed as iOS closes one it needs the memory of: from outside, without a word to it.
( tail -n +1 -F "$OUT/test.log" 2>/dev/null | while IFS= read -r line; do
    case "$line" in *BACKCHECK*|*error:*|*"Test Case"*|*"** TEST"*) echo "$line" ;; esac
    case "$line" in *"BACKCHECK-HOST close the app"*) pkill -9 -f '/App\.app/App$' && echo "closed from outside" ;; esac
  done ) &
LISTENER=$!
status=0
wait "$TESTS" || status=1
sleep 2
grep -q "\*\* TEST EXECUTE SUCCEEDED \*\*" "$OUT/test.log" || status=1
pkill -P "$LISTENER" 2>/dev/null || true
kill "$LISTENER" 2>/dev/null || true
# What was on the screen where a test failed.
if [ "$status" != 0 ]; then xcrun xcresulttool export attachments --path "$OUT/result.xcresult" --output-path "$OUT/pictures" || true; fi

# A film to look at. (Filming keeps the machine busy: what is checked is not filmed, and the film decides nothing.)
xcrun simctl io "$DEVICE" recordVideo --codec h264 --force "$OUT/iphone.mp4" &
FILM=$!
xcodebuild test-without-building -project BackCheck.xcodeproj -scheme BackCheck -destination "id=$DEVICE" -derivedDataPath "$OUT/derived" -only-testing:BackCheck/BackCheck/testTabsAndTheArrow >"$OUT/film.log" 2>&1 || echo "(the filmed run was not clean: film.log)"
kill -INT "$FILM" 2>/dev/null || true
wait "$FILM" 2>/dev/null || true
rm -rf "$OUT/derived" "$OUT/result.xcresult"
exit "$status"
