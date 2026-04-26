import { sql } from "drizzle-orm";
import type { DbClient } from "@xenteck/db";
import { getAppEnv } from "@xenteck/config";
import { stopQueueProducer } from "../../apps/web/lib/queue";

type QueueRow = {
  name: string;
  data: Record<string, unknown>;
  singletonKey: string | null;
};

export async function listQueuedJobs(db: DbClient, queueName: string): Promise<QueueRow[]> {
  const schema = getAppEnv().PG_BOSS_SCHEMA;
  const result = await db.execute(sql`
    select
      name,
      data,
      singleton_key as "singletonKey"
    from ${sql.raw(`${schema}.job`)}
    where name = ${queueName}
    order by created_on asc
  `);

  const rows = "rows" in result ? (result.rows as QueueRow[]) : [];
  return rows.map((row) => ({
    ...row,
    data:
      row.data && typeof row.data === "object" && !Array.isArray(row.data)
        ? row.data
        : {}
  }));
}

export async function stopQueueForTests() {
  await stopQueueProducer();
}
