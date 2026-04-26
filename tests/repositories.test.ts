import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildLeadRecord,
  defaultAdminSettings,
  documentRequestRecordSchema,
  documentRecordSchema,
  demoIds,
  demoPublicContext,
  messageEventSchema,
  secureIntakePacketSchema,
  signatureRecordSchema,
  triageAssessmentSchema,
  webhookDeliveryRecordSchema,
  workflowRunSchema,
  type PublicLeadIntakeInput
} from "@xenteck/core";
import {
  adminSettings as adminSettingsTable,
  auditEvents as auditEventsTable,
  createDrizzleRepositories,
  type DbClient,
  documentRequests as documentRequestsTable,
  documents as documentsTable,
  formSubmissions,
  intakePackets as intakePacketsTable,
  intakeAssignments,
  leadContacts,
  leads as leadsTable,
  messageEvents as messageEventsTable,
  offices,
  organizations,
  signatures as signaturesTable,
  triageAssessments as triageAssessmentsTable,
  users,
  webhookDeliveries as webhookDeliveriesTable,
  workflowEvents as workflowEventsTable,
  workflowRuns as workflowRunsTable
} from "@xenteck/db";
import {
  closeIntegrationDb,
  createIntegrationDb,
  getRepositoryTestDatabaseUrl,
  resetIntegrationDb
} from "./helpers/db";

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

const describeIfDatabase = getRepositoryTestDatabaseUrl() ? describe : describe.skip;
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

async function createLeadRecord() {
  const repositories = createDrizzleRepositories(db);
  const lead = buildLeadRecord(leadInput);
  const created = await repositories.leads.createFromIntake({
    lead,
    rawPayload: leadInput
  });

  return { repositories, lead: created };
}

beforeEach(async () => {
  db = await createIntegrationDb();
  await resetIntegrationDb(db);
  await seedBaseContext();
});

afterEach(async () => {
  await closeIntegrationDb();
});

