import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AuthenticatedSession } from "@xenteck/auth";
import {
  buildLeadRecord,
  demoIds,
  demoPublicContext,
  type LeadRecord,
  type PublicLeadIntakeInput,
  type PublicLeadIntakeRequest
} from "@xenteck/core";
import {
  auditEvents as auditEventsTable,
  appointments as appointmentsTable,
  callEvents as callEventsTable,
  createDrizzleRepositories,
  documentRequests as documentRequestsTable,
  documents as documentsTable,
  intakePackets as intakePacketsTable,
  messageEvents as messageEventsTable,
  offices,
  organizations,
  signatures as signaturesTable,
  type DbClient,
  users,
  webhookDeliveries as webhookDeliveriesTable,
  workflowEvents as workflowEventsTable,
  workflowRuns as workflowRunsTable
} from "@xenteck/db";
import { signWebhookPayload } from "@xenteck/integrations";
import {
  createPublicDocumentRequestUploadLink,
  createSecureIntakeDocumentRequest,
  createSecureIntakePacket,
  createSecureUploadGrant,
  bookPublicAppointment,
  markDocumentRequestUploaded,
  prepareSecureIntakeSignaturePacket,
  replayWebhookDelivery,
  processSmsWebhook,
  processVoiceWebhook,
  submitLeadIntake
} from "../apps/web/lib/platform";
import {
  closeIntegrationDb,
  createIntegrationDb,
  getRepositoryTestDatabaseUrl,
  resetIntegrationDb
} from "./helpers/db";
import { buildAuthenticatedSession } from "./helpers/auth";
import { listQueuedJobs, stopQueueForTests } from "./helpers/queue";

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
  firstName: "Morgan",
  lastName: "Vale",
  phone: "+14045550199",
  email: "morgan@example.com",
  preferredLanguage: "en",
  accidentDate: "2026-03-22",
  accidentType: "motor_vehicle",
  jurisdictionState: "GA",
  injurySeverity: "moderate",
  treatmentStatus: "evaluated",
  liabilityClarity: "mixed",
  insuranceKnowledge: "unknown",
  representationStatus: "unrepresented",
  statuteConcern: false,
  incidentSummary: "Collision with follow-up treatment and police report available.",
  consentToText: true,
  consentToEmail: true,
  sourceChannel: "website_form",
  sourceName: "Shield Intake",
  landingPage: "https://shield.local/intake"
};

const publicLeadRequest: PublicLeadIntakeRequest = {
  tenantKey: demoPublicContext.tenantKey,
  officeKey: demoPublicContext.officeKey,
  firstName: leadInput.firstName,
  lastName: leadInput.lastName,
  phone: leadInput.phone,
  email: leadInput.email,
  preferredLanguage: leadInput.preferredLanguage,
  accidentDate: leadInput.accidentDate,
  accidentType: leadInput.accidentType,
  jurisdictionState: leadInput.jurisdictionState,
  injurySeverity: leadInput.injurySeverity,
  treatmentStatus: leadInput.treatmentStatus,
  liabilityClarity: leadInput.liabilityClarity,
  insuranceKnowledge: leadInput.insuranceKnowledge,
  representationStatus: leadInput.representationStatus,
  statuteConcern: leadInput.statuteConcern,
  incidentSummary: leadInput.incidentSummary,
  consentToText: leadInput.consentToText,
  consentToEmail: leadInput.consentToEmail,
  sourceChannel: leadInput.sourceChannel,
  sourceName: leadInput.sourceName,
  landingPage: leadInput.landingPage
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

  await db.insert(users).values([
    {
      id: demoIds.intakeManagerUserId,
      organizationId: demoIds.organizationId,
      officeId: demoIds.officeId,
      email: "intake.manager@example.com",
      firstName: "Taylor",
      lastName: "West",
      mfaEnabled: false
    },
    {
      id: demoIds.afterHoursUserId,
      organizationId: demoIds.organizationId,
      officeId: demoIds.officeId,
      email: "afterhours.operator@example.com",
      firstName: "Jordan",
      lastName: "Blake",
      mfaEnabled: false
    }
  ]);
}

