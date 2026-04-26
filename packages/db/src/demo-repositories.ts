import { appendImmutableEvent, type ImmutableEventEnvelope } from "@xenteck/audit";
import {
  adminSettingsSchema,
  appointmentRecordSchema,
  defaultAdminSettings,
  documentRequestRecordSchema,
  documentRecordSchema,
  messageEventSchema,
  secureIntakePacketSchema,
  signatureRecordSchema,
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
import { mutateRuntimeSnapshot, readRuntimeSnapshot } from "./demo-store";
import type {
  AdminSettingsRepository,
  AppointmentRepository,
  AuditEventRepository,
  DocumentRepository,
  LeadRepository,
  MessageEventRepository,
  PlatformRepositories,
  SecureIntakeRepository,
  VoiceIntakeSessionRepository,
  WebhookDeliveryRepository,
  WorkflowEventRepository,
  WorkflowRunRepository
} from "./repositories";

function sortLeads(leads: LeadRecord[]): LeadRecord[] {
  return [...leads].sort((left, right) => {
    return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
  });
}

class RuntimeLeadRepository implements LeadRepository {
  async listRecent(limit = 25): Promise<LeadRecord[]> {
    const snapshot = await readRuntimeSnapshot();
    return sortLeads(snapshot.leads).slice(0, limit);
  }

  async listRecentByScope(input: { organizationId: string; officeId?: string; limit?: number }): Promise<LeadRecord[]> {
    const snapshot = await readRuntimeSnapshot();
    return sortLeads(
      snapshot.leads.filter((lead) => {
        if (lead.organizationId !== input.organizationId) {
          return false;
        }

        return input.officeId ? lead.officeId === input.officeId : true;
      })
    ).slice(0, input.limit ?? 25);
  }

  async getById(leadId: string): Promise<LeadRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.leads.find((lead) => lead.id === leadId) ?? null;
  }

  async getByIdInOrganization(leadId: string, organizationId: string): Promise<LeadRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.leads.find((lead) => lead.id === leadId && lead.organizationId === organizationId) ?? null;
  }

  async createFromIntake(input: { lead: LeadRecord; rawPayload: Record<string, unknown> }): Promise<LeadRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      snapshot.leads = sortLeads([input.lead, ...snapshot.leads]);
      return input.lead;
    });
  }

  async update(lead: LeadRecord): Promise<LeadRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.leads.find((item) => item.id === lead.id);
      if (!existing) {
        throw new Error(`Lead ${lead.id} was not found`);
      }

      snapshot.leads = sortLeads(snapshot.leads.map((item) => (item.id === lead.id ? lead : item)));
      return lead;
    });
  }

  async recordAssignment(): Promise<void> {
    return Promise.resolve();
  }

  async createTriageAssessment(assessment: TriageAssessment): Promise<TriageAssessment> {
    return mutateRuntimeSnapshot((snapshot) => {
      snapshot.triageAssessments = [
        assessment,
        ...snapshot.triageAssessments.filter((item) => item.leadId !== assessment.leadId)
      ];
      return assessment;
    });
  }

  async listCallEvents(limit = 50): Promise<CallEvent[]> {
    const snapshot = await readRuntimeSnapshot();
    return [...snapshot.calls]
      .sort((left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime())
      .slice(0, limit);
  }

  async listCallEventsByScope(input: { organizationId: string; officeId?: string; limit?: number }): Promise<CallEvent[]> {
    const snapshot = await readRuntimeSnapshot();
    return [...snapshot.calls]
      .filter((call) => {
        if (call.organizationId !== input.organizationId) {
          return false;
        }

        return input.officeId ? call.officeId === input.officeId : true;
      })
      .sort((left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime())
      .slice(0, input.limit ?? 50);
  }

  async recordCallEvent(callEvent: CallEvent): Promise<CallEvent> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.calls.find(
        (item) => item.provider === callEvent.provider && item.callSid === callEvent.callSid
      );
      if (existing) {
        const updated = {
          ...existing,
          leadId: existing.leadId ?? callEvent.leadId,
          answered: existing.answered || callEvent.answered,
          durationSeconds: Math.max(existing.durationSeconds, callEvent.durationSeconds),
          ringDurationSeconds: Math.max(existing.ringDurationSeconds, callEvent.ringDurationSeconds),
          transcriptReference: existing.transcriptReference ?? callEvent.transcriptReference,
          recordingReference: existing.recordingReference ?? callEvent.recordingReference
        };
        snapshot.calls = snapshot.calls.map((item) => item.id === existing.id ? updated : item);
        return updated;
      }

      snapshot.calls = [callEvent, ...snapshot.calls];
      return callEvent;
    });
  }
}

