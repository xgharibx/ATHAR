#!/usr/bin/env bash
# Screenshots of Athar on a Wear OS emulator, for the Google Play listing:
# square (1:1), at least 384 × 384, the app's own screens only, no frame, no
# transparency (24-bit PNG). Runs on a CI machine with KVM and the Android SDK
# (.github/workflows/wear-screenshots.yml).
#
#   tools/scripts/wear-screenshots.sh <wear-debug.apk> <output folder>
set -euo pipefail

APK="${1:?wear debug apk}"
OUT="${2:?output folder}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$SDK" ] || { echo "No Android SDK (ANDROID_HOME)"; exit 1; }
BIN="$SDK/cmdline-tools/latest/bin"
PACKAGE=com.athar.adhkar
mkdir -p "$OUT"
# One place for the virtual watch, for both the tool that makes it and the
# emulator (newer SDK tools otherwise keep it where the emulator does not look).
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"

# Licence prompts answered "y" (fed from `yes` without a pipe, which pipefail would fail).
"$BIN/sdkmanager" --licenses < <(yes) >/dev/null || true
"$BIN/sdkmanager" --install emulator platform-tools < <(yes) >/dev/null

# A Wear OS system image this SDK offers (newest first).
IMAGE=""
for api in 34 33 30; do
  candidate="system-images;android-$api;android-wear;x86_64"
  if "$BIN/sdkmanager" --install "$candidate" < <(yes) >/dev/null 2>&1; then IMAGE="$candidate"; break; fi
done
[ -n "$IMAGE" ] || { echo "No Wear OS system image available"; "$BIN/sdkmanager" --list | grep -i wear || true; exit 1; }
echo "Wear OS image: $IMAGE"

# The large round watch (454 × 454) where the SDK has it.
DEVICE=wearos_large_round
"$BIN/avdmanager" list device -c | grep -qx "$DEVICE" || DEVICE=wearos_small_round
echo no | "$BIN/avdmanager" create avd -n athar-wear -k "$IMAGE" -d "$DEVICE" -p "$ANDROID_AVD_HOME/athar-wear.avd" --force
"$SDK/emulator/emulator" -list-avds | grep -qx athar-wear || { echo "The virtual watch was not created"; exit 1; }

ADB="$SDK/platform-tools/adb"
"$SDK/emulator/emulator" -avd athar-wear -no-window -no-audio -no-boot-anim -no-snapshot \
  -gpu swiftshader_indirect -camera-back none >"$OUT/emulator.log" 2>&1 &
EMULATOR_PID=$!
# Give up rather than hang if the emulator does not come up.
if ! timeout 300 "$ADB" wait-for-device; then
  echo "The emulator did not connect"; tail -50 "$OUT/emulator.log"; exit 1