async function createLeadDirect(overrides: Partial<PublicLeadIntakeInput> = {}) {
  const repositories = createDrizzleRepositories(db);
  const input = {
    ...leadInput,
    consentToText: false,
    consentToEmail: false,
    ...overrides
  };
  const lead = buildLeadRecord(input);

  return repositories.leads.createFromIntake({
    lead,
    rawPayload: input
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
});

afterEach(async () => {
  await stopQueueForTests();
  await closeIntegrationDb();
});

describeIfDatabase("platform persistence", () => {
  it("persists intake workflow runs, workflow events, message events, and audit pairs", async () => {
    const result = await submitLeadIntake(publicLeadRequest);

    const workflowRuns = await db
      .select()
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.leadId, result.lead.id));
    const workflowEvents = await db
      .select()
      .from(workflowEventsTable)
      .where(eq(workflowEventsTable.leadId, result.lead.id));
    const messageEvents = await db
      .select()
      .from(messageEventsTable)
      .where(eq(messageEventsTable.leadId, result.lead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, demoIds.organizationId));
    const followUpJobs = await listQueuedJobs(db, "follow-up.send");

    expect(result.lead.status).toBe("acknowledged");
    expect(result.lead.firstContactAt).toBeFalsy();
    expect(workflowRuns.some((run) => run.workflowKey === "intake_capture" && run.status === "completed")).toBe(true);
    expect(workflowRuns.filter((run) => run.workflowKey === "follow_up_day_zero" && run.status === "pending")).toHaveLength(3);
    expect(workflowEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "lead.intake.captured",
        "lead.status.acknowledged",
        "lead.follow_up.sms.queued",
        "lead.follow_up.email.queued",
        "lead.follow_up.voice.queued"
      ])
    );
    expect(messageEvents).toHaveLength(0);
    expect(auditEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "lead.created",
        "lead.intake.captured",
        "lead.status.acknowledged",
        "lead.follow_up.sms.queued",
        "lead.follow_up.email.queued",
        "lead.follow_up.voice.queued"
      ])
    );
    expect(result.tenant.tenantKey).toBe(demoPublicContext.tenantKey);
    expect(result.recommendedStatusPage).toContain(`/status/${result.lead.id}`);
    expect(result.followUpDispatch.queuedJobs).toHaveLength(3);
    expect(result.followUpDispatch.failedJobs).toHaveLength(0);
    expect(
      followUpJobs.filter((job) => (job.data as { leadId?: string }).leadId === result.lead.id)
    ).toHaveLength(3);
  });

  it("persists public appointment bookings with workflow traceability and audit continuity", async () => {
    const lead = await qualifyLead(await createLeadDirect());

    const result = await bookPublicAppointment({
      tenantKey: demoPublicContext.tenantKey,
      officeKey: demoPublicContext.officeKey,
      leadId: lead.id,
      startsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      durationMinutes: 30
    });

    const [appointment] = await db
      .select()
      .from(appointmentsTable)
      .where(eq(appointmentsTable.id, result.appointment.id));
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

    expect(result.created).toBe(true);
    expect(result.lead.status).toBe("booked");
    expect(appointment?.calendarProvider).toBeTruthy();
    expect(appointment?.providerEventId).toBeTruthy();
    expect(workflowRuns.some((run) => run.workflowKey === "appointment_booking" && run.status === "completed")).toBe(true);
    expect(workflowEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining(["lead.status.booked", "lead.appointment.booked"])
    );
    expect(auditEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining(["lead.status.booked", "lead.appointment.booked"])
    );
  });

  it("persists secure intake packet lifecycle records through upload grant and signature preparation", async () => {
    const qualifiedLead = await qualifyLead(await createLeadDirect());
    const session = buildManagerSession();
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
    const linkResult = await createPublicDocumentRequestUploadLink(
      {
        leadId: qualifiedLead.id,
        intakePacketId: packetResult.packet.id,
        documentRequestId: requestResult.documentRequest.id
      },
      session
    );
    const grantResult = await createSecureUploadGrant(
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
    const uploadResult = await markDocumentRequestUploaded(
      {
        leadId: qualifiedLead.id,
        intakePacketId: packetResult.packet.id,
        documentRequestId: requestResult.documentRequest.id
      },
      session
    );
    const signatureResult = await prepareSecureIntakeSignaturePacket(
      {
        leadId: qualifiedLead.id,
        intakePacketId: packetResult.packet.id
      },
      session
    );

    const [document] = await db
      .select()
      .from(documentsTable)
      .where(eq(documentsTable.id, grantResult.documentId));
    const [packet] = await db
      .select()
      .from(intakePacketsTable)
      .where(eq(intakePacketsTable.id, packetResult.packet.id));
    const [request] = await db
      .select()
      .from(documentRequestsTable)
      .where(eq(documentRequestsTable.id, requestResult.documentRequest.id));
    const [signature] = await db
      .select()
      .from(signaturesTable)
      .where(eq(signaturesTable.intakePacketId, packetResult.packet.id));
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
      .where(eq(auditEventsTable.organizationId, demoIds.organizationId));

    expect(linkResult.uploadUrl).toContain(`/upload/${demoPublicContext.tenantKey}`);
    expect(document?.storageKey).toBe(grantResult.objectKey);
    expect(document?.intakePacketId).toBe(packetResult.packet.id);
    expect(document?.documentRequestId).toBe(requestResult.documentRequest.id);
    expect(document?.status).toBe("available");
    expect(request?.linkedDocumentId).toBe(grantResult.documentId);
    expect(request?.status).toBe("uploaded");
    expect(packet?.status).toBe("signature_prepared");
    expect(signature?.providerPacketId).toBeTruthy();
    expect(workflowRuns.some((run) => run.workflowKey === "secure_upload" && run.status === "completed")).toBe(true);
    expect(workflowRuns.some((run) => run.workflowKey === "secure_packet" && run.status === "completed")).toBe(true);
    expect(workflowRuns.some((run) => run.workflowKey === "signature_packet" && run.status === "completed")).toBe(true);
    expect(workflowEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "secure_intake.packet.created",
        "secure_intake.document_request.created",
        "secure_intake.document_request.link_created",
        "lead.secure_upload.grant_created",
        "secure_intake.document_request.uploaded",
        "secure_intake.signature_packet.prepared"
      ])
    );
    expect(auditEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "secure_intake.packet.created",
        "secure_intake.document_request.created",
        "secure_intake.document_request.link_created",
        "secure_upload.document_grant_created",
        "secure_intake.document_request.uploaded",
        "secure_intake.signature_packet.prepared"
      ])
    );
    expect(uploadResult.packet.status).toBe("ready_for_signature");
    expect(signatureResult.packet.status).toBe("signature_prepared");
  });

  it("queues missed-call recovery follow-up jobs with workflow traceability", async () => {
    const lead = await createLeadDirect({
      sourceChannel: "after_hours_voice",
      sourceName: "After Hours Voice"
    });

    const body = JSON.stringify({
      leadId: lead.id,
      organizationId: lead.organizationId,
      officeId: lead.officeId,
      callSid: "CA-VOICE-123",
      fromPhone: lead.phone,
      toPhone: "+14045550000",
      answered: false,
      durationSeconds: 0,
      ringDurationSeconds: 24,
      occurredAt: new Date().toISOString()
    });
    const timestamp = "1711111111";
    const secret = "voice-webhook-secret";

    const result = await processVoiceWebhook({
      body,
      timestamp,
      secret,
      signature: signWebhookPayload(secret, body, timestamp)
    });

    const callEvents = await db.select().from(callEventsTable).where(eq(callEventsTable.leadId, lead.id));
    const workflowRuns = await db.select().from(workflowRunsTable).where(eq(workflowRunsTable.leadId, lead.id));
    const workflowEvents = await db.select().from(workflowEventsTable).where(eq(workflowEventsTable.leadId, lead.id));
    const messageEvents = await db.select().from(messageEventsTable).where(eq(messageEventsTable.leadId, lead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, lead.organizationId));
    const followUpJobs = await listQueuedJobs(db, "follow-up.send");

    expect(result.missedCallRecoveryTriggered).toBe(true);
    expect(callEvents).toHaveLength(1);
    expect(workflowRuns.some((run) => run.workflowKey === "missed_call_recovery" && run.status === "running")).toBe(true);
    expect(workflowEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "lead.missed_call.recovery_triggered",
        "lead.missed_call.recovery_queued"
      ])
    );
    expect(messageEvents.some((event) => event.channel === "voice" && event.direction === "outbound")).toBe(false);
    expect(auditEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining(["twilio.voice.accepted", "lead.missed_call.recovery_queued"])
    );
    expect(
      followUpJobs.some((job) => (job.data as { leadId?: string }).leadId === lead.id)
    ).toBe(true);
  });

  it("queues transcript summary jobs when voice webhook includes a transcript reference", async () => {
    const lead = await createLeadDirect({
      sourceChannel: "after_hours_voice",
      sourceName: "After Hours Voice"
    });

    const body = JSON.stringify({
      leadId: lead.id,
      organizationId: lead.organizationId,
      officeId: lead.officeId,
      callSid: "CA-VOICE-TRANSCRIPT-123",
      fromPhone: lead.phone,
      toPhone: "+14045550000",
      answered: true,
      durationSeconds: 91,
      ringDurationSeconds: 7,
      occurredAt: new Date().toISOString(),
      transcriptReference: "transcript://twilio/CA-VOICE-TRANSCRIPT-123"
    });
    const timestamp = "1711113333";
    const secret = "voice-webhook-secret";

    const result = await processVoiceWebhook({
      body,
      timestamp,
      secret,
      signature: signWebhookPayload(secret, body, timestamp)
    });

    const workflowRuns = await db.select().from(workflowRunsTable).where(eq(workflowRunsTable.leadId, lead.id));
    const workflowEvents = await db.select().from(workflowEventsTable).where(eq(workflowEventsTable.leadId, lead.id));
    const transcriptJobs = await listQueuedJobs(db, "transcript.summary");

    expect(result.transcriptSummaryQueued).toBe(true);
    expect(workflowRuns.some((run) => run.workflowKey === "transcript_summary" && run.status === "pending")).toBe(true);
    expect(workflowEvents.some((event) => event.action === "lead.transcript.summary.queued")).toBe(true);
    expect(
      transcriptJobs.some(
        (job) =>
          (job.data as { leadId?: string; organizationId?: string; officeId?: string }).leadId === lead.id &&
          (job.data as { organizationId?: string }).organizationId === lead.organizationId &&
          (job.data as { officeId?: string }).officeId === lead.officeId
      )
    ).toBe(true);
  });

  it("persists inbound sms ingest message events, workflow traces, and webhook audit", async () => {
    const lead = await createLeadDirect();

    const body = JSON.stringify({
      messageSid: "SM-INBOUND-123",
      leadId: lead.id,
      organizationId: lead.organizationId,
      officeId: lead.officeId,
      body: "I can speak after 4 pm."
    });
    const timestamp = "1711112222";
    const secret = "sms-webhook-secret";

    const result = await processSmsWebhook({
      body,
      timestamp,
      secret,
      signature: signWebhookPayload(secret, body, timestamp)
    });

    const workflowRuns = await db.select().from(workflowRunsTable).where(eq(workflowRunsTable.leadId, lead.id));
    const workflowEvents = await db.select().from(workflowEventsTable).where(eq(workflowEventsTable.leadId, lead.id));
    const messageEvents = await db.select().from(messageEventsTable).where(eq(messageEventsTable.leadId, lead.id));
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, lead.organizationId));

    expect(result.valid).toBe(true);
    expect(messageEvents.some((event) => event.channel === "sms" && event.direction === "inbound")).toBe(true);
    expect(workflowRuns.some((run) => run.workflowKey === "webhook_ingest" && run.status === "completed")).toBe(true);
    expect(workflowEvents.some((event) => event.action === "lead.message.sms.ingested")).toBe(true);
    expect(auditEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining(["twilio.sms.accepted", "lead.message.sms.received"])
    );
  });

  it("queues webhook replay requests with scoped delivery context and audit continuity", async () => {
    const lead = await createLeadDirect();
    const webhookBody = JSON.stringify({
      messageSid: "SM-REPLAY-123",
      leadId: lead.id,
      organizationId: lead.organizationId,
      officeId: lead.officeId,
      body: "Can someone call me back tomorrow morning?"
    });
    const timestamp = "1711114444";
    const secret = "sms-webhook-secret";

    await processSmsWebhook({
      body: webhookBody,
      timestamp,
      secret,
      signature: signWebhookPayload(secret, webhookBody, timestamp)
    });

    const [delivery] = await db
      .select()
      .from(webhookDeliveriesTable)
      .where(eq(webhookDeliveriesTable.idempotencyKey, `SM-REPLAY-123:${timestamp}`));

    expect(delivery).toBeTruthy();

    const replayResult = await replayWebhookDelivery({
      deliveryId: delivery!.id,
      reason: "Retry downstream handling for queued operator follow-up"
    }, buildManagerSession());

    const [updatedDelivery] = await db
      .select()
      .from(webhookDeliveriesTable)
      .where(eq(webhookDeliveriesTable.id, delivery!.id));
    const replayJobs = await listQueuedJobs(db, "webhook.replay");
    const auditEvents = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, lead.organizationId));

    expect(replayResult.queued).toBe(true);
    expect(updatedDelivery?.deliveryStatus).toBe("replay_queued");
    expect(updatedDelivery?.replayCount).toBe(1);
    expect(
      replayJobs.some(
        (job) =>
          (job.data as { deliveryId?: string }).deliveryId === delivery!.id &&
          (job.data as { organizationId?: string }).organizationId === lead.organizationId &&
          (job.data as { officeId?: string }).officeId === lead.officeId
      )
    ).toBe(true);
    expect(auditEvents.some((event) => event.action === "webhook.replay.queued")).toBe(true);
  });
});
