#!/usr/bin/env bash
# Draft voiceover clips from docs/demo/DEMO-SCRIPT.md using macOS `say` (run on the Mac).
# Usage: scripts/demo/voiceover.sh [out-dir] [voice]
# Writes NN-draft.m4a per shot. The booth recording replaces these with NN-booth.m4a (same names otherwise).
set -euo pipefail
out=${1:-"$HOME/code/reddi-afterhours-captures/voiceover"}
voice=${2:-Samantha}
mkdir -p "$out"
grep -E '^\| [0-9]+ \|' "$(dirname "$0")/../../docs/demo/DEMO-SCRIPT.md" | while IFS='|' read -r _ n _ _ vo _; do
  n=$(printf '%02d' "$(echo "$n" | tr -d ' ')")
  text=$(echo "$vo" | sed 's/^ *//; s/ *$//')
  say -v "$voice" -r 170 -o "$out/$n-draft.aiff" "$text"
  afconvert -f m4af -d aac "$out/$n-draft.aiff" "$out/$n-draft.m4a"
  rm "$out/$n-draft.aiff"
  echo "$out/$n-draft.m4a"
done