class RuntimeVoiceIntakeSessionRepository implements VoiceIntakeSessionRepository {
  async create(session: VoiceIntakeSession): Promise<VoiceIntakeSession> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.voiceIntakeSessions.find((item) => item.callSid === session.callSid);
      if (existing) {
        return existing;
      }

      const parsed = voiceIntakeSessionSchema.parse(session);
      snapshot.voiceIntakeSessions = [parsed, ...snapshot.voiceIntakeSessions];
      return parsed;
    });
  }

  async getById(sessionId: string): Promise<VoiceIntakeSession | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.voiceIntakeSessions.find((session) => session.id === sessionId) ?? null;
  }

  async getByCallSid(callSid: string): Promise<VoiceIntakeSession | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.voiceIntakeSessions.find((session) => session.callSid === callSid) ?? null;
  }

  async update(session: VoiceIntakeSession): Promise<VoiceIntakeSession> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.voiceIntakeSessions.find((item) => item.id === session.id);
      if (!existing) {
        throw new Error(`Voice intake session ${session.id} was not found`);
      }

      const parsed = voiceIntakeSessionSchema.parse(session);
      snapshot.voiceIntakeSessions = snapshot.voiceIntakeSessions.map((item) =>
        item.id === session.id ? parsed : item
      );
      return parsed;
    });
  }
}

class RuntimeWorkflowRunRepository implements WorkflowRunRepository {
  async create(run: WorkflowRun): Promise<WorkflowRun> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.workflowRuns.find((item) => item.idempotencyKey === run.idempotencyKey);
      if (existing) {
        return existing;
      }

      const parsed = workflowRunSchema.parse(run);
      snapshot.workflowRuns = [parsed, ...snapshot.workflowRuns];
      return parsed;
    });
  }

  async getByIdempotencyKey(idempotencyKey: string): Promise<WorkflowRun | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.workflowRuns.find((run) => run.idempotencyKey === idempotencyKey) ?? null;
  }

  async updateStatus(input: { runId: string; status: WorkflowRun["status"]; completedAt?: string }): Promise<WorkflowRun> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.workflowRuns.find((run) => run.id === input.runId);
      if (!existing) {
        throw new Error(`Workflow run ${input.runId} was not found`);
      }

      const updated = workflowRunSchema.parse({
        ...existing,
        status: input.status,
        completedAt: input.completedAt
      });

      snapshot.workflowRuns = snapshot.workflowRuns.map((run) => (run.id === input.runId ? updated : run));
      return updated;
    });
  }
}

class RuntimeWorkflowEventRepository implements WorkflowEventRepository {
  async record(event: WorkflowEvent): Promise<WorkflowEvent> {
    return mutateRuntimeSnapshot((snapshot) => {
      const parsed = workflowEventSchema.parse(event);
      snapshot.workflowEvents = [parsed, ...snapshot.workflowEvents.filter((item) => item.id !== parsed.id)];
      return parsed;
    });
  }
}

class RuntimeMessageEventRepository implements MessageEventRepository {
  async record(event: MessageEventRecord): Promise<MessageEventRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = event.providerMessageId
        ? snapshot.messageEvents.find((item) => item.providerMessageId === event.providerMessageId)
        : snapshot.messageEvents.find((item) => item.id === event.id);

      if (existing) {
        return existing;
      }

      const parsed = messageEventSchema.parse(event);
      snapshot.messageEvents = [parsed, ...snapshot.messageEvents];
      return parsed;
    });
  }
}

class RuntimeAppointmentRepository implements AppointmentRepository {
  async create(appointment: AppointmentRecord): Promise<AppointmentRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.appointments.find(
        (item) =>
          item.leadId === appointment.leadId && item.startsAt === appointment.startsAt
      );
      if (existing) {
        return existing;
      }

      const parsed = appointmentRecordSchema.parse(appointment);
      snapshot.appointments = [parsed, ...snapshot.appointments.filter((item) => item.id !== parsed.id)];
      return parsed;
    });
  }

  async getById(appointmentId: string): Promise<AppointmentRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.appointments.find((appointment) => appointment.id === appointmentId) ?? null;
  }

  async getByLeadAndStartsAt(input: {
    leadId: string;
    startsAt: string;
  }): Promise<AppointmentRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return (
      snapshot.appointments.find(
        (appointment) =>
          appointment.leadId === input.leadId && appointment.startsAt === input.startsAt
      ) ?? null
    );
  }

  async listByLeadId(leadId: string): Promise<AppointmentRecord[]> {
    const snapshot = await readRuntimeSnapshot();
    return [...snapshot.appointments]
      .filter((appointment) => appointment.leadId === leadId)
      .sort((left, right) => new Date(right.startsAt).getTime() - new Date(left.startsAt).getTime());
  }
}

