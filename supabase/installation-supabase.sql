-- ============================================================================
-- INSTALLATION COMPLÈTE DE LA BASE SUPABASE (à coller en une fois dans SQL Editor)
-- Fichier généré à partir de supabase/migrations/ — peut être relancé sans risque.
-- ============================================================================

-- ----- migrations/20261127000000_init.sql -----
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

-- ----- migrations/20261127000100_rls.sql -----
-- Sécurité sur Supabase.
--
-- Toutes les lectures et écritures passent par l'Edge Function `api`, qui se connecte à la base avec le
-- rôle propriétaire (non soumis à RLS) et vérifie elle-même les droits (organisateur, participant, visiteur).
-- L'API publique de Supabase (PostgREST, clé anon) ne doit donc donner accès à RIEN :
-- RLS activé sans aucune politique + privilèges retirés aux rôles `anon` et `authenticated`.
-- (Les numéros de téléphone ne sont ainsi jamais lisibles avec la clé publique.)
--
-- Ce fichier est ignoré par l'API de développement (rôles Supabase absents en local).
-- @supabase-only

alter table users enable row level security;
alter table competitions enable row level security;
alter table participants enable row level security;
alter table phases enable row level security;
alter table matches enable row level security;
alter table point_adjustments enable row level security;
alter table awards enable row level security;
alter table audit_logs enable row level security;
alter table notifications enable row level security;
alter table push_subscriptions enable row level security;
alter table app_config enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- Images (logos, captures justificatives) : bucket public en lecture, écriture par l'Edge Function seulement.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uploads', 'uploads', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ----- migrations/20261128000000_cron.sql -----
-- Tâches planifiées sur Supabase : chaque minute, pg_cron appelle l'Edge Function `api` (POST /api/cron).
-- Rappels « match dans 1 h / demain », passage en « attente de résultat », alertes et forfaits automatiques.
--
-- L'adresse et le secret sont lus dans Supabase Vault (rien n'est écrit en dur dans le dépôt).
-- À créer une fois dans le SQL Editor (voir README) :
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1', 'efoot_api_url');
--   select vault.create_secret('<même valeur que le secret CRON_SECRET de la fonction>', 'efoot_cron_secret');
--
-- @supabase-only

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'efoot-cron',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'efoot_api_url') || '/api/cron',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'efoot_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'efoot_api_url');
  $job$
);

-- ----- migrations/20261203000000_admin.sql -----
-- Back-office : rôle administrateur, blocage des comptes et suspension des compétitions.
-- Le premier administrateur est désigné à la main (voir README) :
--   update users set is_admin = true where phone = '+225XXXXXXXXXX';

alter table users add column if not exists is_admin boolean not null default false;
alter table users add column if not exists blocked_at timestamptz;
alter table users add column if not exists blocked_reason text;

alter table competitions add column if not exists blocked_at timestamptz;
alter table competitions add column if not exists blocked_reason text;

create index if not exists users_created_idx on users(created_at desc);
create index if not exists competitions_created_idx on competitions(created_at desc);
create index if not exists audit_created_idx on audit_logs(created_at desc);

-- ----- Vérification -----
select
  case when (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('users','competitions','matches')) = 3 then 'OK' else 'MANQUANT' end as tables,
  case when exists (select 1 from storage.buckets where id = 'uploads') then 'OK' else 'MANQUANT' end as images,
  case when exists (select 1 from cron.job where jobname = 'efoot-cron') then 'OK' else 'MANQUANT' end as rappels,
  case when exists (select 1 from information_schema.columns where table_name = 'users' and column_name = 'is_admin') then 'OK' else 'MANQUANT' end as back_office;
