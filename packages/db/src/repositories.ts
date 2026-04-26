import { appendImmutableEvent, type ImmutableEventEnvelope } from "@xenteck/audit";
import {
  adminSettingsSchema,
  appointmentRecordSchema,
  callEventSchema,
  defaultAdminSettings,
  documentRequestRecordSchema,
  documentRecordSchema,
  leadRecordSchema,
  messageEventSchema,
  secureIntakePacketSchema,
  signatureRecordSchema,
  triageAssessmentSchema,
  voiceIntakeSessionSchema,
  webhookDeliveryRecordSchema,
  workflowEventSchema,
  workflowRunSchema,
  type AdminSettings,
  type AppointmentRecord,
  type CallEvent,
  type DocumentRequestRecord,
  type DocumentRecord,
  type LeadRecord,
  type MessageEventRecord,
  type SecureIntakePacket,
  type SignatureRecord,
  type TriageAssessment,
  type VoiceIntakeSession,
  type WebhookDeliveryRecord,
  type WorkflowEvent,
  type WorkflowRun
} from "@xenteck/core";
import { and, desc, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "./client";
import * as schema from "./schema";

type LeadRow = typeof schema.leads.$inferSelect;
type CallEventRow = typeof schema.callEvents.$inferSelect;
type VoiceIntakeSessionRow = typeof schema.voiceIntakeSessions.$inferSelect;
type TriageAssessmentRow = typeof schema.triageAssessments.$inferSelect;
type AdminSettingsRow = typeof schema.adminSettings.$inferSelect;
type WebhookDeliveryRow = typeof schema.webhookDeliveries.$inferSelect;
type AuditEventRow = typeof schema.auditEvents.$inferSelect;
type WorkflowRunRow = typeof schema.workflowRuns.$inferSelect;
type WorkflowEventRow = typeof schema.workflowEvents.$inferSelect;
type MessageEventRow = typeof schema.messageEvents.$inferSelect;
type DocumentRow = typeof schema.documents.$inferSelect;
type IntakePacketRow = typeof schema.intakePackets.$inferSelect;
type DocumentRequestRow = typeof schema.documentRequests.$inferSelect;
type SignatureRow = typeof schema.signatures.$inferSelect;
type AppointmentRow = typeof schema.appointments.$inferSelect;

function toIso(value: Date | string | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function normalizeStringRecord(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(input as Record<string, unknown>).map(([key, value]) => [key, String(value)])
  );
}

function getOptionalStringValue(
  input: Record<string, unknown>,
  key: string
): string | undefined {
  const value = input[key];
  return typeof value === "string" ? value : undefined;
}

function mapLead(row: LeadRow): LeadRecord {
  return leadRecordSchema.parse({
    id: row.id,
    organizationId: row.organizationId,
    officeId: row.officeId,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    email: row.email ?? undefined,
    status: row.status,
    sourceChannel: row.sourceChannel,
    sourceName: row.sourceName,
    campaign: row.campaign ?? undefined,
    keyword: row.keyword ?? undefined,
    accidentDate: row.accidentDate,
    accidentType: row.accidentType,
    jurisdictionState: row.jurisdictionState,
    injurySeverity: row.injurySeverity,
    treatmentStatus: row.treatmentStatus,
    liabilityClarity: row.liabilityClarity,
    insuranceKnowledge: row.insuranceKnowledge,
    representationStatus: row.representationStatus,
    statuteConcern: row.statuteConcern,
    incidentSummary: row.incidentSummary,
    urgencyScore: row.urgencyScore,
    qualificationCategory: row.qualificationCategory ?? undefined,
    assignedUserId: row.assignedUserId ?? undefined,
    firstContactAt: toIso(row.firstContactAt),
    retainedAt: toIso(row.retainedAt),
    responseDueAt: row.responseDueAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

function mapCallEvent(row: CallEventRow): CallEvent {
  return callEventSchema.parse({
    id: row.id,
    leadId: row.leadId ?? undefined,
    organizationId: row.organizationId,
    officeId: row.officeId,
    provider: row.provider,
    callSid: row.callSid,
    fromPhone: row.fromPhone,
    toPhone: row.toPhone,
    direction: row.direction,
    answered: row.answered,
    durationSeconds: row.durationSeconds,
    ringDurationSeconds: row.ringDurationSeconds,
    occurredAt: row.occurredAt.toISOString(),
    transcriptReference: row.transcriptReference ?? undefined,
    recordingReference: row.recordingReference ?? undefined,
    sourceChannel: row.sourceChannel
  });
}

function mapVoiceIntakeSession(row: VoiceIntakeSessionRow): VoiceIntakeSession {
  return voiceIntakeSessionSchema.parse({
    id: row.id,
    organizationId: row.organizationId,
    officeId: row.officeId,
    leadId: row.leadId ?? undefined,
    callSid: row.callSid,
    fromPhone: row.fromPhone,
    toPhone: row.toPhone,
    status: row.status,
    currentStep: row.currentStep,
    collectedFields: row.collectedFields,
    transcript: row.transcript,
    handoffSummary: row.handoffSummary ?? undefined,
    decisionOutcome: row.decisionOutcome ?? undefined,
    fitLevel: row.fitLevel ?? undefined,
    transferStatus: row.transferStatus ?? undefined,
    startedAt: row.startedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: toIso(row.completedAt)
  });
}

function mapTriageAssessment(row: TriageAssessmentRow): TriageAssessment {
  return triageAssessmentSchema.parse({
    id: row.id,
    leadId: row.leadId,
    category: row.category,
    urgencyScore: row.urgencyScore,
    qualificationScore: row.qualificationScore,
    statuteConcern: row.statuteConcern,
    factors: row.factors,
    summary: row.summary,
    staffEditable: true,
    reviewedByUserId: row.reviewedByUserId ?? undefined,
    reviewedAt: toIso(row.reviewedAt)
  });
}

function mapAdminSettings(row: AdminSettingsRow): AdminSettings {
  return adminSettingsSchema.parse({
    ringTimeoutSeconds: row.ringTimeoutSeconds,
    missedCallThresholdSeconds: row.missedCallThresholdSeconds,
    quietHoursStartHour: row.quietHoursStartHour,
    quietHoursEndHour: row.quietHoursEndHour,
    officeHoursTimeZone: row.officeHoursTimeZone,
    officeHoursWeekdaysStart: row.officeHoursWeekdaysStart,
    officeHoursWeekdaysEnd: row.officeHoursWeekdaysEnd,
    afterHoursAcknowledgementSms: row.afterHoursAcknowledgementSms,
    acknowledgementEmailSubject: row.acknowledgementEmailSubject,
    acknowledgementEmailBody: row.acknowledgementEmailBody
  });
}

function mapAppointment(row: AppointmentRow): AppointmentRecord {
  return appointmentRecordSchema.parse({
    id: row.id,
    organizationId: row.organizationId,
    officeId: row.officeId,
    leadId: row.leadId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    bookingChannel: row.bookingChannel,
    calendarProvider: row.calendarProvider,
    providerEventId: row.providerEventId ?? undefined,
    externalUrl: row.externalUrl ?? undefined,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

function mapWebhookDelivery(row: WebhookDeliveryRow): WebhookDeliveryRecord {
  return webhookDeliveryRecordSchema.parse({
    id: row.id,
    organizationId: row.organizationId,
    officeId: row.officeId ?? undefined,
    provider: row.provider,
    eventType: row.eventType,
    idempotencyKey: row.idempotencyKey,
    requestBody: row.requestBody,
    signatureValid: row.signatureValid,
    deliveryStatus: row.deliveryStatus,
    errorMessage: row.errorMessage ?? undefined,
    replayCount: row.replayCount,
    receivedAt: row.receivedAt.toISOString()
  });
}

function mapAuditEvent(row: AuditEventRow): ImmutableEventEnvelope {
  return {
    id: row.id,
    category: row.category as ImmutableEventEnvelope["category"],
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    occurredAt: row.occurredAt.toISOString(),
    actor: {
      actorType: row.actorType as ImmutableEventEnvelope["actor"]["actorType"],
      actorId: row.actorId ?? undefined,
      actorLabel: row.actorLabel ?? undefined
    },
    context: {
      requestId: row.requestId,
      correlationId: row.correlationId,
      organizationId: row.organizationId,
      officeId: row.officeId ?? undefined,
      ipAddress: row.ipAddress ?? undefined,
      userAgent: row.userAgent ?? undefined
    },
    changes: row.changes as Record<string, unknown>,
    metadata: row.metadata as Record<string, unknown>,
    previousHash: row.previousHash ?? undefined,
    hash: row.hash
  };
}

function mapWorkflowRun(row: WorkflowRunRow): WorkflowRun {
  return workflowRunSchema.parse({
    id: row.id,
    leadId: row.leadId,
    workflowKey: row.workflowKey,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    startedAt: row.startedAt.toISOString(),
    completedAt: toIso(row.completedAt)
  });
}

function mapWorkflowEvent(row: WorkflowEventRow): WorkflowEvent {
  return workflowEventSchema.parse({
    id: row.id,
    leadId: row.leadId,
    runId: row.runId,
    action: row.action,
    previousStatus: row.previousStatus ?? undefined,
    nextStatus: row.nextStatus,
    occurredAt: row.occurredAt.toISOString(),
    actorType: row.actorType,
    actorId: row.actorId ?? undefined,
    reason: row.reason,
    metadata: normalizeStringRecord(row.metadata)
  });
}

function mapMessageEvent(row: MessageEventRow): MessageEventRecord {
  return messageEventSchema.parse({
    id: row.id,
    leadId: row.leadId ?? undefined,
    organizationId: row.organizationId,
    officeId: row.officeId,
    channel: row.channel,
    direction: row.direction,
    body: row.body,
    templateKey: row.templateKey ?? undefined,
    providerMessageId: row.providerMessageId ?? undefined,
    deliveredAt: row.deliveredAt.toISOString(),
    actorId: row.actorId ?? undefined
  });
}

function mapDocument(row: DocumentRow): DocumentRecord {
  return documentRecordSchema.parse({
    id: row.id,
    leadId: row.leadId,
    intakePacketId: row.intakePacketId ?? undefined,
    documentRequestId: row.documentRequestId ?? undefined,
    storageBucket: row.storageBucket,
    storageKey: row.storageKey,
    documentKind: row.documentKind,
    fileName: row.fileName,
    contentType: row.contentType,
    status: row.status,
    uploadedByUserId: row.uploadedByUserId ?? undefined,
    uploadGrantedAt: row.uploadGrantedAt.toISOString(),
    uploadedAt: toIso(row.uploadedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

function mapIntakePacket(row: IntakePacketRow): SecureIntakePacket {
  return secureIntakePacketSchema.parse({
    id: row.id,
    leadId: row.leadId,
    organizationId: row.organizationId,
    officeId: row.officeId,
    status: row.status,
    packetVersion: row.packetVersion,
    createdByUserId: row.createdByUserId ?? undefined,
    completedAt: toIso(row.completedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

function mapDocumentRequest(row: DocumentRequestRow): DocumentRequestRecord {
  return documentRequestRecordSchema.parse({
    id: row.id,
    leadId: row.leadId,
    intakePacketId: row.intakePacketId,
    organizationId: row.organizationId,
    officeId: row.officeId,
    documentKind: row.documentKind,
    title: row.title,
    instructions: row.instructions ?? undefined,
    required: row.required,
    status: row.status,
    requestedByUserId: row.requestedByUserId ?? undefined,
    linkedDocumentId: row.linkedDocumentId ?? undefined,
    requestedAt: row.requestedAt.toISOString(),
    uploadGrantedAt: toIso(row.uploadGrantedAt),
    uploadedAt: toIso(row.uploadedAt),
    reviewedAt: toIso(row.reviewedAt),
    fulfilledAt: toIso(row.fulfilledAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

function mapSignature(row: SignatureRow): SignatureRecord {
  return signatureRecordSchema.parse({
    id: row.id,
    intakePacketId: row.intakePacketId,
    leadId: row.leadId,
    organizationId: row.organizationId,
    officeId: row.officeId,
    provider: row.provider,
    providerPacketId: row.providerPacketId,
    signingUrl: row.signingUrl ?? undefined,
    status: row.status,
    preparedByUserId: row.preparedByUserId ?? undefined,
    preparedAt: row.preparedAt.toISOString(),
    sentAt: toIso(row.sentAt),
    signedAt: toIso(row.signedAt),
    updatedAt: row.updatedAt.toISOString()
  });
}

export interface LeadRepository {
  listRecent(limit?: number): Promise<LeadRecord[]>;
  listRecentByScope(input: { organizationId: string; officeId?: string; limit?: number }): Promise<LeadRecord[]>;
  getById(leadId: string): Promise<LeadRecord | null>;
  getByIdInOrganization(leadId: string, organizationId: string): Promise<LeadRecord | null>;
  createFromIntake(input: { lead: LeadRecord; rawPayload: Record<string, unknown> }): Promise<LeadRecord>;
  update(lead: LeadRecord): Promise<LeadRecord>;
  recordAssignment(input: {
    leadId: string;
    assignedUserId: string;
    assignedByUserId?: string;
    reason: string;
    assignedAt: string;
  }): Promise<void>;
  createTriageAssessment(assessment: TriageAssessment): Promise<TriageAssessment>;
  listCallEvents(limit?: number): Promise<CallEvent[]>;
  listCallEventsByScope(input: { organizationId: string; officeId?: string; limit?: number }): Promise<CallEvent[]>;
  recordCallEvent(callEvent: CallEvent): Promise<CallEvent>;
}

export interface VoiceIntakeSessionRepository {
  create(session: VoiceIntakeSession): Promise<VoiceIntakeSession>;
  getById(sessionId: string): Promise<VoiceIntakeSession | null>;
  getByCallSid(callSid: string): Promise<VoiceIntakeSession | null>;
  update(session: VoiceIntakeSession): Promise<VoiceIntakeSession>;
}

export interface WorkflowRunRepository {
  create(run: WorkflowRun): Promise<WorkflowRun>;
  getByIdempotencyKey(idempotencyKey: string): Promise<WorkflowRun | null>;
  updateStatus(input: { runId: string; status: WorkflowRun["status"]; completedAt?: string }): Promise<WorkflowRun>;
}

export interface WorkflowEventRepository {
  record(event: WorkflowEvent): Promise<WorkflowEvent>;
}

export interface MessageEventRepository {
  record(event: MessageEventRecord): Promise<MessageEventRecord>;
}

export interface DocumentRepository {
  create(document: DocumentRecord): Promise<DocumentRecord>;
  getById(documentId: string): Promise<DocumentRecord | null>;
  getByStorageKey(storageKey: string): Promise<DocumentRecord | null>;
  update(document: DocumentRecord): Promise<DocumentRecord>;
}

export interface SecureIntakeRepository {
  createPacket(packet: SecureIntakePacket): Promise<SecureIntakePacket>;
  getPacketById(packetId: string): Promise<SecureIntakePacket | null>;
  getLatestPacketByLeadId(leadId: string): Promise<SecureIntakePacket | null>;
  updatePacket(packet: SecureIntakePacket): Promise<SecureIntakePacket>;
  createDocumentRequest(request: DocumentRequestRecord): Promise<DocumentRequestRecord>;
  getDocumentRequestById(requestId: string): Promise<DocumentRequestRecord | null>;
  listDocumentRequestsByPacketId(packetId: string): Promise<DocumentRequestRecord[]>;
  updateDocumentRequest(request: DocumentRequestRecord): Promise<DocumentRequestRecord>;
  createSignature(signature: SignatureRecord): Promise<SignatureRecord>;
  getLatestSignatureByPacketId(packetId: string): Promise<SignatureRecord | null>;
  listSignaturesByPacketId(packetId: string): Promise<SignatureRecord[]>;
  updateSignature(signature: SignatureRecord): Promise<SignatureRecord>;
}

export interface AppointmentRepository {
  create(appointment: AppointmentRecord): Promise<AppointmentRecord>;
  getById(appointmentId: string): Promise<AppointmentRecord | null>;
  getByLeadAndStartsAt(input: { leadId: string; startsAt: string }): Promise<AppointmentRecord | null>;
  listByLeadId(leadId: string): Promise<AppointmentRecord[]>;
}

export interface AdminSettingsRepository {
  getByOrganization(organizationId: string): Promise<AdminSettings>;
  upsert(organizationId: string, officeId: string | undefined, settings: AdminSettings): Promise<AdminSettings>;
}

export interface WebhookDeliveryRepository {
  record(delivery: WebhookDeliveryRecord): Promise<WebhookDeliveryRecord>;
  getById(deliveryId: string): Promise<WebhookDeliveryRecord | null>;
  getByIdempotencyKey(idempotencyKey: string): Promise<WebhookDeliveryRecord | null>;
  updateStatus(input: {
    deliveryId: string;
    deliveryStatus: string;
    errorMessage?: string | null;
    replayCount?: number;
  }): Promise<WebhookDeliveryRecord>;
  markReplayed(deliveryId: string): Promise<WebhookDeliveryRecord>;
}

export interface AuditEventRepository {
  append(input: Omit<ImmutableEventEnvelope, "hash" | "previousHash">): Promise<ImmutableEventEnvelope>;
}

export interface PlatformRepositories {
  leads: LeadRepository;
  voiceIntakeSessions: VoiceIntakeSessionRepository;
  workflowRuns: WorkflowRunRepository;
  workflowEvents: WorkflowEventRepository;
  messageEvents: MessageEventRepository;
  appointments: AppointmentRepository;
  documents: DocumentRepository;
  secureIntake: SecureIntakeRepository;
  adminSettings: AdminSettingsRepository;
  webhookDeliveries: WebhookDeliveryRepository;
  auditEvents: AuditEventRepository;
}

class DrizzleLeadRepository implements LeadRepository {
  constructor(private readonly db: DbExecutor) {}

  async listRecent(limit = 25): Promise<LeadRecord[]> {
    const rows = await this.db.select().from(schema.leads).orderBy(desc(schema.leads.createdAt)).limit(limit);
    return rows.map(mapLead);
  }

  async listRecentByScope(input: { organizationId: string; officeId?: string; limit?: number }): Promise<LeadRecord[]> {
    const rows = await this.db
      .select()
      .from(schema.leads)
      .where(
        input.officeId
          ? and(eq(schema.leads.organizationId, input.organizationId), eq(schema.leads.officeId, input.officeId))
          : eq(schema.leads.organizationId, input.organizationId)
      )
      .orderBy(desc(schema.leads.createdAt))
      .limit(input.limit ?? 25);

    return rows.map(mapLead);
  }

  async getById(leadId: string): Promise<LeadRecord | null> {
    const [row] = await this.db.select().from(schema.leads).where(eq(schema.leads.id, leadId)).limit(1);
    return row ? mapLead(row) : null;
  }

  async getByIdInOrganization(leadId: string, organizationId: string): Promise<LeadRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.leads)
      .where(and(eq(schema.leads.id, leadId), eq(schema.leads.organizationId, organizationId)))
      .limit(1);

    return row ? mapLead(row) : null;
  }

  async createFromIntake(input: { lead: LeadRecord; rawPayload: Record<string, unknown> }): Promise<LeadRecord> {
    const [leadRow] = await this.db
      .insert(schema.leads)
      .values({
        id: input.lead.id,
        organizationId: input.lead.organizationId,
        officeId: input.lead.officeId,
        firstName: input.lead.firstName,
        lastName: input.lead.lastName,
        phone: input.lead.phone,
        email: input.lead.email,
        status: input.lead.status,
        sourceName: input.lead.sourceName,
        sourceChannel: input.lead.sourceChannel,
        campaign: input.lead.campaign ?? null,
        keyword: input.lead.keyword ?? null,
        accidentDate: input.lead.accidentDate,
        accidentType: input.lead.accidentType,
        jurisdictionState: input.lead.jurisdictionState,
        injurySeverity: input.lead.injurySeverity,
        treatmentStatus: input.lead.treatmentStatus,
        liabilityClarity: input.lead.liabilityClarity,
        insuranceKnowledge: input.lead.insuranceKnowledge,
        representationStatus: input.lead.representationStatus,
        statuteConcern: input.lead.statuteConcern,
        incidentSummary: input.lead.incidentSummary,
        urgencyScore: input.lead.urgencyScore,
        qualificationCategory: input.lead.qualificationCategory ?? null,
        assignedUserId: input.lead.assignedUserId ?? null,
        firstContactAt: input.lead.firstContactAt ? new Date(input.lead.firstContactAt) : null,
        retainedAt: input.lead.retainedAt ? new Date(input.lead.retainedAt) : null,
        responseDueAt: new Date(input.lead.responseDueAt),
        createdAt: new Date(input.lead.createdAt),
        updatedAt: new Date(input.lead.updatedAt)
      })
      .returning();

    if (!leadRow) {
      throw new Error(`Lead ${input.lead.id} could not be created`);
    }

    await this.db.insert(schema.formSubmissions).values({
      leadId: input.lead.id,
      organizationId: input.lead.organizationId,
      officeId: input.lead.officeId,
      rawPayload: input.rawPayload
    });

    await this.db.insert(schema.leadContacts).values([
      {
        leadId: input.lead.id,
        kind: "phone",
        value: input.lead.phone,
        isPrimary: true
      },
      ...(input.lead.email
        ? [
            {
              leadId: input.lead.id,
              kind: "email",
              value: input.lead.email,
              isPrimary: false
            }
          ]
        : [])
    ]);

    await this.db.insert(schema.attributionTouches).values({
      leadId: input.lead.id,
      sourceName: input.lead.sourceName,
      sourceChannel: input.lead.sourceChannel,
      campaign: input.lead.campaign,
      keyword: input.lead.keyword,
      landingPage: getOptionalStringValue(input.rawPayload, "landingPage"),
      touchedAt: new Date(input.lead.createdAt)
    });

    return mapLead(leadRow);
  }

  async update(lead: LeadRecord): Promise<LeadRecord> {
    const [row] = await this.db
      .update(schema.leads)
      .set({
        status: lead.status,
        campaign: lead.campaign ?? null,
        keyword: lead.keyword ?? null,
        urgencyScore: lead.urgencyScore,
        qualificationCategory: lead.qualificationCategory ?? null,
        assignedUserId: lead.assignedUserId ?? null,
        firstContactAt: lead.firstContactAt ? new Date(lead.firstContactAt) : null,
        retainedAt: lead.retainedAt ? new Date(lead.retainedAt) : null,
        responseDueAt: new Date(lead.responseDueAt),
        updatedAt: new Date(lead.updatedAt)
      })
      .where(eq(schema.leads.id, lead.id))
      .returning();

    if (!row) {
      throw new Error(`Lead ${lead.id} was not found`);
    }

    return mapLead(row);
  }

  async recordAssignment(input: {
    leadId: string;
    assignedUserId: string;
    assignedByUserId?: string;
    reason: string;
    assignedAt: string;
  }): Promise<void> {
    await this.db.insert(schema.intakeAssignments).values({
      leadId: input.leadId,
      assignedUserId: input.assignedUserId,
      assignedByUserId: input.assignedByUserId ?? null,
      assignmentReason: input.reason,
      assignedAt: new Date(input.assignedAt)
    });
  }

  async createTriageAssessment(assessment: TriageAssessment): Promise<TriageAssessment> {
    const [row] = await this.db
      .insert(schema.triageAssessments)
      .values({
        id: assessment.id,
        leadId: assessment.leadId,
        category: assessment.category,
        urgencyScore: assessment.urgencyScore,
        qualificationScore: assessment.qualificationScore,
        statuteConcern: assessment.statuteConcern,
        factors: assessment.factors,
        summary: assessment.summary,
        reviewedByUserId: assessment.reviewedByUserId ?? null,
        reviewedAt: assessment.reviewedAt ? new Date(assessment.reviewedAt) : null
      })
      .returning();

    if (!row) {
      throw new Error(`Triage assessment ${assessment.id} could not be created`);
    }

    return mapTriageAssessment(row);
  }

  async listCallEvents(limit = 50): Promise<CallEvent[]> {
    const rows = await this.db.select().from(schema.callEvents).orderBy(desc(schema.callEvents.occurredAt)).limit(limit);
    return rows.map(mapCallEvent);
  }

  async listCallEventsByScope(input: { organizationId: string; officeId?: string; limit?: number }): Promise<CallEvent[]> {
    const rows = await this.db
      .select()
      .from(schema.callEvents)
      .where(
        input.officeId
          ? and(eq(schema.callEvents.organizationId, input.organizationId), eq(schema.callEvents.officeId, input.officeId))
          : eq(schema.callEvents.organizationId, input.organizationId)
      )
      .orderBy(desc(schema.callEvents.occurredAt))
      .limit(input.limit ?? 50);

    return rows.map(mapCallEvent);
  }

  async recordCallEvent(callEvent: CallEvent): Promise<CallEvent> {
    const [existing] = await this.db
      .select()
      .from(schema.callEvents)
      .where(and(eq(schema.callEvents.callSid, callEvent.callSid), eq(schema.callEvents.provider, callEvent.provider)))
      .limit(1);

    if (existing) {
      const [updated] = await this.db
        .update(schema.callEvents)
        .set({
          leadId: existing.leadId ?? callEvent.leadId ?? null,
          answered: existing.answered || callEvent.answered,
          durationSeconds: Math.max(existing.durationSeconds, callEvent.durationSeconds),
          ringDurationSeconds: Math.max(existing.ringDurationSeconds, callEvent.ringDurationSeconds),
          transcriptReference: existing.transcriptReference ?? callEvent.transcriptReference ?? null,
          recordingReference: existing.recordingReference ?? callEvent.recordingReference ?? null
        })
        .where(eq(schema.callEvents.id, existing.id))
        .returning();

      return mapCallEvent(updated ?? existing);
    }

    const [row] = await this.db
      .insert(schema.callEvents)
      .values({
        id: callEvent.id,
        leadId: callEvent.leadId ?? null,
        organizationId: callEvent.organizationId,
        officeId: callEvent.officeId,
        provider: callEvent.provider,
        callSid: callEvent.callSid,
        fromPhone: callEvent.fromPhone,
        toPhone: callEvent.toPhone,
        direction: callEvent.direction,
        answered: callEvent.answered,
        durationSeconds: callEvent.durationSeconds,
        ringDurationSeconds: callEvent.ringDurationSeconds,
        occurredAt: new Date(callEvent.occurredAt),
        sourceChannel: callEvent.sourceChannel,
        transcriptReference: callEvent.transcriptReference ?? null,
        recordingReference: callEvent.recordingReference ?? null
      })
      .returning();

    if (!row) {
      throw new Error(`Call event ${callEvent.id} could not be created`);
    }

    return mapCallEvent(row);
  }
}

class DrizzleVoiceIntakeSessionRepository implements VoiceIntakeSessionRepository {
  constructor(private readonly db: DbExecutor) {}

  async create(session: VoiceIntakeSession): Promise<VoiceIntakeSession> {
    const [existing] = await this.db
      .select()
      .from(schema.voiceIntakeSessions)
      .where(eq(schema.voiceIntakeSessions.callSid, session.callSid))
      .limit(1);

    if (existing) {
      return mapVoiceIntakeSession(existing);
    }

    const [row] = await this.db
      .insert(schema.voiceIntakeSessions)
      .values({
        id: session.id,
        organizationId: session.organizationId,
        officeId: session.officeId,
        leadId: session.leadId ?? null,
        callSid: session.callSid,
        fromPhone: session.fromPhone,
        toPhone: session.toPhone,
        status: session.status,
        currentStep: session.currentStep,
        collectedFields: session.collectedFields,
        transcript: session.transcript,
        handoffSummary: session.handoffSummary ?? null,
        decisionOutcome: session.decisionOutcome ?? null,
        fitLevel: session.fitLevel ?? null,
        transferStatus: session.transferStatus ?? null,
        startedAt: new Date(session.startedAt),
        updatedAt: new Date(session.updatedAt),
        completedAt: session.completedAt ? new Date(session.completedAt) : null
      })
      .returning();

    if (!row) {
      throw new Error(`Voice intake session ${session.id} could not be created`);
    }

    return mapVoiceIntakeSession(row);
  }

  async getById(sessionId: string): Promise<VoiceIntakeSession | null> {
    const [row] = await this.db
      .select()
      .from(schema.voiceIntakeSessions)
      .where(eq(schema.voiceIntakeSessions.id, sessionId))
      .limit(1);

    return row ? mapVoiceIntakeSession(row) : null;
  }

  async getByCallSid(callSid: string): Promise<VoiceIntakeSession | null> {
    const [row] = await this.db
      .select()
      .from(schema.voiceIntakeSessions)
      .where(eq(schema.voiceIntakeSessions.callSid, callSid))
      .limit(1);

    return row ? mapVoiceIntakeSession(row) : null;
  }

  async update(session: VoiceIntakeSession): Promise<VoiceIntakeSession> {
    const [row] = await this.db
      .update(schema.voiceIntakeSessions)
      .set({
        leadId: session.leadId ?? null,
        status: session.status,
        currentStep: session.currentStep,
        collectedFields: session.collectedFields,
        transcript: session.transcript,
        handoffSummary: session.handoffSummary ?? null,
        decisionOutcome: session.decisionOutcome ?? null,
        fitLevel: session.fitLevel ?? null,
        transferStatus: session.transferStatus ?? null,
        updatedAt: new Date(session.updatedAt),
        completedAt: session.completedAt ? new Date(session.completedAt) : null
      })
      .where(eq(schema.voiceIntakeSessions.id, session.id))
      .returning();

    if (!row) {
      throw new Error(`Voice intake session ${session.id} was not found`);
    }

    return mapVoiceIntakeSession(row);
  }
}

class DrizzleWorkflowRunRepository implements WorkflowRunRepository {
  constructor(private readonly db: DbExecutor) {}

  async create(run: WorkflowRun): Promise<WorkflowRun> {
    const [existing] = await this.db
      .select()
      .from(schema.workflowRuns)
      .where(eq(schema.workflowRuns.idempotencyKey, run.idempotencyKey))
      .limit(1);

    if (existing) {
      return mapWorkflowRun(existing);
    }

    const [row] = await this.db
      .insert(schema.workflowRuns)
      .values({
        id: run.id,
        leadId: run.leadId,
        workflowKey: run.workflowKey,
        status: run.status,
        idempotencyKey: run.idempotencyKey,
        startedAt: new Date(run.startedAt),
        completedAt: run.completedAt ? new Date(run.completedAt) : null
      })
      .returning();

    if (!row) {
      throw new Error(`Workflow run ${run.id} could not be created`);
    }

    return mapWorkflowRun(row);
  }

  async getByIdempotencyKey(idempotencyKey: string): Promise<WorkflowRun | null> {
    const [row] = await this.db
      .select()
      .from(schema.workflowRuns)
      .where(eq(schema.workflowRuns.idempotencyKey, idempotencyKey))
      .limit(1);

    return row ? mapWorkflowRun(row) : null;
  }

  async updateStatus(input: { runId: string; status: WorkflowRun["status"]; completedAt?: string }): Promise<WorkflowRun> {
    const [row] = await this.db
      .update(schema.workflowRuns)
      .set({
        status: input.status,
        completedAt: input.completedAt ? new Date(input.completedAt) : null
      })
      .where(eq(schema.workflowRuns.id, input.runId))
      .returning();

    if (!row) {
      throw new Error(`Workflow run ${input.runId} was not found`);
    }

    return mapWorkflowRun(row);
  }
}

class DrizzleWorkflowEventRepository implements WorkflowEventRepository {
  constructor(private readonly db: DbExecutor) {}

  async record(event: WorkflowEvent): Promise<WorkflowEvent> {
    const [row] = await this.db
      .insert(schema.workflowEvents)
      .values({
        id: event.id,
        leadId: event.leadId,
        runId: event.runId,
        action: event.action,
        previousStatus: event.previousStatus ?? null,
        nextStatus: event.nextStatus,
        actorType: event.actorType,
        actorId: event.actorId ?? null,
        reason: event.reason,
        metadata: event.metadata,
        occurredAt: new Date(event.occurredAt)
      })
      .returning();

    if (!row) {
      throw new Error(`Workflow event ${event.id} could not be created`);
    }

    return mapWorkflowEvent(row);
  }
}

class DrizzleMessageEventRepository implements MessageEventRepository {
  constructor(private readonly db: DbExecutor) {}

  async record(event: MessageEventRecord): Promise<MessageEventRecord> {
    if (event.providerMessageId) {
      const [existing] = await this.db
        .select()
        .from(schema.messageEvents)
        .where(eq(schema.messageEvents.providerMessageId, event.providerMessageId))
        .limit(1);

      if (existing) {
        return mapMessageEvent(existing);
      }
    }

    const [row] = await this.db
      .insert(schema.messageEvents)
      .values({
        id: event.id,
        leadId: event.leadId ?? null,
        organizationId: event.organizationId,
        officeId: event.officeId,
        channel: event.channel,
        direction: event.direction,
        body: event.body,
        templateKey: event.templateKey ?? null,
        providerMessageId: event.providerMessageId ?? null,
        deliveredAt: new Date(event.deliveredAt),
        actorId: event.actorId ?? null
      })
      .returning();

    if (!row) {
      throw new Error(`Message event ${event.id} could not be created`);
    }

    return mapMessageEvent(row);
  }
}

class DrizzleAppointmentRepository implements AppointmentRepository {
  constructor(private readonly db: DbExecutor) {}

  async create(appointment: AppointmentRecord): Promise<AppointmentRecord> {
    const [existing] = await this.db
      .select()
      .from(schema.appointments)
      .where(
        and(
          eq(schema.appointments.leadId, appointment.leadId),
          eq(schema.appointments.startsAt, new Date(appointment.startsAt))
        )
      )
      .limit(1);

    if (existing) {
      return mapAppointment(existing);
    }

    const [row] = await this.db
      .insert(schema.appointments)
      .values({
        id: appointment.id,
        organizationId: appointment.organizationId,
        officeId: appointment.officeId,
        leadId: appointment.leadId,
        startsAt: new Date(appointment.startsAt),
        endsAt: new Date(appointment.endsAt),
        bookingChannel: appointment.bookingChannel,
        calendarProvider: appointment.calendarProvider,
        providerEventId: appointment.providerEventId ?? null,
        externalUrl: appointment.externalUrl ?? null,
        status: appointment.status,
        createdAt: new Date(appointment.createdAt),
        updatedAt: new Date(appointment.updatedAt)
      })
      .returning();

    if (!row) {
      throw new Error(`Appointment ${appointment.id} could not be created`);
    }

    return mapAppointment(row);
  }

  async getById(appointmentId: string): Promise<AppointmentRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.appointments)
      .where(eq(schema.appointments.id, appointmentId))
      .limit(1);

    return row ? mapAppointment(row) : null;
  }

  async getByLeadAndStartsAt(input: {
    leadId: string;
    startsAt: string;
  }): Promise<AppointmentRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.appointments)
      .where(
        and(
          eq(schema.appointments.leadId, input.leadId),
          eq(schema.appointments.startsAt, new Date(input.startsAt))
        )
      )
      .limit(1);

    return row ? mapAppointment(row) : null;
  }

  async listByLeadId(leadId: string): Promise<AppointmentRecord[]> {
    const rows = await this.db
      .select()
      .from(schema.appointments)
      .where(eq(schema.appointments.leadId, leadId))
      .orderBy(desc(schema.appointments.startsAt));

    return rows.map(mapAppointment);
  }
}

class DrizzleDocumentRepository implements DocumentRepository {
  constructor(private readonly db: DbExecutor) {}

  async create(document: DocumentRecord): Promise<DocumentRecord> {
    const [existing] = await this.db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.storageKey, document.storageKey))
      .limit(1);

    if (existing) {
      return mapDocument(existing);
    }

    const [row] = await this.db
      .insert(schema.documents)
      .values({
        id: document.id,
        leadId: document.leadId,
        intakePacketId: document.intakePacketId ?? null,
        documentRequestId: document.documentRequestId ?? null,
        storageBucket: document.storageBucket,
        storageKey: document.storageKey,
        documentKind: document.documentKind,
        fileName: document.fileName,
        contentType: document.contentType,
        status: document.status,
        uploadedByUserId: document.uploadedByUserId ?? null,
        uploadGrantedAt: new Date(document.uploadGrantedAt),
        uploadedAt: document.uploadedAt ? new Date(document.uploadedAt) : null,
        createdAt: new Date(document.createdAt),
        updatedAt: new Date(document.updatedAt)
      })
      .returning();

    if (!row) {
      throw new Error(`Document metadata ${document.id} could not be created`);
    }

    return mapDocument(row);
  }

  async getById(documentId: string): Promise<DocumentRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.id, documentId))
      .limit(1);

    return row ? mapDocument(row) : null;
  }

  async getByStorageKey(storageKey: string): Promise<DocumentRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.storageKey, storageKey))
      .limit(1);

    return row ? mapDocument(row) : null;
  }

  async update(document: DocumentRecord): Promise<DocumentRecord> {
    const [row] = await this.db
      .update(schema.documents)
      .set({
        intakePacketId: document.intakePacketId ?? null,
        documentRequestId: document.documentRequestId ?? null,
        status: document.status,
        uploadedByUserId: document.uploadedByUserId ?? null,
        uploadedAt: document.uploadedAt ? new Date(document.uploadedAt) : null,
        updatedAt: new Date(document.updatedAt)
      })
      .where(eq(schema.documents.id, document.id))
      .returning();

    if (!row) {
      throw new Error(`Document metadata ${document.id} was not found`);
    }

    return mapDocument(row);
  }
}

class DrizzleSecureIntakeRepository implements SecureIntakeRepository {
  constructor(private readonly db: DbExecutor) {}

  async createPacket(packet: SecureIntakePacket): Promise<SecureIntakePacket> {
    const [row] = await this.db
      .insert(schema.intakePackets)
      .values({
        id: packet.id,
        leadId: packet.leadId,
        organizationId: packet.organizationId,
        officeId: packet.officeId,
        status: packet.status,
        packetVersion: packet.packetVersion,
        createdByUserId: packet.createdByUserId ?? null,
        completedAt: packet.completedAt ? new Date(packet.completedAt) : null,
        createdAt: new Date(packet.createdAt),
        updatedAt: new Date(packet.updatedAt)
      })
      .returning();

    if (!row) {
      throw new Error(`Secure intake packet ${packet.id} could not be created`);
    }

    return mapIntakePacket(row);
  }

  async getPacketById(packetId: string): Promise<SecureIntakePacket | null> {
    const [row] = await this.db
      .select()
      .from(schema.intakePackets)
      .where(eq(schema.intakePackets.id, packetId))
      .limit(1);

    return row ? mapIntakePacket(row) : null;
  }

  async getLatestPacketByLeadId(leadId: string): Promise<SecureIntakePacket | null> {
    const [row] = await this.db
      .select()
      .from(schema.intakePackets)
      .where(eq(schema.intakePackets.leadId, leadId))
      .orderBy(desc(schema.intakePackets.createdAt))
      .limit(1);

    return row ? mapIntakePacket(row) : null;
  }

  async updatePacket(packet: SecureIntakePacket): Promise<SecureIntakePacket> {
    const [row] = await this.db
      .update(schema.intakePackets)
      .set({
        status: packet.status,
        packetVersion: packet.packetVersion,
        completedAt: packet.completedAt ? new Date(packet.completedAt) : null,
        updatedAt: new Date(packet.updatedAt)
      })
      .where(eq(schema.intakePackets.id, packet.id))
      .returning();

    if (!row) {
      throw new Error(`Secure intake packet ${packet.id} was not found`);
    }

    return mapIntakePacket(row);
  }

  async createDocumentRequest(request: DocumentRequestRecord): Promise<DocumentRequestRecord> {
    const [row] = await this.db
      .insert(schema.documentRequests)
      .values({
        id: request.id,
        leadId: request.leadId,
        intakePacketId: request.intakePacketId,
        organizationId: request.organizationId,
        officeId: request.officeId,
        documentKind: request.documentKind,
        title: request.title,
        instructions: request.instructions ?? null,
        required: request.required,
        status: request.status,
        requestedByUserId: request.requestedByUserId ?? null,
        linkedDocumentId: request.linkedDocumentId ?? null,
        requestedAt: new Date(request.requestedAt),
        uploadGrantedAt: request.uploadGrantedAt ? new Date(request.uploadGrantedAt) : null,
        uploadedAt: request.uploadedAt ? new Date(request.uploadedAt) : null,
        reviewedAt: request.reviewedAt ? new Date(request.reviewedAt) : null,
        fulfilledAt: request.fulfilledAt ? new Date(request.fulfilledAt) : null,
        createdAt: new Date(request.createdAt),
        updatedAt: new Date(request.updatedAt)
      })
      .returning();

    if (!row) {
      throw new Error(`Document request ${request.id} could not be created`);
    }

    return mapDocumentRequest(row);
  }

  async getDocumentRequestById(requestId: string): Promise<DocumentRequestRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.documentRequests)
      .where(eq(schema.documentRequests.id, requestId))
      .limit(1);

    return row ? mapDocumentRequest(row) : null;
  }

  async listDocumentRequestsByPacketId(packetId: string): Promise<DocumentRequestRecord[]> {
    const rows = await this.db
      .select()
      .from(schema.documentRequests)
      .where(eq(schema.documentRequests.intakePacketId, packetId))
      .orderBy(schema.documentRequests.createdAt);

    return rows.map(mapDocumentRequest);
  }

  async updateDocumentRequest(request: DocumentRequestRecord): Promise<DocumentRequestRecord> {
    const [row] = await this.db
      .update(schema.documentRequests)
      .set({
        title: request.title,
        instructions: request.instructions ?? null,
        required: request.required,
        status: request.status,
        linkedDocumentId: request.linkedDocumentId ?? null,
        uploadGrantedAt: request.uploadGrantedAt ? new Date(request.uploadGrantedAt) : null,
        uploadedAt: request.uploadedAt ? new Date(request.uploadedAt) : null,
        reviewedAt: request.reviewedAt ? new Date(request.reviewedAt) : null,
        fulfilledAt: request.fulfilledAt ? new Date(request.fulfilledAt) : null,
        updatedAt: new Date(request.updatedAt)
      })
      .where(eq(schema.documentRequests.id, request.id))
      .returning();

    if (!row) {
      throw new Error(`Document request ${request.id} was not found`);
    }

    return mapDocumentRequest(row);
  }

  async createSignature(signature: SignatureRecord): Promise<SignatureRecord> {
    const [row] = await this.db
      .insert(schema.signatures)
      .values({
        id: signature.id,
        intakePacketId: signature.intakePacketId,
        leadId: signature.leadId,
        organizationId: signature.organizationId,
        officeId: signature.officeId,
        provider: signature.provider,
        providerPacketId: signature.providerPacketId,
        signingUrl: signature.signingUrl ?? null,
        status: signature.status,
        preparedByUserId: signature.preparedByUserId ?? null,
        preparedAt: new Date(signature.preparedAt),
        sentAt: signature.sentAt ? new Date(signature.sentAt) : null,
        signedAt: signature.signedAt ? new Date(signature.signedAt) : null,
        updatedAt: new Date(signature.updatedAt)
      })
      .returning();

    if (!row) {
      throw new Error(`Signature packet ${signature.id} could not be created`);
    }

    return mapSignature(row);
  }

  async getLatestSignatureByPacketId(packetId: string): Promise<SignatureRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.signatures)
      .where(eq(schema.signatures.intakePacketId, packetId))
      .orderBy(desc(schema.signatures.preparedAt))
      .limit(1);

    return row ? mapSignature(row) : null;
  }

  async listSignaturesByPacketId(packetId: string): Promise<SignatureRecord[]> {
    const rows = await this.db
      .select()
      .from(schema.signatures)
      .where(eq(schema.signatures.intakePacketId, packetId))
      .orderBy(desc(schema.signatures.preparedAt));

    return rows.map(mapSignature);
  }

  async updateSignature(signature: SignatureRecord): Promise<SignatureRecord> {
    const [row] = await this.db
      .update(schema.signatures)
      .set({
        status: signature.status,
        signingUrl: signature.signingUrl ?? null,
        sentAt: signature.sentAt ? new Date(signature.sentAt) : null,
        signedAt: signature.signedAt ? new Date(signature.signedAt) : null,
        updatedAt: new Date(signature.updatedAt)
      })
      .where(eq(schema.signatures.id, signature.id))
      .returning();

    if (!row) {
      throw new Error(`Signature packet ${signature.id} was not found`);
    }

    return mapSignature(row);
  }
}

class DrizzleAdminSettingsRepository implements AdminSettingsRepository {
  constructor(private readonly db: DbExecutor) {}

  async getByOrganization(organizationId: string): Promise<AdminSettings> {
    const [row] = await this.db
      .select()
      .from(schema.adminSettings)
      .where(eq(schema.adminSettings.organizationId, organizationId))
      .limit(1);

    return row ? mapAdminSettings(row) : defaultAdminSettings;
  }

  async upsert(organizationId: string, officeId: string | undefined, settings: AdminSettings): Promise<AdminSettings> {
    const [row] = await this.db
      .insert(schema.adminSettings)
      .values({
        organizationId,
        officeId: officeId ?? null,
        ringTimeoutSeconds: settings.ringTimeoutSeconds,
        missedCallThresholdSeconds: settings.missedCallThresholdSeconds,
        quietHoursStartHour: settings.quietHoursStartHour,
        quietHoursEndHour: settings.quietHoursEndHour,
        officeHoursTimeZone: settings.officeHoursTimeZone,
        officeHoursWeekdaysStart: settings.officeHoursWeekdaysStart,
        officeHoursWeekdaysEnd: settings.officeHoursWeekdaysEnd,
        afterHoursAcknowledgementSms: settings.afterHoursAcknowledgementSms,
        acknowledgementEmailSubject: settings.acknowledgementEmailSubject,
        acknowledgementEmailBody: settings.acknowledgementEmailBody,
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: schema.adminSettings.organizationId,
        set: {
          officeId: officeId ?? null,
          ringTimeoutSeconds: settings.ringTimeoutSeconds,
          missedCallThresholdSeconds: settings.missedCallThresholdSeconds,
          quietHoursStartHour: settings.quietHoursStartHour,
          quietHoursEndHour: settings.quietHoursEndHour,
          officeHoursTimeZone: settings.officeHoursTimeZone,
          officeHoursWeekdaysStart: settings.officeHoursWeekdaysStart,
          officeHoursWeekdaysEnd: settings.officeHoursWeekdaysEnd,
          afterHoursAcknowledgementSms: settings.afterHoursAcknowledgementSms,
          acknowledgementEmailSubject: settings.acknowledgementEmailSubject,
          acknowledgementEmailBody: settings.acknowledgementEmailBody,
          updatedAt: new Date()
        }
      })
      .returning();

    if (!row) {
      throw new Error(`Admin settings for organization ${organizationId} could not be saved`);
    }

    return mapAdminSettings(row);
  }
}

class DrizzleWebhookDeliveryRepository implements WebhookDeliveryRepository {
  constructor(private readonly db: DbExecutor) {}

  async record(delivery: WebhookDeliveryRecord): Promise<WebhookDeliveryRecord> {
    const [existing] = await this.db
      .select()
      .from(schema.webhookDeliveries)
      .where(eq(schema.webhookDeliveries.idempotencyKey, delivery.idempotencyKey))
      .limit(1);

    if (existing) {
      return mapWebhookDelivery(existing);
    }

    const [row] = await this.db
      .insert(schema.webhookDeliveries)
      .values({
        id: delivery.id,
        organizationId: delivery.organizationId,
        officeId: delivery.officeId ?? null,
        provider: delivery.provider,
        eventType: delivery.eventType,
        idempotencyKey: delivery.idempotencyKey,
        requestBody: delivery.requestBody,
        signatureValid: delivery.signatureValid,
        deliveryStatus: delivery.deliveryStatus,
        errorMessage: delivery.errorMessage,
        replayCount: delivery.replayCount,
        receivedAt: new Date(delivery.receivedAt)
      })
      .returning();

    if (!row) {
      throw new Error(`Webhook delivery ${delivery.id} could not be recorded`);
    }

    return mapWebhookDelivery(row);
  }

  async getById(deliveryId: string): Promise<WebhookDeliveryRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.webhookDeliveries)
      .where(eq(schema.webhookDeliveries.id, deliveryId))
      .limit(1);

    return row ? mapWebhookDelivery(row) : null;
  }

  async getByIdempotencyKey(idempotencyKey: string): Promise<WebhookDeliveryRecord | null> {
    const [row] = await this.db
      .select()
      .from(schema.webhookDeliveries)
      .where(eq(schema.webhookDeliveries.idempotencyKey, idempotencyKey))
      .limit(1);

    return row ? mapWebhookDelivery(row) : null;
  }

  async updateStatus(input: {
    deliveryId: string;
    deliveryStatus: string;
    errorMessage?: string | null;
    replayCount?: number;
  }): Promise<WebhookDeliveryRecord> {
    const [row] = await this.db
      .update(schema.webhookDeliveries)
      .set({
        deliveryStatus: input.deliveryStatus,
        ...(input.errorMessage !== undefined ? { errorMessage: input.errorMessage } : {}),
        ...(input.replayCount !== undefined ? { replayCount: input.replayCount } : {})
      })
      .where(eq(schema.webhookDeliveries.id, input.deliveryId))
      .returning();

    if (!row) {
      throw new Error(`Webhook delivery ${input.deliveryId} was not found`);
    }

    return mapWebhookDelivery(row);
  }

  async markReplayed(deliveryId: string): Promise<WebhookDeliveryRecord> {
    const [row] = await this.db
      .update(schema.webhookDeliveries)
      .set({
        deliveryStatus: "replayed",
        replayCount: sql`${schema.webhookDeliveries.replayCount} + 1`
      })
      .where(eq(schema.webhookDeliveries.id, deliveryId))
      .returning();

    if (!row) {
      throw new Error(`Webhook delivery ${deliveryId} was not found`);
    }

    return {
      ...mapWebhookDelivery(row),
      replayCount: row.replayCount
    };
  }
}

