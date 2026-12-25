#!/usr/bin/env bash
# Athar on an Android phone emulator set the way a person who needs big text
# sets theirs: font size 200% and display size at its largest. Installs the
# given debug APK, then check.mjs opens the key screens, photographs them and
# lists what breaks. Runs on a CI machine with KVM and the Android SDK
# (.github/workflows/big-text-check.yml).
#
#   tools/scripts/big-text-check/device.sh <app-debug.apk> <output folder>
#
# The back check (tools/scripts/back-check) runs on the same phone, set as most
# people have theirs: FONT_SCALE, DENSITY and CHECK say what differs.
set -euo pipefail

APK="${1:?debug apk}"
OUT="${2:?output folder}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$SDK" ] || { echo "No Android SDK (ANDROID_HOME)"; exit 1; }
BIN="$SDK/cmdline-tools/latest/bin"
HERE="$(cd "$(dirname "$0")" && pwd)"
CHECK="${CHECK:-$HERE/check.mjs}"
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

# Starts the phone and waits for it. The emulator can crash on a CI machine
# (it once stopped with a segmentation fault right after starting the app), so
# the whole setup below runs again once if the phone is gone.
EMULATOR_PID=""
boot() {
  # Software drawing (the CI machine has no GPU): ANGLE on SwiftShader first,
  # the older SwiftShader path on the second try. The older one alone crashed
  # or froze the emulator under the app's garden.
  local gpu=swangle_indirect
  [ "$1" = 2 ] && gpu=swiftshader_indirect
  "$SDK/emulator/emulator" -avd athar-phone -no-window -no-audio -no-boot-anim -no-snapshot \
    -gpu "$gpu" -camera-back none -memory 4096 -cores 4 >"$OUT/emulator-$1.log" 2>&1 &
  EMULATOR_PID=$!
  timeout 300 adb wait-for-device || { echo "The emulator did not connect"; tail -50 "$OUT/emulator-$1.log"; return 1; }
  for _ in $(seq 1 120); do
    kill -0 "$EMULATOR_PID" 2>/dev/null || { echo "The emulator stopped"; tail -50 "$OUT/emulator-$1.log"; return 1; }
    [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && break
    sleep 5
  done
  adb shell getprop sys.boot_completed | grep -q 1 || { echo "The emulator did not start"; return 1; }
  sleep 15
}
setup() {
for setting in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$setting" 0
done
adb shell svc power stayon true || true
adb shell input keyevent KEYCODE_WAKEUP || true
adb shell wm dismiss-keyguard || true

# The settings of the phone in the report: font size 200% and the largest
# display size (Pixel 6: 420 dpi normally, 1080 px wide → about 308 dp).
adb shell settings put system font_scale "${FONT_SCALE:-2.0}"
adb shell wm density "${DENSITY:-560}"
sleep 3

adb install -r -g "$APK"
# What the app asks for at first start, allowed ahead: otherwise Android's
# «Alarms & reminders» page opens over the app and every picture shows it.
adb shell appops set "$PACKAGE" SCHEDULE_EXACT_ALARM allow || true
adb shell dumpsys deviceidle whitelist +"$PACKAGE" >/dev/null || true
adb shell am start -W -n "$PACKAGE/.AtharActivity" >/dev/null
sleep 12

# The web view's DevTools socket (a debug build has it on).
SOCKET=""
for _ in $(seq 1 30); do
  SOCKET="$(adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1 || true)"
  [ -n "$SOCKET" ] && break
  sleep 2
done
[ -n "$SOCKET" ] || { echo "No web view DevTools socket"; return 1; }
adb forward tcp:9222 "localabstract:$SOCKET"
}

ready=""
for attempt in 1 2; do
  if boot "$attempt" && setup && kill -0 "$EMULATOR_PID" 2>/dev/null; then ready=1; break; fi
  echo "The phone did not come up (attempt $attempt)"
  # What Android said meanwhile: a crash of the app shows here.
  timeout 30 adb logcat -d -b crash >"$OUT/crash-$attempt.txt" 2>&1 || true
  timeout 30 adb logcat -d >"$OUT/logcat-$attempt.txt" 2>&1 || true
  tail -40 "$OUT/crash-$attempt.txt" || true
  kill "$EMULATOR_PID" 2>/dev/null || true
  adb kill-server || true
  sleep 5
done
[ -n "$ready" ] || exit 1

status=0
timeout 1800 node "$CHECK" "$OUT" || status=$?
timeout 30 adb logcat -d -b crash >"$OUT/crash.txt" 2>&1 || true
adb emu kill || true
exit "$status"
