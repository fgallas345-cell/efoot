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
