import fs from 'node:fs';
import path from 'node:path';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { isRealEnvValue, SetupRequiredError } from '../config/env.ts';

let pool: Pool | null = null;
let supabaseAdmin: SupabaseClient | null = null;
let schemaInitialized = false;
let lastPostgresError: string | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (supabaseAdmin) return supabaseAdmin;
  if (
    isRealEnvValue(process.env.SUPABASE_URL) &&
    isRealEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY)
  ) {
    supabaseAdmin = createClient(
      process.env.SUPABASE_URL.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY.trim(),
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    return supabaseAdmin;
  }
  return null;
}

export function getPostgresPool(): Pool {
  if (!isRealEnvValue(process.env.DATABASE_URL)) {
    throw new SetupRequiredError(
      'Supabase PostgreSQL',
      'Setup Required — Supabase PostgreSQL (DATABASE_URL) is not configured.'
    );
  }
  if (!pool) {
    const connStr = process.env.DATABASE_URL.trim();
    const useSsl = !connStr.includes('localhost') && !connStr.includes('127.0.0.1');
    pool = new Pool({
      connectionString: connStr,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });
    pool.on('error', (err) => {
      lastPostgresError = err.message;
      console.error('[PostgreSQL Pool Error]', err.message);
    });
  }
  return pool;
}

export async function ensurePostgresSchema(): Promise<void> {
  if (schemaInitialized) return;
  const pgPool = getPostgresPool();
  const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');
  await pgPool.query(sql);
  schemaInitialized = true;
}

export async function pgQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  await ensurePostgresSchema();
  const pgPool = getPostgresPool();
  return pgPool.query<T>(text, params);
}

export async function pgWithTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  await ensurePostgresSchema();
  const pgPool = getPostgresPool();
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function testPostgresConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  message: string;
}> {
  if (!isRealEnvValue(process.env.DATABASE_URL)) {
    return {
      configured: false,
      connected: false,
      message: 'Setup Required — Set DATABASE_URL (and optionally SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) in server environment.',
    };
  }
  try {
    await ensurePostgresSchema();
    const res = await pgQuery<{ ok: number }>('SELECT 1 AS ok');
    lastPostgresError = null;
    return {
      configured: true,
      connected: res.rows[0]?.ok === 1,
      message: 'Connected to Supabase PostgreSQL (schema verified).',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    lastPostgresError = msg;
    return {
      configured: true,
      connected: false,
      message: `Connection failed: ${msg}`,
    };
  }
}

export function getLastPostgresError(): string | null {
  return lastPostgresError;
}
