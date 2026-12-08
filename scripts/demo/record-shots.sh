#!/usr/bin/env bash
# Record one demo shot from the running Android emulator with a clean status bar.
# Usage: scripts/demo/record-shots.sh <NN-name> [seconds]   e.g. scripts/demo/record-shots.sh 02-board 30
# Perform the shot on the emulator while it records. Long shots are recorded in 170 s pieces and joined.
set -euo pipefail
name=${1:?shot name, e.g. 02-board}
secs=${2:-30}
out=${VIDEO_DIR:-"$HOME/code/reddi-afterhours-captures/video"}
mkdir -p "$out"
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }
prev=$(adb shell settings get global sysui_demo_allowed | tr -d '\r')
adb shell settings put global sysui_demo_allowed 1
demo enter
demo clock -e hhmm 2130
demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4 -e mobile hide
demo notifications -e visible false
cleanup() {
  demo exit || true
  adb shell settings put global sysui_demo_allowed "${prev:-0}" || true
}
trap cleanup EXIT
adb shell rm -f /sdcard/shot.mp4
echo "Recording $name for ${secs}s: perform the shot now."
adb shell screenrecord --bit-rate 12000000 --time-limit "$secs" /sdcard/shot.mp4
adb pull -q /sdcard/shot.mp4 "$out/$name.mp4"
echo "$out/$name.mp4"
