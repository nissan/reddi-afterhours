#!/usr/bin/env bash
# Rough cut: each shot under its voiceover clip, phone on a 1920x1080 dark frame with a caption,
# title and end cards from the store banner. Needs ffmpeg + ffprobe and rsvg-convert (brew install ffmpeg librsvg).
# Captions are rendered as images, so ffmpeg builds without drawtext work. Run on the Mac.
# Usage: scripts/demo/assemble.sh [voice-kind]   voice-kind = draft (default), booth, or silent
#   silent: makes NN-silent.m4a (same length as NN-draft.m4a) so the booth can read the script live over the cut.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cap=${CAPTURES:-"$HOME/code/reddi-afterhours-captures"}
kind=${1:-draft}
video="$cap/video"; vo="$cap/voiceover"; work="$cap/cut-$kind"; mkdir -p "$work"
banner="$root/docs/dapp-store/banner-1200x600.png"
bg=0x0B0E1A

if [ "$kind" = silent ]; then
  for d in "$vo"/[0-9][0-9]-draft.m4a; do
    len=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$d")
    ffmpeg -nostdin -y -loglevel error -f lavfi -t "$len" -i anullsrc=r=48000:cl=stereo -c:a aac "${d%-draft.m4a}-silent.m4a"
  done
fi

caption_png() { # $1 text, $2 out.png: wrapped to 620 px, left-aligned, app ink colour
  python3 - "$1" "$2" <<'PY'
import sys, textwrap, html, subprocess
text, out = sys.argv[1], sys.argv[2]
lines = textwrap.wrap(text, 22, break_long_words=False, break_on_hyphens=False)
size = 48 if max(len(l) for l in lines) <= 22 else 34  # long unbreakable words (URLs) get a smaller size
step = int(size * 1.25)
tspans = ''.join(f'<tspan x="0" dy="{0 if i == 0 else step}">{html.escape(l)}</tspan>' for i, l in enumerate(lines))
h = step * len(lines) + 20
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="{h}">'
       f'<text y="{size}" font-family="Helvetica Neue, Helvetica, Arial" font-weight="700" font-size="{size}" fill="#E8ECF5">{tspans}</text></svg>')
subprocess.run(['rsvg-convert', '-o', out], input=svg.encode(), check=True)
PY
}

card() { # $1 out, $2 seconds
  ffmpeg -nostdin -y -loglevel error -loop 1 -t "$2" -i "$banner" -f lavfi -t "$2" -i anullsrc=r=48000:cl=stereo \
    -vf "scale=1920:960,pad=1920:1080:0:60:color=$bg,format=yuv420p,fps=30" \
    -c:v libx264 -preset veryfast -crf 18 -c:a aac -shortest "$1"
}
card "$work/00-title.mp4" 3

list="$work/list.txt"; echo "file '00-title.mp4'" > "$list"
grep -E '^\| [0-9]+ \|' "$root/docs/demo/DEMO-SCRIPT.md" | while IFS='|' read -r _ n shot _ _ caption _; do
  n=$(printf '%02d' "$(echo "$n" | tr -d ' ')"); shot=$(echo "$shot" | tr -d ' ')
  caption=$(echo "$caption" | sed 's/^ *//; s/ *$//')
  caption_png "$caption" "$work/$n-caption.png"
  clip="$video/$shot.mp4"; voice="$vo/$n-$kind.m4a"
  [ -f "$clip" ] || { echo "missing $clip" >&2; exit 1; }
  [ -f "$voice" ] || { echo "missing $voice" >&2; exit 1; }
  vlen=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$voice")
  dur=$(python3 -c "print(round($vlen + 0.8, 2))")
  # Optional timing for the December 11 takes only. The sign-in sheet is visible at 12 s.
  timing=""
  if [ "${V019_TAKES:-0}" = 1 ]; then
    extra=0
    case "$shot" in
      02-board|05-pins|06-history|07-holdings|10-close) clip="$video/$shot.v019.mp4" ;;
    esac
    case "$shot" in
      03-signin) timing="setpts=PTS+gte(T\,12.10)*3/TB,fps=30,"; extra=3 ;;
      04-alert) timing="setpts=PTS+gte(T\,9)*2/TB,fps=30,"; extra=2 ;;
      06-history) extra=6 ;;
    esac
    dur=$(python3 -c "print(round($dur + $extra, 2))")
  fi
  # Hold the last frame if the shot is shorter than the voice.
  ffmpeg -nostdin -y -loglevel error -i "$clip" -i "$voice" -i "$work/$n-caption.png" -filter_complex \
    "[0:v]${timing}tpad=stop_mode=clone:stop_duration=$dur,trim=duration=$dur,setpts=PTS-STARTPTS,scale=-2:1000,pad=1920:1080:(ow-iw)/2+240:(oh-ih)/2:color=$bg[p];[p][2:v]overlay=x=110:y=(H-h)/2,format=yuv420p,fps=30[v];[1:a]apad=whole_dur=$dur,aresample=48000[a]" \
    -map "[v]" -map "[a]" -t "$dur" -c:v libx264 -preset veryfast -crf 18 -c:a aac -ac 2 "$work/$n.mp4"
  echo "file '$n.mp4'" >> "$list"
done
card "$work/99-end.mp4" 3; echo "file '99-end.mp4'" >> "$list"
ffmpeg -nostdin -y -loglevel error -f concat -safe 0 -i "$list" -c copy "$cap/gapwatch-demo-$kind.mp4"
duration=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$cap/gapwatch-demo-$kind.mp4")
printf 'Wrote %s (%s s)\n' "$cap/gapwatch-demo-$kind.mp4" "$duration"
python3 -c 'import sys; sys.exit("Long Tail limit exceeded: re-time the cut") if float(sys.argv[1]) > 180 else None' "$duration"