describeIfDatabase("Drizzle repositories", () => {
  it("persists lead creation and supporting intake rows", async () => {
    const { repositories, lead } = await createLeadRecord();

    const persistedLead = await repositories.leads.getById(lead.id);
    const contacts = await db.select().from(leadContacts).where(eq(leadContacts.leadId, lead.id));
    const submissions = await db.select().from(formSubmissions).where(eq(formSubmissions.leadId, lead.id));

    expect(persistedLead?.id).toBe(lead.id);
    expect(contacts).toHaveLength(2);
    expect(submissions).toHaveLength(1);
  });

  it("persists lead assignment rows alongside lead ownership updates", async () => {
    const { repositories, lead } = await createLeadRecord();

    await repositories.leads.update({
      ...lead,
      status: "assigned",
      assignedUserId: demoIds.intakeManagerUserId,
      updatedAt: new Date().toISOString()
    });
    await repositories.leads.recordAssignment({
      leadId: lead.id,
      assignedUserId: demoIds.intakeManagerUserId,
      assignedByUserId: demoIds.intakeManagerUserId,
      reason: "Round-robin assignment",
      assignedAt: new Date().toISOString()
    });

    const [persistedLead] = await db.select().from(leadsTable).where(eq(leadsTable.id, lead.id));
    const assignments = await db
      .select()
      .from(intakeAssignments)
      .where(eq(intakeAssignments.leadId, lead.id));

    expect(persistedLead?.assignedUserId).toBe(demoIds.intakeManagerUserId);
    expect(assignments).toHaveLength(1);
    expect(assignments[0]?.assignmentReason).toBe("Round-robin assignment");
  });

  it("persists triage assessments for a lead", async () => {
    const { repositories, lead } = await createLeadRecord();
    const assessment = triageAssessmentSchema.parse({
      id: crypto.randomUUID(),
      leadId: lead.id,
      category: "likely_qualified",
      urgencyScore: 82,
      qualificationScore: 85,
      statuteConcern: false,
      summary: "Likely qualified PI matter with strong treatment profile.",
      staffEditable: true,
      reviewedByUserId: demoIds.intakeManagerUserId,
      reviewedAt: new Date().toISOString(),
      factors: [
        {
          label: "Treatment",
          value: "ER and ongoing ortho care",
          impact: "positive",
          rationale: "Strong damages indicator."
        }
      ]
    });

    await repositories.leads.createTriageAssessment(assessment);

    const rows = await db
      .select()
      .from(triageAssessmentsTable)
      .where(eq(triageAssessmentsTable.leadId, lead.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]?.category).toBe("likely_qualified");
  });

  it("persists admin settings changes", async () => {
    const repositories = createDrizzleRepositories(db);

    await repositories.adminSettings.upsert(demoIds.organizationId, demoIds.officeId, {
      ...defaultAdminSettings,
      ringTimeoutSeconds: 42
    });

    const [row] = await db
      .select()
      .from(adminSettingsTable)
      .where(eq(adminSettingsTable.organizationId, demoIds.organizationId));

    expect(row?.ringTimeoutSeconds).toBe(42);
  });

  it("persists workflow runs and workflow events", async () => {
    const { repositories, lead } = await createLeadRecord();
    const startedAt = new Date().toISOString();
    const run = workflowRunSchema.parse({
      id: crypto.randomUUID(),
      leadId: lead.id,
      workflowKey: "intake_capture",
      status: "running",
      idempotencyKey: `intake:${lead.id}`,
      startedAt
    });

    const storedRun = await repositories.workflowRuns.create(run);
    await repositories.workflowEvents.record({
      id: crypto.randomUUID(),
      leadId: lead.id,
      runId: storedRun.id,
      action: "lead.intake.captured",
      nextStatus: lead.status,
      occurredAt: startedAt,
      actorType: "system",
      reason: "Lead intake captured",
      metadata: {
        sourceChannel: lead.sourceChannel
      }
    });
    await repositories.workflowRuns.updateStatus({
      runId: storedRun.id,
      status: "completed",
      completedAt: new Date().toISOString()
    });

    const runs = await db.select().from(workflowRunsTable).where(eq(workflowRunsTable.leadId, lead.id));
    const events = await db.select().from(workflowEventsTable).where(eq(workflowEventsTable.leadId, lead.id));

    expect(runs).toHaveLength(1);
    expect(runs[0]?.status).toBe("completed");
    expect(events).toHaveLength(1);
    expect(events[0]?.runId).toBe(storedRun.id);
  });

  it("deduplicates message events by provider message id", async () => {
    const { repositories, lead } = await createLeadRecord();
    const messageEvent = messageEventSchema.parse({
      id: crypto.randomUUID(),
      leadId: lead.id,
      organizationId: lead.organizationId,
      officeId: lead.officeId,
      channel: "sms",
      direction: "outbound",
      body: "Your intake was received.",
      templateKey: "lead_ack_sms",
      providerMessageId: "SM-123",
      deliveredAt: new Date().toISOString()
    });

    const first = await repositories.messageEvents.record(messageEvent);
    const second = await repositories.messageEvents.record({
      ...messageEvent,
      id: crypto.randomUUID()
    });

    const rows = await db.select().from(messageEventsTable).where(eq(messageEventsTable.leadId, lead.id));

    expect(rows).toHaveLength(1);
    expect(first.id).toBe(second.id);
    expect(rows[0]?.providerMessageId).toBe("SM-123");
  });

  it("persists packet-linked document requests, documents, and signature metadata", async () => {
    const { repositories, lead } = await createLeadRecord();
    const now = new Date().toISOString();
    const packet = await repositories.secureIntake.createPacket(
      secureIntakePacketSchema.parse({
        id: crypto.randomUUID(),
        leadId: lead.id,
        organizationId: lead.organizationId,
        officeId: lead.officeId,
        status: "documents_requested",
        packetVersion: "pi-intake-v1",
        createdByUserId: demoIds.intakeManagerUserId,
        createdAt: now,
        updatedAt: now
      })
    );
    const request = await repositories.secureIntake.createDocumentRequest(
      documentRequestRecordSchema.parse({
        id: crypto.randomUUID(),
        leadId: lead.id,
        intakePacketId: packet.id,
        organizationId: lead.organizationId,
        officeId: lead.officeId,
        documentKind: "accident_report",
        title: "Accident report",
        instructions: "Upload the police report or written incident summary.",
        required: true,
        status: "requested",
        requestedByUserId: demoIds.intakeManagerUserId,
        requestedAt: now,
        createdAt: now,
        updatedAt: now
      })
    );
    const document = documentRecordSchema.parse({
      id: crypto.randomUUID(),
      leadId: lead.id,
      intakePacketId: packet.id,
      documentRequestId: request.id,
      storageBucket: "secure-intake-local",
      storageKey: "secure/lead-1/accident-report.pdf",
      documentKind: "accident_report",
      fileName: "accident-report.pdf",
      contentType: "application/pdf",
      status: "upload_granted",
      uploadGrantedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    const first = await repositories.documents.create(document);
    const second = await repositories.documents.create({
      ...document,
      id: crypto.randomUUID()
    });
    const updatedRequest = await repositories.secureIntake.updateDocumentRequest(
      documentRequestRecordSchema.parse({
        ...request,
        status: "upload_granted",
        linkedDocumentId: first.id,
        uploadGrantedAt: now,
        updatedAt: new Date().toISOString()
      })
    );
    await repositories.secureIntake.createSignature(
      signatureRecordSchema.parse({
        id: crypto.randomUUID(),
        intakePacketId: packet.id,
        leadId: lead.id,
        organizationId: lead.organizationId,
        officeId: lead.officeId,
        provider: "local-esign",
        providerPacketId: "sig-packet-123",
        signingUrl: "https://local-esign.test/sign/sig-packet-123",
        status: "prepared",
        preparedByUserId: demoIds.intakeManagerUserId,
        preparedAt: now,
        updatedAt: now
      })
    );

    const rows = await db.select().from(documentsTable).where(eq(documentsTable.leadId, lead.id));
    const requests = await db
      .select()
      .from(documentRequestsTable)
      .where(eq(documentRequestsTable.intakePacketId, packet.id));
    const packets = await db
      .select()
      .from(intakePacketsTable)
      .where(eq(intakePacketsTable.leadId, lead.id));
    const signatures = await db
      .select()
      .from(signaturesTable)
      .where(eq(signaturesTable.intakePacketId, packet.id));

    expect(rows).toHaveLength(1);
    expect(first.id).toBe(second.id);
    expect(rows[0]?.intakePacketId).toBe(packet.id);
    expect(rows[0]?.documentRequestId).toBe(request.id);
    expect(rows[0]?.storageBucket).toBe("secure-intake-local");
    expect(rows[0]?.status).toBe("upload_granted");
    expect(updatedRequest.linkedDocumentId).toBe(first.id);
    expect(requests).toHaveLength(1);
    expect(packets).toHaveLength(1);
    expect(signatures).toHaveLength(1);
    expect(signatures[0]?.providerPacketId).toBe("sig-packet-123");
  });

  it("deduplicates webhook deliveries and persists replay state", async () => {
    const repositories = createDrizzleRepositories(db);
    const delivery = webhookDeliveryRecordSchema.parse({
      id: crypto.randomUUID(),
      organizationId: demoIds.organizationId,
      officeId: demoIds.officeId,
      provider: "twilio_voice",
      eventType: "call.completed",
      idempotencyKey: "twilio:call:123",
      requestBody: { callSid: "CA123" },
      signatureValid: true,
      deliveryStatus: "accepted",
      replayCount: 0,
      receivedAt: new Date().toISOString()
    });

    await repositories.webhookDeliveries.record(delivery);
    await repositories.webhookDeliveries.record({
      ...delivery,
      id: crypto.randomUUID()
    });
    const replayed = await repositories.webhookDeliveries.markReplayed(delivery.id);

    const rows = await db.select().from(webhookDeliveriesTable);
    const lookup = await repositories.webhookDeliveries.getByIdempotencyKey(delivery.idempotencyKey);

    expect(rows).toHaveLength(1);
    expect(lookup?.id).toBe(delivery.id);
    expect(replayed.deliveryStatus).toBe("replayed");
    expect(replayed.replayCount).toBe(1);
  });

  it("persists immutable audit events with chained hashes", async () => {
    const repositories = createDrizzleRepositories(db);
    const first = await repositories.auditEvents.append({
      id: crypto.randomUUID(),
      category: "lead",
      action: "lead.created",
      entityType: "lead",
      entityId: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      actor: {
        actorType: "system",
        actorLabel: "seed_script"
      },
      context: {
        requestId: crypto.randomUUID(),
        correlationId: crypto.randomUUID(),
        organizationId: demoIds.organizationId,
        officeId: demoIds.officeId,
        ipAddress: "127.0.0.1",
        userAgent: "vitest"
      },
      changes: {},
      metadata: {}
    });

    const second = await repositories.auditEvents.append({
      id: crypto.randomUUID(),
      category: "workflow",
      action: "lead.status.assigned",
      entityType: "lead",
      entityId: first.entityId,
      occurredAt: new Date().toISOString(),
      actor: {
        actorType: "user",
        actorId: demoIds.intakeManagerUserId,
        actorLabel: "intake_assignment"
      },
      context: {
        requestId: crypto.randomUUID(),
        correlationId: crypto.randomUUID(),
        organizationId: demoIds.organizationId,
        officeId: demoIds.officeId
      },
      changes: {
        previousStatus: "new",
        nextStatus: "assigned"
      },
      metadata: {}
    });

    const rows = await db
      .select()
      .from(auditEventsTable)
      .where(eq(auditEventsTable.organizationId, demoIds.organizationId));

    expect(rows).toHaveLength(2);
    expect(second.previousHash).toBe(first.hash);
    expect(rows[0]?.actorLabel).toBe("seed_script");
  });
});
