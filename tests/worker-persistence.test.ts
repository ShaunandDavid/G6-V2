import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildLeadRecord,
  demoIds,
  demoPublicContext,
  generateId,
  webhookDeliveryRecordSchema,
  workflowRunSchema,
  type PublicLeadIntakeInput
} from "@xenteck/core";
import {
  auditEvents as auditEventsTable,
  createDrizzleRepositories,
  messageEvents as messageEventsTable,
  offices,
  organizations,
  type DbClient,
  users,
  webhookDeliveries as webhookDeliveriesTable,
  workflowEvents as workflowEventsTable,
  workflowRuns as workflowRunsTable
} from "@xenteck/db";
import {
  processFollowUpJob,
  processReplayWebhookJob,
  processTranscriptSummaryJob
} from "../apps/worker/src/index";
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
  firstName: "Harper",
  lastName: "Stone",
  phone: "+14045550177",
  email: "harper@example.com",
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
  incidentSummary: "Rear-end collision with EMS transport and follow-up ortho care.",
  consentToText: false,
  consentToEmail: false,
  sourceChannel: "paid_search",
  sourceName: "Google Ads",
  landingPage: "https://shield.local/intake"
};

const describeIfDatabase = databaseUrl ? describe : describe.skip;
let db: DbClient;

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

async function createLeadDirect() {
  const repositories = createDrizzleRepositories(db);
  const lead = buildLeadRecord(leadInput);
  return repositories.leads.createFromIntake({
    lead,
    rawPayload: leadInput
  });
}

beforeEach(async () => {
  db = await createIntegrationDb();
  await resetIntegrationDb(db);
  await seedBaseContext();
});

afterEach(async () => {
  await closeIntegrationDb();
});

describeIfDatabase("worker persistence", () => {
  it("persists follow-up workflow runs, workflow events, message events, and paired audit records", async () => {
    const lead = await createLeadDirect();
    const repositories = createDrizzleRepositories(db);
    const workflowRun = await repositories.workflowRuns.create(
      workflowRunSchema.parse({
        id: generateId("wf_run"),
        leadId: lead.id,
        workflowKey: "follow_up_day_zero",
        status: "pending",
        idempotencyKey: `follow_up_day_zero:${lead.id}:sms:priority_callback:0`,
        startedAt: new Date().toISOString()
      })
    );

    await processFollowUpJob(
      {
        kind: "day_zero_follow_up",
        organizationId: lead.organizationId,
        officeId: lead.officeId,
        workflowRunId: workflowRun.id,
        workflowKey: "follow_up_day_zero",
        channel: "sms",
        to: lead.phone,
        body: "A specialist is available to speak with you this afternoon.",
        leadId: lead.id,
        templateKey: "priority_callback",
        actorId: demoIds.intakeManagerUserId,
        queuedAt: new Date().toISOString(),
        stopIfStatusIn: ["contacted", "qualified", "booked", "retained", "disqualified", "archived"]
      },
      "job-followup-123"
    );

    const workflowRuns = await db.select().from(workflowRunsTable).where(eq(workflowRunsTable.leadId, lead.id));
    const workflowEvents = await db.select().from(workflowEventsTable).where(eq(workflowEventsTable.leadId, lead.id));
    const messageEvents = await db.select().from(messageEventsTable).where(eq(messageEventsTable.leadId, lead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, lead.organizationId));

    expect(workflowRuns.some((run) => run.id === workflowRun.id && run.status === "completed")).toBe(true);
    expect(workflowEvents.some((event) => event.action === "lead.follow_up.sms.sent")).toBe(true);
    expect(messageEvents.some((event) => event.channel === "sms" && event.direction === "outbound")).toBe(true);
    expect(auditEvents.some((event) => event.action === "lead.follow_up.sms.sent")).toBe(true);
  });

  it("marks replayed webhook deliveries and appends worker replay audit records", async () => {
    const delivery = webhookDeliveryRecordSchema.parse({
      id: generateId("wh"),
      organizationId: demoIds.organizationId,
      officeId: demoIds.officeId,
      provider: "twilio_sms",
      eventType: "message.received",
      idempotencyKey: "SM-REPLAY-123:1711114444",
      requestBody: { messageSid: "SM-REPLAY-123" },
      signatureValid: true,
      deliveryStatus: "replay_queued",
      replayCount: 1,
      receivedAt: new Date().toISOString()
    });

    const repositories = createDrizzleRepositories(db);
    await repositories.webhookDeliveries.record(delivery);

    await processReplayWebhookJob(
      {
        deliveryId: delivery.id,
        organizationId: delivery.organizationId,
        officeId: delivery.officeId,
        provider: delivery.provider,
        eventType: delivery.eventType,
        requestedByUserId: demoIds.intakeManagerUserId,
        reason: "Retry downstream webhook processing",
        queuedAt: new Date().toISOString(),
        replayAttempt: 1
      },
      "job-replay-123"
    );

    const [updatedDelivery] = await db
      .select()
      .from(webhookDeliveriesTable)
      .where(eq(webhookDeliveriesTable.id, delivery.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, demoIds.organizationId));

    expect(updatedDelivery?.deliveryStatus).toBe("replayed");
    expect(updatedDelivery?.replayCount).toBe(1);
    expect(auditEvents.some((event) => event.action === "webhook.replay.processed")).toBe(true);
  });

  it("completes transcript summary workflow runs and persists AI audit metadata", async () => {
    const lead = await createLeadDirect({
      sourceChannel: "after_hours_voice",
      sourceName: "After Hours Voice"
    });
    const repositories = createDrizzleRepositories(db);
    const workflowRun = await repositories.workflowRuns.create(
      workflowRunSchema.parse({
        id: generateId("wf_run"),
        leadId: lead.id,
        workflowKey: "transcript_summary",
        status: "pending",
        idempotencyKey: `transcript_summary:${lead.id}:call-123`,
        startedAt: new Date().toISOString()
      })
    );

    await processTranscriptSummaryJob(
      {
        organizationId: lead.organizationId,
        officeId: lead.officeId,
        leadId: lead.id,
        callEventId: generateId("call"),
        workflowRunId: workflowRun.id,
        workflowKey: "transcript_summary",
        sourceTextReference: "transcript://twilio/CA-VOICE-TRANSCRIPT-123",
        actorType: "integration",
        queuedAt: new Date().toISOString()
      },
      "job-transcript-123"
    );

    const workflowRuns = await db.select().from(workflowRunsTable).where(eq(workflowRunsTable.leadId, lead.id));
    const workflowEvents = await db.select().from(workflowEventsTable).where(eq(workflowEventsTable.leadId, lead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, lead.organizationId));

    expect(workflowRuns.some((run) => run.id === workflowRun.id && run.status === "completed")).toBe(true);
    expect(workflowEvents.some((event) => event.action === "lead.transcript.summary.completed")).toBe(true);
    expect(auditEvents.some((event) => event.action === "transcript.summary.generated")).toBe(true);
  });
});
