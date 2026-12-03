# eFoot Cup — PWA de gestion de compétitions eFootball

L'organisateur crée la compétition, inscrit les joueurs par numéro de téléphone, fixe les règles et les horaires. L'app fait le tirage et le calendrier, puis tient à jour les classements, le tableau et les statistiques à chaque résultat saisi. Les participants se connectent avec leur seul numéro pour consulter.

**Production : React (Vercel) + Supabase uniquement.** La PWA est servie par Vercel ; l'API est une Edge Function Supabase (`api`), la base est le PostgreSQL de Supabase, le temps réel passe par Supabase Realtime, les images par Supabase Storage et les tâches planifiées par pg_cron. Voir [Déploiement](#déploiement-vercel--supabase).

## Démarrage (développement)

Prérequis : Node 20+ et Docker Desktop (base PostgreSQL locale). Le même code d'API tourne en local sous Node et en production dans l'Edge Function.

```bash
npm install
npm run db:up        # PostgreSQL 16 dans Docker (port 5433)
npm run dev          # API http://localhost:3001 + PWA http://localhost:5173
```

Les migrations s'appliquent automatiquement au démarrage de l'API.

Pour charger des données de démo, lancez `npm run seed` pendant que l'API tourne. Le script crée et joue entièrement une coupe, puis crée une compétition « groupes + phase finale ».

