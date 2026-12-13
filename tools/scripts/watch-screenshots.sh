#!/usr/bin/env bash
# Athar's Apple Watch app on a watch simulator: a picture of the prayer screen
# and of the tasbeeh, and a few seconds of the moving sky as a GIF. Run on a
# macOS CI machine (.github/workflows/watch-design.yml) with the app built
# for the simulator.
#
#   tools/scripts/watch-screenshots.sh <AtharWatch.app> <output folder>
set -euo pipefail

APP="${1:?AtharWatch.app built for the watch simulator}"
OUT="${2:?output folder}"
BUNDLE=com.athar.adhkar.watchkitapp
mkdir -p "$OUT"

# The newest watchOS on this machine, and a recent Apple Watch.
RUNTIME=$(xcrun simctl list runtimes -j | python3 -c '
import json, sys
runtimes = [r for r in json.load(sys.stdin)["runtimes"] if r.get("platform") == "watchOS" and r.get("isAvailable")]
print(runtimes[-1]["identifier"] if runtimes else "")')
[ -n "$RUNTIME" ] || { echo "No watchOS simulator on this machine"; xcrun simctl list runtimes; exit 1; }
DEVICE=$(xcrun simctl list devicetypes -j | python3 -c '
import json, sys
names = [d for d in json.load(sys.stdin)["devicetypes"] if d["name"].startswith("Apple Watch")]
best = [d for d in names if "Ultra" in d["name"] or ("Series" in d["name"] and "46mm" in d["name"])] or names
print(best[-1]["identifier"] if best else "")')
[ -n "$DEVICE" ] || { echo "No Apple Watch simulator type"; exit 1; }
echo "Simulator: $DEVICE on $RUNTIME"

UDID=$(xcrun simctl create athar-watch "$DEVICE" "$RUNTIME")
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP"
xcrun simctl status_bar "$UDID" override --time "9:41" || true

shot() {
  xcrun simctl io "$UDID" screenshot --type=png "$OUT/$1.png" >/dev/null
}

# 1. The next prayer and today's times, with sample times (-AtharDemo).
xcrun simctl launch "$UDID" "$BUNDLE" -AtharDemo
sleep 10
shot 1-prayer

# A few seconds of the sky moving behind it.
xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT/sky.mov" &
RECORDING=$!
sleep 8
kill -INT "$RECORDING"
wait "$RECORDING" || true

# 2. The tasbeeh.
xcrun simctl terminate "$UDID" "$BUNDLE" || true
xcrun simctl launch "$UDID" "$BUNDLE" -AtharDemo -AtharTasbeeh
sleep 8
shot 2-tasbeeh

if [ -s "$OUT/sky.mov" ]; then
  command -v ffmpeg >/dev/null || HOMEBREW_NO_AUTO_UPDATE=1 brew install ffmpeg >/dev/null
  ffmpeg -loglevel error -y -i "$OUT/sky.mov" \
    -vf "fps=15,scale=360:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" \
    -loop 0 "$OUT/sky.gif" || echo "No GIF of the sky"
  rm -f "$OUT/sky.mov"
fi

xcrun simctl shutdown "$UDID" || true
xcrun simctl delete "$UDID" || true
ls -l "$OUT"
