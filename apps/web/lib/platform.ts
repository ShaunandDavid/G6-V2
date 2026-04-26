import type { ImmutableEventEnvelope } from "@xenteck/audit";
import {
  assertPermission,
  assertScopeAccess,
  hasCrossOfficeAccess,
  type AuthenticatedSession
} from "@xenteck/auth";
import {
  buildSignedObjectPath,
  signPublicSecureUploadAccessToken,
  verifyPublicSecureUploadAccessToken
} from "@xenteck/compliance";
import { getAppEnv, isDemoMode } from "@xenteck/config";
import {
  adminSettingsPatchSchema,
  adminSettingsSchema,
  appointmentRecordSchema,
  buildLeadRecord,
  computeDashboardSummary,
  defaultAdminSettings,
  demoIds,
  documentRequestRecordSchema,
  publicAppointmentBookingRequestSchema,
  publicLeadIntakeRequestSchema,
  publicSecureUploadGrantRequestSchema,
  documentRecordSchema,
  generateId,
  messageEventSchema,
  resolvePublicLeadIntakeInput,
  secureIntakePacketSchema,
  signatureRecordSchema,
  triageAssessmentSchema,
  webhookDeliveryRecordSchema,
  workflowRunSchema,
  type DocumentRequestRecord,
  type DocumentRecord,
  type LeadRecord,
  type MessageEventRecord,
  type AppointmentRecord,
  type PublicLeadIntakeInput,
  type PublicTenantContext,
  type SecureIntakePacket,
  type SignatureRecord,
  type WorkflowEvent,
  type WorkflowRun
} from "@xenteck/core";
import {
  createDrizzleAuthRepository,
  getDbClient,
  getPlatformRepositories,
  getPublicTenantRepository,
  withPlatformRepositoriesTransaction,
  type PlatformRepositories,
  type RepositoryMode
} from "@xenteck/db";
import {
  createIntegrationProviders,
  IntegrationProviderError,
  verifyWebhookSignature
} from "@xenteck/integrations";
import { createRequestContext } from "@xenteck/observability";
import {
  buildDayZeroFollowUpPlan,
  detectMissedCall,
  followUpJobPayloadSchema,
  getFollowUpQueuedAction,
  operationalQueueNames,
  replayWebhookJobPayloadSchema,
  transitionSecureIntakePacketStatus,
  transcriptSummaryJobPayloadSchema,
  transcriptSummaryQueuedAction,
  webhookReplayFailedAction,
  webhookReplayQueuedAction,
  transitionLeadStatus
} from "@xenteck/workflows";
import { z } from "zod";
import {
  enqueueFollowUpJob,
  enqueueReplayWebhookJob,
  enqueueTranscriptSummaryJob
} from "./queue";

const publicSecureUploadTokenTtlMs = 24 * 60 * 60 * 1000;

const defaultOrganizationId = demoIds.organizationId;
const defaultOfficeId = demoIds.officeId;

type AuditInput = Omit<ImmutableEventEnvelope, "hash" | "previousHash">;

type MessageAuditInput = {
  messageEvent: MessageEventRecord;
  organizationId: string;
  officeId: string;
  category: AuditInput["category"];
  action: string;
  actorType: AuditInput["actor"]["actorType"];
  actorId?: string;
  actorLabel?: string;
  metadata?: Record<string, unknown>;
};

function getProviders() {
  return createIntegrationProviders(getAppEnv());
}

function getIntegrationErrorMetadata(error: unknown): {
  workflow: Record<string, string>;
  audit: Record<string, unknown>;
} {
  if (error instanceof IntegrationProviderError) {
    return {
      workflow: {
        error: error.message,
        provider: error.provider,
        operation: error.operation,
        ...(error.statusCode ? { statusCode: String(error.statusCode) } : {})
      },
      audit: {
        error: error.message,
        provider: error.provider,
        operation: error.operation,
        ...(error.statusCode ? { statusCode: error.statusCode } : {}),
        ...(error.details ? { details: error.details } : {})
      }
    };
  }

  return {
    workflow: {
      error: error instanceof Error ? error.message : "unknown_error"
    },
    audit: {
      error: error instanceof Error ? error.message : "unknown_error"
    }
  };
}

function getRepositoryOptions(): {
  mode: RepositoryMode;
  connectionString?: string;
} {
  const env = getAppEnv();
  return {
    mode: isDemoMode() ? "demo" : "database",
    connectionString: env.DATABASE_URL
  };
}

function getReadRepositories() {
  return getPlatformRepositories(getRepositoryOptions());
}

async function withWriteRepositories<T>(handler: (repositories: PlatformRepositories) => Promise<T>) {
  return withPlatformRepositoriesTransaction(getRepositoryOptions(), handler);
}

function getAuthRepository() {
  const env = getAppEnv();
  return createDrizzleAuthRepository(getDbClient(env.DATABASE_URL));
}

function getTenantRepository() {
  return getPublicTenantRepository(getRepositoryOptions());
}

function getScopeFilter(session: AuthenticatedSession) {
  return {
    organizationId: session.organizationId,
    officeId: hasCrossOfficeAccess(session) ? undefined : session.officeId
  };
}

function assertLeadAccess(session: AuthenticatedSession, lead: LeadRecord) {
  assertScopeAccess(session, {
    organizationId: lead.organizationId,
    officeId: lead.officeId
  });
}

function createAuditContext(organizationId: string, officeId?: string) {
  return {
    ...createRequestContext({
      organizationId,
      ...(officeId ? { officeId } : {})
    }),
    organizationId,
    ...(officeId ? { officeId } : {})
  };
}

function buildPublicStatusPagePath(input: {
  leadId: string;
  tenantKey: string;
  officeKey?: string;
  uploadToken?: string;
}) {
  const searchParams = new URLSearchParams({
    tenant: input.tenantKey
  });
  if (input.officeKey) {
    searchParams.set("office", input.officeKey);
  }
  if (input.uploadToken) {
    searchParams.set("uploadToken", input.uploadToken);
  }
  return `/status/${input.leadId}?${searchParams.toString()}`;
}

function buildPublicUploadPath(input: {
  tenantKey: string;
  leadId: string;
  intakePacketId: string;
  documentRequestId: string;
  uploadToken: string;
}) {
  const searchParams = new URLSearchParams({
    leadId: input.leadId,
    packetId: input.intakePacketId,
    requestId: input.documentRequestId,
    token: input.uploadToken
  });
  return `/upload/${input.tenantKey}?${searchParams.toString()}`;
}

function buildPublicBookingPath(input: {
  tenantKey: string;
  leadId: string;
  officeKey?: string;
}) {
  const searchParams = new URLSearchParams({
    tenant: input.tenantKey,
    leadId: input.leadId
  });
  if (input.officeKey) {
    searchParams.set("officeKey", input.officeKey);
  }
  return `/booking?${searchParams.toString()}`;
}

async function resolvePublicTenantContextOrThrow(input: {
  tenantKey: string;
  officeKey?: string;
}): Promise<PublicTenantContext> {
  const tenant = await getTenantRepository().resolvePublicContext(input);
  if (!tenant) {
    throw new Error("Public tenant route is invalid or inactive");
  }

  return tenant;
}

async function resolvePublicTenantByOfficeOrThrow(input: {
  organizationId: string;
  officeId: string;
  expectedTenantKey?: string;
}): Promise<PublicTenantContext> {
  const tenant = await getTenantRepository().getPublicContextByOfficeId(input);
  if (!tenant) {
    throw new Error("Public office route is invalid or inactive");
  }

  if (input.expectedTenantKey && tenant.tenantKey !== input.expectedTenantKey) {
    throw new Error("Public tenant context does not match this office");
  }

  return tenant;
}

function createPublicSecureUploadToken(input: {
  leadId: string;
  intakePacketId: string;
  documentRequestId: string;
  tenant: PublicTenantContext;
}): string {
  const env = getAppEnv();
  return signPublicSecureUploadAccessToken(
    {
      purpose: "public_secure_upload",
      tenantKey: input.tenant.tenantKey,
      organizationId: input.tenant.organizationId,
      officeId: input.tenant.officeId,
      leadId: input.leadId,
      intakePacketId: input.intakePacketId,
      documentRequestId: input.documentRequestId,
      expiresAt: new Date(Date.now() + publicSecureUploadTokenTtlMs).toISOString()
    },
    env.SECURE_INTAKE_SIGNING_SECRET
  );
}

function verifyPublicSecureUploadTokenOrThrow(input: {
  tenantKey: string;
  leadId: string;
  intakePacketId?: string;
  documentRequestId?: string;
  uploadToken: string;
}) {
  const env = getAppEnv();
  const payload = verifyPublicSecureUploadAccessToken(
    input.uploadToken,
    env.SECURE_INTAKE_SIGNING_SECRET
  );
  if (!payload) {
    throw new Error("Secure upload link is invalid or expired");
  }

  if (
    payload.tenantKey !== input.tenantKey ||
    payload.leadId !== input.leadId ||
    (input.intakePacketId && payload.intakePacketId !== input.intakePacketId) ||
    (input.documentRequestId && payload.documentRequestId !== input.documentRequestId)
  ) {
    throw new Error("Secure upload link does not match this request");
  }

  return payload;
}

function createWorkflowRunRecord(input: {
  leadId: string;
  workflowKey: WorkflowRun["workflowKey"];
  idempotencyKey: string;
  status?: WorkflowRun["status"];
  startedAt?: string;
  completedAt?: string;
}): WorkflowRun {
  return workflowRunSchema.parse({
    id: generateId("wf_run"),
    leadId: input.leadId,
    workflowKey: input.workflowKey,
    status: input.status ?? "running",
    idempotencyKey: input.idempotencyKey,
    startedAt: input.startedAt ?? new Date().toISOString(),
    ...(input.completedAt ? { completedAt: input.completedAt } : {})
  });
}

function createWorkflowEventRecord(input: {
  lead: LeadRecord;
  runId: string;
  action: string;
  previousStatus?: LeadRecord["status"];
  nextStatus?: LeadRecord["status"];
  actorType: WorkflowEvent["actorType"];
  actorId?: string;
  reason: string;
  occurredAt?: string;
  metadata?: Record<string, string>;
}): WorkflowEvent {
  return {
    id: generateId("wf_evt"),
    leadId: input.lead.id,
    runId: input.runId,
    action: input.action,
    previousStatus: input.previousStatus,
    nextStatus: input.nextStatus ?? input.lead.status,
    occurredAt: input.occurredAt ?? new Date().toISOString(),
    actorType: input.actorType,
    ...(input.actorId ? { actorId: input.actorId } : {}),
    reason: input.reason,
    metadata: input.metadata ?? {}
  };
}

function createMessageEventRecord(input: {
  organizationId: string;
  officeId: string;
  channel: MessageEventRecord["channel"];
  direction: MessageEventRecord["direction"];
  body: string;
  templateKey?: string;
  providerMessageId?: string;
  actorId?: string;
  leadId?: string;
  deliveredAt?: string;
}): MessageEventRecord {
  return messageEventSchema.parse({
    id: generateId("msg_evt"),
    organizationId: input.organizationId,
    officeId: input.officeId,
    channel: input.channel,
    direction: input.direction,
    body: input.body,
    ...(input.templateKey ? { templateKey: input.templateKey } : {}),
    ...(input.providerMessageId ? { providerMessageId: input.providerMessageId } : {}),
    ...(input.actorId ? { actorId: input.actorId } : {}),
    ...(input.leadId ? { leadId: input.leadId } : {}),
    deliveredAt: input.deliveredAt ?? new Date().toISOString()
  });
}

function createAppointmentRecord(input: {
  lead: LeadRecord;
  startsAt: string;
  endsAt: string;
  bookingChannel: string;
  calendarProvider: string;
  providerEventId?: string;
  externalUrl?: string;
}): AppointmentRecord {
  const now = new Date().toISOString();
  return appointmentRecordSchema.parse({
    id: generateId("appt"),
    organizationId: input.lead.organizationId,
    officeId: input.lead.officeId,
    leadId: input.lead.id,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    bookingChannel: input.bookingChannel,
    calendarProvider: input.calendarProvider,
    ...(input.providerEventId ? { providerEventId: input.providerEventId } : {}),
    ...(input.externalUrl ? { externalUrl: input.externalUrl } : {}),
    status: "scheduled",
    createdAt: now,
    updatedAt: now
  });
}

