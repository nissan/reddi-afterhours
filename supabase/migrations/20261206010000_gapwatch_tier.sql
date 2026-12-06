-- Scan tiers (#9): Seeker Genesis Token holders get a 1-minute board.
alter table gapwatch.watchlists
  add column if not exists tier text not null default 'standard' check (tier in ('standard', 'genesis'));
