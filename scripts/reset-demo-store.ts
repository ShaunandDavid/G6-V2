import {
  getRuntimeSnapshotPath,
  resetRuntimeSnapshot
} from "@xenteck/db";

async function main() {
  const snapshot = await resetRuntimeSnapshot();
  console.log(`Reset demo snapshot at ${getRuntimeSnapshotPath()}.`);
  console.log(`Snapshot now contains ${snapshot.leads.length} leads and ${snapshot.calls.length} calls.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
