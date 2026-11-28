# eFoot Cup — PWA de gestion de compétitions eFootball

L'organisateur crée la compétition, inscrit les joueurs par numéro de téléphone, fixe les règles et les horaires. L'app fait le tirage et le calendrier, puis tient à jour les classements, le tableau et les statistiques à chaque résultat saisi. Les participants se connectent avec leur seul numéro pour consulter.

## Démarrage (développement)

Prérequis : Node 20+ et Docker Desktop.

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
| `docker compose --profile full up --build` | Application complète (API + PWA compilée) sur http://localhost:3001 |

## Organisation

```
packages/engine/   Moteurs purs, sans dépendance Node : tirage à graine, appariements (cercle, groupes, tableau avec exempts),
                   planification (créneaux, intervalle, max/jour, simultanéité), classements et départages, stats, téléphones (E.164),
                   paramètres (schéma Zod), types partagés client/serveur.
apps/api/          API de développement Fastify + PostgreSQL : sessions, PIN organisateur, opérations serveur (§9.1), temps réel SSE,
                   Web Push, tâches planifiées (rappels, attente de résultat, forfaits automatiques), journal.
apps/web/          PWA React 19 + Vite + Tailwind 4 : installable, hors ligne (cache IndexedDB + service worker), file d'envoi
                   des résultats hors ligne, notifications push, partage WhatsApp en image.
supabase/migrations/  Schéma SQL (compatible Supabase) + politiques RLS prêtes pour la migration.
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

## Passage à Supabase

La logique métier est dans `@efoot/engine` (TypeScript pur, importable tel quel dans les Edge Functions Deno). Les étapes :

1. `supabase db push` : les migrations de `supabase/migrations/` s'appliquent, y compris `..._rls.sql`, ignorée par l'API de développement.
2. Réécrire chaque route de `apps/api/src/routes/*` en Edge Function. Les noms suivent le §9.1 : `login`, `generateDraw`, `publishDraw`, `enterResult`, `applyForfeit`… Le code de `apps/api/src/services/competition.ts` se transpose presque tel quel.
3. `login` : une Edge Function qui crée ou retrouve l'utilisateur par numéro, puis émet une session Supabase.
4. Côté PWA, seuls deux fichiers changent :
   - `apps/web/src/lib/api.ts` (lectures via PostgREST, écritures via `supabase.functions.invoke`) ;
   - `apps/web/src/lib/realtime.ts` (`supabase.channel`).
5. Tâches planifiées : `apps/api/src/cron.ts` devient une Edge Function appelée par `pg_cron` toutes les minutes.

## Limites connues

- Le bus temps réel est en mémoire : une seule instance d'API en développement. Supabase Realtime le remplacera.
- La limitation des tentatives de connexion est en mémoire (10 par minute et par IP).
- Pas encore de traduction anglaise (prévue en V2 avec i18next) ni d'ELO entre amis (V2).
