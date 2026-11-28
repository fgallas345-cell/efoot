-- Politiques Row Level Security pour le passage à Supabase.
-- Ce fichier est ignoré par l'API de développement (pas de rôle `authenticated` ni de auth.uid()).
-- Avec Supabase : lectures via PostgREST filtrées par ces politiques ; toutes les écritures
-- passent par des Edge Functions (service role) qui réutilisent @efoot/engine.
--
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

create or replace function can_read_competition(c competitions) returns boolean
language sql stable security definer as $$
  select c.visibility = 'public'
      or c.organizer_id = auth.uid()
      or exists (select 1 from participants p where p.competition_id = c.id and p.user_id = auth.uid());
$$;

create policy competitions_read on competitions for select using (can_read_competition(competitions));
create policy phases_read on phases for select using (
  exists (select 1 from competitions c where c.id = phases.competition_id and can_read_competition(c)));
create policy matches_read on matches for select using (
  exists (select 1 from competitions c where c.id = matches.competition_id and can_read_competition(c)));
create policy awards_read on awards for select using (
  exists (select 1 from competitions c where c.id = awards.competition_id and can_read_competition(c)));
create policy adjustments_read on point_adjustments for select using (
  exists (select 1 from competitions c where c.id = point_adjustments.competition_id and can_read_competition(c)));
create policy audit_read on audit_logs for select using (
  exists (select 1 from competitions c where c.id = audit_logs.competition_id and c.organizer_id = auth.uid()));
create policy notifications_own on notifications for select using (user_id = auth.uid());
create policy push_own on push_subscriptions for all using (user_id = auth.uid());
create policy users_self on users for select using (id = auth.uid());

-- Les numéros ne sont jamais exposés aux autres participants : lecture des participants via une vue sans téléphone.
create policy participants_org on participants for select using (
  exists (select 1 from competitions c where c.id = participants.competition_id and c.organizer_id = auth.uid()));
create or replace view participants_public with (security_invoker = false) as
  select p.id, p.competition_id, p.user_id, p.display_name, p.seed, p.status, p.position
  from participants p join competitions c on c.id = p.competition_id
  where can_read_competition(c);
