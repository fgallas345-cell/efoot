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
