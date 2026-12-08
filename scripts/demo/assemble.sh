#!/usr/bin/env bash
# Rough cut: each shot under its voiceover clip, phone centred on a 1920x1080 dark frame with a caption,
# title and end cards from the store banner. Needs ffmpeg + ffprobe (brew install ffmpeg). Run on the Mac.
# Usage: scripts/demo/assemble.sh [voice-kind]   voice-kind = draft (default) or booth
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cap=${CAPTURES:-"$HOME/code/reddi-afterhours-captures"}
kind=${1:-draft}
video="$cap/video"; vo="$cap/voiceover"; work="$cap/cut-$kind"; mkdir -p "$work"
font=${FONT:-/System/Library/Fonts/Supplemental/Arial Bold.ttf}
banner="$root/docs/dapp-store/banner-1200x600.png"
bg=0x0B0E1A

card() { # $1 out, $2 seconds
  ffmpeg -y -loglevel error -loop 1 -t "$2" -i "$banner" -f lavfi -t "$2" -i anullsrc=r=48000:cl=stereo \
    -vf "scale=1920:960,pad=1920:1080:0:60:color=$bg,format=yuv420p,fps=30" \
    -c:v libx264 -preset veryfast -crf 18 -c:a aac -shortest "$1"
}
card "$work/00-title.mp4" 3

list="$work/list.txt"; echo "file '00-title.mp4'" > "$list"
grep -E '^\| [0-9]+ \|' "$root/docs/demo/DEMO-SCRIPT.md" | while IFS='|' read -r _ n shot _ _ caption _; do
  n=$(printf '%02d' "$(echo "$n" | tr -d ' ')"); shot=$(echo "$shot" | tr -d ' ')
  caption=$(echo "$caption" | sed 's/^ *//; s/ *$//; s/:/\\:/g; s/%/\\%/g' | sed "s/'/’/g")
  clip="$video/$shot.mp4"; voice="$vo/$n-$kind.m4a"
  [ -f "$clip" ] || { echo "missing $clip" >&2; exit 1; }
  [ -f "$voice" ] || { echo "missing $voice" >&2; exit 1; }
  vlen=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$voice")
  dur=$(python3 -c "print(round($vlen + 0.8, 2))")
  # Hold the last frame if the shot is shorter than the voice.
  ffmpeg -y -loglevel error -i "$clip" -i "$voice" -filter_complex \
    "[0:v]tpad=stop_mode=clone:stop_duration=$dur,trim=duration=$dur,setpts=PTS-STARTPTS,scale=-2:1000,pad=1920:1080:(ow-iw)/2+330:(oh-ih)/2:color=$bg,drawtext=fontfile='$font':text='$caption':fontcolor=0xE8ECF5:fontsize=46:x=110:y=(h-text_h)/2:line_spacing=12,format=yuv420p,fps=30[v];[1:a]apad=whole_dur=$dur,aresample=48000[a]" \
    -map "[v]" -map "[a]" -t "$dur" -c:v libx264 -preset veryfast -crf 18 -c:a aac -ac 2 "$work/$n.mp4"
  echo "file '$n.mp4'" >> "$list"
done
card "$work/99-end.mp4" 3; echo "file '99-end.mp4'" >> "$list"
ffmpeg -y -loglevel error -f concat -safe 0 -i "$list" -c copy "$cap/gapwatch-demo-$kind.mp4"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$cap/gapwatch-demo-$kind.mp4" | xargs printf 'Wrote %s (%.0f s)\n' "$cap/gapwatch-demo-$kind.mp4"
