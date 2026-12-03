-- ============================================================================
-- MISE À JOUR « BACK-OFFICE » (à coller en une fois dans SQL Editor, AVANT de déployer)
-- Peut être relancé sans risque.
-- ============================================================================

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
select case when exists (select 1 from information_schema.columns where table_name = 'users' and column_name = 'is_admin') then 'OK' else 'MANQUANT' end as back_office;
