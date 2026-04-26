import { createDbConnection } from "@xenteck/db";
import { afterEach, describe, expect, it } from "vitest";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

function getPoolOptions(connection: ReturnType<typeof createDbConnection>) {
  return connection.pool.options as {
    max: number;
    idleTimeoutMillis: number;
    connectionTimeoutMillis: number;
  };
}

describe("database connection pool config", () => {
  it("defaults to a small pool in production for serverless database safety", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.DATABASE_POOL_MAX;

    const connection = createDbConnection(
      "postgresql://postgres:postgres@localhost:5432/pisheild",
    );
    const options = getPoolOptions(connection);

    expect(options.max).toBe(1);
    expect(options.idleTimeoutMillis).toBe(10_000);
    expect(options.connectionTimeoutMillis).toBe(5_000);

    await connection.pool.end();
  });

  it("allows the worker host to use explicit pool sizing", async () => {
    process.env.NODE_ENV = "production";
    process.env.DATABASE_POOL_MAX = "5";
    process.env.DATABASE_IDLE_TIMEOUT_MS = "15000";
    process.env.DATABASE_CONNECTION_TIMEOUT_MS = "7000";

    const connection = createDbConnection(
      "postgresql://postgres:postgres@localhost:5432/pisheild",
    );
    const options = getPoolOptions(connection);

    expect(options.max).toBe(5);
    expect(options.idleTimeoutMillis).toBe(15_000);
    expect(options.connectionTimeoutMillis).toBe(7_000);

    await connection.pool.end();
  });
});