function createDocumentRecord(input: {
  leadId: string;
  intakePacketId?: string;
  documentRequestId?: string;
  storageBucket: string;
  storageKey: string;
  documentKind: string;
  fileName: string;
  contentType: string;
  uploadedByUserId?: string;
}): DocumentRecord {
  const now = new Date().toISOString();
  return documentRecordSchema.parse({
    id: generateId("doc"),
    leadId: input.leadId,
    ...(input.intakePacketId ? { intakePacketId: input.intakePacketId } : {}),
    ...(input.documentRequestId ? { documentRequestId: input.documentRequestId } : {}),
    storageBucket: input.storageBucket,
    storageKey: input.storageKey,
    documentKind: input.documentKind,
    fileName: input.fileName,
    contentType: input.contentType,
    status: "upload_granted",
    ...(input.uploadedByUserId ? { uploadedByUserId: input.uploadedByUserId } : {}),
    uploadGrantedAt: now,
    createdAt: now,
    updatedAt: now
  });
}

function createSecureIntakePacketRecord(input: {
  lead: LeadRecord;
  packetVersion: string;
  createdByUserId?: string;
}): SecureIntakePacket {
  const now = new Date().toISOString();
  return secureIntakePacketSchema.parse({
    id: generateId("pkt"),
    leadId: input.lead.id,
    organizationId: input.lead.organizationId,
    officeId: input.lead.officeId,
    status: "draft",
    packetVersion: input.packetVersion,
    ...(input.createdByUserId ? { createdByUserId: input.createdByUserId } : {}),
    createdAt: now,
    updatedAt: now
  });
}

function createDocumentRequestRecord(input: {
  lead: LeadRecord;
  intakePacketId: string;
  documentKind: string;
  title: string;
  instructions?: string;
  required: boolean;
  requestedByUserId?: string;
}): DocumentRequestRecord {
  const now = new Date().toISOString();
  return documentRequestRecordSchema.parse({
    id: generateId("doc_req"),
    leadId: input.lead.id,
    intakePacketId: input.intakePacketId,
    organizationId: input.lead.organizationId,
    officeId: input.lead.officeId,
    documentKind: input.documentKind,
    title: input.title,
    ...(input.instructions ? { instructions: input.instructions } : {}),
    required: input.required,
    status: "requested",
    ...(input.requestedByUserId ? { requestedByUserId: input.requestedByUserId } : {}),
    requestedAt: now,
    createdAt: now,
    updatedAt: now
  });
}

function createSignatureRecord(input: {
  packet: SecureIntakePacket;
  provider: string;
  providerPacketId: string;
  signingUrl?: string;
  preparedByUserId?: string;
}): SignatureRecord {
  const now = new Date().toISOString();
  return signatureRecordSchema.parse({
    id: generateId("sig"),
    intakePacketId: input.packet.id,
    leadId: input.packet.leadId,
    organizationId: input.packet.organizationId,
    officeId: input.packet.officeId,
    provider: input.provider,
    providerPacketId: input.providerPacketId,
    ...(input.signingUrl ? { signingUrl: input.signingUrl } : {}),
    status: "prepared",
    ...(input.preparedByUserId ? { preparedByUserId: input.preparedByUserId } : {}),
    preparedAt: now,
    updatedAt: now
  });
}

function buildWorkflowAuditInput(input: {
  workflowEvent: WorkflowEvent;
  organizationId: string;
  officeId: string;
}): AuditInput {
  return {
    id: generateId("audit"),
    category: "workflow",
    action: input.workflowEvent.action,
    entityType: "lead",
    entityId: input.workflowEvent.leadId,
    occurredAt: input.workflowEvent.occurredAt,
    actor: {
      actorType: input.workflowEvent.actorType,
      ...(input.workflowEvent.actorId ? { actorId: input.workflowEvent.actorId } : {})
    },
    context: createAuditContext(input.organizationId, input.officeId),
    changes: {
      previousStatus: input.workflowEvent.previousStatus ?? "",
      nextStatus: input.workflowEvent.nextStatus
    },
    metadata: input.workflowEvent.metadata
  };
}

function buildMessageAuditInput(input: MessageAuditInput): AuditInput {
  return {
    id: generateId("audit"),
    category: input.category,
    action: input.action,
    entityType: "message_event",
    entityId: input.messageEvent.id,
    occurredAt: input.messageEvent.deliveredAt,
    actor: {
      actorType: input.actorType,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      ...(input.actorLabel ? { actorLabel: input.actorLabel } : {})
    },
    context: createAuditContext(input.organizationId, input.officeId),
    changes: {
      channel: input.messageEvent.channel,
      direction: input.messageEvent.direction,
      templateKey: input.messageEvent.templateKey ?? ""
    },
    metadata: {
      ...(input.messageEvent.leadId ? { leadId: input.messageEvent.leadId } : {}),
      ...(input.messageEvent.providerMessageId ? { providerMessageId: input.messageEvent.providerMessageId } : {}),
      ...(input.metadata ?? {})
    }
  };
}

function buildDocumentAuditInput(input: {
  document: DocumentRecord;
  organizationId: string;
  officeId: string;
  actorType: AuditInput["actor"]["actorType"];
  actorId?: string;
  actorLabel?: string;
}): AuditInput {
  return {
    id: generateId("audit"),
    category: "security",
    action: "secure_upload.document_grant_created",
    entityType: "document",
    entityId: input.document.id,
    occurredAt: input.document.createdAt,
    actor: {
      actorType: input.actorType,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      ...(input.actorLabel ? { actorLabel: input.actorLabel } : {})
    },
    context: createAuditContext(input.organizationId, input.officeId),
    changes: {
      documentKind: input.document.documentKind,
      status: input.document.status
    },
    metadata: {
      storageBucket: input.document.storageBucket,
      storageKey: input.document.storageKey
    }
  };
}

async function persistWorkflowEventWithAudit(
  repositories: PlatformRepositories,
  input: {
    workflowEvent: WorkflowEvent;
    organizationId: string;
    officeId: string;
  }
) {
  const storedEvent = await repositories.workflowEvents.record(input.workflowEvent);
  await repositories.auditEvents.append(
    buildWorkflowAuditInput({
      workflowEvent: storedEvent,
      organizationId: input.organizationId,
      officeId: input.officeId
    })
  );
  return storedEvent;
}

async function persistMessageEventWithAudit(
  repositories: PlatformRepositories,
  input: MessageAuditInput
) {
  const storedEvent = await repositories.messageEvents.record(input.messageEvent);
  await repositories.auditEvents.append(
    buildMessageAuditInput({
      ...input,
      messageEvent: storedEvent
    })
  );
  return storedEvent;
}

async function startWorkflowRun(
  repositories: PlatformRepositories,
  input: {
    leadId: string;
    workflowKey: WorkflowRun["workflowKey"];
    idempotencyKey: string;
    status?: WorkflowRun["status"];
  }
) {
  return repositories.workflowRuns.create(
    createWorkflowRunRecord({
      leadId: input.leadId,
      workflowKey: input.workflowKey,
      idempotencyKey: input.idempotencyKey,
      ...(input.status ? { status: input.status } : {})
    })
  );
}

async function completeWorkflowRun(
  repositories: PlatformRepositories,
  runId: string,
  status: Extract<WorkflowRun["status"], "completed" | "failed" | "canceled"> = "completed"
) {
  return repositories.workflowRuns.updateStatus({
    runId,
    status,
    completedAt: new Date().toISOString()
  });
}

async function markFirstContactIfNeeded(repositories: PlatformRepositories, leadId: string, firstContactAt: string) {
  const lead = await repositories.leads.getById(leadId);
  if (!lead || lead.firstContactAt) {
    return lead;
  }

  return repositories.leads.update({
    ...lead,
    firstContactAt,
    updatedAt: firstContactAt
  });
}

async function dispatchLeadAcknowledgementsInline(input: {
  lead: LeadRecord;
  sourceInput: PublicLeadIntakeInput;
}) {
  const { sms, email } = getProviders();
  const dispatches: MessageAuditInput[] = [];
  const { lead, sourceInput } = input;

  if (sourceInput.consentToText) {
    const result = await sms.send({
      to: lead.phone,
      body: "We received your intake and an intake specialist is reviewing it now."
    });
    dispatches.push({
      messageEvent: createMessageEventRecord({
        leadId: lead.id,
        organizationId: lead.organizationId,
        officeId: lead.officeId,
        channel: "sms",
        direction: "outbound",
        body: "We received your intake and an intake specialist is reviewing it now.",
        templateKey: "lead_ack_sms",
        providerMessageId: result.providerMessageId
      }),
      organizationId: lead.organizationId,
      officeId: lead.officeId,
      category: "lead",
      action: "lead.message.sms.sent",
      actorType: "system",
      actorLabel: "lead_acknowledgement_sms",
      metadata: {
        templateKey: "lead_ack_sms"
      }
    });
  }

  if (sourceInput.consentToEmail && sourceInput.email) {
    const result = await email.send({
      to: sourceInput.email,
      subject: "Your XenTeck Shield PI intake was received",
      html: "<p>We received your intake. A member of the firm will follow up shortly.</p>",
      text: "We received your intake. A member of the firm will follow up shortly."
    });
    dispatches.push({
      messageEvent: createMessageEventRecord({
        leadId: lead.id,
        organizationId: lead.organizationId,
        officeId: lead.officeId,
        channel: "email",
        direction: "outbound",
        body: "We received your intake. A member of the firm will follow up shortly.",
        templateKey: "lead_ack_email",
        providerMessageId: result.providerMessageId
      }),
      organizationId: lead.organizationId,
      officeId: lead.officeId,
      category: "lead",
      action: "lead.message.email.sent",
      actorType: "system",
      actorLabel: "lead_acknowledgement_email",
      metadata: {
        templateKey: "lead_ack_email",
        subject: "Your XenTeck Shield PI intake was received"
      }
    });
  }

  if (dispatches.length === 0) {
    return lead;
  }

  return withWriteRepositories(async (repositories) => {
    for (const dispatch of dispatches) {
      const storedMessage = await persistMessageEventWithAudit(repositories, dispatch);
      await markFirstContactIfNeeded(repositories, lead.id, storedMessage.deliveredAt);
    }

    const refreshedLead = await repositories.leads.getById(lead.id);
    return refreshedLead ?? lead;
  });
}

function buildLeadFollowUpDispatchPayload(input: {
  lead: LeadRecord;
  sourceInput: PublicLeadIntakeInput;
  step: ReturnType<typeof buildDayZeroFollowUpPlan>[number];
}) {
  const { lead, sourceInput, step } = input;

  if (step.channel === "sms") {
    if (!sourceInput.consentToText) {
      return null;
    }

    return {
      channel: "sms" as const,
      to: lead.phone,
      body: "We received your intake and an intake specialist is reviewing it now.",
      templateKey: step.templateKey
    };
  }

  if (step.channel === "email") {
    if (!sourceInput.consentToEmail || !sourceInput.email) {
      return null;
    }

    return {
      channel: "email" as const,
      to: sourceInput.email,
      body: "We received your intake. A member of the firm will follow up shortly.",
      subject: "Your XenTeck Shield PI intake was received",
      templateKey: step.templateKey
    };
  }

  return {
    channel: "voice" as const,
    to: lead.phone,
    body: "An intake specialist will call you shortly to continue your case review.",
    templateKey: step.templateKey
  };
}

function buildFollowUpQueueFailureAction(kind: "day_zero_follow_up" | "missed_call_recovery") {
  return kind === "missed_call_recovery"
    ? "lead.missed_call.recovery_queue_failed"
    : "lead.follow_up.queue_failed";
}

