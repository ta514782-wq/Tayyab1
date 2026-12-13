import pg, { type Pool as PoolInstance, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

const { Pool } = pg;

let pool: PoolInstance | null = null;
let lastUrl: string | undefined = undefined;

function shouldUseSsl(connectionString: string): boolean {
  const lower = connectionString.toLowerCase();
  if (lower.includes('sslmode=disable')) return false;
  if (
    lower.includes('neon.tech') ||
    lower.includes('sslmode=require') ||
    lower.includes('sslmode=verify') ||
    lower.includes('supabase') ||
    lower.includes('amazonaws.com')
  ) {
    return true;
  }
  return !lower.includes('localhost') && !lower.includes('127.0.0.1');
}

function getDatabaseUrl(): string | undefined {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.NEON_DATABASE_URL,
    process.env.STORAGE_DATABASE_URL,
    process.env.STORAGE_POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL_NON_POOLING,
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

export function isDbConfigured(): boolean {
  return Boolean(getDatabaseUrl());
}

export function getPool(): PoolInstance {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error(
      'DATABASE_URL environment variable is not configured. Set your Neon PostgreSQL connection string in Vercel Project Settings → Environment Variables (or server Secrets) and redeploy.'
    );
  }

  if (!pool || lastUrl !== url) {
    if (pool) {
      pool.end().catch(() => {});
    }
    pool = new Pool({
      connectionString: url,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: shouldUseSsl(url) ? { rejectUnauthorized: false } : undefined,
    });
    lastUrl = url;
  }

  return pool;
}

export async function dbQuery<T extends QueryResultRow = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  const p = getPool();
  return p.query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  options?: { readOnly?: boolean; statementTimeoutMs?: number }
): Promise<T> {
  const p = getPool();
  const client = await p.connect();
  try {
    await client.query(options?.readOnly ? 'BEGIN READ ONLY' : 'BEGIN');
    if (options?.statementTimeoutMs) {
      const timeout = Math.max(500, Math.min(30000, Math.floor(options.statementTimeoutMs)));
      await client.query(`SET LOCAL statement_timeout = '${timeout}ms'`);
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors after failed connection
    }
    throw err;
  } finally {
    client.release();
  }
}

export interface DbHealthResult {
  configured: boolean;
  connected: boolean;
  database: string | null;
  serverVersion: string | null;
  latencyMs: number | null;
  tableCount: number;
  hasFnPlaceSale: boolean;
  error: string | null;
}

export async function getDbHealth(): Promise<DbHealthResult> {
  if (!isDbConfigured()) {
    return {
      configured: false,
      connected: false,
      database: null,
      serverVersion: null,
      latencyMs: null,
      tableCount: 0,
      hasFnPlaceSale: false,
      error:
        'DATABASE_URL is not configured in server environment variables. In Vercel, add DATABASE_URL (and JWT_SECRET) under Project Settings → Environment Variables, then redeploy.',
    };
  }

  const start = Date.now();
  try {
    const infoRes = await dbQuery<{
      db_name: string;
      pg_version: string;
      table_count: string;
      has_fn: boolean;
    }>(`
      SELECT
        current_database() AS db_name,
        version() AS pg_version,
        (
          SELECT COUNT(*)::text
          FROM information_schema.tables
          WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        ) AS table_count,
        EXISTS (
          SELECT 1
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND p.proname = 'fn_place_sale'
        ) AS has_fn
    `);
    const row = infoRes.rows[0];
    return {
      configured: true,
      connected: true,
      database: row?.db_name ?? null,
      serverVersion: row?.pg_version ?? null,
      latencyMs: Date.now() - start,
      tableCount: Number(row?.table_count ?? 0),
      hasFnPlaceSale: Boolean(row?.has_fn),
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      database: null,
      serverVersion: null,
      latencyMs: Date.now() - start,
      tableCount: 0,
      hasFnPlaceSale: false,
      error: err instanceof Error ? err.message : 'Unable to connect to PostgreSQL database.',
    };
  }
}
