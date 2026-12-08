-- Similar-gap history (#14): one row per wrapper per regular open, written by POST /outcomes
-- 30 minutes after the open from the stored scans. Recomputing a date replaces its rows.
create table if not exists gapwatch.gap_outcomes (
  mint text not null,
  open_date date not null,
  outcome jsonb not null,
  recorded_at timestamptz not null default now(),
  primary key (mint, open_date)
);
create index if not exists gap_outcomes_open_date on gapwatch.gap_outcomes (open_date desc);
alter table gapwatch.gap_outcomes enable row level security;
-- No policies: only the Edge Function, connecting as the database owner, reads or writes.
