import { resolve } from "node:path";
import { getAppEnv } from "@xenteck/config";
import { closeDbConnections, getDbClient } from "@xenteck/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";

async function main() {
  const env = getAppEnv();
  const db = getDbClient(env.DATABASE_URL);

  await migrate(db, {
    migrationsFolder: resolve(process.cwd(), "packages/db/drizzle")
  });

  console.log("Applied Drizzle migrations to PostgreSQL.");
}

main().catch(async (error) => {
  await closeDbConnections();
  console.error(error);
  process.exit(1);
}).finally(async () => {
  await closeDbConnections();
});
