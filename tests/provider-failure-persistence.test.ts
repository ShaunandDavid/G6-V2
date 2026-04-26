import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AuthenticatedSession } from "@xenteck/auth";
import {
  buildLeadRecord,
  demoIds,
  demoPublicContext,
  generateId,
  workflowRunSchema,
  type LeadRecord,
  type PublicLeadIntakeInput
} from "@xenteck/core";
import {
  auditEvents as auditEventsTable,
  createDrizzleRepositories,
  documents as documentsTable,
  offices,
  organizations,
  type DbClient,
  users,
  workflowEvents as workflowEventsTable,
  workflowRuns as workflowRunsTable
} from "@xenteck/db";
import {
  IntegrationProviderError,
  setIntegrationProviderOverridesForTests
} from "@xenteck/integrations";
import {
  bookPublicAppointment,
  createSecureIntakeDocumentRequest,
  createSecureIntakePacket,
  createSecureUploadGrant,
  markDocumentRequestUploaded,
  prepareSecureIntakeSignaturePacket
} from "../apps/web/lib/platform";
import { processFollowUpJob } from "../apps/worker/src/index";
import {
  closeIntegrationDb,
  createIntegrationDb,
  getRepositoryTestDatabaseUrl,
  resetIntegrationDb
} from "./helpers/db";
import { buildAuthenticatedSession } from "./helpers/auth";

const databaseUrl = getRepositoryTestDatabaseUrl();
if (databaseUrl) {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = databaseUrl;
  process.env.SECURE_INTAKE_DATABASE_URL = databaseUrl;
  process.env.SESSION_SECRET = process.env.SESSION_SECRET ?? "x".repeat(32);
  process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY ?? "y".repeat(32);
  process.env.AUDIT_SIGNING_KEY = process.env.AUDIT_SIGNING_KEY ?? "z".repeat(32);
  process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";
  process.env.SECURE_INTAKE_BUCKET = process.env.SECURE_INTAKE_BUCKET ?? "secure-intake-local";
  process.env.SECURE_INTAKE_SIGNING_SECRET =
    process.env.SECURE_INTAKE_SIGNING_SECRET ?? "secure-signing-secret-1234567890";
  process.env.DEMO_MODE = "false";
  process.env.PG_BOSS_SCHEMA = process.env.PG_BOSS_SCHEMA ?? "pgboss";
  process.env.NEXT_PUBLIC_APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? "XenTeck Shield PI";
  process.env.DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE ?? "America/Detroit";
}

const leadInput: PublicLeadIntakeInput = {
  organizationId: demoIds.organizationId,
  officeId: demoIds.officeId,
  firstName: "Jordan",
  lastName: "Parker",
  phone: "+14045550166",
  email: "jordan.parker@example.com",
  preferredLanguage: "en",
  accidentDate: "2026-03-21",
  accidentType: "motor_vehicle",
  jurisdictionState: "GA",
  injurySeverity: "serious",
  treatmentStatus: "ongoing",
  liabilityClarity: "clear",
  insuranceKnowledge: "partial",
  representationStatus: "unrepresented",
  statuteConcern: false,
  incidentSummary: "Rear-end collision with EMS transport and ongoing treatment.",
  consentToText: false,
  consentToEmail: false,
  sourceChannel: "website_form",
  sourceName: "Shield Intake",
  landingPage: "https://shield.local/intake"
};

const describeIfDatabase = databaseUrl ? describe : describe.skip;
let db: DbClient;

function buildManagerSession(): AuthenticatedSession {
  return buildAuthenticatedSession({
    userId: demoIds.intakeManagerUserId,
    email: "intake.manager@example.com",
    firstName: "Taylor",
    lastName: "West",
    roles: ["intake_manager"]
  });
}

