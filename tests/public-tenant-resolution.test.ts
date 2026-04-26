import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  demoIds,
  demoPublicContext,
  type PublicLeadIntakeRequest
} from "@xenteck/core";
import {
  auditEvents as auditEventsTable,
  createDrizzleRepositories,
  documentRequests as documentRequestsTable,
  leads as leadsTable,
  offices,
  organizations,
  users,
  type DbClient
} from "@xenteck/db";
import {
  createPublicDocumentRequestUploadLink,
  createPublicSecureUploadGrant,
  createSecureIntakeDocumentRequest,
  createSecureIntakePacket,
  submitLeadIntake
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
  process.env.DEFAULT_PUBLIC_TENANT_KEY =
    process.env.DEFAULT_PUBLIC_TENANT_KEY ?? demoPublicContext.tenantKey;
}

const describeIfDatabase = databaseUrl ? describe : describe.skip;
let db: DbClient;
const secondaryOfficeId = crypto.randomUUID();

const baseRequest: PublicLeadIntakeRequest = {
  tenantKey: demoPublicContext.tenantKey,
  firstName: "Avery",
  lastName: "Cole",
  phone: "+14045550121",
  email: "avery@example.com",
  preferredLanguage: "en",
  accidentDate: "2026-03-18",
  accidentType: "motor_vehicle",
  jurisdictionState: "GA",
  injurySeverity: "serious",
  treatmentStatus: "ongoing",
  liabilityClarity: "clear",
  insuranceKnowledge: "partial",
  representationStatus: "unrepresented",
  statuteConcern: false,
  incidentSummary: "Rear-end collision with ER treatment and follow-up ortho care.",
  consentToText: false,
  consentToEmail: false,
  sourceChannel: "website_form",
  sourceName: "Shield Intake",
  landingPage: "https://shield.local/intake/shield-demo"
};

async function seedTenantContext() {
  await db.insert(organizations).values({
    id: demoIds.organizationId,
    name: "XenTeck Shield PI Test Firm",
    publicKey: demoPublicContext.tenantKey,
    timezone: "America/New_York"
  });

  await db.insert(offices).values([
    {
      id: demoIds.officeId,
      organizationId: demoIds.organizationId,
      name: "Atlanta Intake HQ",
      publicKey: demoPublicContext.officeKey,
      acceptsPublicIntake: true,
      isPrimaryPublicIntake: true,
      stateCode: "GA",
      phone: "+14045550000"
    },
    {
      id: secondaryOfficeId,
      organizationId: demoIds.organizationId,
      name: "Savannah Intake",
      publicKey: "savannah-intake",
      acceptsPublicIntake: true,
      isPrimaryPublicIntake: false,
      stateCode: "GA",
      phone: "+19125550000"
    }
  ]);

  await db.insert(users).values({
    id: demoIds.intakeManagerUserId,
    organizationId: demoIds.organizationId,
    officeId: demoIds.officeId,
    email: "intake.manager@example.com",
    firstName: "Taylor",
    lastName: "West",
    mfaEnabled: false
  });
}

function extractUploadToken(path: string): string {
  const url = new URL(`http://localhost:3000${path}`);
  const uploadToken = url.searchParams.get("token");
  if (!uploadToken) {
    throw new Error("Upload token was missing from the status URL");
  }

  return uploadToken;
}

async function qualifyLead(leadId: string) {
  const repositories = createDrizzleRepositories(db);
  const lead = await repositories.leads.getById(leadId);
  if (!lead) {
    throw new Error(`Lead ${leadId} was not found`);
  }

  return repositories.leads.update({
    ...lead,
    status: "qualified",
    qualificationCategory: "likely_qualified",
    updatedAt: new Date().toISOString()
  });
}

beforeEach(async () => {
  db = await createIntegrationDb();
  await resetIntegrationDb(db);
  await seedTenantContext();
});

afterEach(async () => {
  await closeIntegrationDb();
});

