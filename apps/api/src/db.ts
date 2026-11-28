import pg from 'pg';
import { env } from './env';

// timestamptz -> chaîne ISO ; int8 -> number
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());
pg.types.setTypeParser(20, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: env.databaseUrl, max: 10 });

export type Db = pg.Pool | pg.PoolClient;

export async function q<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await db.query(sql, params);
  return r.rows as T[];
}

export async function one<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(db, sql, params);
  return rows[0] ?? null;
}

/** Transaction. Les effets de bord (notifications, temps réel) sont exécutés après COMMIT. */
export async function tx<T>(fn: (c: pg.PoolClient, after: (cb: () => unknown) => void) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  const callbacks: (() => unknown)[] = [];
  try {
    await client.query('begin');
    const res = await fn(client, (cb) => callbacks.push(cb));
    await client.query('commit');
    for (const cb of callbacks) {
      try {
        await cb();
      } catch (e) {
        console.error('after-commit callback failed', e);
      }
    }
    return res;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