async function seedBaseContext() {
  await db.insert(organizations).values({
    id: demoIds.organizationId,
    name: "XenTeck Shield PI Test Firm",
    publicKey: demoPublicContext.tenantKey,
    timezone: "America/New_York"
  });

  await db.insert(offices).values({
    id: demoIds.officeId,
    organizationId: demoIds.organizationId,
    name: "Atlanta Intake HQ",
    publicKey: demoPublicContext.officeKey,
    acceptsPublicIntake: true,
    isPrimaryPublicIntake: true,
    stateCode: "GA",
    phone: "+14045550000"
  });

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

async function createLeadDirect(overrides: Partial<PublicLeadIntakeInput> = {}) {
  const repositories = createDrizzleRepositories(db);
  const lead = buildLeadRecord({
    ...leadInput,
    ...overrides
  });
  return repositories.leads.createFromIntake({
    lead,
    rawPayload: {
      ...leadInput,
      ...overrides
    }
  });
}

async function qualifyLead(lead: LeadRecord) {
  const repositories = createDrizzleRepositories(db);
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
  await seedBaseContext();
  setIntegrationProviderOverridesForTests(undefined);
});

afterEach(async () => {
  setIntegrationProviderOverridesForTests(undefined);
  await closeIntegrationDb();
});

describeIfDatabase("provider failure persistence", () => {
  it("marks follow-up workflows failed and audits provider send failures", async () => {
    const lead = await createLeadDirect();
    const repositories = createDrizzleRepositories(db);
    const workflowRun = await repositories.workflowRuns.create(
      workflowRunSchema.parse({
        id: generateId("wf_run"),
        leadId: lead.id,
        workflowKey: "follow_up_day_zero",
        status: "pending",
        idempotencyKey: `follow_up_day_zero:${lead.id}:sms:lead_ack_sms:0`,
        startedAt: new Date().toISOString()
      })
    );

    setIntegrationProviderOverridesForTests({
      sms: {
        providerName: "twilio_sms",
        async send() {
          throw new IntegrationProviderError({
            provider: "twilio_sms",
            operation: "send_sms",
            message: "Twilio rejected the destination number",
            statusCode: 400
          });
        }
      }
    });

    await expect(
      processFollowUpJob({
        kind: "day_zero_follow_up",
        organizationId: lead.organizationId,
        officeId: lead.officeId,
        workflowRunId: workflowRun.id,
        workflowKey: "follow_up_day_zero",
        channel: "sms",
        to: lead.phone,
        body: "A specialist is standing by to review your case.",
        leadId: lead.id,
        templateKey: "lead_ack_sms",
        queuedAt: new Date().toISOString(),
        stopIfStatusIn: ["contacted", "qualified", "booked", "retained", "disqualified", "archived"]
      })
    ).rejects.toThrow("Twilio rejected the destination number");

    const workflowRuns = await db
      .select()
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.leadId, lead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, lead.organizationId));

    expect(
      workflowRuns.some((run) => run.id === workflowRun.id && run.status === "failed")
    ).toBe(true);
    expect(auditEvents.some((event) => event.action === "lead.follow_up.dispatch_failed")).toBe(true);
    expect(
      auditEvents.some(
        (event) =>
          event.action === "lead.follow_up.dispatch_failed" &&
          typeof event.metadata === "object" &&
          event.metadata !== null &&
          "provider" in event.metadata
      )
    ).toBe(true);
  });

  it("marks secure upload workflows failed and audits storage provider failures", async () => {
    const session = buildManagerSession();
    const qualifiedLead = await qualifyLead(await createLeadDirect());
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
        instructions: "Upload the police report."
      },
      session
    );

    setIntegrationProviderOverridesForTests({
      objectStorage: {
        providerName: "s3",
        async createUploadUrl() {
          throw new IntegrationProviderError({
            provider: "s3",
            operation: "create_upload_url",
            message: "Object storage signing failed"
          });
        },
        async createDownloadUrl() {
          return "https://storage.example/download";
        }
      }
    });

    await expect(
      createSecureUploadGrant(
        {
          leadId: qualifiedLead.id,
          intakePacketId: packetResult.packet.id,
          documentRequestId: requestResult.documentRequest.id,
          documentKind: "accident_report",
          fileName: "accident-report.pdf",
          contentType: "application/pdf"
        },
        session
      )
    ).rejects.toThrow("Object storage signing failed");

    const documents = await db.select().from(documentsTable);
    const workflowRuns = await db
      .select()
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.leadId, qualifiedLead.id));
    const workflowEvents = await db
      .select()
      .from(workflowEventsTable)
      .where(eq(workflowEventsTable.leadId, qualifiedLead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, qualifiedLead.organizationId));

    expect(documents).toHaveLength(0);
    expect(workflowRuns.some((run) => run.workflowKey === "secure_upload" && run.status === "failed")).toBe(true);
    expect(workflowEvents.some((event) => event.action === "lead.secure_upload.grant_failed")).toBe(true);
    expect(auditEvents.some((event) => event.action === "secure_upload.document_grant_failed")).toBe(true);
  });

  it("marks signature packet workflows failed and audits e-sign provider failures", async () => {
    const session = buildManagerSession();
    const qualifiedLead = await qualifyLead(await createLeadDirect());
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
        title: "Accident report"
      },
      session
    );
    await createSecureUploadGrant(
      {
        leadId: qualifiedLead.id,
        intakePacketId: packetResult.packet.id,
        documentRequestId: requestResult.documentRequest.id,
        documentKind: "accident_report",
        fileName: "accident-report.pdf",
        contentType: "application/pdf"
      },
      session
    );
    await markDocumentRequestUploaded(
      {
        leadId: qualifiedLead.id,
        intakePacketId: packetResult.packet.id,
        documentRequestId: requestResult.documentRequest.id
      },
      session
    );

    setIntegrationProviderOverridesForTests({
      eSign: {
        providerName: "dropbox_sign",
        async createSignaturePacket() {
          throw new IntegrationProviderError({
            provider: "dropbox_sign",
            operation: "create_signature_packet",
            message: "E-sign provider could not prepare the signature request"
          });
        }
      }
    });

    await expect(
      prepareSecureIntakeSignaturePacket(
        {
          leadId: qualifiedLead.id,
          intakePacketId: packetResult.packet.id
        },
        session
      )
    ).rejects.toThrow("E-sign provider could not prepare the signature request");

    const workflowRuns = await db
      .select()
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.leadId, qualifiedLead.id));
    const workflowEvents = await db
      .select()
      .from(workflowEventsTable)
      .where(eq(workflowEventsTable.leadId, qualifiedLead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, qualifiedLead.organizationId));

    expect(workflowRuns.some((run) => run.workflowKey === "signature_packet" && run.status === "failed")).toBe(true);
    expect(workflowEvents.some((event) => event.action === "secure_intake.signature_packet.prepare_failed")).toBe(true);
    expect(auditEvents.some((event) => event.action === "secure_intake.signature_packet.prepare_failed")).toBe(true);
  });

  it("marks appointment booking workflows failed and audits calendar provider failures", async () => {
    const lead = await qualifyLead(await createLeadDirect());

    setIntegrationProviderOverridesForTests({
      calendar: {
        providerName: "google_calendar",
        async createAppointment() {
          throw new IntegrationProviderError({
            provider: "google_calendar",
            operation: "create_calendar_event",
            message: "Calendar provider rejected the appointment request"
          });
        }
      }
    });

    await expect(
      bookPublicAppointment({
        tenantKey: demoPublicContext.tenantKey,
        officeKey: demoPublicContext.officeKey,
        leadId: lead.id,
        startsAt: new Date(Date.now() + 90 * 60_000).toISOString(),
        durationMinutes: 30
      })
    ).rejects.toThrow("Calendar provider rejected the appointment request");

    const workflowRuns = await db
      .select()
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.leadId, lead.id));
    const workflowEvents = await db
      .select()
      .from(workflowEventsTable)
      .where(eq(workflowEventsTable.leadId, lead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, lead.organizationId));

    expect(workflowRuns.some((run) => run.workflowKey === "appointment_booking" && run.status === "failed")).toBe(true);
    expect(workflowEvents.some((event) => event.action === "lead.appointment.booking_failed")).toBe(true);
    expect(auditEvents.some((event) => event.action === "lead.appointment.booking_failed")).toBe(true);
  });
});
