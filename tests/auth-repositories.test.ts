import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashSessionToken, verifySignedSessionToken } from "@xenteck/auth";
import {
  createDrizzleAuthRepository,
  localDemoPassword,
  seedPlatformDemoData,
  type DbClient
} from "@xenteck/db";
import { authenticateWithPassword, registerStaffAccount } from "../apps/web/lib/auth";
import {
  closeIntegrationDb,
  createIntegrationDb,
  getRepositoryTestDatabaseUrl,
  resetIntegrationDb
} from "./helpers/db";

const databaseUrl = getRepositoryTestDatabaseUrl();
if (databaseUrl) {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = databaseUrl;
  process.env.SECURE_INTAKE_DATABASE_URL = databaseUrl;
  process.env.TEST_DATABASE_URL = databaseUrl;
  process.env.SESSION_SECRET = process.env.SESSION_SECRET ?? "s".repeat(32);
  process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY ?? "e".repeat(32);
  process.env.AUDIT_SIGNING_KEY = process.env.AUDIT_SIGNING_KEY ?? "a".repeat(32);
  process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";
  process.env.SECURE_INTAKE_BUCKET = process.env.SECURE_INTAKE_BUCKET ?? "secure-intake-local";
  process.env.SECURE_INTAKE_SIGNING_SECRET =
    process.env.SECURE_INTAKE_SIGNING_SECRET ?? "secure-signing-secret-1234567890";
  process.env.DEMO_MODE = "false";
  process.env.PG_BOSS_SCHEMA = process.env.PG_BOSS_SCHEMA ?? "pgboss";
  process.env.NEXT_PUBLIC_APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? "XenTeck Shield PI";
  process.env.DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE ?? "America/Detroit";
  process.env.DEFAULT_PUBLIC_TENANT_KEY = process.env.DEFAULT_PUBLIC_TENANT_KEY ?? "shield-demo";
  process.env.VOICE_INTAKE_OFFICE_KEY = process.env.VOICE_INTAKE_OFFICE_KEY ?? "atlanta-intake";
}

const describeIfDatabase = databaseUrl ? describe : describe.skip;
let db: DbClient;

beforeEach(async () => {
  db = await createIntegrationDb();
  await resetIntegrationDb(db);
  if (databaseUrl) {
    await seedPlatformDemoData(databaseUrl);
  }
});

afterEach(async () => {
  await closeIntegrationDb();
});

describeIfDatabase("auth repositories", () => {
  it("hydrates a staff user with organization, office, and role context", async () => {
    const authRepository = createDrizzleAuthRepository(db);
    const user = await authRepository.getUserByEmail("intake.manager@example.com");

    expect(user?.email).toBe("intake.manager@example.com");
    expect(user?.organizationId).toBeTruthy();
    expect(user?.officeId).toBeTruthy();
    expect(user?.roles).toEqual(["intake_manager"]);
  });

  it("creates a signed local session from password auth and resolves it back from storage", async () => {
    const request = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        "user-agent": "vitest"
      }
    });
    const result = await authenticateWithPassword(request, {
      email: "intake.manager@example.com",
      password: localDemoPassword
    });

    const rawToken = verifySignedSessionToken(result.cookie.value, process.env.SESSION_SECRET ?? "");
    const authRepository = createDrizzleAuthRepository(db);
    const bundle = rawToken
      ? await authRepository.getSessionBundleByTokenHash(hashSessionToken(rawToken))
      : null;

    expect(result.session.email).toBe("intake.manager@example.com");
    expect(rawToken).toBeTruthy();
    expect(bundle?.user.roles).toEqual(["intake_manager"]);
    expect(bundle?.session.userId).toBe(result.session.userId);
  });

  it("creates a tenant-aware staff account and signs the new user in", async () => {
    const request = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: {
        "user-agent": "vitest"
      }
    });

    const result = await registerStaffAccount(request, {
      firstName: "Taylor",
      lastName: "Stone",
      email: "taylor.stone@example.com",
      password: "TaylorStonePassword!"
    });

    const authRepository = createDrizzleAuthRepository(db);
    const createdUser = await authRepository.getUserByEmail("taylor.stone@example.com");

    expect(result.session.email).toBe("taylor.stone@example.com");
    expect(createdUser?.organizationId).toBeTruthy();
    expect(createdUser?.officeId).toBeTruthy();
    expect(createdUser?.roles).toEqual(["intake_staff"]);
  });
});
