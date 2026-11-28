-- Schéma initial. SQL PostgreSQL standard, compatible Supabase (supabase db push).
-- Lors du passage à Supabase : activer RLS (voir 20261127000100_rls.sql) et relier users.id à auth.users.

create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  phone text unique,                       -- E.164 ; null après suppression du compte
  pseudo text not null,
  pin_hash text,                           -- code organisateur (obligatoire pour écrire)
  avatar_url text,
  efootball_id text,
  platform text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists competitions (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references users(id),
  name text not null,
  slug text not null unique,
  season text,
  logo_url text,
  format text not null check (format in ('league','knockout','groups_knockout','league_playoff')),
  visibility text not null default 'private' check (visibility in ('private','public')),
  status text not null default 'draft' check (status in ('draft','published','finished','archived')),
  settings jsonb not null default '{}'::jsonb,
  consent boolean not null default false,  -- l'organisateur a l'accord des joueurs pour leurs numéros
  draw_seed text,
  draw_preview jsonb,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  finished_at timestamptz
);
create index if not exists competitions_organizer_idx on competitions(organizer_id);

create table if not exists participants (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  display_name text not null,
  phone text,
  seed int,
  status text not null default 'active' check (status in ('active','eliminated','withdrawn')),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists participants_competition_idx on participants(competition_id);
create index if not exists participants_phone_idx on participants(phone);
create index if not exists participants_user_idx on participants(user_id);
create unique index if not exists participants_comp_phone_uniq on participants(competition_id, phone) where phone is not null;

create table if not exists phases (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  idx int not null,
  type text not null check (type in ('league','groups','knockout')),
  status text not null default 'pending' check (status in ('pending','active','done')),
  settings jsonb not null default '{}'::jsonb,
  unique (competition_id, idx)
);

create table if not exists matches (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  phase_id uuid not null references phases(id) on delete cascade,
  group_label text,
  round int not null,
  round_name text,
  tie int,
  leg int not null default 1,
  home_id uuid references participants(id),
  away_id uuid references participants(id),
  scheduled_at timestamptz,
  status text not null default 'scheduled'
    check (status in ('scheduled','awaiting_result','played','forfeit','postponed','cancelled')),
  home_score int,
  away_score int,
  home_et int,
  away_et int,
  home_pens int,
  away_pens int,
  forfeit_type text check (forfeit_type in ('home','away','double')),
  screenshot_url text,
  conflict boolean not null default false,
  conflict_notes text[] not null default '{}',
  entered_by uuid references users(id),
  entered_at timestamptz,
  reminded_day boolean not null default false,
  reminded_hour boolean not null default false,
  alerted_awaiting boolean not null default false,
  alerted_timeout boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists matches_competition_idx on matches(competition_id);
create index if not exists matches_scheduled_idx on matches(scheduled_at);
create index if not exists matches_home_idx on matches(home_id);
create index if not exists matches_away_idx on matches(away_id);
create index if not exists matches_status_idx on matches(status);

create table if not exists point_adjustments (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  points int not null,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists awards (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  type text not null,
  label text not null
);

-- Journal : ajout seul
create table if not exists audit_logs (
  id bigserial primary key,
  competition_id uuid references competitions(id) on delete cascade,
  actor_id uuid references users(id) on delete set null,
  entity text not null,
  entity_id text not null,
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_competition_idx on audit_logs(competition_id, created_at desc);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  url text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications(user_id, created_at desc);

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table if not exists app_config (
  key text primary key,
  value jsonb not null
);
