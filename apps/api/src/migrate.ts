import { REPO_ROOT } from './load-env';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pool } from './db';

const migrationsDir = path.join(REPO_ROOT, 'supabase/migrations');

/**
 * Développement : applique les migrations de supabase/migrations (sauf celles marquées @supabase-only).
 * Sur Supabase, les migrations s'appliquent avec `supabase db push`.
 */
export async function migrate(): Promise<void> {
  await pool.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  const files = (await fs.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
  const done = new Set((await pool.query('select name from schema_migrations')).rows.map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = await fs.readFile(path.join(migrationsDir, f), 'utf8');
    if (sql.includes('@supabase-only')) {
      await pool.query('insert into schema_migrations(name) values ($1)', [f]);
      continue;
    }
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(sql);
      await client.query('insert into schema_migrations(name) values ($1)', [f]);
      await client.query('commit');
      console.log(`✔ migration ${f}`);
    } catch (e) {
      await client.query('rollback');
      throw new Error(`Migration ${f} échouée : ${(e as Error).message}`);
    } finally {
      client.release();
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  migrate()
    .then(() => pool.end())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
