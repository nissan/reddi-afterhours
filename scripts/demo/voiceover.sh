#!/usr/bin/env bash
# Draft voiceover clips from docs/demo/DEMO-SCRIPT.md, run on the Mac.
# Default voice: Kokoro-82M "af_heart" (the voice used for earlier Reddi demos), through the local
# Kokoro-FastAPI venv and ~/rap-marketing/scripts/kokoro_say.py. Falls back to macOS `say` only when
# asked (ENGINE=say) or when the Kokoro setup is missing.
# Usage: scripts/demo/voiceover.sh [out-dir] [voice] [speed]
# Env: ENGINE=kokoro|say, KOKORO_PY (python in the Kokoro venv), KOKORO_SAY (path to kokoro_say.py).
# Writes NN-draft.m4a per shot. The booth recording replaces these with NN-booth.m4a (same names otherwise).
set -euo pipefail
out=${1:-"$HOME/code/reddi-afterhours-captures/voiceover"}
voice=${2:-af_heart}
speed=${3:-1.0}
engine=${ENGINE:-kokoro}
kpy=${KOKORO_PY:-"$HOME/code/Kokoro-FastAPI/.venv/bin/python"}
ksay=${KOKORO_SAY:-"$HOME/rap-marketing/scripts/kokoro_say.py"}
if [ "$engine" = kokoro ] && { [ ! -x "$kpy" ] || [ ! -f "$ksay" ]; }; then
  echo "Kokoro not found ($kpy, $ksay); set KOKORO_PY/KOKORO_SAY or ENGINE=say" >&2
  exit 1
fi
script="$(cd "$(dirname "$0")/../.." && pwd)/docs/demo/DEMO-SCRIPT.md"
mkdir -p "$out"
out=$(cd "$out" && pwd)
grep -E '^\| [0-9]+ \|' "$script" | while IFS='|' read -r _ n _ _ vo _; do
  n=$(printf '%02d' "$(echo "$n" | tr -d ' ')")
  text=$(echo "$vo" | sed 's/^ *//; s/ *$//')
  if [ "$engine" = kokoro ]; then
    raw="$out/$n-draft.wav"; txt="$out/$n-draft.txt"
    # kokoro_say.py takes a text FILE (or -) as its first argument, not the text itself.
    printf '%s' "$text" > "$txt"
    (cd "$(dirname "$ksay")/.." && PYTORCH_ENABLE_MPS_FALLBACK=1 "$kpy" -I "$ksay" "$txt" "$raw" "$voice" "$speed") </dev/null
    rm "$txt"
  else
    raw="$out/$n-draft.aiff"
    say -v "${2:-Samantha}" -r 170 -o "$raw" "$text"
  fi
  afconvert -f m4af -d aac "$raw" "$out/$n-draft.m4a"
  rm "$raw"
  echo "$out/$n-draft.m4a"
done
