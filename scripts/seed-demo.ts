import { getAppEnv } from "@xenteck/config";
import {
  closeDbConnections,
  getRuntimeSnapshotPath,
  resetRuntimeSnapshot,
  seedPlatformDemoData
} from "@xenteck/db";

async function main() {
  const env = getAppEnv();
  const seeded = await seedPlatformDemoData(env.DATABASE_URL);
  const snapshot = await resetRuntimeSnapshot();

  console.log(`Seeded PostgreSQL with ${seeded.leads} leads, ${seeded.calls} calls, and ${seeded.triageAssessments} triage assessments.`);
  console.log(`Refreshed explicit demo fallback snapshot at ${getRuntimeSnapshotPath()}.`);
  console.log(`Fallback snapshot contains ${snapshot.leads.length} leads and ${snapshot.calls.length} calls.`);

  await closeDbConnections();
}

main().catch(async (error) => {
  await closeDbConnections();
  console.error(error);
  process.exit(1);
});