async function queueFollowUpDispatch(input: {
  lead: LeadRecord;
  kind: "day_zero_follow_up" | "missed_call_recovery";
  to: string;
  channel: "sms" | "email" | "voice";
  body: string;
  subject?: string;
  templateKey?: string;
  actorType: AuditInput["actor"]["actorType"];
  actorId?: string;
  reason: string;
  delayMinutes?: number;
  stopIfStatusIn?: LeadRecord["status"][];
  existingWorkflowRunId?: string;
}) {
  const queuedAt = new Date().toISOString();
  const workflowKey = input.kind === "missed_call_recovery" ? "missed_call_recovery" : "follow_up_day_zero";
  const workflowRunId =
    input.existingWorkflowRunId ??
    (
      await withWriteRepositories((repositories) =>
        startWorkflowRun(repositories, {
          leadId: input.lead.id,
          workflowKey,
          idempotencyKey: `${workflowKey}:${input.lead.id}:${input.channel}:${input.templateKey ?? "direct"}:${input.delayMinutes ?? 0}`,
          status: "pending"
        })
      )
    ).id;

  const payload = followUpJobPayloadSchema.parse({
    kind: input.kind,
    organizationId: input.lead.organizationId,
    officeId: input.lead.officeId,
    leadId: input.lead.id,
    workflowRunId,
    workflowKey,
    channel: input.channel,
    to: input.to,
    body: input.body,
    ...(input.subject ? { subject: input.subject } : {}),
    ...(input.templateKey ? { templateKey: input.templateKey } : {}),
    ...(input.actorId ? { actorId: input.actorId } : {}),
    queuedAt,
    stopIfStatusIn: input.stopIfStatusIn ?? []
  });

  try {
    const jobId = await enqueueFollowUpJob(payload, {
      startAfterSeconds: (input.delayMinutes ?? 0) * 60
    });

    await withWriteRepositories(async (repositories) => {
      const refreshedLead = (await repositories.leads.getById(input.lead.id)) ?? input.lead;
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead: refreshedLead,
          runId: workflowRunId,
          action: getFollowUpQueuedAction(payload),
          previousStatus: refreshedLead.status,
          nextStatus: refreshedLead.status,
          actorType: input.actorType,
          ...(input.actorId ? { actorId: input.actorId } : {}),
          reason: input.reason,
          occurredAt: queuedAt,
          metadata: {
            jobId,
            queueName: operationalQueueNames.followUpDispatch,
            delayMinutes: String(input.delayMinutes ?? 0),
            ...(input.templateKey ? { templateKey: input.templateKey } : {})
          }
        }),
        organizationId: refreshedLead.organizationId,
        officeId: refreshedLead.officeId
      });
    });

    return {
      jobId,
      workflowRunId,
      queuedAt
    };
  } catch (error) {
    await withWriteRepositories(async (repositories) => {
      await completeWorkflowRun(repositories, workflowRunId, "failed");
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "system",
        action: buildFollowUpQueueFailureAction(input.kind),
        entityType: "lead",
        entityId: input.lead.id,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: input.actorType,
          ...(input.actorId ? { actorId: input.actorId } : {}),
          actorLabel:
            input.kind === "missed_call_recovery"
              ? "missed_call_recovery_queue_dispatch"
              : "follow_up_queue_dispatch"
        },
        context: createAuditContext(input.lead.organizationId, input.lead.officeId),
        changes: {
          channel: input.channel,
          workflowRunId
        },
        metadata: {
          error: error instanceof Error ? error.message : "unknown_error",
          ...(input.templateKey ? { templateKey: input.templateKey } : {})
        }
      });
    });
    throw error;
  }
}

async function queueTranscriptSummaryDispatch(input: {
  lead: LeadRecord;
  callEventId: string;
  sourceTextReference: string;
  actorType: "integration" | "system" | "user";
  actorId?: string;
}) {
  const queuedAt = new Date().toISOString();
  const workflowRun = await withWriteRepositories((repositories) =>
    startWorkflowRun(repositories, {
      leadId: input.lead.id,
      workflowKey: "transcript_summary",
      idempotencyKey: `transcript_summary:${input.callEventId}:${input.sourceTextReference}`,
      status: "pending"
    })
  );

  const payload = transcriptSummaryJobPayloadSchema.parse({
    organizationId: input.lead.organizationId,
    officeId: input.lead.officeId,
    leadId: input.lead.id,
    callEventId: input.callEventId,
    workflowRunId: workflowRun.id,
    workflowKey: "transcript_summary",
    sourceTextReference: input.sourceTextReference,
    actorType: input.actorType,
    ...(input.actorId ? { actorId: input.actorId } : {}),
    queuedAt
  });

  try {
    const jobId = await enqueueTranscriptSummaryJob(payload);
    await withWriteRepositories(async (repositories) => {
      const refreshedLead = (await repositories.leads.getById(input.lead.id)) ?? input.lead;
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead: refreshedLead,
          runId: workflowRun.id,
          action: transcriptSummaryQueuedAction,
          previousStatus: refreshedLead.status,
          nextStatus: refreshedLead.status,
          actorType: input.actorType,
          ...(input.actorId ? { actorId: input.actorId } : {}),
          reason: "Transcript summary queued for bounded AI review",
          occurredAt: queuedAt,
          metadata: {
            jobId,
            queueName: operationalQueueNames.transcriptSummary,
            sourceTextReference: input.sourceTextReference
          }
        }),
        organizationId: refreshedLead.organizationId,
        officeId: refreshedLead.officeId
      });
    });

    return {
      jobId,
      workflowRunId: workflowRun.id
    };
  } catch (error) {
    await withWriteRepositories(async (repositories) => {
      await completeWorkflowRun(repositories, workflowRun.id, "failed");
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "system",
        action: "transcript.summary_queue_failed",
        entityType: "call_event",
        entityId: input.callEventId,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: input.actorType,
          ...(input.actorId ? { actorId: input.actorId } : {}),
          actorLabel: "transcript_summary_queue_dispatch"
        },
        context: createAuditContext(input.lead.organizationId, input.lead.officeId),
        changes: {
          workflowRunId: workflowRun.id
        },
        metadata: {
          error: error instanceof Error ? error.message : "unknown_error",
          sourceTextReference: input.sourceTextReference
        }
      });
    });
    throw error;
  }
}

function isLeadEligibleForSecureIntakePacket(lead: LeadRecord) {
  return ["qualified", "booked", "retained"].includes(lead.status);
}

function isLeadEligibleForAppointmentBooking(lead: LeadRecord) {
  return !["disqualified", "archived"].includes(lead.status);
}

async function getSecureIntakeWorkspaceForLead(
  repositories: PlatformRepositories,
  lead: LeadRecord
): Promise<{
  packet: SecureIntakePacket | null;
  documentRequests: DocumentRequestRecord[];
  latestSignature: SignatureRecord | null;
}> {
  const packet = await repositories.secureIntake.getLatestPacketByLeadId(lead.id);
  if (!packet) {
    return {
      packet: null,
      documentRequests: [],
      latestSignature: null
    };
  }

  const [documentRequests, latestSignature] = await Promise.all([
    repositories.secureIntake.listDocumentRequestsByPacketId(packet.id),
    repositories.secureIntake.getLatestSignatureByPacketId(packet.id)
  ]);

  return {
    packet,
    documentRequests,
    latestSignature
  };
}

function deriveSecureIntakePacketStatus(input: {
  packet: SecureIntakePacket;
  documentRequests: DocumentRequestRecord[];
  latestSignature: SignatureRecord | null;
}): SecureIntakePacket["status"] {
  if (input.latestSignature) {
    return input.latestSignature.status === "signed" ? "completed" : "signature_prepared";
  }

  if (input.documentRequests.length === 0) {
    return "draft";
  }

  const requiredRequests = input.documentRequests.filter((request) => request.required);
  const everyRequiredRequestFulfilled = requiredRequests.every((request) =>
    ["uploaded", "reviewed", "waived"].includes(request.status)
  );
  if (everyRequiredRequestFulfilled) {
    return "ready_for_signature";
  }

  if (input.documentRequests.some((request) => request.status === "requested")) {
    return "documents_requested";
  }

  return "collecting_documents";
}

async function syncSecureIntakePacketStatus(
  repositories: PlatformRepositories,
  packet: SecureIntakePacket
): Promise<SecureIntakePacket> {
  const [documentRequests, latestSignature] = await Promise.all([
    repositories.secureIntake.listDocumentRequestsByPacketId(packet.id),
    repositories.secureIntake.getLatestSignatureByPacketId(packet.id)
  ]);

  const nextStatus = deriveSecureIntakePacketStatus({
    packet,
    documentRequests,
    latestSignature
  });

  if (packet.status === nextStatus) {
    return packet;
  }

  const transitionedPacket = transitionSecureIntakePacketStatus({
    packet,
    to: nextStatus
  });
  return repositories.secureIntake.updatePacket(transitionedPacket);
}

async function persistSecureUploadGrant(
  repositories: PlatformRepositories,
  input: {
    lead: LeadRecord;
    packet: SecureIntakePacket;
    documentRequest: DocumentRequestRecord;
    objectKey: string;
    documentKind: string;
    fileName: string;
    contentType: string;
    actorType: AuditInput["actor"]["actorType"];
    actorId?: string;
    actorLabel: string;
    reason: string;
    workflowRunId?: string;
  }
) {
  const env = getAppEnv();
  const workflowRunId =
    input.workflowRunId ??
    (
      await startWorkflowRun(repositories, {
        leadId: input.lead.id,
        workflowKey: "secure_upload",
        idempotencyKey: `secure_upload:${input.lead.id}:${input.objectKey}`
      })
    ).id;

  const document = await repositories.documents.create(
    createDocumentRecord({
      leadId: input.lead.id,
      intakePacketId: input.packet.id,
      documentRequestId: input.documentRequest.id,
      storageBucket: env.SECURE_INTAKE_BUCKET,
      storageKey: input.objectKey,
      documentKind: input.documentKind,
      fileName: input.fileName,
      contentType: input.contentType
    })
  );

  await persistWorkflowEventWithAudit(repositories, {
    workflowEvent: createWorkflowEventRecord({
      lead: input.lead,
      runId: workflowRunId,
      action: "lead.secure_upload.grant_created",
      previousStatus: input.lead.status,
      nextStatus: input.lead.status,
      actorType: input.actorType,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      reason: input.reason,
      metadata: {
        documentId: document.id,
        intakePacketId: input.packet.id,
        documentRequestId: input.documentRequest.id,
        documentKind: document.documentKind,
        storageKey: document.storageKey
      }
    }),
    organizationId: input.lead.organizationId,
    officeId: input.lead.officeId
  });

  await repositories.auditEvents.append(
    buildDocumentAuditInput({
      document,
      organizationId: input.lead.organizationId,
      officeId: input.lead.officeId,
      actorType: input.actorType,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      actorLabel: input.actorLabel
    })
  );

  await repositories.secureIntake.updateDocumentRequest(
    documentRequestRecordSchema.parse({
      ...input.documentRequest,
      status: "upload_granted",
      linkedDocumentId: document.id,
      uploadGrantedAt: document.uploadGrantedAt,
      updatedAt: new Date().toISOString()
    })
  );

  const updatedPacket = await syncSecureIntakePacketStatus(repositories, input.packet);
  if (updatedPacket.status !== input.packet.status) {
    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: createWorkflowEventRecord({
        lead: input.lead,
        runId: workflowRunId,
        action: "secure_intake.packet.status_changed",
        previousStatus: input.lead.status,
        nextStatus: input.lead.status,
        actorType: input.actorType,
        ...(input.actorId ? { actorId: input.actorId } : {}),
        reason: "Secure intake packet status advanced after upload grant creation",
        metadata: {
          packetId: updatedPacket.id,
          previousPacketStatus: input.packet.status,
          nextPacketStatus: updatedPacket.status,
          documentRequestId: input.documentRequest.id
        }
      }),
      organizationId: input.lead.organizationId,
      officeId: input.lead.officeId
    });
  }

  await completeWorkflowRun(repositories, workflowRunId);
  return document;
}

export async function getDashboardView(session: AuthenticatedSession) {
  assertPermission(session, "dashboard.read");
  const repositories = getReadRepositories();
  const scope = getScopeFilter(session);
  const [leads, calls] = await Promise.all([
    repositories.leads.listRecentByScope({
      organizationId: scope.organizationId,
      ...(scope.officeId ? { officeId: scope.officeId } : {}),
      limit: 25
    }),
      repositories.leads.listCallEventsByScope({
        organizationId: scope.organizationId,
        ...(scope.officeId ? { officeId: scope.officeId } : {}),
        limit: 100
      })
    ]);

  const leadMap = new Map(leads.map((lead) => [lead.id, lead]));
  const recentCalls = calls.map((call) => {
    const lead = call.leadId ? leadMap.get(call.leadId) : undefined;
    return {
      ...call,
      contactName: lead ? `${lead.firstName} ${lead.lastName}` : "Unknown caller"
    };
  });
  const missedCalls = recentCalls.filter((call) => call.direction === "inbound" && !call.answered);
  const contacts = leads.map((lead) => ({
    id: lead.id,
    name: `${lead.firstName} ${lead.lastName}`,
    phone: lead.phone,
    email: lead.email,
    sourceName: lead.sourceName,
    createdAt: lead.createdAt,
    status: lead.status,
    statusLabel: lead.status.replaceAll("_", " ")
  }));

  return {
    summary: computeDashboardSummary({ leads, calls }),
    missedCalls,
    recentCalls,
    contacts
  };
}

