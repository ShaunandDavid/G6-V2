import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";

export type AppSchema = typeof schema;
export type DbClient = NodePgDatabase<AppSchema>;
export type DbTransaction = Parameters<
  Parameters<DbClient["transaction"]>[0]
>[0];
export type DbExecutor = DbClient | DbTransaction;

export type DbConnectionOptions = {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
};

type DbConnection = {
  db: DbClient;
  pool: Pool;
};

const connectionCache = new Map<string, DbConnection>();

function parsePositiveInteger(
  value: string | undefined,
  fallback: number,
): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getDefaultPoolConfig(): Required<DbConnectionOptions> {
  const productionDefaults = process.env.NODE_ENV === "production";
  return {
    max: parsePositiveInteger(
      process.env.DATABASE_POOL_MAX,
      productionDefaults ? 1 : 10,
    ),
    idleTimeoutMillis: parsePositiveInteger(
      process.env.DATABASE_IDLE_TIMEOUT_MS,
      10_000,
    ),
    connectionTimeoutMillis: parsePositiveInteger(
      process.env.DATABASE_CONNECTION_TIMEOUT_MS,
      5_000,
    ),
  };
}

function createPoolConfig(
  connectionString: string,
  options: DbConnectionOptions = {},
): PoolConfig {
  const defaults = getDefaultPoolConfig();
  return {
    connectionString,
    keepAlive: true,
    max: options.max ?? defaults.max,
    idleTimeoutMillis: options.idleTimeoutMillis ?? defaults.idleTimeoutMillis,
    connectionTimeoutMillis:
      options.connectionTimeoutMillis ?? defaults.connectionTimeoutMillis,
  };
}

export function createDbConnection(
  connectionString: string,
  options: DbConnectionOptions = {},
): DbConnection {
  const pool = new Pool(createPoolConfig(connectionString, options));
  const db = drizzle({ client: pool, schema });
  return { db, pool };
}

export function createDbClient(connectionString: string): DbClient {
  return createDbConnection(connectionString).db;
}

export function getDbConnection(connectionString: string): DbConnection {
  const existing = connectionCache.get(connectionString);
  if (existing) {
    return existing;
  }

  const created = createDbConnection(connectionString);
  connectionCache.set(connectionString, created);
  return created;
}

export function getDbClient(connectionString: string): DbClient {
  return getDbConnection(connectionString).db;
}

export async function withDbTransaction<T>(
  db: DbClient,
  handler: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => handler(tx));
}

export async function closeDbConnections(): Promise<void> {
  const pools = [...connectionCache.values()].map((entry) => entry.pool);
  connectionCache.clear();
  await Promise.all(pools.map((pool) => pool.end()));
}