class RuntimeDocumentRepository implements DocumentRepository {
  async create(document: DocumentRecord): Promise<DocumentRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.documents.find((item) => item.storageKey === document.storageKey);
      if (existing) {
        return existing;
      }

      const parsed = documentRecordSchema.parse(document);
      snapshot.documents = [parsed, ...snapshot.documents];
      return parsed;
    });
  }

  async getById(documentId: string): Promise<DocumentRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.documents.find((document) => document.id === documentId) ?? null;
  }

  async getByStorageKey(storageKey: string): Promise<DocumentRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.documents.find((document) => document.storageKey === storageKey) ?? null;
  }

  async update(document: DocumentRecord): Promise<DocumentRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.documents.find((item) => item.id === document.id);
      if (!existing) {
        throw new Error(`Document metadata ${document.id} was not found`);
      }

      const parsed = documentRecordSchema.parse(document);
      snapshot.documents = snapshot.documents.map((item) => (item.id === document.id ? parsed : item));
      return parsed;
    });
  }
}

class RuntimeSecureIntakeRepository implements SecureIntakeRepository {
  async createPacket(packet: SecureIntakePacket): Promise<SecureIntakePacket> {
    return mutateRuntimeSnapshot((snapshot) => {
      const parsed = secureIntakePacketSchema.parse(packet);
      snapshot.intakePackets = [parsed, ...snapshot.intakePackets.filter((item) => item.id !== parsed.id)];
      return parsed;
    });
  }

  async getPacketById(packetId: string): Promise<SecureIntakePacket | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.intakePackets.find((packet) => packet.id === packetId) ?? null;
  }

  async getLatestPacketByLeadId(leadId: string): Promise<SecureIntakePacket | null> {
    const snapshot = await readRuntimeSnapshot();
    return [...snapshot.intakePackets]
      .filter((packet) => packet.leadId === leadId)
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0] ?? null;
  }

  async updatePacket(packet: SecureIntakePacket): Promise<SecureIntakePacket> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.intakePackets.find((item) => item.id === packet.id);
      if (!existing) {
        throw new Error(`Secure intake packet ${packet.id} was not found`);
      }

      const parsed = secureIntakePacketSchema.parse(packet);
      snapshot.intakePackets = snapshot.intakePackets.map((item) => (item.id === packet.id ? parsed : item));
      return parsed;
    });
  }

  async createDocumentRequest(request: DocumentRequestRecord): Promise<DocumentRequestRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const parsed = documentRequestRecordSchema.parse(request);
      snapshot.documentRequests = [parsed, ...snapshot.documentRequests.filter((item) => item.id !== parsed.id)];
      return parsed;
    });
  }

  async getDocumentRequestById(requestId: string): Promise<DocumentRequestRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.documentRequests.find((request) => request.id === requestId) ?? null;
  }

  async listDocumentRequestsByPacketId(packetId: string): Promise<DocumentRequestRecord[]> {
    const snapshot = await readRuntimeSnapshot();
    return [...snapshot.documentRequests]
      .filter((request) => request.intakePacketId === packetId)
      .sort((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime());
  }

  async updateDocumentRequest(request: DocumentRequestRecord): Promise<DocumentRequestRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.documentRequests.find((item) => item.id === request.id);
      if (!existing) {
        throw new Error(`Document request ${request.id} was not found`);
      }

      const parsed = documentRequestRecordSchema.parse(request);
      snapshot.documentRequests = snapshot.documentRequests.map((item) => (item.id === request.id ? parsed : item));
      return parsed;
    });
  }

  async createSignature(signature: SignatureRecord): Promise<SignatureRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const parsed = signatureRecordSchema.parse(signature);
      snapshot.signatures = [parsed, ...snapshot.signatures.filter((item) => item.id !== parsed.id)];
      return parsed;
    });
  }

  async getLatestSignatureByPacketId(packetId: string): Promise<SignatureRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return [...snapshot.signatures]
      .filter((signature) => signature.intakePacketId === packetId)
      .sort((left, right) => new Date(right.preparedAt).getTime() - new Date(left.preparedAt).getTime())[0] ?? null;
  }

  async listSignaturesByPacketId(packetId: string): Promise<SignatureRecord[]> {
    const snapshot = await readRuntimeSnapshot();
    return [...snapshot.signatures]
      .filter((signature) => signature.intakePacketId === packetId)
      .sort((left, right) => new Date(right.preparedAt).getTime() - new Date(left.preparedAt).getTime());
  }

  async updateSignature(signature: SignatureRecord): Promise<SignatureRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.signatures.find((item) => item.id === signature.id);
      if (!existing) {
        throw new Error(`Signature packet ${signature.id} was not found`);
      }

      const parsed = signatureRecordSchema.parse(signature);
      snapshot.signatures = snapshot.signatures.map((item) => (item.id === signature.id ? parsed : item));
      return parsed;
    });
  }
}

