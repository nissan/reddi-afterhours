#!/usr/bin/env bash
# Draft voiceover clips from docs/demo/DEMO-SCRIPT.md using macOS `say` (run on the Mac).
# Usage: scripts/demo/voiceover.sh [out-dir] [voice]
set -euo pipefail
out=${1:-"$HOME/code/reddi-afterhours-captures/voiceover"}
voice=${2:-Samantha}
mkdir -p "$out"
grep -E '^\| [0-9]+ \|' "$(dirname "$0")/../../docs/demo/DEMO-SCRIPT.md" | while IFS='|' read -r _ n _ _ vo _; do
  n=$(echo "$n" | tr -d ' ')
  text=$(echo "$vo" | sed 's/^ *//; s/ *$//')
  say -v "$voice" -r 175 -o "$out/$(printf '%02d' "$n")-draft.aiff" "$text"
  afconvert -f m4af -d aac "$out/$(printf '%02d' "$n")-draft.aiff" "$out/$(printf '%02d' "$n")-draft.m4a"
  rm "$out/$(printf '%02d' "$n")-draft.aiff"
  echo "$out/$(printf '%02d' "$n")-draft.m4a"
done