export async function getLeadById(leadId: string, session: AuthenticatedSession): Promise<LeadRecord> {
  assertPermission(session, "lead.read");
  const repositories = getReadRepositories();
  const match = await repositories.leads.getByIdInOrganization(leadId, session.organizationId);
  if (!match) {
    throw new Error(`Lead ${leadId} was not found`);
  }

  assertLeadAccess(session, match);

  return match;
}

export async function listLeadQueue(session: AuthenticatedSession, limit = 10): Promise<LeadRecord[]> {
  assertPermission(session, "lead.read");
  const repositories = getReadRepositories();
  const scope = getScopeFilter(session);
  return repositories.leads.listRecentByScope({
    organizationId: scope.organizationId,
    ...(scope.officeId ? { officeId: scope.officeId } : {}),
    limit
  });
}

export async function getLeadSecureIntakeWorkspace(leadId: string, session: AuthenticatedSession) {
  assertPermission(session, "secure_intake.read");
  const repositories = getReadRepositories();
  const lead = await repositories.leads.getByIdInOrganization(leadId, session.organizationId);
  if (!lead) {
    throw new Error(`Lead ${leadId} was not found`);
  }

  assertLeadAccess(session, lead);
  const workspace = await getSecureIntakeWorkspaceForLead(repositories, lead);
  return {
    lead,
    ...workspace,
    eligibleForPacket: isLeadEligibleForSecureIntakePacket(lead)
  };
}

export async function getDefaultStaffSecureUploadContext(session: AuthenticatedSession) {
  assertPermission(session, "secure_intake.read");
  const leads = await listLeadQueue(session, 25);
  const repositories = getReadRepositories();

  for (const lead of leads) {
    const workspace = await getSecureIntakeWorkspaceForLead(repositories, lead);
    const openRequest = workspace.documentRequests.find((request) =>
      ["requested", "upload_granted"].includes(request.status)
    );
    if (workspace.packet && openRequest) {
      return {
        lead,
        packet: workspace.packet,
        documentRequest: openRequest
      };
    }
  }

  return null;
}

export async function createSecureIntakePacket(
  input: {
    leadId: string;
    packetVersion?: string;
  },
  session: AuthenticatedSession
) {
  assertPermission(session, "secure_intake.write");

  return withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(input.leadId, session.organizationId);
    if (!lead) {
      throw new Error(`Lead ${input.leadId} was not found`);
    }

    assertLeadAccess(session, lead);
    if (!isLeadEligibleForSecureIntakePacket(lead)) {
      throw new Error("Secure intake packets can only be created for qualified, booked, or retained leads");
    }

    const existingWorkspace = await getSecureIntakeWorkspaceForLead(repositories, lead);
    if (existingWorkspace.packet && !["completed", "canceled"].includes(existingWorkspace.packet.status)) {
      return {
        lead,
        ...existingWorkspace,
        created: false
      };
    }

    const packet = await repositories.secureIntake.createPacket(
      createSecureIntakePacketRecord({
        lead,
        packetVersion: input.packetVersion ?? "pi-intake-v1",
        createdByUserId: session.userId
      })
    );

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "secure_packet",
      idempotencyKey: `secure_packet:create:${packet.id}`
    });

    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: createWorkflowEventRecord({
        lead,
        runId: workflowRun.id,
        action: "secure_intake.packet.created",
        previousStatus: lead.status,
        nextStatus: lead.status,
        actorType: "user",
        actorId: session.userId,
        reason: "Secure intake packet created for qualified lead",
        metadata: {
          packetId: packet.id,
          packetStatus: packet.status,
          packetVersion: packet.packetVersion
        }
      }),
      organizationId: lead.organizationId,
      officeId: lead.officeId
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "security",
      action: "secure_intake.packet.created",
      entityType: "intake_packet",
      entityId: packet.id,
      occurredAt: packet.createdAt,
      actor: {
        actorType: "user",
        actorId: session.userId,
        actorLabel: "secure_packet_panel"
      },
      context: createAuditContext(lead.organizationId, lead.officeId),
      changes: {
        packetStatus: packet.status,
        packetVersion: packet.packetVersion
      },
      metadata: {
        leadId: lead.id
      }
    });

    await completeWorkflowRun(repositories, workflowRun.id);

    return {
      lead,
      packet,
      documentRequests: [],
      latestSignature: null,
      created: true
    };
  });
}

export async function createSecureIntakeDocumentRequest(
  input: {
    leadId: string;
    intakePacketId?: string;
    documentKind: string;
    title: string;
    instructions?: string;
    required?: boolean;
  },
  session: AuthenticatedSession
) {
  assertPermission(session, "secure_intake.write");

  return withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(input.leadId, session.organizationId);
    if (!lead) {
      throw new Error(`Lead ${input.leadId} was not found`);
    }

    assertLeadAccess(session, lead);
    const packet =
      (input.intakePacketId
        ? await repositories.secureIntake.getPacketById(input.intakePacketId)
        : await repositories.secureIntake.getLatestPacketByLeadId(lead.id));

    if (!packet || packet.leadId !== lead.id) {
      throw new Error("A secure intake packet must exist before requesting documents");
    }
    if (!["draft", "documents_requested", "collecting_documents"].includes(packet.status)) {
      throw new Error("Document requests can only be added while the secure intake packet is gathering materials");
    }

    const existingRequests = await repositories.secureIntake.listDocumentRequestsByPacketId(packet.id);
    const duplicate = existingRequests.find((request) =>
      request.documentKind === input.documentKind && !["waived", "canceled"].includes(request.status)
    );
    if (duplicate) {
      return {
        lead,
        packet,
        documentRequests: existingRequests,
        latestSignature: await repositories.secureIntake.getLatestSignatureByPacketId(packet.id),
        documentRequest: duplicate,
        created: false
      };
    }

    const documentRequest = await repositories.secureIntake.createDocumentRequest(
      createDocumentRequestRecord({
        lead,
        intakePacketId: packet.id,
        documentKind: input.documentKind,
        title: input.title,
        ...(input.instructions ? { instructions: input.instructions } : {}),
        required: input.required ?? true,
        requestedByUserId: session.userId
      })
    );

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "secure_packet",
      idempotencyKey: `secure_packet:document_request:${documentRequest.id}`
    });

    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: createWorkflowEventRecord({
        lead,
        runId: workflowRun.id,
        action: "secure_intake.document_request.created",
        previousStatus: lead.status,
        nextStatus: lead.status,
        actorType: "user",
        actorId: session.userId,
        reason: "Secure intake document request created",
        metadata: {
          packetId: packet.id,
          documentRequestId: documentRequest.id,
          documentKind: documentRequest.documentKind
        }
      }),
      organizationId: lead.organizationId,
      officeId: lead.officeId
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "security",
      action: "secure_intake.document_request.created",
      entityType: "document_request",
      entityId: documentRequest.id,
      occurredAt: documentRequest.createdAt,
      actor: {
        actorType: "user",
        actorId: session.userId,
        actorLabel: "secure_packet_panel"
      },
      context: createAuditContext(lead.organizationId, lead.officeId),
      changes: {
        packetId: packet.id,
        status: documentRequest.status
      },
      metadata: {
        documentKind: documentRequest.documentKind,
        title: documentRequest.title
      }
    });

    const updatedPacket = await syncSecureIntakePacketStatus(repositories, packet);
    if (updatedPacket.status !== packet.status) {
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: workflowRun.id,
          action: "secure_intake.packet.status_changed",
          previousStatus: lead.status,
          nextStatus: lead.status,
          actorType: "user",
          actorId: session.userId,
          reason: "Secure intake packet status advanced after document request creation",
          metadata: {
            packetId: updatedPacket.id,
            previousPacketStatus: packet.status,
            nextPacketStatus: updatedPacket.status
          }
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });

      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "security",
        action: "secure_intake.packet.status_changed",
        entityType: "intake_packet",
        entityId: updatedPacket.id,
        occurredAt: updatedPacket.updatedAt,
        actor: {
          actorType: "user",
          actorId: session.userId,
          actorLabel: "secure_packet_panel"
        },
        context: createAuditContext(lead.organizationId, lead.officeId),
        changes: {
          previousPacketStatus: packet.status,
          nextPacketStatus: updatedPacket.status
        },
        metadata: {}
      });
    }

    await completeWorkflowRun(repositories, workflowRun.id);

    return {
      lead,
      packet: updatedPacket,
      documentRequests: await repositories.secureIntake.listDocumentRequestsByPacketId(packet.id),
      latestSignature: await repositories.secureIntake.getLatestSignatureByPacketId(packet.id),
      documentRequest,
      created: true
    };
  });
}

export async function createPublicDocumentRequestUploadLink(
  input: {
    leadId: string;
    intakePacketId: string;
    documentRequestId: string;
  },
  session: AuthenticatedSession
) {
  assertPermission(session, "secure_intake.write");

  return withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(input.leadId, session.organizationId);
    if (!lead) {
      throw new Error(`Lead ${input.leadId} was not found`);
    }

    assertLeadAccess(session, lead);
    const packet = await repositories.secureIntake.getPacketById(input.intakePacketId);
    const documentRequest = await repositories.secureIntake.getDocumentRequestById(input.documentRequestId);
    if (!packet || !documentRequest || packet.leadId !== lead.id || documentRequest.intakePacketId !== packet.id) {
      throw new Error("Secure intake packet context is invalid");
    }
    if (!["requested", "upload_granted"].includes(documentRequest.status)) {
      throw new Error("A public upload link can only be generated for an open document request");
    }

    const tenant = await resolvePublicTenantByOfficeOrThrow({
      organizationId: lead.organizationId,
      officeId: lead.officeId
    });
    const uploadToken = createPublicSecureUploadToken({
      leadId: lead.id,
      intakePacketId: packet.id,
      documentRequestId: documentRequest.id,
      tenant
    });
    const uploadUrl = buildPublicUploadPath({
      tenantKey: tenant.tenantKey,
      leadId: lead.id,
      intakePacketId: packet.id,
      documentRequestId: documentRequest.id,
      uploadToken
    });

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "secure_packet",
      idempotencyKey: `secure_packet:public_link:${documentRequest.id}:${tenant.tenantKey}`
    });

    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: createWorkflowEventRecord({
        lead,
        runId: workflowRun.id,
        action: "secure_intake.document_request.link_created",
        previousStatus: lead.status,
        nextStatus: lead.status,
        actorType: "user",
        actorId: session.userId,
        reason: "Public secure upload link generated for requested document",
        metadata: {
          packetId: packet.id,
          documentRequestId: documentRequest.id,
          tenantKey: tenant.tenantKey
        }
      }),
      organizationId: lead.organizationId,
      officeId: lead.officeId
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "security",
      action: "secure_intake.document_request.link_created",
      entityType: "document_request",
      entityId: documentRequest.id,
      occurredAt: new Date().toISOString(),
      actor: {
        actorType: "user",
        actorId: session.userId,
        actorLabel: "secure_packet_panel"
      },
      context: createAuditContext(lead.organizationId, lead.officeId),
      changes: {
        packetId: packet.id
      },
      metadata: {
        tenantKey: tenant.tenantKey
      }
    });

    await completeWorkflowRun(repositories, workflowRun.id);

    return {
      uploadUrl,
      tenant,
      packet,
      documentRequest
    };
  });
}

