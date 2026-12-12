#!/usr/bin/env bash
# Athar on an Android phone emulator set the way a person who needs big text
# sets theirs: font size 200% and display size at its largest. Installs the
# given debug APK, then check.mjs opens the key screens, photographs them and
# lists what breaks. Runs on a CI machine with KVM and the Android SDK
# (.github/workflows/big-text-check.yml).
#
#   tools/scripts/big-text-check/device.sh <app-debug.apk> <output folder>
set -euo pipefail

APK="${1:?debug apk}"
OUT="${2:?output folder}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$SDK" ] || { echo "No Android SDK (ANDROID_HOME)"; exit 1; }
BIN="$SDK/cmdline-tools/latest/bin"
HERE="$(cd "$(dirname "$0")" && pwd)"
PACKAGE=com.athar.adhkar
mkdir -p "$OUT"
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
export PATH="$SDK/platform-tools:$PATH"

"$BIN/sdkmanager" --licenses < <(yes) >/dev/null || true
"$BIN/sdkmanager" --install emulator platform-tools < <(yes) >/dev/null
IMAGE="system-images;android-34;google_apis;x86_64"
"$BIN/sdkmanager" --install "$IMAGE" < <(yes) >/dev/null
echo no | "$BIN/avdmanager" create avd -n athar-phone -k "$IMAGE" -d pixel_6 -p "$ANDROID_AVD_HOME/athar-phone.avd" --force
"$SDK/emulator/emulator" -list-avds | grep -qx athar-phone || { echo "The phone was not created"; exit 1; }

"$SDK/emulator/emulator" -avd athar-phone -no-window -no-audio -no-boot-anim -no-snapshot \
  -gpu swiftshader_indirect -camera-back none >"$OUT/emulator.log" 2>&1 &
EMULATOR_PID=$!
timeout 300 adb wait-for-device || { echo "The emulator did not connect"; tail -50 "$OUT/emulator.log"; exit 1; }
for _ in $(seq 1 120); do
  kill -0 "$EMULATOR_PID" 2>/dev/null || { echo "The emulator stopped"; tail -50 "$OUT/emulator.log"; exit 1; }
  [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && break
  sleep 5
done
adb shell getprop sys.boot_completed | grep -q 1 || { echo "The emulator did not start"; exit 1; }
sleep 15
for setting in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$setting" 0
done
adb shell svc power stayon true || true
adb shell input keyevent KEYCODE_WAKEUP || true
adb shell wm dismiss-keyguard || true

# The settings of the phone in the report: font size 200% and the largest
# display size (Pixel 6: 420 dpi normally, 1080 px wide → about 308 dp).
adb shell settings put system font_scale 2.0
adb shell wm density 560
sleep 3

adb install -r -g "$APK"
adb shell am start -W -n "$PACKAGE/.AtharActivity" >/dev/null
sleep 12

# The web view's DevTools socket (a debug build has it on).
SOCKET=""
for _ in $(seq 1 30); do
  SOCKET="$(adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1 || true)"
  [ -n "$SOCKET" ] && break
  sleep 2
done
[ -n "$SOCKET" ] || { echo "No web view DevTools socket"; exit 1; }
adb forward tcp:9222 "localabstract:$SOCKET"

node "$HERE/check.mjs" "$OUT"
adb emu kill || true
