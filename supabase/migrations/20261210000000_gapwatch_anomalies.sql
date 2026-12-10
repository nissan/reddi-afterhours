-- Implausible prices held off the board (#80): one row per wrapper per scan, written by POST /scan.
-- Kept so we can tell an upstream glitch from a real dislocation (served by GET /anomalies).
create table if not exists gapwatch.gap_anomalies (
  id bigint generated always as identity primary key,
  scanned_at timestamptz not null,
  mint text not null,
  stock_id text not null,
  anomaly jsonb not null
);
create index if not exists gap_anomalies_scanned_at on gapwatch.gap_anomalies (scanned_at desc);
create index if not exists gap_anomalies_mint on gapwatch.gap_anomalies (mint, scanned_at desc);
alter table gapwatch.gap_anomalies enable row level security;
-- No policies: only the Edge Function, connecting as the database owner, reads or writes.