fi
for _ in $(seq 1 120); do
  kill -0 "$EMULATOR_PID" 2>/dev/null || { echo "The emulator stopped"; tail -50 "$OUT/emulator.log"; exit 1; }
  [ "$("$ADB" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && break
  sleep 5
done
"$ADB" shell getprop sys.boot_completed | grep -q 1 || { echo "The emulator did not start"; tail -50 "$OUT/emulator.log"; exit 1; }
sleep 20
for setting in window_animation_scale transition_animation_scale animator_duration_scale; do
  "$ADB" shell settings put global "$setting" 0
done
# Keep the screen on and out of ambient mode while the shots are taken.
"$ADB" shell svc power stayon true || true
"$ADB" shell input keyevent KEYCODE_WAKEUP || true
# No first-run setup on this watch.
"$ADB" shell settings put global device_provisioned 1 || true
"$ADB" shell settings put secure user_setup_complete 1 || true

"$ADB" install -r "$APK"
# The app in Arabic, as most of its users see it.
"$ADB" shell cmd locale set-app-locales "$PACKAGE" --locales ar || true

# Today's prayer times, as the phone app sends them (WearSync → PrayerStore).
PRAYERS='{"prayers":[{"name":"Fajr","nameAr":"الفجر","time":"05:12"},{"name":"Dhuhr","nameAr":"الظهر","time":"11:58"},{"name":"Asr","nameAr":"العصر","time":"14:52"},{"name":"Maghrib","nameAr":"المغرب","time":"17:14"},{"name":"Isha","nameAr":"العشاء","time":"18:35"}]}'
ESCAPED=$(printf '%s' "$PRAYERS" | sed 's/&/\&amp;/g; s/"/\&quot;/g')
PREFS="<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name=\"json\">$ESCAPED</string></map>"
printf '%s' "$PREFS" > "$OUT/prefs.xml"
"$ADB" push "$OUT/prefs.xml" /data/local/tmp/athar_wear_prayer.xml >/dev/null
"$ADB" shell "run-as $PACKAGE mkdir -p shared_prefs"
"$ADB" shell "cat /data/local/tmp/athar_wear_prayer.xml | run-as $PACKAGE sh -c 'cat > shared_prefs/athar_wear_prayer.xml'"
rm -f "$OUT/prefs.xml"

# Which window has the screen ("…/com.athar.adhkar.wear.PrayerActivity}" when ours).
focused() {
  "$ADB" shell dumpsys window 2>/dev/null | grep -m1 "mCurrentFocus" | tr -d '\r'
}

# Bring one of the app's screens to the front and wait until it really is
# there: Wear OS says it has booted while its own "Starting…" screen is still up.
front() {
  for _ in $(seq 1 40); do
    "$ADB" shell am start -n "$PACKAGE/.wear.$1" >/dev/null 2>&1 || true
    sleep 5
    focused | grep -q "wear\.$1" && { sleep 2; return 0; }
  done
  echo "$1 never came to the front: $(focused)"
  return 1
}

# A picture of the screen, only if $2 (one of the app's screens) is in front.
shot() {
  sleep 3
  focused | grep -q "wear\.$2" || { echo "Not saving $1: in front is $(focused)"; exit 1; }
  "$ADB" exec-out screencap -p > "$OUT/raw-$1.png"
  # Play wants no transparency: a plain 24-bit PNG.
  ffmpeg -loglevel error -y -i "$OUT/raw-$1.png" -pix_fmt rgb24 "$OUT/$1.png"
  rm -f "$OUT/raw-$1.png"
}

SIZE=$("$ADB" shell wm size | grep -o '[0-9]*x[0-9]*' | tail -1)
W=${SIZE%x*}
H=${SIZE#*x}

# 1. The next prayer and its countdown.
front PrayerActivity
shot 1-next-prayer PrayerActivity
# A few seconds of the moving sky, as a GIF to look at (not for Play: only
# the .png pictures go there).
if "$ADB" shell screenrecord --time-limit 6 /sdcard/athar-sky.mp4; then
  "$ADB" pull /sdcard/athar-sky.mp4 "$OUT/sky.mp4" >/dev/null
  ffmpeg -loglevel error -y -i "$OUT/sky.mp4" \
    -vf "fps=15,scale=360:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" \
    -loop 0 "$OUT/sky.gif" || echo "No GIF of the sky"
  rm -f "$OUT/sky.mp4"
else
  echo "This emulator could not record its screen; pictures only."
fi
# 2. Today's five prayers and the way to the tasbeeh, scrolled with a finger
# as on the watch (key presses would draw a keyboard-focus box no watch shows).
# Two swipes: the list stops at its end, with «التسبيح» in full.
for _ in 1 2; do
  "$ADB" shell input touchscreen swipe $((W / 2)) $((H * 3 / 4)) $((W / 2)) $((H / 4)) 250
  sleep 2
done
shot 2-today PrayerActivity
# 3. The tasbeeh, a few counts in.
front TasbeehActivity
for _ in $(seq 1 12); do "$ADB" shell input tap $((W / 2)) $((H / 2)); done
shot 3-tasbeeh TasbeehActivity

"$ADB" emu kill || true
ls -l "$OUT"