export async function markDocumentRequestUploaded(
  input: {
    leadId: string;
    intakePacketId: string;
    documentRequestId: string;
  },
  session: AuthenticatedSession
) {
  assertPermission(session, "secure_intake.write");

  return withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(input.leadId, session.organizationId);
    if (!lead) {
      throw new Error(`Lead ${input.leadId} was not found`);
    }

    assertLeadAccess(session, lead);
    const packet = await repositories.secureIntake.getPacketById(input.intakePacketId);
    const documentRequest = await repositories.secureIntake.getDocumentRequestById(input.documentRequestId);
    if (!packet || !documentRequest || packet.leadId !== lead.id || documentRequest.intakePacketId !== packet.id) {
      throw new Error("Secure intake packet context is invalid");
    }
    if (!["upload_granted", "uploaded"].includes(documentRequest.status)) {
      throw new Error("Only granted secure upload requests can be marked as received");
    }

    if (!documentRequest.linkedDocumentId) {
      throw new Error("No secure upload grant has been generated for this request yet");
    }

    const existingDocument = await repositories.documents.getById(documentRequest.linkedDocumentId);
    if (!existingDocument) {
      throw new Error("The linked secure intake document was not found");
    }

    const now = new Date().toISOString();
    const updatedDocument = await repositories.documents.update(
      documentRecordSchema.parse({
        ...existingDocument,
        status: "available",
        uploadedAt: now,
        updatedAt: now
      })
    );

    const updatedRequest = await repositories.secureIntake.updateDocumentRequest(
      documentRequestRecordSchema.parse({
        ...documentRequest,
        status: "uploaded",
        uploadedAt: now,
        fulfilledAt: now,
        updatedAt: now
      })
    );

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "secure_packet",
      idempotencyKey: `secure_packet:document_uploaded:${updatedRequest.id}:${updatedDocument.id}`
    });

    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: createWorkflowEventRecord({
        lead,
        runId: workflowRun.id,
        action: "secure_intake.document_request.uploaded",
        previousStatus: lead.status,
        nextStatus: lead.status,
        actorType: "user",
        actorId: session.userId,
        reason: "Secure intake document marked as uploaded",
        metadata: {
          packetId: packet.id,
          documentRequestId: updatedRequest.id,
          documentId: updatedDocument.id
        }
      }),
      organizationId: lead.organizationId,
      officeId: lead.officeId
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "security",
      action: "secure_intake.document_request.uploaded",
      entityType: "document_request",
      entityId: updatedRequest.id,
      occurredAt: now,
      actor: {
        actorType: "user",
        actorId: session.userId,
        actorLabel: "secure_packet_panel"
      },
      context: createAuditContext(lead.organizationId, lead.officeId),
      changes: {
        packetId: packet.id,
        status: updatedRequest.status
      },
      metadata: {
        documentId: updatedDocument.id
      }
    });

    const updatedPacket = await syncSecureIntakePacketStatus(repositories, packet);
    if (updatedPacket.status !== packet.status) {
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: workflowRun.id,
          action: "secure_intake.packet.status_changed",
          previousStatus: lead.status,
          nextStatus: lead.status,
          actorType: "user",
          actorId: session.userId,
          reason: "Secure intake packet status advanced after upload completion",
          metadata: {
            packetId: updatedPacket.id,
            previousPacketStatus: packet.status,
            nextPacketStatus: updatedPacket.status
          }
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });
    }

    await completeWorkflowRun(repositories, workflowRun.id);

    return {
      lead,
      packet: updatedPacket,
      documentRequests: await repositories.secureIntake.listDocumentRequestsByPacketId(packet.id),
      latestSignature: await repositories.secureIntake.getLatestSignatureByPacketId(packet.id),
      updatedRequest,
      updatedDocument
    };
  });
}

export async function prepareSecureIntakeSignaturePacket(
  input: {
    leadId: string;
    intakePacketId: string;
  },
  session: AuthenticatedSession
) {
  assertPermission(session, "secure_intake.write");
  const { eSign } = getProviders();

  const result = await withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(input.leadId, session.organizationId);
    if (!lead) {
      throw new Error(`Lead ${input.leadId} was not found`);
    }

    assertLeadAccess(session, lead);
    const packet = await repositories.secureIntake.getPacketById(input.intakePacketId);
    if (!packet || packet.leadId !== lead.id) {
      throw new Error("Secure intake packet was not found");
    }

    const readyPacket = await syncSecureIntakePacketStatus(repositories, packet);
    if (readyPacket.status !== "ready_for_signature") {
      throw new Error("All required document requests must be fulfilled before preparing the signature packet");
    }

    if (!lead.email) {
      throw new Error("Lead email is required before preparing the signature packet");
    }

    const latestSignature = await repositories.secureIntake.getLatestSignatureByPacketId(readyPacket.id);
    if (latestSignature && latestSignature.status !== "voided") {
      return {
        lead,
        packet: readyPacket,
        documentRequests: await repositories.secureIntake.listDocumentRequestsByPacketId(readyPacket.id),
        latestSignature
      };
    }

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "signature_packet",
      idempotencyKey: `signature_packet:${readyPacket.id}`
    });

    let providerResponse: Awaited<ReturnType<typeof eSign.createSignaturePacket>>;
    try {
      providerResponse = await eSign.createSignaturePacket({
        leadId: lead.id,
        title: `Shield PI secure packet for ${lead.firstName} ${lead.lastName}`,
        signers: [
          {
            name: `${lead.firstName} ${lead.lastName}`,
            email: lead.email
          }
        ]
      });
    } catch (error) {
      const errorMetadata = getIntegrationErrorMetadata(error);
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: workflowRun.id,
          action: "secure_intake.signature_packet.prepare_failed",
          previousStatus: lead.status,
          nextStatus: lead.status,
          actorType: "user",
          actorId: session.userId,
          reason: "Signature packet provider handoff failed",
          metadata: errorMetadata.workflow
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "security",
        action: "secure_intake.signature_packet.prepare_failed",
        entityType: "intake_packet",
        entityId: readyPacket.id,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "user",
          actorId: session.userId,
          actorLabel: "secure_packet_panel"
        },
        context: createAuditContext(lead.organizationId, lead.officeId),
        changes: {
          packetStatus: readyPacket.status
        },
        metadata: {
          leadId: lead.id,
          ...errorMetadata.audit
        }
      });
      await completeWorkflowRun(repositories, workflowRun.id, "failed");
      return {
        failed: true as const,
        error
      };
    }

    const signature = await repositories.secureIntake.createSignature(
      createSignatureRecord({
        packet: readyPacket,
        provider: eSign.providerName,
        providerPacketId: providerResponse.packetId,
        ...(providerResponse.signingUrl ? { signingUrl: providerResponse.signingUrl } : {}),
        preparedByUserId: session.userId
      })
    );

    const updatedPacket = await repositories.secureIntake.updatePacket(
      transitionSecureIntakePacketStatus({
        packet: readyPacket,
        to: "signature_prepared"
      })
    );

    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: createWorkflowEventRecord({
        lead,
        runId: workflowRun.id,
        action: "secure_intake.signature_packet.prepared",
        previousStatus: lead.status,
        nextStatus: lead.status,
        actorType: "user",
        actorId: session.userId,
        reason: "Signature packet prepared for secure intake",
        metadata: {
          packetId: updatedPacket.id,
          signatureId: signature.id,
          providerPacketId: signature.providerPacketId
        }
      }),
      organizationId: lead.organizationId,
      officeId: lead.officeId
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "security",
      action: "secure_intake.signature_packet.prepared",
      entityType: "signature_packet",
      entityId: signature.id,
      occurredAt: signature.preparedAt,
      actor: {
        actorType: "user",
        actorId: session.userId,
        actorLabel: "secure_packet_panel"
      },
      context: createAuditContext(lead.organizationId, lead.officeId),
      changes: {
        packetId: updatedPacket.id,
        packetStatus: updatedPacket.status
      },
      metadata: {
        provider: signature.provider,
        providerPacketId: signature.providerPacketId,
        signingUrl: signature.signingUrl ?? ""
      }
    });

    await completeWorkflowRun(repositories, workflowRun.id);

    return {
      failed: false as const,
      lead,
      packet: updatedPacket,
      documentRequests: await repositories.secureIntake.listDocumentRequestsByPacketId(updatedPacket.id),
      latestSignature: signature
    };
  });

  if (result.failed) {
    throw result.error;
  }

  return result;
}

export async function getAdminSettings(session: AuthenticatedSession) {
  assertPermission(session, "settings.manage");
  const repositories = getReadRepositories();
  return repositories.adminSettings.getByOrganization(session.organizationId);
}

export async function getPublicIntakePageContext(input: {
  tenantKey: string;
  officeKey?: string;
}) {
  return resolvePublicTenantContextOrThrow(input);
}

export async function getPublicSecureUploadPageContext(input: {
  tenantKey: string;
  leadId: string;
  intakePacketId: string;
  documentRequestId: string;
  uploadToken: string;
}) {
  const payload = verifyPublicSecureUploadTokenOrThrow(input);
  const tenant = await resolvePublicTenantByOfficeOrThrow({
    organizationId: payload.organizationId,
    officeId: payload.officeId,
    expectedTenantKey: input.tenantKey
  });
  const lead = await getReadRepositories().leads.getByIdInOrganization(
    input.leadId,
    tenant.organizationId
  );
  if (!lead || lead.officeId !== tenant.officeId) {
    throw new Error("Secure upload link could not be matched to a lead");
  }

  const repositories = getReadRepositories();
  const packet = await repositories.secureIntake.getPacketById(input.intakePacketId);
  const documentRequest = await repositories.secureIntake.getDocumentRequestById(input.documentRequestId);
  if (!packet || !documentRequest || packet.leadId !== lead.id || documentRequest.intakePacketId !== packet.id) {
    throw new Error("Secure upload request context is invalid or expired");
  }

  return {
    tenant,
    leadId: lead.id,
    packetId: packet.id,
    documentRequest
  };
}

export async function getPublicBookingPageContext(input: {
  tenantKey: string;
  officeKey?: string;
  leadId: string;
}) {
  const tenant = await resolvePublicTenantContextOrThrow({
    tenantKey: input.tenantKey,
    ...(input.officeKey ? { officeKey: input.officeKey } : {})
  });
  const lead = await getReadRepositories().leads.getByIdInOrganization(
    input.leadId,
    tenant.organizationId
  );
  if (!lead || lead.officeId !== tenant.officeId) {
    throw new Error("Booking link could not be matched to a lead");
  }

  return {
    tenant,
    lead
  };
}

