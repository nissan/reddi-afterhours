#!/usr/bin/env bash
# Export stored GapWatch scans for a window as a fixture (issue #12). Runs on Nissan's Mac, where
# the database URL is available; the URL is read from the environment and never printed.
#
#   GAPWATCH_DB_URL=... scripts/capture/export-scans.sh 2026-12-12T00:00:00Z 2026-12-14T16:00:00Z \
#     fixtures/live/2026-12-12-weekend.json
#
# One scan per 5-minute bucket (the Genesis 1-minute scans are thinned). The board payload is the
# same public data /quotes serves: prices, pool sizes and CoinGecko timestamps, no keys or wallets.
set -euo pipefail
from="${1:?from (ISO time)}"
to="${2:?to (ISO time)}"
out="${3:?output file}"
: "${GAPWATCH_DB_URL:?set GAPWATCH_DB_URL (not printed)}"
iso='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?Z$'
[[ "$from" =~ $iso && "$to" =~ $iso ]] || { echo "from/to must be UTC ISO times like 2026-12-12T00:00:00Z" >&2; exit 2; }
mkdir -p "$(dirname "$out")"
psql "$GAPWATCH_DB_URL" -X -q -At -v ON_ERROR_STOP=1 -v from="$from" -v to="$to" <<'SQL' > "$out"
select coalesce(json_agg(json_build_object('at', s.scanned_at, 'warnings', s.warnings, 'payload', s.payload)
                         order by s.scanned_at), '[]'::json)
from (
  select distinct on (date_bin('5 minutes', scanned_at, timestamptz '2026-01-01')) scanned_at, warnings, payload
  from gapwatch.scans
  where scanned_at >= :'from'::timestamptz and scanned_at < :'to'::timestamptz
  order by date_bin('5 minutes', scanned_at, timestamptz '2026-01-01'), scanned_at
) s;
SQL
echo "Wrote $(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).length)" "$out") scans to $out"
