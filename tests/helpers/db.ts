import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  closeDbConnections,
  createDbClient,
  type DbClient
} from "@xenteck/db";

const resetSql = `
TRUNCATE TABLE
  audit.audit_events,
  secure_intake.signatures,
  secure_intake.document_requests,
  secure_intake.documents,
  secure_intake.intake_packets,
  app.webhook_deliveries,
  app.outbound_templates,
  app.feature_flags,
  app.incidents,
  app.auth_sessions,
  app.workflow_events,
  app.workflow_runs,
  app.tasks,
  app.appointments,
  app.triage_assessments,
  app.intake_assignments,
  app.attribution_touches,
  app.form_submissions,
  app.message_events,
  app.call_events,
  app.voice_intake_sessions,
  app.lead_contacts,
  app.leads,
  app.admin_settings,
  app.campaigns,
  app.lead_sources,
  app.user_credentials,
  app.user_roles,
  app.permissions,
  app.roles,
  app.users,
  app.offices,
  app.organizations
RESTART IDENTITY CASCADE
`;

let envLoaded = false;
let migrationsApplied = false;

function findEnvironmentFile(fileName: string): string | undefined {
  let currentDirectory = process.cwd();

  while (true) {
    const candidatePath = resolve(currentDirectory, fileName);
    if (existsSync(candidatePath)) {
      return candidatePath;
    }

    const parentDirectory = dirname(currentDirectory);
    if (parentDirectory === currentDirectory) {
      return undefined;
    }

    currentDirectory = parentDirectory;
  }
}

function ensureEnvLoaded() {
  if (envLoaded) {
    return;
  }

  envLoaded = true;
  for (const fileName of [".env.test", ".env", ".env.local"]) {
    const filePath = findEnvironmentFile(fileName);
    if (!filePath) {
      continue;
    }

    try {
      process.loadEnvFile?.(filePath);
    } catch {}
  }
}

export function getRepositoryTestDatabaseUrl(): string | undefined {
  ensureEnvLoaded();
  return process.env.TEST_DATABASE_URL;
}

export async function createIntegrationDb(): Promise<DbClient> {
  const databaseUrl = getRepositoryTestDatabaseUrl();
  if (!databaseUrl) {
    throw new Error("TEST_DATABASE_URL is required for repository integration tests");
  }

  const db = createDbClient(databaseUrl);
  await db.execute(sql`select 1`);
  if (!migrationsApplied) {
    await migrate(db, {
      migrationsFolder: resolve(process.cwd(), "packages/db/drizzle")
    });
    migrationsApplied = true;
  }
  return db;
}

export async function resetIntegrationDb(db: DbClient): Promise<void> {
  await db.execute(sql.raw(resetSql));
}

export async function closeIntegrationDb(): Promise<void> {
  await closeDbConnections();
}