export async function bookPublicAppointment(rawInput: unknown) {
  const input = publicAppointmentBookingRequestSchema.parse(rawInput);
  const tenant = await resolvePublicTenantContextOrThrow({
    tenantKey: input.tenantKey,
    ...(input.officeKey ? { officeKey: input.officeKey } : {})
  });
  const { calendar } = getProviders();
  const endsAt = new Date(
    new Date(input.startsAt).getTime() + input.durationMinutes * 60_000
  ).toISOString();

  const result = await withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(
      input.leadId,
      tenant.organizationId
    );
    if (!lead || lead.officeId !== tenant.officeId) {
      throw new Error("Booking request could not be matched to a lead");
    }
    if (!isLeadEligibleForAppointmentBooking(lead)) {
      throw new Error("This lead is no longer eligible for self-serve booking");
    }

    const existingAppointment = await repositories.appointments.getByLeadAndStartsAt({
      leadId: lead.id,
      startsAt: input.startsAt
    });
    if (existingAppointment) {
      return {
        failed: false as const,
        tenant,
        lead,
        appointment: existingAppointment,
        created: false,
        recommendedStatusPage: buildPublicStatusPagePath({
          leadId: lead.id,
          tenantKey: tenant.tenantKey,
          officeKey: tenant.officeKey
        })
      };
    }

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "appointment_booking",
      idempotencyKey: `appointment_booking:${lead.id}:${input.startsAt}`
    });

    try {
      const providerResponse = await calendar.createAppointment({
        leadId: lead.id,
        startsAt: input.startsAt,
        endsAt,
        title: `Shield PI consult with ${lead.firstName} ${lead.lastName}`,
        description:
          "PI consult scheduled through XenTeck Shield PI public booking flow.",
        ...(lead.email ? { attendeeEmail: lead.email } : {})
      });

      const appointment = await repositories.appointments.create(
        createAppointmentRecord({
          lead,
          startsAt: input.startsAt,
          endsAt,
          bookingChannel: "public_booking",
          calendarProvider: calendar.providerName,
          providerEventId: providerResponse.appointmentId,
          ...(providerResponse.externalUrl
            ? { externalUrl: providerResponse.externalUrl }
            : {})
        })
      );

      let updatedLead = lead;
      if (!["booked", "retained"].includes(lead.status)) {
        const transitioned = transitionLeadStatus({
          lead,
          to: "booked",
          actorType: "system",
          reason: "Consult booking completed in the public booking flow",
          runId: workflowRun.id,
          metadata: {
            appointmentId: appointment.id
          }
        });
        updatedLead = await repositories.leads.update(transitioned.lead);
        await persistWorkflowEventWithAudit(repositories, {
          workflowEvent: transitioned.workflowEvent,
          organizationId: updatedLead.organizationId,
          officeId: updatedLead.officeId
        });
      }

      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead: updatedLead,
          runId: workflowRun.id,
          action: "lead.appointment.booked",
          previousStatus: updatedLead.status,
          nextStatus: updatedLead.status,
          actorType: "system",
          reason: "Public booking appointment persisted",
          metadata: {
            appointmentId: appointment.id,
            providerEventId: appointment.providerEventId ?? "",
            calendarProvider: appointment.calendarProvider
          }
        }),
        organizationId: updatedLead.organizationId,
        officeId: updatedLead.officeId
      });

      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "lead",
        action: "lead.appointment.booked",
        entityType: "appointment",
        entityId: appointment.id,
        occurredAt: appointment.createdAt,
        actor: {
          actorType: "system",
          actorLabel: "public_booking_flow"
        },
        context: createAuditContext(updatedLead.organizationId, updatedLead.officeId),
        changes: {
          status: appointment.status,
          startsAt: appointment.startsAt,
          endsAt: appointment.endsAt
        },
        metadata: {
          leadId: updatedLead.id,
          calendarProvider: appointment.calendarProvider,
          providerEventId: appointment.providerEventId ?? "",
          externalUrl: appointment.externalUrl ?? ""
        }
      });

      await completeWorkflowRun(repositories, workflowRun.id);

      return {
        failed: false as const,
        tenant,
        lead: updatedLead,
        appointment,
        created: true,
        recommendedStatusPage: buildPublicStatusPagePath({
          leadId: updatedLead.id,
          tenantKey: tenant.tenantKey,
          officeKey: tenant.officeKey
        })
      };
    } catch (error) {
      const errorMetadata = getIntegrationErrorMetadata(error);
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: workflowRun.id,
          action: "lead.appointment.booking_failed",
          previousStatus: lead.status,
          nextStatus: lead.status,
          actorType: "system",
          reason: "Public booking appointment provider handoff failed",
          metadata: errorMetadata.workflow
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "lead",
        action: "lead.appointment.booking_failed",
        entityType: "lead",
        entityId: lead.id,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "system",
          actorLabel: "public_booking_flow"
        },
        context: createAuditContext(lead.organizationId, lead.officeId),
        changes: {
          startsAt: input.startsAt,
          endsAt
        },
        metadata: errorMetadata.audit
      });
      await completeWorkflowRun(repositories, workflowRun.id, "failed");
      return {
        failed: true as const,
        error
      };
    }
  });

  if (result.failed) {
    throw result.error;
  }

  return result;
}

export async function submitLeadIntake(rawInput: unknown) {
  const requestInput = publicLeadIntakeRequestSchema.parse(rawInput);
  const tenant = await resolvePublicTenantContextOrThrow({
    tenantKey: requestInput.tenantKey,
    ...(requestInput.officeKey ? { officeKey: requestInput.officeKey } : {})
  });
  const input = resolvePublicLeadIntakeInput(requestInput, tenant);
  const lead = buildLeadRecord(input);
  const followUpPlan = buildDayZeroFollowUpPlan({
    sourceChannel: lead.sourceChannel,
    afterHours: lead.sourceChannel === "after_hours_voice"
  });
  const acknowledgementQueued = input.consentToText || Boolean(input.consentToEmail && input.email);

  const storedLead = await withWriteRepositories(async (repositories) => {
    const createdLead = await repositories.leads.createFromIntake({
      lead,
      rawPayload: requestInput as Record<string, unknown>
    });

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: createdLead.id,
      workflowKey: "intake_capture",
      idempotencyKey: `intake_capture:${createdLead.id}`
    });

    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: createWorkflowEventRecord({
        lead: createdLead,
        runId: workflowRun.id,
        action: "lead.intake.captured",
        nextStatus: createdLead.status,
        actorType: "system",
        reason: "Public lead intake captured",
        metadata: {
          sourceChannel: createdLead.sourceChannel,
          sourceName: createdLead.sourceName
        }
      }),
      organizationId: createdLead.organizationId,
      officeId: createdLead.officeId
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "lead",
      action: "lead.created",
      entityType: "lead",
      entityId: createdLead.id,
      occurredAt: createdLead.createdAt,
      actor: {
        actorType: "system",
        actorLabel: "public_intake_form"
      },
      context: createAuditContext(createdLead.organizationId, createdLead.officeId),
      changes: {
        status: createdLead.status,
        sourceChannel: createdLead.sourceChannel
      },
      metadata: {
        sourceName: createdLead.sourceName,
        tenantKey: tenant.tenantKey,
        officeKey: tenant.officeKey
      }
    });

    let workingLead = createdLead;
    if (acknowledgementQueued) {
      const transitioned = transitionLeadStatus({
        lead: createdLead,
        to: "acknowledged",
        actorType: "system",
        reason: "Immediate intake acknowledgement queued",
        runId: workflowRun.id,
        metadata: {
          acknowledgementQueued: "true"
        }
      });

      workingLead = await repositories.leads.update(transitioned.lead);
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: transitioned.workflowEvent,
        organizationId: workingLead.organizationId,
        officeId: workingLead.officeId
      });
    }

    await completeWorkflowRun(repositories, workflowRun.id);
    return workingLead;
  });

  const queuedFollowUpJobs: Array<{
    channel: "sms" | "email" | "voice";
    workflowRunId: string;
    jobId: string;
  }> = [];
  const failedFollowUpJobs: Array<{
    channel: "sms" | "email" | "voice";
    error: string;
  }> = [];

  let finalLead = storedLead;
  if (isDemoMode()) {
    finalLead = await dispatchLeadAcknowledgementsInline({
      lead: storedLead,
      sourceInput: input
    });
  } else {
    for (const step of followUpPlan) {
      const dispatchPayload = buildLeadFollowUpDispatchPayload({
        lead: storedLead,
        sourceInput: input,
        step
      });
      if (!dispatchPayload) {
        continue;
      }

      try {
        const queued = await queueFollowUpDispatch({
          lead: storedLead,
          kind: "day_zero_follow_up",
          to: dispatchPayload.to,
          channel: dispatchPayload.channel,
          body: dispatchPayload.body,
          ...(dispatchPayload.subject ? { subject: dispatchPayload.subject } : {}),
          ...(dispatchPayload.templateKey ? { templateKey: dispatchPayload.templateKey } : {}),
          actorType: "system",
          reason: "Day-zero follow-up queued from public intake",
          delayMinutes: step.delayMinutes,
          stopIfStatusIn: step.stopIfStatusIn
        });
        queuedFollowUpJobs.push({
          channel: dispatchPayload.channel,
          workflowRunId: queued.workflowRunId,
          jobId: queued.jobId
        });
      } catch (error) {
        failedFollowUpJobs.push({
          channel: dispatchPayload.channel,
          error: error instanceof Error ? error.message : "unknown_error"
        });
      }
    }
  }

  return {
    lead: finalLead,
    followUpPlan,
    tenant,
    followUpDispatch: {
      queuedJobs: queuedFollowUpJobs,
      failedJobs: failedFollowUpJobs
    },
    recommendedStatusPage: buildPublicStatusPagePath({
      leadId: finalLead.id,
      tenantKey: tenant.tenantKey,
      officeKey: tenant.officeKey
    }),
    recommendedBookingPage: buildPublicBookingPath({
      leadId: finalLead.id,
      tenantKey: tenant.tenantKey,
      officeKey: tenant.officeKey
    })
  };
}

export async function assignLead(
  input: { leadId: string; assignedUserId?: string; reason: string },
  session: AuthenticatedSession
) {
  assertPermission(session, "lead.assign");
  const assigneeUserId = input.assignedUserId ?? session.userId;
  const assignee = await getAuthRepository().getUserByIdInOrganization(assigneeUserId, session.organizationId);
  if (!assignee) {
    throw new Error(`User ${assigneeUserId} is not available in the authenticated organization`);
  }

  return withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(input.leadId, session.organizationId);
    if (!lead) {
      throw new Error(`Lead ${input.leadId} was not found`);
    }

    assertLeadAccess(session, lead);
    if (assignee.officeId && assignee.officeId !== lead.officeId && !hasCrossOfficeAccess(assignee)) {
      throw new Error(`User ${assigneeUserId} cannot be assigned outside their office scope`);
    }

    const assignedAt = new Date().toISOString();
    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "lead_assignment",
      idempotencyKey: `lead_assignment:${lead.id}:${assigneeUserId}:${assignedAt}`
    });

    const transitioned =
      lead.status === "acknowledged" || lead.status === "new"
        ? transitionLeadStatus({
            lead,
            to: "assigned",
            actorType: "user",
            actorId: session.userId,
            reason: input.reason,
            runId: workflowRun.id,
            metadata: {
              assignedUserId: assigneeUserId
            }
          })
        : {
            lead: {
              ...lead,
              assignedUserId: assigneeUserId,
              updatedAt: assignedAt
            },
            workflowEvent: createWorkflowEventRecord({
              lead,
              runId: workflowRun.id,
              action: "lead.assignment.override",
              previousStatus: lead.status,
              nextStatus: lead.status,
              actorType: "user",
              actorId: session.userId,
              reason: input.reason,
              occurredAt: assignedAt,
              metadata: {
                assignedUserId: assigneeUserId
              }
            })
          };

    const updatedLead = await repositories.leads.update({
      ...transitioned.lead,
      assignedUserId: assigneeUserId,
      updatedAt: assignedAt
    });

    await repositories.leads.recordAssignment({
      leadId: updatedLead.id,
      assignedUserId: assigneeUserId,
      assignedByUserId: session.userId,
      reason: input.reason,
      assignedAt
    });

    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: transitioned.workflowEvent,
      organizationId: updatedLead.organizationId,
      officeId: updatedLead.officeId
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "lead",
      action: "lead.assignment.recorded",
      entityType: "lead",
      entityId: updatedLead.id,
      occurredAt: assignedAt,
      actor: {
        actorType: "user",
        actorId: session.userId
      },
      context: createAuditContext(updatedLead.organizationId, updatedLead.officeId),
      changes: {
        assignedUserId: assigneeUserId,
        reason: input.reason
      },
      metadata: {}
    });

    await completeWorkflowRun(repositories, workflowRun.id);

    return {
      lead: updatedLead,
      workflowEvent: transitioned.workflowEvent
    };
  });
}

const triageInputSchema = triageAssessmentSchema.omit({
  id: true,
  leadId: true,
  reviewedAt: true,
  reviewedByUserId: true
});

