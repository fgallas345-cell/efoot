import postgres from 'postgres';
import { env } from './env';

/**
 * Accès PostgreSQL via postgres.js (fonctionne sous Node et dans les Edge Functions Supabase / Deno).
 * Une petite façade reprend l'interface de `pg` (`query` → `{ rows }`, `connect` → client + `release`)
 * pour que le reste du code ne dépende pas du pilote.
 *
 * Comme avec `pg` : tableaux → littéral PostgreSQL, objets → JSON, dates → ISO ; le JSON déjà
 * sérialisé (`JSON.stringify(...)`) est transmis tel quel, sans second encodage.
 * Résultats : timestamptz → chaîne ISO, int8 → number.
 */

export interface QueryResult<T = any> {
  rows: T[];
  rowCount: number;
}
export interface DbClient {
  query<T = any>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}
export interface PoolLike extends DbClient {
  connect(): Promise<DbClient & { release(): void }>;
  end(): Promise<void>;
}

const toIso = (v: string) => new Date(v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString();

function arrayLiteral(a: unknown[]): string {
  const items = a.map((v) => {
    if (v === null || v === undefined) return 'NULL';
    if (Array.isArray(v)) return arrayLiteral(v);
    const s = v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  });
  return `{${items.join(',')}}`;
}

function prepareValue(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean' || typeof v === 'number') return v;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return arrayLiteral(v);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

let sql: postgres.Sql | null = null;
function getSql(): postgres.Sql {
  if (!sql) {
    sql = postgres(env.databaseUrl, {
      max: env.dbPoolSize,
      prepare: false, // compatible avec le pooler Supabase (mode transaction)
      onnotice: () => {},
      types: {
        int8: { to: 20, from: [20], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
        tstz: { to: 1184, from: [1184], serialize: (x: unknown) => String(x), parse: toIso },
        json: {
          to: 3802,
          from: [114, 3802],
          serialize: (x: unknown) => (typeof x === 'string' ? x : JSON.stringify(x)),
          parse: (x: string) => JSON.parse(x),
        },
      },
    });
  }
  return sql;
}

async function run<T>(s: postgres.Sql | postgres.ReservedSql, text: string, params: unknown[] = []): Promise<QueryResult<T>> {
  const res = params.length ? await s.unsafe(text, params.map(prepareValue) as any[]) : await s.unsafe(text);
  const rows = Array.from(res as unknown as T[]);
  return { rows, rowCount: (res as any).count ?? rows.length };
}

export const pool: PoolLike = {
  query: (text, params) => run(getSql(), text, params),
  async connect() {
    const r = await getSql().reserve();
    return { query: (text, params) => run(r, text, params), release: () => r.release() };
  },
  async end() {
    if (sql) await sql.end({ timeout: 5 });
    sql = null;
  },
};

export type Db = DbClient;

export async function q<T = any>(db: Db, text: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(text, params)).rows;
}

export async function one<T = any>(db: Db, text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(db, text, params);
  return rows[0] ?? null;
}

/** Transaction. Les effets de bord (notifications, temps réel) sont exécutés après COMMIT. */
export async function tx<T>(fn: (c: DbClient, after: (cb: () => unknown) => void) => Promise<T>): Promise<T> {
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
