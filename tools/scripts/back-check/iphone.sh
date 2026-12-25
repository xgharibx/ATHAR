#!/usr/bin/env bash
# The iPhone's swipe back and arrows, on a simulator (.github/workflows/back-check.yml):
# installs the given simulator build with a first run already done, films the
# screen, and runs iphone/BackCheck.swift over it.
#
#   tools/scripts/back-check/iphone.sh <App.app for the simulator> <output folder>
set -euo pipefail

APP="${1:?simulator app}"
OUT="${2:?output folder}"
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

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

cd "$HERE/iphone"
xcodegen generate --quiet
xcodebuild build-for-testing -project BackCheck.xcodeproj -scheme BackCheck -destination "id=$DEVICE" -derivedDataPath "$OUT/derived" -quiet
mkdir -p "$OUT/page"
cat > "$OUT/page/index.html" <<'HTML'
<!doctype html><html dir="rtl"><meta name="viewport" content="width=device-width"><body style="margin:0;height:2600px;background:linear-gradient(#0a7,#125);color:#fff;font:40px system-ui"><button id="next" style="margin:120px 40px;font-size:40px">next</button><p id="n">0</p><div id="m" role="img" style="position:fixed;left:2px;bottom:40%;width:10px;height:10px;background:#777"></div><script>
let n = 0; const say = () => { document.getElementById("n").textContent = location.search || "first"; document.getElementById("m").setAttribute("aria-label", "place:/" + location.search + " y:" + Math.round(scrollY)); };
document.getElementById("next").onclick = () => { history.pushState({ n: ++n }, "", "?" + n); say(); }; addEventListener("popstate", say); say();
</script></body></html>
HTML
python3 -m http.server 8123 --directory "$OUT/page" >/dev/null 2>&1 &
SERVER=$!
ONLY=()
[ -n "${TRIAL:-}" ] && ONLY=(-only-testing:BackCheck/BackCheck/testTrialArabic -only-testing:BackCheck/BackCheck/testTrialEnglish)
xcodebuild test-without-building -project BackCheck.xcodeproj -scheme BackCheck -destination "id=$DEVICE" -derivedDataPath "$OUT/derived" -resultBundlePath "$OUT/result.xcresult" ${ONLY[@]+"${ONLY[@]}"} >"$OUT/test.log" 2>&1 &
TESTS=$!
# The film begins with the first test: filming while the tests start made them ten minutes late.
for _ in $(seq 1 900); do grep -q "Test Case.*started" "$OUT/test.log" && break; kill -0 "$TESTS" 2>/dev/null || break; sleep 1; done
xcrun simctl io "$DEVICE" recordVideo --codec h264 --force "$OUT/iphone.mp4" &
FILM=$!
status=0
wait "$TESTS" || status=1
grep -E "BACKCHECK|error:|Test Case|\*\* TEST" "$OUT/test.log" || true
grep -q "\*\* TEST EXECUTE SUCCEEDED \*\*" "$OUT/test.log" || status=1
kill -INT "$FILM" 2>/dev/null || true
wait "$FILM" 2>/dev/null || true
kill "$SERVER" 2>/dev/null || true
rm -rf "$OUT/derived" "$OUT/page" "$OUT/result.xcresult"
exit "$status"
