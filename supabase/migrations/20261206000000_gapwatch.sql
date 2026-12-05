-- GapWatch backend state (issue #4). Lives in reddi-redd's Supabase project in its own schema
-- (Nissan's decision, 6 Dec 2026); it touches nothing in provider_kit or public.
create schema if not exists gapwatch;
revoke all on schema gapwatch from public, anon, authenticated;

-- The latest board, served to every app open without a CoinGecko call.
create table if not exists gapwatch.board (
  id smallint primary key default 1 check (id = 1),
  payload jsonb not null,
  scanned_at timestamptz not null
);

-- Every scan, for the similar-gap history (#14) and the live capture (#12).
create table if not exists gapwatch.scans (
  id bigserial primary key,
  scanned_at timestamptz not null default now(),
  payload jsonb not null,
  warnings jsonb not null default '[]'::jsonb,
  coingecko_calls int not null
);
create index if not exists scans_scanned_at on gapwatch.scans (scanned_at desc);

-- Solana wrappers per stock from /rwas/{id}?tokens=true, refreshed daily.
create table if not exists gapwatch.universe (
  id smallint primary key default 1 check (id = 1),
  payload jsonb not null,
  updated_at timestamptz not null
);

-- Saved after Sign In With Solana (#6); one row per wallet.
create table if not exists gapwatch.watchlists (
  wallet text primary key,
  thresholds jsonb not null,
  stocks text[] not null default array['tesla', 'nvidia', 'apple'],
  updated_at timestamptz not null default now()
);

-- Push targets (#7).
create table if not exists gapwatch.devices (
  token text primary key,
  wallet text not null references gapwatch.watchlists (wallet) on delete cascade,
  platform text not null default 'android',
  created_at timestamptz not null default now()
);

-- Alert de-duplication memory per wallet (cooldown + hysteresis).
create table if not exists gapwatch.alert_memory (
  wallet text primary key references gapwatch.watchlists (wallet) on delete cascade,
  memory jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table gapwatch.board enable row level security;
alter table gapwatch.scans enable row level security;
alter table gapwatch.universe enable row level security;
alter table gapwatch.watchlists enable row level security;
alter table gapwatch.devices enable row level security;
alter table gapwatch.alert_memory enable row level security;
-- No policies: only the Edge Function, connecting as the database owner, reads or writes.
