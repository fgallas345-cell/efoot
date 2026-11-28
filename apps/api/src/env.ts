/**
 * Configuration lue dans les variables d'environnement.
 * - Développement (Node) : `.env` à la racine, chargé par `load-env.ts` avant ce module.
 * - Supabase (Edge Function) : secrets du projet (`supabase secrets set …`) ; SUPABASE_URL,
 *   SUPABASE_SERVICE_ROLE_KEY et SUPABASE_DB_URL sont fournis automatiquement par Supabase.
 */
const g = globalThis as any;
const e: Record<string, string | undefined> = g.Deno?.env?.toObject?.() ?? g.process?.env ?? {};

const isProd = e.NODE_ENV === 'production' || !!e.SUPABASE_URL;

export const env = {
  isProd,
  port: Number(e.PORT ?? 3001),
  databaseUrl: (e.DATABASE_URL ?? e.SUPABASE_DB_URL ?? 'postgres://efoot:efoot@localhost:5433/efoot') as string,
  /** Edge Functions : peu de connexions par instance */
  dbPoolSize: Number(e.DB_POOL_SIZE ?? (e.SUPABASE_URL ? 3 : 10)),
  jwtSecret: (e.JWT_SECRET ?? 'dev-secret-change-me') as string,
  sessionDays: 90,
  /** Durée de validité du déverrouillage organisateur (PIN) */
  pinSessionHours: Number(e.PIN_SESSION_HOURS ?? 12),
  /** Développement : dossier des images ; avec Supabase : bucket Storage `uploads` */
  uploadDir: (e.UPLOAD_DIR ?? '') as string,
  vapidSubject: (e.VAPID_SUBJECT ?? 'mailto:admin@example.com') as string,
  vapidPublicKey: e.VAPID_PUBLIC_KEY as string | undefined,
  vapidPrivateKey: e.VAPID_PRIVATE_KEY as string | undefined,
  cronEnabled: e.CRON !== '0',
  /** Secret attendu par POST /api/cron (appelé par pg_cron sur Supabase) */
  cronSecret: (e.CRON_SECRET ?? '') as string,
  defaultCountry: (e.DEFAULT_COUNTRY ?? 'CI') as 'CI',
  supabaseUrl: (e.SUPABASE_URL ?? '') as string,
  supabaseServiceKey: (e.SUPABASE_SERVICE_ROLE_KEY ?? '') as string,
};

export const onSupabase = !!(env.supabaseUrl && env.supabaseServiceKey);

if (isProd && env.jwtSecret === 'dev-secret-change-me') {
  throw new Error('JWT_SECRET doit être défini en production');
}