class RuntimeAdminSettingsRepository implements AdminSettingsRepository {
  async getByOrganization(): Promise<AdminSettings> {
    const snapshot = await readRuntimeSnapshot();
    return adminSettingsSchema.parse(snapshot.adminSettings ?? defaultAdminSettings);
  }

  async upsert(_organizationId: string, _officeId: string | undefined, settings: AdminSettings): Promise<AdminSettings> {
    return mutateRuntimeSnapshot((snapshot) => {
      snapshot.adminSettings = adminSettingsSchema.parse(settings);
      return snapshot.adminSettings;
    });
  }
}

class RuntimeWebhookDeliveryRepository implements WebhookDeliveryRepository {
  async record(delivery: WebhookDeliveryRecord): Promise<WebhookDeliveryRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.webhookDeliveries.find(
        (item) => item.idempotencyKey === delivery.idempotencyKey
      );
      if (existing) {
        return existing;
      }

      const parsed = webhookDeliveryRecordSchema.parse(delivery);
      snapshot.webhookDeliveries = [parsed, ...snapshot.webhookDeliveries];
      return parsed;
    });
  }

  async getById(deliveryId: string): Promise<WebhookDeliveryRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.webhookDeliveries.find((delivery) => delivery.id === deliveryId) ?? null;
  }

  async getByIdempotencyKey(idempotencyKey: string): Promise<WebhookDeliveryRecord | null> {
    const snapshot = await readRuntimeSnapshot();
    return snapshot.webhookDeliveries.find((delivery) => delivery.idempotencyKey === idempotencyKey) ?? null;
  }

  async updateStatus(input: {
    deliveryId: string;
    deliveryStatus: string;
    errorMessage?: string | null;
    replayCount?: number;
  }): Promise<WebhookDeliveryRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.webhookDeliveries.find((delivery) => delivery.id === input.deliveryId);
      if (!existing) {
        throw new Error(`Webhook delivery ${input.deliveryId} was not found`);
      }

      const updated = webhookDeliveryRecordSchema.parse({
        ...existing,
        deliveryStatus: input.deliveryStatus,
        ...(input.errorMessage !== undefined ? { errorMessage: input.errorMessage ?? undefined } : {}),
        ...(input.replayCount !== undefined ? { replayCount: input.replayCount } : {})
      });
      snapshot.webhookDeliveries = snapshot.webhookDeliveries.map((delivery) =>
        delivery.id === input.deliveryId ? updated : delivery
      );
      return updated;
    });
  }

  async markReplayed(deliveryId: string): Promise<WebhookDeliveryRecord> {
    return mutateRuntimeSnapshot((snapshot) => {
      const existing = snapshot.webhookDeliveries.find((delivery) => delivery.id === deliveryId);
      if (!existing) {
        throw new Error(`Webhook delivery ${deliveryId} was not found`);
      }

      const replayed = webhookDeliveryRecordSchema.parse({
        ...existing,
        deliveryStatus: "replayed",
        replayCount: existing.replayCount + 1
      });
      snapshot.webhookDeliveries = snapshot.webhookDeliveries.map((delivery) =>
        delivery.id === deliveryId ? replayed : delivery
      );
      return replayed;
    });
  }
}

class RuntimeAuditEventRepository implements AuditEventRepository {
  async append(input: Omit<ImmutableEventEnvelope, "hash" | "previousHash">): Promise<ImmutableEventEnvelope> {
    return mutateRuntimeSnapshot((snapshot) => {
      const envelope = appendImmutableEvent(snapshot.auditEnvelopes, input);
      snapshot.auditEnvelopes = [...snapshot.auditEnvelopes, envelope];
      return envelope;
    });
  }
}

export function createRuntimeRepositories(): PlatformRepositories {
  return {
    leads: new RuntimeLeadRepository(),
    voiceIntakeSessions: new RuntimeVoiceIntakeSessionRepository(),
    workflowRuns: new RuntimeWorkflowRunRepository(),
    workflowEvents: new RuntimeWorkflowEventRepository(),
    messageEvents: new RuntimeMessageEventRepository(),
    appointments: new RuntimeAppointmentRepository(),
    documents: new RuntimeDocumentRepository(),
    secureIntake: new RuntimeSecureIntakeRepository(),
    adminSettings: new RuntimeAdminSettingsRepository(),
    webhookDeliveries: new RuntimeWebhookDeliveryRepository(),
    auditEvents: new RuntimeAuditEventRepository()
  };
}