- Organisateur : `07 00 00 00 01` (Côte d'Ivoire), code organisateur `1234`
- Joueurs : `07 00 00 00 10` à `07 00 00 00 19`

Autres commandes :

| Commande | Rôle |
|---|---|
| `npm test` | Tests du moteur (tirage, calendrier, classements, tableau) |
| `npm run typecheck` | Vérification TypeScript de tout le dépôt |
| `npm run db:reset` | Base de données vidée |
| `npm run build:edge` | Compile l'API en un seul fichier pour l'Edge Function (`supabase/functions/api/index.js`) |
| `npm run deploy:db` | Applique les migrations sur le projet Supabase relié |
| `npm run deploy:api` | Compile et déploie l'Edge Function `api` |

## Organisation

```
packages/engine/   Moteurs purs, sans dépendance Node : tirage à graine, appariements (cercle, groupes, tableau avec exempts),
                   planification (créneaux, intervalle, max/jour, simultanéité), classements et départages, stats, téléphones (E.164),
                   paramètres (schéma Zod), types partagés client/serveur.
apps/api/          API (routes sur Request/Response standard, pilote postgres.js) : sessions, PIN organisateur, opérations serveur
                   (§9.1), Web Push, tâches planifiées, journal. Deux points d'entrée : src/server.ts (Node, développement :
                   SSE, images sur disque, cron interne) et src/edge.ts (Edge Function Supabase, compilée par build:edge).
apps/web/          PWA React 19 + Vite + Tailwind 4 : installable, hors ligne (cache IndexedDB + service worker), file d'envoi
                   des résultats hors ligne, notifications push, partage WhatsApp en image.
supabase/migrations/  Schéma SQL ; fichiers « @supabase-only » : sécurité (RLS, bucket Storage) et planification pg_cron.
supabase/config.toml  Edge Function `api` (vérification JWT Supabase désactivée : l'app vérifie son propre jeton).
```

## Choix faits par rapport au cahier des charges

- **Code PIN organisateur obligatoire (4 à 6 chiffres).** Le numéro seul suffit pour consulter. Toute écriture (création, saisie, correction, forfait…) exige un déverrouillage par PIN, valable 12 h sur l'appareil. Raison : dans un groupe WhatsApp, tout le monde connaît le numéro de l'organisateur.
- **Fuseau horaire par compétition.** Les horaires de jeu sont définis dans ce fuseau ; les joueurs voient les heures dans le fuseau de leur téléphone.
- **Forfaits.**
  - Les buts de forfait (3-0) comptent au classement (BP/BC/Diff) mais pas dans les stats individuelles.
  - Un double forfait donne une défaite aux deux joueurs.
  - En coupe, un double forfait ne qualifie personne : l'adversaire suivant passe directement.
- **Confrontations directes.** Elles sont calculées en mini-classement, uniquement entre les joueurs encore à égalité à ce stade.
- **Phase finale après les groupes.**
  - Les 1ers de groupe sont têtes de série, puis les 2es, etc.
  - Deux joueurs du même groupe sont évités au premier tour quand c'est possible.
  - Si une correction change les qualifiés alors que la phase finale a commencé, l'app demande confirmation avant d'effacer ses résultats.
- **Corrections en coupe.** Si une correction modifie un tour suivant déjà joué, l'app bloque et demande confirmation.
- **Annulation.** Un bouton annule la dernière modification de résultat. Une saisie peut aussi être annulée pendant 5 s depuis le message de confirmation.
- **Invitation WhatsApp en V1.** Le lien d'invitation est disponible dès la première version, car sans lui les joueurs n'ouvrent jamais l'app et ne reçoivent donc pas de push.
- **Fonctions de V2 déjà incluses** parce qu'elles coûtaient peu : format championnat puis play-offs, têtes de série, duplication de saison, retraits de points.

## Déploiement (Vercel + Supabase)

Prérequis : un projet Supabase, un compte Vercel relié au dépôt GitHub, et la [CLI Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started) (`scoop install supabase` sous Windows, `brew install supabase/tap/supabase` sous macOS).

### 1. Supabase

```bash
supabase login
supabase link --project-ref <ref>          # <ref> : identifiant du projet (URL https://<ref>.supabase.co)
npm run deploy:db                          # schéma, sécurité (RLS), bucket « uploads », pg_cron
supabase secrets set JWT_SECRET=<longue-clé-aléatoire> CRON_SECRET=<autre-clé-aléatoire>   DEFAULT_COUNTRY=CI VAPID_SUBJECT=mailto:<ton-adresse>
npm run deploy:api                         # Edge Function « api »
```

Puis dans **SQL Editor**, une seule fois, pour que pg_cron sache appeler la fonction :

```sql
select vault.create_secret('https://<ref>.supabase.co/functions/v1', 'efoot_api_url');
select vault.create_secret('<même valeur que CRON_SECRET>', 'efoot_cron_secret');
```

Vérification : `https://<ref>.supabase.co/functions/v1/api/health` doit répondre `{"ok":true,…}`.

Secrets de l'Edge Function :

| Secret | Valeur |
|---|---|
| `JWT_SECRET` | clé aléatoire longue (`openssl rand -hex 32`) — obligatoire, signe les sessions |
| `CRON_SECRET` | autre clé aléatoire — protège `/api/cron`, identique au secret Vault `efoot_cron_secret` |
| `DEFAULT_COUNTRY` | pays des numéros saisis sans indicatif (`CI`, `SN`…) |
| `VAPID_SUBJECT` | `mailto:` de contact exigé par Web Push |
| `PIN_SESSION_HOURS` | facultatif, 12 par défaut |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | facultatifs : générées et stockées en base sinon |
| `DATABASE_URL` | facultatif : `SUPABASE_DB_URL` est fourni automatiquement |

`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` et `SUPABASE_DB_URL` sont fournis par Supabase.

### 2. Vercel

Importer le dépôt ; `vercel.json` fixe déjà la commande de build et le dossier `apps/web/dist`. Variables d'environnement (Production) :

| Variable | Valeur |
|---|---|
| `VITE_API_URL` | `https://<ref>.supabase.co/functions/v1` |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | clé publique `anon` / `publishable` (jamais `service_role`) |

La clé publique ne donne accès à aucune table : RLS est activé sans politique et les droits des rôles `anon`/`authenticated` sont retirés. Elle sert uniquement à s'abonner aux canaux Realtime, qui ne transportent aucune donnée (seulement « cette compétition a changé »).

## Back-office (administrateur)

Accessible depuis **Profil → Back-office** (ou `/admin`), uniquement pour un compte administrateur, après saisie de son code :

- **Vue d'ensemble** : utilisateurs, compétitions, matchs, résultats en attente.
- **Utilisateurs** : recherche par pseudo ou numéro ; bloquer / débloquer (le compte perd sa session et ne peut plus se connecter), réinitialiser le code organisateur, nommer ou retirer un administrateur.
- **Compétitions** : recherche ; suspendre / réactiver (invisible pour les joueurs, l'organisateur ne peut plus la modifier), supprimer définitivement.
- **Résultats** : derniers résultats, résultats en attente, matchs à venir, toutes compétitions confondues.
- **Journal** : toutes les actions, dont celles des administrateurs.

Nommer le premier administrateur (SQL Editor) :

```sql
update users set is_admin = true where phone = '+225XXXXXXXXXX';  -- numéro au format international
```

Une mise à jour de la base se fait **avant** de pousser le code qui l'utilise : l'API est déployée automatiquement à chaque push.

## Limites connues

- La limitation des tentatives de connexion est en mémoire, par instance (10 par minute et par IP) : sur Supabase, chaque instance de l'Edge Function compte séparément.
- Pas encore de traduction anglaise (prévue en V2 avec i18next) ni d'ELO entre amis (V2).