export async function triageLead(leadId: string, rawInput: unknown, session: AuthenticatedSession) {
  assertPermission(session, "triage.write");
  const assessment = triageInputSchema.parse(rawInput);

  return withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(leadId, session.organizationId);
    if (!lead) {
      throw new Error(`Lead ${leadId} was not found`);
    }

    assertLeadAccess(session, lead);

    const nextStatus =
      assessment.category === "likely_disqualified"
        ? "disqualified"
        : assessment.category === "needs_more_info"
          ? "triaged"
          : "qualified";

    if (!["assigned", "contacted", "triaged"].includes(lead.status)) {
      throw new Error(`Lead ${leadId} is not in a triage-ready state`);
    }

    const reviewedAt = new Date().toISOString();
    const workflowRun = await startWorkflowRun(repositories, {
      leadId,
      workflowKey: "triage_review",
      idempotencyKey: `triage_review:${leadId}:${reviewedAt}`
    });

    const workflowEvents: WorkflowEvent[] = [];
    let workingLead = lead;

      if (lead.status !== "triaged") {
        const triageOpened = transitionLeadStatus({
          lead,
          to: "triaged",
          actorType: "user",
          actorId: session.userId,
          reason: "PI triage opened",
          runId: workflowRun.id
        });
      workingLead = triageOpened.lead;
      workflowEvents.push(triageOpened.workflowEvent);
    }

    const transitioned =
      nextStatus === "triaged"
        ? {
            lead: workingLead,
            workflowEvent:
              workflowEvents.at(-1) ??
                createWorkflowEventRecord({
                  lead: workingLead,
                  runId: workflowRun.id,
                  action: "lead.triage.reviewed",
                  previousStatus: workingLead.status,
                  nextStatus: "triaged",
                  actorType: "user",
                  actorId: session.userId,
                  reason: "PI triage updated",
                  occurredAt: reviewedAt
                })
            }
          : transitionLeadStatus({
              lead: workingLead,
              to: nextStatus,
              actorType: "user",
              actorId: session.userId,
              reason: "PI triage updated",
              runId: workflowRun.id
            });

    if (nextStatus !== "triaged" || workflowEvents.length === 0) {
      workflowEvents.push(transitioned.workflowEvent);
    }

    const updatedLead = await repositories.leads.update({
      ...transitioned.lead,
      qualificationCategory: assessment.category,
      urgencyScore: assessment.urgencyScore
    });

      const savedAssessment = await repositories.leads.createTriageAssessment({
        ...assessment,
        id: generateId("triage"),
        leadId,
        reviewedByUserId: session.userId,
        reviewedAt
      });

    for (const workflowEvent of workflowEvents) {
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent,
        organizationId: updatedLead.organizationId,
        officeId: updatedLead.officeId
      });
    }

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "lead",
      action: "lead.triage.assessment_saved",
      entityType: "triage_assessment",
      entityId: savedAssessment.id,
      occurredAt: reviewedAt,
      actor: {
        actorType: "user",
        actorId: session.userId,
        actorLabel: "triage_panel"
      },
      context: createAuditContext(updatedLead.organizationId, updatedLead.officeId),
      changes: {
        category: savedAssessment.category,
        urgencyScore: savedAssessment.urgencyScore,
        qualificationScore: savedAssessment.qualificationScore
      },
      metadata: {}
    });

    await completeWorkflowRun(repositories, workflowRun.id);

    return {
      lead: updatedLead,
      assessment: savedAssessment,
      workflowEvent: transitioned.workflowEvent
    };
  });
}

export async function saveAdminSettings(rawInput: unknown, session: AuthenticatedSession) {
  assertPermission(session, "settings.manage");
  const patch = adminSettingsPatchSchema.parse(rawInput);

  return withWriteRepositories(async (repositories) => {
    const currentSettings = await repositories.adminSettings.getByOrganization(session.organizationId);
    const nextSettings = adminSettingsSchema.parse({
      ...currentSettings,
      ...patch
    });

    const savedSettings = await repositories.adminSettings.upsert(
      session.organizationId,
      session.officeId,
      nextSettings
    );

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "admin",
      action: "settings.updated",
      entityType: "admin_settings",
      entityId: session.organizationId,
      occurredAt: new Date().toISOString(),
      actor: {
        actorType: "user",
        actorId: session.userId,
        actorLabel: "admin_settings_form"
      },
      context: createAuditContext(session.organizationId, session.officeId),
      changes: patch,
      metadata: {}
    });

    return savedSettings;
  });
}

export async function createSecureUploadGrant(input: {
  leadId: string;
  intakePacketId: string;
  documentRequestId: string;
  documentKind: string;
  fileName: string;
  contentType: string;
}, session: AuthenticatedSession) {
  assertPermission(session, "secure_intake.write");
  const { objectStorage } = getProviders();
  const objectKey = buildSignedObjectPath({
    organizationId: session.organizationId,
    ...input
  });
  const grantResult = await withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(input.leadId, session.organizationId);
    if (!lead) {
      throw new Error(`Lead ${input.leadId} was not found`);
    }

    assertLeadAccess(session, lead);
    const packet = await repositories.secureIntake.getPacketById(input.intakePacketId);
    const documentRequest = await repositories.secureIntake.getDocumentRequestById(input.documentRequestId);
    if (!packet || !documentRequest || packet.leadId !== lead.id || documentRequest.intakePacketId !== packet.id) {
      throw new Error("Secure upload request context is invalid");
    }
    if (documentRequest.documentKind !== input.documentKind) {
      throw new Error("Secure upload document kind does not match the requested packet document");
    }

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "secure_upload",
      idempotencyKey: `secure_upload:${lead.id}:${objectKey}`
    });

    try {
      const signedUploadUrl = await objectStorage.createUploadUrl({
        objectKey,
        contentType: input.contentType,
        expiresInSeconds: 900
      });
      const signedDownloadUrl = await objectStorage.createDownloadUrl({
        objectKey,
        expiresInSeconds: 900
      });

      const storedDocument = await persistSecureUploadGrant(repositories, {
        lead,
        packet,
        documentRequest,
        objectKey,
        documentKind: input.documentKind,
        fileName: input.fileName,
        contentType: input.contentType,
        actorType: "user",
        actorId: session.userId,
        actorLabel: "secure_upload_lane",
        reason: "Secure upload grant created",
        workflowRunId: workflowRun.id
      });

      return {
        failed: false as const,
        document: storedDocument,
        signedUploadUrl,
        signedDownloadUrl
      };
    } catch (error) {
      const errorMetadata = getIntegrationErrorMetadata(error);
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: workflowRun.id,
          action: "lead.secure_upload.grant_failed",
          previousStatus: lead.status,
          nextStatus: lead.status,
          actorType: "user",
          actorId: session.userId,
          reason: "Secure upload grant provider handoff failed",
          metadata: errorMetadata.workflow
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "security",
        action: "secure_upload.document_grant_failed",
        entityType: "document_request",
        entityId: documentRequest.id,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "user",
          actorId: session.userId,
          actorLabel: "secure_upload_lane"
        },
        context: createAuditContext(lead.organizationId, lead.officeId),
        changes: {
          documentKind: input.documentKind
        },
        metadata: {
          leadId: lead.id,
          intakePacketId: packet.id,
          objectKey,
          ...errorMetadata.audit
        }
      });
      await completeWorkflowRun(repositories, workflowRun.id, "failed");
      return {
        failed: true as const,
        error
      };
    }
  });

  if (grantResult.failed) {
    throw grantResult.error;
  }

  return {
    documentId: grantResult.document.id,
    objectKey,
    signedUploadUrl: grantResult.signedUploadUrl,
    signedDownloadUrl: grantResult.signedDownloadUrl
  };
}

export async function createPublicSecureUploadGrant(rawInput: unknown) {
  const input = publicSecureUploadGrantRequestSchema.parse(rawInput);
  const { objectStorage } = getProviders();
  const tokenPayload = verifyPublicSecureUploadTokenOrThrow({
    tenantKey: input.tenantKey,
    leadId: input.leadId,
    intakePacketId: input.intakePacketId,
    documentRequestId: input.documentRequestId,
    uploadToken: input.uploadToken
  });
  const tenant = await resolvePublicTenantByOfficeOrThrow({
    organizationId: tokenPayload.organizationId,
    officeId: tokenPayload.officeId,
    expectedTenantKey: input.tenantKey
  });

  const objectKey = buildSignedObjectPath({
    organizationId: tenant.organizationId,
    leadId: input.leadId,
    intakePacketId: input.intakePacketId,
    documentRequestId: input.documentRequestId,
    documentKind: input.documentKind,
    fileName: input.fileName
  });
  const grantResult = await withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(
      input.leadId,
      tenant.organizationId
    );
    if (!lead || lead.officeId !== tenant.officeId) {
      throw new Error("Secure upload link could not be matched to a lead");
    }

    const packet = await repositories.secureIntake.getPacketById(tokenPayload.intakePacketId);
    const documentRequest = await repositories.secureIntake.getDocumentRequestById(
      tokenPayload.documentRequestId
    );
    if (!packet || !documentRequest || packet.leadId !== lead.id || documentRequest.intakePacketId !== packet.id) {
      throw new Error("Secure upload request context is invalid or expired");
    }
    if (documentRequest.documentKind !== input.documentKind) {
      throw new Error("Secure upload document kind does not match the requested packet document");
    }

    const workflowRun = await startWorkflowRun(repositories, {
      leadId: lead.id,
      workflowKey: "secure_upload",
      idempotencyKey: `secure_upload:${lead.id}:${objectKey}`
    });

    try {
      const signedUploadUrl = await objectStorage.createUploadUrl({
        objectKey,
        contentType: input.contentType,
        expiresInSeconds: 900
      });
      const signedDownloadUrl = await objectStorage.createDownloadUrl({
        objectKey,
        expiresInSeconds: 900
      });

      const storedDocument = await persistSecureUploadGrant(repositories, {
        lead,
        packet,
        documentRequest,
        objectKey,
        documentKind: input.documentKind,
        fileName: input.fileName,
        contentType: input.contentType,
        actorType: "system",
        actorLabel: "public_secure_upload_link",
        reason: "Public secure upload grant created",
        workflowRunId: workflowRun.id
      });

      return {
        failed: false as const,
        document: storedDocument,
        signedUploadUrl,
        signedDownloadUrl
      };
    } catch (error) {
      const errorMetadata = getIntegrationErrorMetadata(error);
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: workflowRun.id,
          action: "lead.secure_upload.grant_failed",
          previousStatus: lead.status,
          nextStatus: lead.status,
          actorType: "system",
          reason: "Public secure upload grant provider handoff failed",
          metadata: errorMetadata.workflow
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "security",
        action: "secure_upload.document_grant_failed",
        entityType: "document_request",
        entityId: documentRequest.id,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "system",
          actorLabel: "public_secure_upload_link"
        },
        context: createAuditContext(lead.organizationId, lead.officeId),
        changes: {
          documentKind: input.documentKind
        },
        metadata: {
          leadId: lead.id,
          intakePacketId: packet.id,
          objectKey,
          ...errorMetadata.audit
        }
      });
      await completeWorkflowRun(repositories, workflowRun.id, "failed");
      return {
        failed: true as const,
        error
      };
    }
  });

  if (grantResult.failed) {
    throw grantResult.error;
  }

  return {
    documentId: grantResult.document.id,
    objectKey,
    signedUploadUrl: grantResult.signedUploadUrl,
    signedDownloadUrl: grantResult.signedDownloadUrl
  };
}

function parseTwilioVoicePayload(rawBody: string) {
  return z
    .object({
      id: z.string().optional(),
      leadId: z.string().optional(),
      organizationId: z.string(),
      officeId: z.string(),
      callSid: z.string(),
      fromPhone: z.string(),
      toPhone: z.string(),
      answered: z.boolean(),
      durationSeconds: z.number().int(),
      ringDurationSeconds: z.number().int(),
      occurredAt: z.string().datetime(),
      transcriptReference: z.string().optional(),
      recordingReference: z.string().optional()
    })
    .parse(JSON.parse(rawBody));
}

