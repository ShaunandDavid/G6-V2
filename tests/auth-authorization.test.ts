import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildLeadRecord,
  demoIds,
  type PublicLeadIntakeInput
} from "@xenteck/core";
import {
  auditEvents as auditEventsTable,
  createDrizzleRepositories,
  offices,
  organizations,
  seedPlatformDemoData,
  type DbClient
} from "@xenteck/db";
import {
  assignLead,
  getDashboardView,
  getLeadById,
  saveAdminSettings
} from "../apps/web/lib/platform";
import { buildAuthenticatedSession } from "./helpers/auth";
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
}

const describeIfDatabase = databaseUrl ? describe : describe.skip;
let db: DbClient;

async function createScopedLead(input: PublicLeadIntakeInput) {
  const repositories = createDrizzleRepositories(db);
  const lead = buildLeadRecord(input);
  return repositories.leads.createFromIntake({
    lead,
    rawPayload: input
  });
}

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

describeIfDatabase("auth authorization", () => {
  it("limits office-scoped staff to their own office while managers can see cross-office leads", async () => {
    const secondaryOfficeId = crypto.randomUUID();
    await db.insert(offices).values({
      id: secondaryOfficeId,
      organizationId: demoIds.organizationId,
      name: "Savannah Intake",
      publicKey: "savannah-intake",
      acceptsPublicIntake: true,
      isPrimaryPublicIntake: false,
      stateCode: "GA",
      phone: "+19125550000"
    });

    const scopedLead = await createScopedLead({
      organizationId: demoIds.organizationId,
      officeId: secondaryOfficeId,
      firstName: "Office",
      lastName: "Scoped",
      phone: "+19125550123",
      email: "office.scoped@example.com",
      preferredLanguage: "en",
      accidentDate: "2026-03-22",
      accidentType: "slip_and_fall",
      jurisdictionState: "GA",
      injurySeverity: "moderate",
      treatmentStatus: "evaluated",
      liabilityClarity: "mixed",
      insuranceKnowledge: "unknown",
      representationStatus: "unrepresented",
      statuteConcern: false,
      incidentSummary: "Second-office lead for scope verification.",
      consentToText: false,
      consentToEmail: false,
      sourceChannel: "website_form",
      sourceName: "Shield Intake",
      landingPage: "https://shield.local/intake"
    });

    const intakeStaffSession = buildAuthenticatedSession({
      userId: demoIds.intakeStaffUserId,
      email: "intake.staff@example.com",
      firstName: "Morgan",
      lastName: "Reed",
      roles: ["intake_staff"]
    });
    const managerSession = buildAuthenticatedSession({
      userId: demoIds.intakeManagerUserId,
      email: "intake.manager@example.com",
      firstName: "Taylor",
      lastName: "West",
      roles: ["intake_manager"]
    });

    await expect(getLeadById(scopedLead.id, intakeStaffSession)).rejects.toThrow("outside the authenticated organization scope");

    const dashboard = await getDashboardView(managerSession);
    expect(dashboard.leads.some((lead) => lead.id === scopedLead.id)).toBe(true);
  });

  it("blocks forbidden assignment attempts by role", async () => {
    const reviewerSession = buildAuthenticatedSession({
      userId: demoIds.reviewerUserId,
      email: "reviewer@example.com",
      firstName: "Sydney",
      lastName: "Hayes",
      roles: ["reviewer"]
    });

    await expect(
      assignLead(
        {
          leadId: demoIds.afterHoursLeadId,
          reason: "Reviewer should not be able to own assignment"
        },
        reviewerSession
      )
    ).rejects.toThrow("Missing permission");
  });

  it("persists admin settings updates with the authenticated actor in the audit trail", async () => {
    const adminSession = buildAuthenticatedSession({
      userId: demoIds.adminUserId,
      email: "admin@example.com",
      firstName: "Casey",
      lastName: "Lane",
      roles: ["admin"]
    });

    await saveAdminSettings(
      {
        ringTimeoutSeconds: 39
      },
      adminSession
    );

    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.action, "settings.updated"));

    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0]?.actorId).toBe(demoIds.adminUserId);
    expect(auditEvents[0]?.organizationId).toBe(demoIds.organizationId);
  });

  it("does not allow cross-organization lead access", async () => {
    const foreignOrganizationId = crypto.randomUUID();
    const foreignOfficeId = crypto.randomUUID();

    await db.insert(organizations).values({
      id: foreignOrganizationId,
      name: "Foreign Firm",
      publicKey: "foreign-firm",
      timezone: "America/Chicago"
    });

    await db.insert(offices).values({
      id: foreignOfficeId,
      organizationId: foreignOrganizationId,
      name: "Chicago Intake",
      publicKey: "chicago-intake",
      acceptsPublicIntake: true,
      isPrimaryPublicIntake: true,
      stateCode: "IL",
      phone: "+13125550000"
    });

    const foreignLead = await createScopedLead({
      organizationId: foreignOrganizationId,
      officeId: foreignOfficeId,
      firstName: "Other",
      lastName: "Firm",
      phone: "+13125550123",
      email: "other.firm@example.com",
      preferredLanguage: "en",
      accidentDate: "2026-03-22",
      accidentType: "motor_vehicle",
      jurisdictionState: "IL",
      injurySeverity: "serious",
      treatmentStatus: "ongoing",
      liabilityClarity: "clear",
      insuranceKnowledge: "partial",
      representationStatus: "unrepresented",
      statuteConcern: false,
      incidentSummary: "Lead belonging to a different tenant.",
      consentToText: false,
      consentToEmail: false,
      sourceChannel: "website_form",
      sourceName: "Shield Intake",
      landingPage: "https://shield.local/intake"
    });

    const managerSession = buildAuthenticatedSession({
      userId: demoIds.intakeManagerUserId,
      email: "intake.manager@example.com",
      firstName: "Taylor",
      lastName: "West",
      roles: ["intake_manager"]
    });

    await expect(getLeadById(foreignLead.id, managerSession)).rejects.toThrow("was not found");
  });
});