class DrizzleAuditEventRepository implements AuditEventRepository {
  constructor(private readonly db: DbExecutor) {}

  async append(input: Omit<ImmutableEventEnvelope, "hash" | "previousHash">): Promise<ImmutableEventEnvelope> {
    const [latest] = await this.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.organizationId, input.context.organizationId))
      .orderBy(desc(schema.auditEvents.occurredAt))
      .limit(1);

    const envelope = appendImmutableEvent(latest ? [mapAuditEvent(latest)] : [], input);

    await this.db.insert(schema.auditEvents).values({
      id: envelope.id,
      category: envelope.category,
      action: envelope.action,
      entityType: envelope.entityType,
      entityId: envelope.entityId,
      actorType: envelope.actor.actorType,
      actorId: envelope.actor.actorId,
      actorLabel: envelope.actor.actorLabel,
      requestId: envelope.context.requestId,
      correlationId: envelope.context.correlationId,
      organizationId: envelope.context.organizationId,
      officeId: envelope.context.officeId,
      ipAddress: envelope.context.ipAddress,
      userAgent: envelope.context.userAgent,
      changes: envelope.changes,
      metadata: envelope.metadata,
      previousHash: envelope.previousHash,
      hash: envelope.hash,
      occurredAt: new Date(envelope.occurredAt)
    });

    return envelope;
  }
}

export function createDrizzleRepositories(db: DbExecutor): PlatformRepositories {
  return {
    leads: new DrizzleLeadRepository(db),
    voiceIntakeSessions: new DrizzleVoiceIntakeSessionRepository(db),
    workflowRuns: new DrizzleWorkflowRunRepository(db),
    workflowEvents: new DrizzleWorkflowEventRepository(db),
    messageEvents: new DrizzleMessageEventRepository(db),
    appointments: new DrizzleAppointmentRepository(db),
    documents: new DrizzleDocumentRepository(db),
    secureIntake: new DrizzleSecureIntakeRepository(db),
    adminSettings: new DrizzleAdminSettingsRepository(db),
    webhookDeliveries: new DrizzleWebhookDeliveryRepository(db),
    auditEvents: new DrizzleAuditEventRepository(db)
  };
}