export async function processVoiceWebhook(input: {
  body: string;
  signature: string;
  timestamp: string;
  secret: string;
}) {
  const valid = verifyWebhookSignature(input);
  if (!valid) {
    return { valid, missedCallRecoveryTriggered: false };
  }

  const payload = parseTwilioVoicePayload(input.body);
  const idempotencyKey = `${payload.callSid}:${input.timestamp}`;

  const outcome = await withWriteRepositories(async (repositories) => {
    const existingDelivery = await repositories.webhookDeliveries.getByIdempotencyKey(idempotencyKey);
    const settings = await repositories.adminSettings.getByOrganization(payload.organizationId);

    if (existingDelivery) {
      return {
        lead: payload.leadId ? await repositories.leads.getById(payload.leadId) : null,
        callEventId: undefined,
        transcriptReference: payload.transcriptReference,
        workflowRunId: undefined,
        missedCallRecoveryTriggered: false,
        acknowledgementMessage: settings.afterHoursAcknowledgementSms
      };
    }

    const callEvent = {
      id: payload.id ?? generateId("call"),
      leadId: payload.leadId,
      organizationId: payload.organizationId,
      officeId: payload.officeId,
      provider: "twilio" as const,
      callSid: payload.callSid,
      fromPhone: payload.fromPhone,
      toPhone: payload.toPhone,
      direction: "inbound" as const,
      answered: payload.answered,
      durationSeconds: payload.durationSeconds,
      ringDurationSeconds: payload.ringDurationSeconds,
      occurredAt: payload.occurredAt,
      sourceChannel: "after_hours_voice" as const,
      transcriptReference: payload.transcriptReference,
      recordingReference: payload.recordingReference
    };

    const delivery = webhookDeliveryRecordSchema.parse({
      id: generateId("wh"),
      organizationId: payload.organizationId,
      officeId: payload.officeId,
      provider: "twilio_voice",
      eventType: "call.completed",
      idempotencyKey,
      requestBody: JSON.parse(input.body) as Record<string, unknown>,
      signatureValid: true,
      deliveryStatus: "accepted",
      replayCount: 0,
      receivedAt: new Date().toISOString()
    });

    const storedCallEvent = await repositories.leads.recordCallEvent(callEvent);
    await repositories.webhookDeliveries.record(delivery);

    const lead = payload.leadId ? await repositories.leads.getById(payload.leadId) : null;
    const missedCallRecoveryTriggered = detectMissedCall(
      storedCallEvent,
      settings.missedCallThresholdSeconds
    );

    let workflowRunId: string | undefined;
    if (lead && missedCallRecoveryTriggered) {
      const workflowRun = await startWorkflowRun(repositories, {
        leadId: lead.id,
        workflowKey: "missed_call_recovery",
        idempotencyKey: `missed_call_recovery:${lead.id}:${payload.callSid}`
      });
      workflowRunId = workflowRun.id;

      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: workflowRun.id,
          action: "lead.missed_call.recovery_triggered",
          previousStatus: lead.status,
          nextStatus: lead.status,
          actorType: "integration",
          reason: "Missed call webhook triggered protective recovery",
          metadata: {
            callSid: payload.callSid,
            provider: "twilio_voice"
          }
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });
    }

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "webhook",
      action: "twilio.voice.accepted",
      entityType: "call_event",
      entityId: storedCallEvent.id,
      occurredAt: new Date().toISOString(),
      actor: {
        actorType: "integration",
        actorLabel: "twilio_voice"
      },
      context: createAuditContext(payload.organizationId, payload.officeId),
      changes: {
        answered: storedCallEvent.answered,
        missedCallRecoveryTriggered
      },
      metadata: {
        callSid: payload.callSid
      }
    });

    return {
      lead,
      callEventId: storedCallEvent.id,
      transcriptReference: storedCallEvent.transcriptReference,
      workflowRunId,
      missedCallRecoveryTriggered,
      acknowledgementMessage: settings.afterHoursAcknowledgementSms
    };
  });

  const recoveryLead = outcome.lead;
  const recoveryWorkflowRunId = outcome.workflowRunId;
  if (outcome.missedCallRecoveryTriggered && recoveryLead && recoveryWorkflowRunId) {
    if (isDemoMode()) {
      const { voice } = getProviders();
      try {
        const result = await voice.acknowledgeMissedCall({
          to: payload.fromPhone,
          leadId: recoveryLead.id,
          message: outcome.acknowledgementMessage
        });

        await withWriteRepositories(async (repositories) => {
          const messageEvent = createMessageEventRecord({
            organizationId: payload.organizationId,
            officeId: payload.officeId,
            channel: "voice",
            direction: "outbound",
            body: outcome.acknowledgementMessage,
            templateKey: "after_hours_voice_ack",
            providerMessageId: result.callId,
            leadId: recoveryLead.id
          });

          await persistMessageEventWithAudit(repositories, {
            messageEvent,
            organizationId: payload.organizationId,
            officeId: payload.officeId,
            category: "lead",
            action: "lead.message.voice.sent",
            actorType: "system",
            actorLabel: "missed_call_recovery_voice",
            metadata: {
              callSid: payload.callSid,
              templateKey: "after_hours_voice_ack"
            }
          });

          await persistWorkflowEventWithAudit(repositories, {
            workflowEvent: createWorkflowEventRecord({
              lead: recoveryLead,
              runId: recoveryWorkflowRunId,
              action: "lead.missed_call.recovery_dispatched",
              previousStatus: recoveryLead.status,
              nextStatus: recoveryLead.status,
              actorType: "system",
              reason: "Protective missed-call recovery dispatched",
              metadata: {
                callSid: payload.callSid,
                providerCallId: result.callId
              }
            }),
            organizationId: recoveryLead.organizationId,
            officeId: recoveryLead.officeId
          });
          await completeWorkflowRun(repositories, recoveryWorkflowRunId);
        });
      } catch (error) {
        await withWriteRepositories(async (repositories) => {
          await completeWorkflowRun(repositories, recoveryWorkflowRunId, "failed");
        });
        throw error;
      }
    } else {
      await queueFollowUpDispatch({
        lead: recoveryLead,
        kind: "missed_call_recovery",
        to: payload.fromPhone,
        channel: "voice",
        body: outcome.acknowledgementMessage,
        templateKey: "after_hours_voice_ack",
        actorType: "system",
        reason: "Protective missed-call recovery queued from webhook ingest",
        existingWorkflowRunId: recoveryWorkflowRunId
      });
    }
  }

  const transcriptLead = outcome.lead;
  const transcriptCallEventId = outcome.callEventId;
  const transcriptReference = outcome.transcriptReference;
  if (!isDemoMode() && transcriptLead && transcriptCallEventId && transcriptReference) {
    await queueTranscriptSummaryDispatch({
      lead: transcriptLead,
      callEventId: transcriptCallEventId,
      sourceTextReference: transcriptReference,
      actorType: "integration"
    });
  }

  return {
    valid,
    missedCallRecoveryTriggered: outcome.missedCallRecoveryTriggered,
    transcriptSummaryQueued: Boolean(transcriptLead && transcriptCallEventId && transcriptReference && !isDemoMode())
  };
}

const smsWebhookPayloadSchema = z.object({
  messageSid: z.string(),
  leadId: z.string().optional(),
  organizationId: z.string().default(defaultOrganizationId),
  officeId: z.string().default(defaultOfficeId),
  body: z.string().default("Inbound SMS received")
});

export async function processSmsWebhook(input: {
  body: string;
  signature: string;
  timestamp: string;
  secret: string;
}) {
  const valid = verifyWebhookSignature(input);
  if (!valid) {
    return { valid };
  }

  const payload = smsWebhookPayloadSchema.parse(JSON.parse(input.body));
  const idempotencyKey = `${payload.messageSid}:${input.timestamp}`;

  await withWriteRepositories(async (repositories) => {
    const existingDelivery = await repositories.webhookDeliveries.getByIdempotencyKey(idempotencyKey);
    if (existingDelivery) {
      return;
    }

    const delivery = webhookDeliveryRecordSchema.parse({
      id: generateId("wh"),
      organizationId: payload.organizationId,
      officeId: payload.officeId,
      provider: "twilio_sms",
      eventType: "message.received",
      idempotencyKey,
      requestBody: JSON.parse(input.body) as Record<string, unknown>,
      signatureValid: true,
      deliveryStatus: "accepted",
      replayCount: 0,
      receivedAt: new Date().toISOString()
    });

    await repositories.webhookDeliveries.record(delivery);

    const messageEvent = createMessageEventRecord({
      organizationId: payload.organizationId,
      officeId: payload.officeId,
      channel: "sms",
      direction: "inbound",
      body: payload.body,
      providerMessageId: payload.messageSid,
      ...(payload.leadId ? { leadId: payload.leadId } : {})
    });

    await persistMessageEventWithAudit(repositories, {
      messageEvent,
      organizationId: payload.organizationId,
      officeId: payload.officeId,
      category: payload.leadId ? "lead" : "webhook",
      action: "lead.message.sms.received",
      actorType: "integration",
      actorLabel: "twilio_sms",
      metadata: {
        messageSid: payload.messageSid
      }
    });

    const lead = payload.leadId ? await repositories.leads.getById(payload.leadId) : null;
    if (lead) {
      const workflowRun = await startWorkflowRun(repositories, {
        leadId: lead.id,
        workflowKey: "webhook_ingest",
        idempotencyKey: `webhook_ingest:sms:${payload.messageSid}`
      });

      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: workflowRun.id,
          action: "lead.message.sms.ingested",
          previousStatus: lead.status,
          nextStatus: lead.status,
          actorType: "integration",
          reason: "Inbound SMS webhook accepted",
          metadata: {
            messageSid: payload.messageSid
          }
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });

      await completeWorkflowRun(repositories, workflowRun.id);
    }

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "webhook",
      action: "twilio.sms.accepted",
      entityType: "message_event",
      entityId: payload.messageSid,
      occurredAt: new Date().toISOString(),
      actor: {
        actorType: "integration",
        actorLabel: "twilio_sms"
      },
      context: createAuditContext(payload.organizationId, payload.officeId),
      changes: {},
      metadata: {
        messageSid: payload.messageSid
      }
    });
  });

  return { valid };
}

export async function replayWebhookDelivery(
  input: {
    deliveryId: string;
    reason: string;
  },
  session: AuthenticatedSession
) {
  assertPermission(session, "webhook.replay");
  const queuedAt = new Date().toISOString();
  const replayContext = await withWriteRepositories(async (repositories) => {
    const existing = await repositories.webhookDeliveries.getById(input.deliveryId);
    if (!existing) {
      throw new Error(`Webhook delivery ${input.deliveryId} was not found`);
    }

    assertScopeAccess(session, {
      organizationId: existing.organizationId,
      ...(existing.officeId ? { officeId: existing.officeId } : {})
    });

    const replayAttempt = existing.replayCount + 1;
    const queuedDelivery = await repositories.webhookDeliveries.updateStatus({
      deliveryId: input.deliveryId,
      deliveryStatus: "replay_queued",
      errorMessage: null,
      replayCount: replayAttempt
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "admin",
      action: webhookReplayQueuedAction,
      entityType: "webhook_delivery",
      entityId: input.deliveryId,
      occurredAt: queuedAt,
      actor: {
        actorType: "user",
        actorId: session.userId
      },
      context: createAuditContext(existing.organizationId, existing.officeId),
      changes: {
        reason: input.reason,
        replayCount: queuedDelivery.replayCount
      },
      metadata: {
        provider: queuedDelivery.provider,
        eventType: queuedDelivery.eventType
      }
    });

    return {
      delivery: queuedDelivery,
      replayAttempt
    };
  });

  if (isDemoMode()) {
    await withWriteRepositories(async (repositories) => {
      await repositories.webhookDeliveries.updateStatus({
        deliveryId: replayContext.delivery.id,
        deliveryStatus: "replayed",
        errorMessage: null,
        replayCount: replayContext.replayAttempt
      });
    });

    return {
      queued: false,
      deliveryId: replayContext.delivery.id,
      replayedAt: queuedAt,
      replayCount: replayContext.replayAttempt
    };
  }

  try {
    const jobId = await enqueueReplayWebhookJob(
      replayWebhookJobPayloadSchema.parse({
        deliveryId: replayContext.delivery.id,
        organizationId: replayContext.delivery.organizationId,
        ...(replayContext.delivery.officeId ? { officeId: replayContext.delivery.officeId } : {}),
        provider: replayContext.delivery.provider,
        eventType: replayContext.delivery.eventType,
        requestedByUserId: session.userId,
        reason: input.reason,
        queuedAt,
        replayAttempt: replayContext.replayAttempt
      })
    );

    return {
      queued: true,
      deliveryId: replayContext.delivery.id,
      replayedAt: queuedAt,
      replayCount: replayContext.replayAttempt,
      jobId
    };
  } catch (error) {
    await withWriteRepositories(async (repositories) => {
      await repositories.webhookDeliveries.updateStatus({
        deliveryId: replayContext.delivery.id,
        deliveryStatus: "replay_failed",
        errorMessage: error instanceof Error ? error.message : "unknown_error",
        replayCount: replayContext.replayAttempt
      });

      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "admin",
        action: webhookReplayFailedAction,
        entityType: "webhook_delivery",
        entityId: replayContext.delivery.id,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "user",
          actorId: session.userId
        },
        context: createAuditContext(
          replayContext.delivery.organizationId,
          replayContext.delivery.officeId
        ),
        changes: {
          replayCount: replayContext.replayAttempt
        },
        metadata: {
          error: error instanceof Error ? error.message : "unknown_error",
          provider: replayContext.delivery.provider
        }
      });
    });
    throw error;
  }
}

export function getDefaultAdminSettings() {
  return defaultAdminSettings;
}