describeIfDatabase("public tenant resolution", () => {
  it("routes tenant-aware intake to the primary public office by default", async () => {
    const result = await submitLeadIntake(baseRequest);
    const [lead] = await db
      .select()
      .from(leadsTable)
      .where(eq(leadsTable.id, result.lead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, demoIds.organizationId));

    expect(result.tenant.tenantKey).toBe(demoPublicContext.tenantKey);
    expect(result.tenant.officeKey).toBe(demoPublicContext.officeKey);
    expect(lead?.officeId).toBe(demoIds.officeId);
    expect(auditEvents.some((event) => event.action === "lead.created")).toBe(true);
  });

  it("routes tenant-aware intake to an explicit office key when provided", async () => {
    const result = await submitLeadIntake({
      ...baseRequest,
      officeKey: "savannah-intake"
    });
    const [lead] = await db
      .select()
      .from(leadsTable)
      .where(eq(leadsTable.id, result.lead.id));

    expect(result.tenant.officeKey).toBe("savannah-intake");
    expect(lead?.officeId).toBe(secondaryOfficeId);
  });

  it("rejects public intake when the tenant key is invalid", async () => {
    await expect(
      submitLeadIntake({
        ...baseRequest,
        tenantKey: "missing-firm"
      })
    ).rejects.toThrow("Public tenant route is invalid or inactive");
  });

  it("creates secure upload metadata for the correct tenant via a signed public upload link", async () => {
    const intakeResult = await submitLeadIntake(baseRequest);
    const qualifiedLead = await qualifyLead(intakeResult.lead.id);
    const session = buildAuthenticatedSession({
      userId: demoIds.intakeManagerUserId,
      email: "intake.manager@example.com",
      firstName: "Taylor",
      lastName: "West",
      roles: ["intake_manager"]
    });
    const packetResult = await createSecureIntakePacket(
      {
        leadId: qualifiedLead.id
      },
      session
    );
    const requestResult = await createSecureIntakeDocumentRequest(
      {
        leadId: qualifiedLead.id,
        intakePacketId: packetResult.packet.id,
        documentKind: "accident_report",
        title: "Accident report",
        instructions: "Upload the police report or incident summary."
      },
      session
    );
    const uploadLinkResult = await createPublicDocumentRequestUploadLink(
      {
        leadId: qualifiedLead.id,
        intakePacketId: packetResult.packet.id,
        documentRequestId: requestResult.documentRequest.id
      },
      session
    );
    const uploadToken = extractUploadToken(uploadLinkResult.uploadUrl);

    const uploadResult = await createPublicSecureUploadGrant({
      tenantKey: demoPublicContext.tenantKey,
      leadId: intakeResult.lead.id,
      intakePacketId: packetResult.packet.id,
      documentRequestId: requestResult.documentRequest.id,
      uploadToken,
      documentKind: "accident_report",
      fileName: "accident-report.pdf",
      contentType: "application/pdf"
    });

    const repositories = createDrizzleRepositories(db);
    const document = await repositories.documents.getByStorageKey(uploadResult.objectKey);
    const [documentRequest] = await db
      .select()
      .from(documentRequestsTable)
      .where(eq(documentRequestsTable.id, requestResult.documentRequest.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, demoIds.organizationId));

    expect(document?.leadId).toBe(intakeResult.lead.id);
    expect(document?.storageKey).toBe(uploadResult.objectKey);
    expect(document?.intakePacketId).toBe(packetResult.packet.id);
    expect(document?.documentRequestId).toBe(requestResult.documentRequest.id);
    expect(document?.status).toBe("upload_granted");
    expect(documentRequest?.status).toBe("upload_granted");
    expect(documentRequest?.linkedDocumentId).toBe(uploadResult.documentId);
    expect(auditEvents.some((event) => event.action === "secure_upload.document_grant_created")).toBe(
      true
    );
  });
});
