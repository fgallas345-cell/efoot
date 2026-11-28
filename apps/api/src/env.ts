import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const API_ROOT = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(API_ROOT, '../..');

config({ path: path.join(REPO_ROOT, '.env') });

const isProd = process.env.NODE_ENV === 'production';

export const env = {
  isProd,
  port: Number(process.env.PORT ?? 3001),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://efoot:efoot@localhost:5433/efoot',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  sessionDays: 90,
  /** Durée de validité du déverrouillage organisateur (PIN) */
  pinSessionHours: Number(process.env.PIN_SESSION_HOURS ?? 12),
  uploadDir: process.env.UPLOAD_DIR ?? path.join(API_ROOT, 'uploads'),
  serveWeb: process.env.SERVE_WEB === '1',
  webDist: path.join(REPO_ROOT, 'apps/web/dist'),
  migrationsDir: path.join(REPO_ROOT, 'supabase/migrations'),
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
  cronEnabled: process.env.CRON !== '0',
  defaultCountry: (process.env.DEFAULT_COUNTRY ?? 'CI') as 'CI',
};

if (isProd && env.jwtSecret === 'dev-secret-change-me') {
  throw new Error('JWT_SECRET doit être défini en production');
}
