import type { ImmutableEventEnvelope } from "@xenteck/audit";
import { getAppEnv, isDemoMode } from "@xenteck/config";
import {
  buildLeadRecord,
  callEventSchema,
  generateId,
  messageEventSchema,
  triageAssessmentSchema,
  voiceIntakeSessionSchema,
  webhookDeliveryRecordSchema,
  workflowEventSchema,
  workflowRunSchema,
  type LeadRecord,
  type MessageEventRecord,
  type PublicTenantContext,
  type VoiceIntakeCollectedFields,
  type VoiceIntakeSession,
  type VoiceIntakeStep,
  type WorkflowEvent,
  type WorkflowRun
} from "@xenteck/core";
import {
  getPublicTenantRepository,
  withPlatformRepositoriesTransaction,
  type PlatformRepositories,
  type RepositoryMode
} from "@xenteck/db";
import {
  createIntegrationProviders,
  IntegrationProviderError,
  parseFormEncodedBody,
  twimlDial,
  twimlGather,
  twimlHangup,
  twimlResponse,
  twimlSay,
  verifyTwilioFormRequest
} from "@xenteck/integrations";
import { createRequestContext } from "@xenteck/observability";
import {
  applyVoiceIntakeAnswer,
  buildVoiceStaffHandoff,
  detectVoiceEmergencyRedirect,
  classifyVoiceIntake,
  followUpJobPayloadSchema,
  getNextVoiceIntakeStep,
  getVoiceIntakePrompt,
  isWithinBusinessHours,
  voiceIntakeEmergencyRedirectInstruction,
  shouldOfferLiveTransfer
} from "@xenteck/workflows";
import { enqueueFollowUpJob } from "./queue";

type AuditInput = Omit<ImmutableEventEnvelope, "hash" | "previousHash">;

type VerifiedTwilioRequest = {
  body: string;
  params: Record<string, string>;
  publicUrl: string;
};

type VoiceCompletion = {
  lead: LeadRecord;
  session: VoiceIntakeSession;
  handoffSummary: string;
  acknowledgementSms: string;
  staffNotificationEmail?: string;
};

class TwilioVoiceRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function getRepositoryOptions(): { mode: RepositoryMode; connectionString?: string } {
  const env = getAppEnv();
  return { mode: isDemoMode() ? "demo" : "database", connectionString: env.DATABASE_URL };
}

async function withWriteRepositories<T>(handler: (repositories: PlatformRepositories) => Promise<T>) {
  return withPlatformRepositoriesTransaction(getRepositoryOptions(), handler);
}

function getProviders() {
  return createIntegrationProviders(getAppEnv());
}

function createAuditContext(organizationId: string, officeId?: string) {
  return {
    ...createRequestContext({ organizationId, ...(officeId ? { officeId } : {}) }),
    organizationId,
    ...(officeId ? { officeId } : {})
  };
}

function xmlResponse(children: string[], status = 200): Response {
  return new Response(twimlResponse(children), {
    status,
    headers: { "content-type": "text/xml; charset=utf-8" }
  });
}

function emptyResponse(status = 204): Response {
  return new Response(null, { status });
}

function failureXml(message: string, status: number): Response {
  return xmlResponse([twimlSay(message), twimlHangup()], status);
}

function buildPublicUrl(path: string): string {
  const env = getAppEnv();
  return new URL(path, env.TWILIO_PUBLIC_WEBHOOK_BASE_URL ?? env.APP_BASE_URL).toString();
}

function buildVerificationUrl(request: Request): string {
  const env = getAppEnv();
  const incomingUrl = new URL(request.url);
  return new URL(
    `${incomingUrl.pathname}${incomingUrl.search}`,
    env.TWILIO_PUBLIC_WEBHOOK_BASE_URL ?? incomingUrl.origin
  ).toString();
}

async function verifyTwilioRequest(request: Request): Promise<VerifiedTwilioRequest> {
  const env = getAppEnv();
  if (!env.TWILIO_AUTH_TOKEN) {
    throw new TwilioVoiceRequestError("TWILIO_AUTH_TOKEN is required for voice webhook verification", 500);
  }

  const body = await request.text();
  const signature = request.headers.get("x-twilio-signature") ?? "";
  if (!signature) {
    throw new TwilioVoiceRequestError("Missing Twilio signature", 401);
  }

  const publicUrl = buildVerificationUrl(request);
  const valid = verifyTwilioFormRequest({ authToken: env.TWILIO_AUTH_TOKEN, url: publicUrl, body, signature });
  if (!valid) {
    throw new TwilioVoiceRequestError("Invalid Twilio signature", 403);
  }

  return { body, params: parseFormEncodedBody(body), publicUrl };
}

function requireParam(params: Record<string, string>, key: string): string {
  const value = params[key];
  if (!value) throw new TwilioVoiceRequestError(`Missing Twilio parameter ${key}`, 400);
  return value;
}

async function resolveVoiceTenant(): Promise<PublicTenantContext> {
  const env = getAppEnv();
  const tenantKey = env.VOICE_INTAKE_TENANT_KEY ?? env.DEFAULT_PUBLIC_TENANT_KEY;
  if (!tenantKey) {
    throw new TwilioVoiceRequestError(
      "VOICE_INTAKE_TENANT_KEY or DEFAULT_PUBLIC_TENANT_KEY is required for voice intake",
      500
    );
  }

  const tenant = await getPublicTenantRepository(getRepositoryOptions()).resolvePublicContext({
    tenantKey,
    ...(env.VOICE_INTAKE_OFFICE_KEY ? { officeKey: env.VOICE_INTAKE_OFFICE_KEY } : {})
  });
  if (!tenant) throw new TwilioVoiceRequestError("Voice intake tenant context was not found", 500);
  return tenant;
}

function createVoiceIntakeSession(input: {
  tenant: PublicTenantContext;
  callSid: string;
  fromPhone: string;
  toPhone: string;
  status: VoiceIntakeSession["status"];
  transferStatus?: string;
}): VoiceIntakeSession {
  const now = new Date().toISOString();
  return voiceIntakeSessionSchema.parse({
    id: generateId("voice_session"),
    organizationId: input.tenant.organizationId,
    officeId: input.tenant.officeId,
    callSid: input.callSid,
    fromPhone: input.fromPhone,
    toPhone: input.toPhone,
    status: input.status,
    currentStep: "emergency_check",
    collectedFields: { callbackNumber: input.fromPhone },
    transcript: [],
    ...(input.transferStatus ? { transferStatus: input.transferStatus } : {}),
    startedAt: now,
    updatedAt: now
  });
}

function createWebhookDelivery(input: {
  tenant: PublicTenantContext;
  eventType: string;
  idempotencyKey: string;
  requestBody: Record<string, unknown>;
}) {
  return webhookDeliveryRecordSchema.parse({
    id: generateId("wh"),
    organizationId: input.tenant.organizationId,
    officeId: input.tenant.officeId,
    provider: "twilio_voice",
    eventType: input.eventType,
    idempotencyKey: input.idempotencyKey,
    requestBody: input.requestBody,
    signatureValid: true,
    deliveryStatus: "accepted",
    replayCount: 0,
    receivedAt: new Date().toISOString()
  });
}

function createWorkflowRunRecord(input: {
  leadId: string;
  workflowKey: WorkflowRun["workflowKey"];
  idempotencyKey: string;
  status?: WorkflowRun["status"];
}): WorkflowRun {
  return workflowRunSchema.parse({
    id: generateId("wf_run"),
    leadId: input.leadId,
    workflowKey: input.workflowKey,
    status: input.status ?? "running",
    idempotencyKey: input.idempotencyKey,
    startedAt: new Date().toISOString()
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
  metadata?: Record<string, string>;
}): WorkflowEvent {
  return workflowEventSchema.parse({
    id: generateId("wf_evt"),
    leadId: input.lead.id,
    runId: input.runId,
    action: input.action,
    ...(input.previousStatus ? { previousStatus: input.previousStatus } : {}),
    nextStatus: input.nextStatus ?? input.lead.status,
    occurredAt: new Date().toISOString(),
    actorType: input.actorType,
    ...(input.actorId ? { actorId: input.actorId } : {}),
    reason: input.reason,
    metadata: input.metadata ?? {}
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

async function persistWorkflowEventWithAudit(
  repositories: PlatformRepositories,
  input: { workflowEvent: WorkflowEvent; organizationId: string; officeId: string }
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

function createMessageEventRecord(input: {
  organizationId: string;
  officeId: string;
  channel: MessageEventRecord["channel"];
  direction: MessageEventRecord["direction"];
  body: string;
  leadId?: string;
  templateKey?: string;
  providerMessageId?: string;
  deliveredAt?: string;
}): MessageEventRecord {
  return messageEventSchema.parse({
    id: generateId("msg_evt"),
    organizationId: input.organizationId,
    officeId: input.officeId,
    channel: input.channel,
    direction: input.direction,
    body: input.body,
    ...(input.leadId ? { leadId: input.leadId } : {}),
    ...(input.templateKey ? { templateKey: input.templateKey } : {}),
    ...(input.providerMessageId ? { providerMessageId: input.providerMessageId } : {}),
    deliveredAt: input.deliveredAt ?? new Date().toISOString()
  });
}

async function persistMessageEventWithAudit(
  repositories: PlatformRepositories,
  input: {
    messageEvent: MessageEventRecord;
    action: string;
    actorLabel: string;
    metadata?: Record<string, unknown>;
  }
) {
  const storedMessage = await repositories.messageEvents.record(input.messageEvent);
  await repositories.auditEvents.append({
    id: generateId("audit"),
    category: "lead",
    action: input.action,
    entityType: "message_event",
    entityId: storedMessage.id,
    occurredAt: storedMessage.deliveredAt,
    actor: { actorType: "system", actorLabel: input.actorLabel },
    context: createAuditContext(storedMessage.organizationId, storedMessage.officeId),
    changes: {
      channel: storedMessage.channel,
      direction: storedMessage.direction,
      templateKey: storedMessage.templateKey ?? ""
    },
    metadata: {
      ...(storedMessage.leadId ? { leadId: storedMessage.leadId } : {}),
      ...(storedMessage.providerMessageId ? { providerMessageId: storedMessage.providerMessageId } : {}),
      ...(input.metadata ?? {})
    }
  });
  return storedMessage;
}

function buildGatherForStep(input: { sessionId: string; step: VoiceIntakeStep; prompt?: string }): Response {
  const action = buildPublicUrl(`/api/voice/intake?sessionId=${encodeURIComponent(input.sessionId)}&step=${input.step}`);
  const prompt = input.prompt ?? getVoiceIntakePrompt(input.step);
  return xmlResponse([
    twimlGather({
      action,
      prompt,
      timeoutSeconds: 6,
      speechTimeout: "auto",
      hints: [
        "911",
        "ambulance",
        "trouble breathing",
        "severe bleeding",
        "immediate danger",
        "car crash",
        "auto accident",
        "rear ended",
        "police report",
        "emergency room",
        "physical therapy",
        "yes",
        "no"
      ]
    }),
    twimlSay("I did not hear a response. I will ask that one more time."),
    twimlGather({ action, prompt, timeoutSeconds: 6, speechTimeout: "auto" }),
    twimlSay("The team will still see that you called. Goodbye."),
    twimlHangup()
  ]);
}

function splitCallerName(fullName: string | undefined): { firstName: string; lastName: string } {
  const clean = fullName?.trim().replace(/\s+/gu, " ") ?? "";
  if (!clean) return { firstName: "Unknown", lastName: "Caller" };
  const parts = clean.split(" ");
  if (parts.length === 1) return { firstName: parts[0] ?? "Unknown", lastName: "Caller" };
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts.at(-1) ?? "Caller" };
}

function mapVoiceIncidentType(value: string | undefined): ReturnType<typeof buildLeadRecord>["accidentType"] {
  const normalized = value?.toLowerCase() ?? "";
  if (/\b(truck|semi|tractor trailer|eighteen wheeler|18 wheeler)\b/u.test(normalized)) return "truck";
  if (/\b(motorcycle|bike)\b/u.test(normalized)) return "motorcycle";
  if (/\b(pedestrian|walk|crosswalk)\b/u.test(normalized)) return "pedestrian";
  if (/\b(slip|fall|trip)\b/u.test(normalized)) return "slip_and_fall";
  if (/\b(property|store|restaurant|premises)\b/u.test(normalized)) return "premises";
  if (/\b(work|job|construction)\b/u.test(normalized)) return "workplace";
  if (/\b(death|fatal)\b/u.test(normalized)) return "wrongful_death";
  if (/\b(car|auto|vehicle|crash|collision|rear end|rear-ended|accident)\b/u.test(normalized)) return "motor_vehicle";
  return "other";
}

function mapVoiceInjurySeverity(fields: VoiceIntakeCollectedFields): ReturnType<typeof buildLeadRecord>["injurySeverity"] {
  const injury = fields.injuryDescription?.toLowerCase() ?? "";
  if (/\b(death|fatal)\b/u.test(injury)) return "fatal";
  if (fields.urgencyLevel === "critical" || /\b(paraly|brain|spine|surgery)\b/u.test(injury)) return "catastrophic";
  if (fields.urgencyLevel === "high" || /\b(fracture|broken|hospital|ambulance|emergency|er)\b/u.test(injury)) return "serious";
  if (/^no\b/u.test(injury)) return "minor";
  return "moderate";
}

function buildIncidentSummary(fields: VoiceIntakeCollectedFields): string {
  return [
    `Voice intake summary: ${fields.shortSummary ?? "caller completed structured PI voice intake"}.`,
    `Incident: ${fields.incidentType ?? "not captured"}; date: ${fields.incidentDate ?? "not captured"}; location: ${fields.incidentLocation ?? "not captured"}.`,
    `Injury: ${fields.injuryDescription ?? "not captured"}; treatment started: ${fields.treatmentStarted === undefined ? "unknown" : fields.treatmentStarted ? "yes" : "no"}.`,
    `Police report: ${fields.policeReportExists === undefined ? "unknown" : fields.policeReportExists ? "yes" : "no"}; attorney involved: ${fields.attorneyInvolved === undefined ? "unknown" : fields.attorneyInvolved ? "yes" : "no"}.`
  ].join(" ");
}

function getAcknowledgementSms(): string {
  return "Thank you for calling. We captured your intake details and the intake team will review them promptly. This text is for follow-up only and is not legal advice.";
}

async function completeVoiceIntake(input: {
  repositories: PlatformRepositories;
  session: VoiceIntakeSession;
  tenant: PublicTenantContext;
  fields: VoiceIntakeCollectedFields;
  afterHours: boolean;
  rawRequest: Record<string, unknown>;
}): Promise<VoiceCompletion> {
  const env = getAppEnv();
  const now = new Date().toISOString();
  const name = splitCallerName(input.fields.callerFullName);
  const classification = classifyVoiceIntake({ fields: input.fields, afterHours: input.afterHours });
  const lead = buildLeadRecord({
    organizationId: input.tenant.organizationId,
    officeId: input.tenant.officeId,
    firstName: name.firstName,
    lastName: name.lastName,
    phone: input.fields.callbackNumber ?? input.session.fromPhone,
    preferredLanguage: "en",
    accidentDate: input.fields.incidentDate ?? "Not captured by voice intake",
    accidentType: mapVoiceIncidentType(input.fields.incidentType),
    jurisdictionState: env.VOICE_INTAKE_DEFAULT_STATE,
    injurySeverity: mapVoiceInjurySeverity(input.fields),
    treatmentStatus: input.fields.treatmentStarted ? "evaluated" : "unknown",
    liabilityClarity: "unknown",
    insuranceKnowledge: "unknown",
    representationStatus: input.fields.attorneyInvolved ? "currently_represented" : "unrepresented",
    statuteConcern: false,
    incidentSummary: buildIncidentSummary(input.fields),
    consentToText: input.fields.consentToSms ?? false,
    consentToEmail: false,
    sourceChannel: "after_hours_voice",
    sourceName: "Twilio Voice Intake"
  });

  const storedLead = await input.repositories.leads.createFromIntake({
    lead,
    rawPayload: {
      source: "twilio_voice_intake",
      callSid: input.session.callSid,
      collectedFields: input.fields,
      transcript: input.session.transcript,
      request: input.rawRequest
    }
  });
  const acknowledgedLead = await input.repositories.leads.update({
    ...storedLead,
    status: "acknowledged",
    urgencyScore: classification.urgencyScore,
    qualificationCategory: classification.fitLevel,
    firstContactAt: now,
    updatedAt: now
  });
  const workflowRun = await input.repositories.workflowRuns.create(
    createWorkflowRunRecord({
      leadId: acknowledgedLead.id,
      workflowKey: "voice_intake",
      idempotencyKey: `voice_intake:${input.session.callSid}`
    })
  );

  await persistWorkflowEventWithAudit(input.repositories, {
    workflowEvent: createWorkflowEventRecord({
      lead: acknowledgedLead,
      runId: workflowRun.id,
      action: "lead.voice_intake.completed",
      previousStatus: storedLead.status,
      nextStatus: acknowledgedLead.status,
      actorType: "integration",
      reason: "Twilio voice intake collected structured PI lead facts",
      metadata: { callSid: input.session.callSid, outcome: classification.outcome, fitLevel: classification.fitLevel }
    }),
    organizationId: acknowledgedLead.organizationId,
    officeId: acknowledgedLead.officeId
  });

  await input.repositories.leads.createTriageAssessment(
    triageAssessmentSchema.parse({
      id: generateId("triage"),
      leadId: acknowledgedLead.id,
      category: classification.fitLevel,
      urgencyScore: classification.urgencyScore,
      qualificationScore: classification.fitLevel === "likely_qualified" ? 78 : classification.fitLevel === "urgent_review" ? 72 : 52,
      statuteConcern: false,
      summary: buildIncidentSummary(input.fields),
      staffEditable: true,
      factors: [
        {
          label: "Voice intake outcome",
          value: classification.outcome,
          impact: classification.fitLevel === "likely_disqualified" ? "negative" : classification.fitLevel === "urgent_review" ? "critical" : "neutral",
          rationale: classification.recommendedNextAction
        }
      ]
    })
  );

  const callEvent = await input.repositories.leads.recordCallEvent(
    callEventSchema.parse({
      id: generateId("call"),
      leadId: acknowledgedLead.id,
      organizationId: acknowledgedLead.organizationId,
      officeId: acknowledgedLead.officeId,
      provider: "twilio",
      callSid: input.session.callSid,
      fromPhone: input.session.fromPhone,
      toPhone: input.session.toPhone,
      direction: "inbound",
      answered: true,
      durationSeconds: 0,
      ringDurationSeconds: 0,
      occurredAt: input.session.startedAt,
      sourceChannel: "after_hours_voice",
      transcriptReference: `voice-intake-session:${input.session.id}`
    })
  );

  const handoffSummary = buildVoiceStaffHandoff({
    fields: input.fields,
    callbackNumber: input.fields.callbackNumber ?? input.session.fromPhone,
    outcome: classification.outcome,
    fitLevel: classification.fitLevel,
    recommendedNextAction: classification.recommendedNextAction,
    ...(input.session.transferStatus ? { transferStatus: input.session.transferStatus } : {})
  });
  const completedSession = await input.repositories.voiceIntakeSessions.update(
    voiceIntakeSessionSchema.parse({
      ...input.session,
      leadId: acknowledgedLead.id,
      status: "completed",
      currentStep: "completed",
      collectedFields: input.fields,
      handoffSummary,
      decisionOutcome: classification.outcome,
      fitLevel: classification.fitLevel,
      completedAt: now,
      updatedAt: now
    })
  );

  await persistMessageEventWithAudit(input.repositories, {
    messageEvent: createMessageEventRecord({
      organizationId: acknowledgedLead.organizationId,
      officeId: acknowledgedLead.officeId,
      leadId: acknowledgedLead.id,
      channel: "internal_note",
      direction: "inbound",
      body: handoffSummary,
      templateKey: "voice_intake_staff_handoff",
      providerMessageId: `voice-handoff:${completedSession.id}`
    }),
    action: "lead.voice_intake.handoff_created",
    actorLabel: "twilio_voice_intake",
    metadata: { callSid: completedSession.callSid, callEventId: callEvent.id, outcome: classification.outcome }
  });
  await input.repositories.auditEvents.append({
    id: generateId("audit"),
    category: "workflow",
    action: "voice_intake.session.completed",
    entityType: "voice_intake_session",
    entityId: completedSession.id,
    occurredAt: now,
    actor: { actorType: "integration", actorLabel: "twilio_voice" },
    context: createAuditContext(completedSession.organizationId, completedSession.officeId),
    changes: { status: completedSession.status, leadId: acknowledgedLead.id, outcome: classification.outcome },
    metadata: { callSid: completedSession.callSid, fitLevel: classification.fitLevel }
  });
  await input.repositories.workflowRuns.updateStatus({ runId: workflowRun.id, status: "completed", completedAt: now });

  return {
    lead: acknowledgedLead,
    session: completedSession,
    handoffSummary,
    acknowledgementSms: getAcknowledgementSms(),
    ...(env.VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL ? { staffNotificationEmail: env.VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL } : {})
  };
}

function getIntegrationErrorMetadata(error: unknown): Record<string, unknown> {
  if (error instanceof IntegrationProviderError) {
    return {
      error: error.message,
      provider: error.provider,
      operation: error.operation,
      ...(error.statusCode ? { statusCode: error.statusCode } : {}),
      ...(error.details ? { details: error.details } : {})
    };
  }
  return { error: error instanceof Error ? error.message : "unknown_error" };
}

async function recordVoiceSideEffectFailure(completion: VoiceCompletion, action: string, error: unknown) {
  await withWriteRepositories(async (repositories) => {
    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "workflow",
      action,
      entityType: "voice_intake_session",
      entityId: completion.session.id,
      occurredAt: new Date().toISOString(),
      actor: { actorType: "system", actorLabel: "voice_intake_side_effect" },
      context: createAuditContext(completion.lead.organizationId, completion.lead.officeId),
      changes: {},
      metadata: { leadId: completion.lead.id, callSid: completion.session.callSid, ...getIntegrationErrorMetadata(error) }
    });
  });
}

async function dispatchSmsAcknowledgement(completion: VoiceCompletion) {
  if (completion.session.collectedFields.consentToSms !== true) return;

  if (isDemoMode()) {
    const providers = getProviders();
    try {
      const result = await providers.sms.send({ to: completion.lead.phone, body: completion.acknowledgementSms });
      await withWriteRepositories(async (repositories) => {
        await persistMessageEventWithAudit(repositories, {
          messageEvent: createMessageEventRecord({
            organizationId: completion.lead.organizationId,
            officeId: completion.lead.officeId,
            leadId: completion.lead.id,
            channel: "sms",
            direction: "outbound",
            body: completion.acknowledgementSms,
            templateKey: "voice_intake_ack_sms",
            providerMessageId: result.providerMessageId
          }),
          action: "lead.voice_intake.sms_ack.sent",
          actorLabel: "voice_intake_sms_ack",
          metadata: { callSid: completion.session.callSid }
        });
      });
    } catch (error) {
      await recordVoiceSideEffectFailure(completion, "voice_intake.sms_ack.failed", error);
    }
    return;
  }

  const queuedAt = new Date().toISOString();
  const workflowRun = await withWriteRepositories(async (repositories) => {
    const run = await repositories.workflowRuns.create(
      createWorkflowRunRecord({
        leadId: completion.lead.id,
        workflowKey: "follow_up_day_zero",
        idempotencyKey: `voice_intake_sms_ack:${completion.lead.id}:${completion.session.callSid}`,
        status: "pending"
      })
    );
    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: createWorkflowEventRecord({
        lead: completion.lead,
        runId: run.id,
        action: "lead.voice_intake.sms_ack.queued",
        previousStatus: completion.lead.status,
        nextStatus: completion.lead.status,
        actorType: "system",
        reason: "Voice intake completed and caller consented to SMS follow-up",
        metadata: { callSid: completion.session.callSid, channel: "sms" }
      }),
      organizationId: completion.lead.organizationId,
      officeId: completion.lead.officeId
    });
    return run;
  });

  try {
    await enqueueFollowUpJob(
      followUpJobPayloadSchema.parse({
        kind: "day_zero_follow_up",
        organizationId: completion.lead.organizationId,
        officeId: completion.lead.officeId,
        leadId: completion.lead.id,
        workflowRunId: workflowRun.id,
        workflowKey: "follow_up_day_zero",
        channel: "sms",
        to: completion.lead.phone,
        body: completion.acknowledgementSms,
        templateKey: "voice_intake_ack_sms",
        queuedAt,
        stopIfStatusIn: ["contacted", "qualified", "booked", "retained", "disqualified", "archived"]
      })
    );
  } catch (error) {
    await withWriteRepositories(async (repositories) => {
      await repositories.workflowRuns.updateStatus({ runId: workflowRun.id, status: "failed", completedAt: new Date().toISOString() });
    });
    await recordVoiceSideEffectFailure(completion, "voice_intake.sms_ack.enqueue_failed", error);
  }
}

async function dispatchStaffNotification(completion: VoiceCompletion) {
  if (!completion.staffNotificationEmail) return;

  const providers = getProviders();
  const subject = `New PI voice intake: ${completion.lead.firstName} ${completion.lead.lastName}`;
  const text = completion.handoffSummary;
  const escaped = completion.handoffSummary
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const html = `<pre style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap;">${escaped}</pre>`;

  try {
    const result = await providers.email.send({ to: completion.staffNotificationEmail, subject, text, html });
    await withWriteRepositories(async (repositories) => {
      await persistMessageEventWithAudit(repositories, {
        messageEvent: createMessageEventRecord({
          organizationId: completion.lead.organizationId,
          officeId: completion.lead.officeId,
          leadId: completion.lead.id,
          channel: "email",
          direction: "outbound",
          body: text,
          templateKey: "voice_intake_staff_notification",
          providerMessageId: result.providerMessageId
        }),
        action: "lead.voice_intake.staff_notification.sent",
        actorLabel: "voice_intake_staff_notification",
        metadata: { callSid: completion.session.callSid, recipient: completion.staffNotificationEmail }
      });
    });
  } catch (error) {
    await recordVoiceSideEffectFailure(completion, "voice_intake.staff_notification.failed", error);
  }
}

async function dispatchCompletionSideEffects(completion: VoiceCompletion) {
  await Promise.all([dispatchSmsAcknowledgement(completion), dispatchStaffNotification(completion)]);
}

export async function handleVoiceInboundRequest(request: Request): Promise<Response> {
  try {
    const verified = await verifyTwilioRequest(request);
    const tenant = await resolveVoiceTenant();
    const callSid = requireParam(verified.params, "CallSid");
    const fromPhone = verified.params.From ?? "unknown";
    const toPhone = verified.params.To ?? verified.params.Called ?? "unknown";
    const now = new Date();
    const env = getAppEnv();

    const outcome = await withWriteRepositories(async (repositories) => {
      const settings = await repositories.adminSettings.getByOrganization(tenant.organizationId);
      const offerLiveTransfer = shouldOfferLiveTransfer({
        settings,
        now,
        transferEnabled: env.VOICE_INTAKE_TRANSFER_ENABLED,
        ...(env.VOICE_INTAKE_TRANSFER_PHONE ? { transferPhone: env.VOICE_INTAKE_TRANSFER_PHONE } : {})
      });
      const existing = await repositories.voiceIntakeSessions.getByCallSid(callSid);
      const session = existing ?? await repositories.voiceIntakeSessions.create(
        createVoiceIntakeSession({
          tenant,
          callSid,
          fromPhone,
          toPhone,
          status: offerLiveTransfer ? "offered_live_transfer" : "collecting",
          transferStatus: offerLiveTransfer ? "offered" : "not_offered"
        })
      );

      await repositories.webhookDeliveries.record(
        createWebhookDelivery({ tenant, eventType: "voice.inbound", idempotencyKey: `twilio_voice:inbound:${callSid}`, requestBody: verified.params })
      );
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "webhook",
        action: "twilio.voice.inbound.accepted",
        entityType: "voice_intake_session",
        entityId: session.id,
        occurredAt: new Date().toISOString(),
        actor: { actorType: "integration", actorLabel: "twilio_voice" },
        context: createAuditContext(tenant.organizationId, tenant.officeId),
        changes: { callSid, status: session.status },
        metadata: { fromPhone, toPhone, publicUrl: verified.publicUrl }
      });

      return {
        session,
        offerLiveTransfer,
        transferPhone: env.VOICE_INTAKE_TRANSFER_PHONE,
        ringTimeoutSeconds: settings.ringTimeoutSeconds,
        afterHours: !isWithinBusinessHours({ settings, now })
      };
    });

    if (outcome.session.status === "completed") {
      return xmlResponse([twimlSay("Thank you. The intake team has your information and will follow up."), twimlHangup()]);
    }
    if (outcome.offerLiveTransfer && outcome.transferPhone) {
      const action = buildPublicUrl(`/api/voice/firm-dial-result?sessionId=${encodeURIComponent(outcome.session.id)}`);
      return xmlResponse([
        twimlSay("Thank you for calling. Please hold while I try the intake team. If they cannot answer, I will collect your details so your call is not dropped."),
        twimlDial({ phoneNumber: outcome.transferPhone, timeoutSeconds: outcome.ringTimeoutSeconds, action })
      ]);
    }
    return buildGatherForStep({
      sessionId: outcome.session.id,
      step: outcome.session.currentStep,
      prompt: getVoiceIntakePrompt("emergency_check")
    });
  } catch (error) {
    if (error instanceof TwilioVoiceRequestError) return failureXml(error.message, error.status);
    throw error;
  }
}

export async function handleFirmDialResultRequest(request: Request): Promise<Response> {
  try {
    const verified = await verifyTwilioRequest(request);
    const sessionId = new URL(request.url).searchParams.get("sessionId");
    if (!sessionId) throw new TwilioVoiceRequestError("Missing voice session", 400);
    const dialStatus = verified.params.DialCallStatus ?? "unknown";
    const session = await withWriteRepositories(async (repositories) => {
      const existing = await repositories.voiceIntakeSessions.getById(sessionId);
      if (!existing) throw new TwilioVoiceRequestError("Voice intake session not found", 404);
      const completedByFirm = dialStatus === "completed" || dialStatus === "answered";
      const updated = await repositories.voiceIntakeSessions.update(
        voiceIntakeSessionSchema.parse({
          ...existing,
          status: completedByFirm ? "transferred" : "collecting",
          currentStep: completedByFirm ? "completed" : "emergency_check",
          transferStatus: dialStatus,
          updatedAt: new Date().toISOString(),
          ...(completedByFirm ? { completedAt: new Date().toISOString() } : {})
        })
      );
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "workflow",
        action: completedByFirm ? "voice_intake.live_transfer.completed" : "voice_intake.live_transfer.overflowed",
        entityType: "voice_intake_session",
        entityId: updated.id,
        occurredAt: new Date().toISOString(),
        actor: { actorType: "integration", actorLabel: "twilio_voice" },
        context: createAuditContext(updated.organizationId, updated.officeId),
        changes: { transferStatus: dialStatus, status: updated.status },
        metadata: { callSid: updated.callSid }
      });
      return updated;
    });

    if (session.status === "transferred") return xmlResponse([twimlSay("Thank you for calling. Goodbye."), twimlHangup()]);
    return buildGatherForStep({
      sessionId: session.id,
      step: session.currentStep,
      prompt: getVoiceIntakePrompt("emergency_check")
    });
  } catch (error) {
    if (error instanceof TwilioVoiceRequestError) return failureXml(error.message, error.status);
    throw error;
  }
}

export async function handleVoiceIntakeStepRequest(request: Request): Promise<Response> {
  try {
    const verified = await verifyTwilioRequest(request);
    const url = new URL(request.url);
    const sessionId = url.searchParams.get("sessionId");
    const postedStep = url.searchParams.get("step") as VoiceIntakeStep | null;
    if (!sessionId || !postedStep) throw new TwilioVoiceRequestError("Missing voice intake step context", 400);

    const speechResult = (verified.params.SpeechResult ?? "").trim();
    const confidenceRaw = Number(verified.params.Confidence ?? "");
    const confidence = Number.isFinite(confidenceRaw) ? confidenceRaw : undefined;

    const completion = await withWriteRepositories(async (repositories) => {
      const session = await repositories.voiceIntakeSessions.getById(sessionId);
      if (!session) throw new TwilioVoiceRequestError("Voice intake session not found", 404);
      if (session.status === "completed") return { kind: "already_completed" as const, session };
      if (session.status === "emergency_redirected") return { kind: "emergency_redirected" as const, session };
      if (postedStep !== session.currentStep) return { kind: "stale_step" as const, session };
      if (!speechResult) {
        await repositories.auditEvents.append({
          id: generateId("audit"),
          category: "workflow",
          action: "voice_intake.step.empty_result",
          entityType: "voice_intake_session",
          entityId: session.id,
          occurredAt: new Date().toISOString(),
          actor: { actorType: "integration", actorLabel: "twilio_voice" },
          context: createAuditContext(session.organizationId, session.officeId),
          changes: { step: session.currentStep },
          metadata: { callSid: session.callSid }
        });
        return { kind: "retry_step" as const, session };
      }

      const fields = applyVoiceIntakeAnswer({ fields: session.collectedFields, step: session.currentStep, speechResult });
      const transcript = [
        ...session.transcript,
        {
          stepKey: session.currentStep,
          speaker: "caller" as const,
          text: speechResult,
          ...(confidence !== undefined ? { confidence } : {}),
          occurredAt: new Date().toISOString()
        }
      ];
      const emergencyDetected = fields.emergencyRedirect === true || detectVoiceEmergencyRedirect({
        speechResult,
        emergencyCheckStep: session.currentStep === "emergency_check"
      });

      if (emergencyDetected) {
        const now = new Date().toISOString();
        const emergencyFields: VoiceIntakeCollectedFields = {
          ...fields,
          callbackNumber: fields.callbackNumber ?? session.fromPhone,
          emergencyRedirect: true,
          emergencyReason: speechResult
        };
        const handoffSummary = buildVoiceStaffHandoff({
          fields: emergencyFields,
          callbackNumber: emergencyFields.callbackNumber ?? session.fromPhone,
          outcome: "emergency_redirect",
          fitLevel: "urgent_review",
          recommendedNextAction:
            "Emergency redirect. Intake was intentionally stopped and caller was instructed to call 911 immediately.",
          ...(session.transferStatus ? { transferStatus: session.transferStatus } : {})
        });
        const updated = await repositories.voiceIntakeSessions.update(
          voiceIntakeSessionSchema.parse({
            ...session,
            status: "emergency_redirected",
            currentStep: "completed",
            collectedFields: emergencyFields,
            transcript,
            handoffSummary,
            decisionOutcome: "emergency_redirect",
            fitLevel: "urgent_review",
            updatedAt: now,
            completedAt: now
          })
        );
        await persistMessageEventWithAudit(repositories, {
          messageEvent: createMessageEventRecord({
            organizationId: updated.organizationId,
            officeId: updated.officeId,
            channel: "internal_note",
            direction: "inbound",
            body: handoffSummary,
            templateKey: "voice_intake_emergency_redirect",
            providerMessageId: `voice-emergency-redirect:${updated.id}`
          }),
          action: "voice_intake.emergency_redirect.handoff_created",
          actorLabel: "twilio_voice_intake",
          metadata: { callSid: updated.callSid, reason: speechResult }
        });
        await repositories.auditEvents.append({
          id: generateId("audit"),
          category: "workflow",
          action: "voice_intake.emergency_redirect",
          entityType: "voice_intake_session",
          entityId: updated.id,
          occurredAt: now,
          actor: { actorType: "integration", actorLabel: "twilio_voice" },
          context: createAuditContext(updated.organizationId, updated.officeId),
          changes: { status: updated.status, outcome: "emergency_redirect" },
          metadata: { callSid: updated.callSid, reason: speechResult }
        });
        return { kind: "emergency_redirected" as const, session: updated };
      }

      const nextStep = getNextVoiceIntakeStep(session.currentStep);

      if (nextStep !== "completed") {
        const updated = await repositories.voiceIntakeSessions.update(
          voiceIntakeSessionSchema.parse({
            ...session,
            currentStep: nextStep,
            status: "collecting",
            collectedFields: fields,
            transcript,
            updatedAt: new Date().toISOString()
          })
        );
        await repositories.auditEvents.append({
          id: generateId("audit"),
          category: "workflow",
          action: "voice_intake.step.captured",
          entityType: "voice_intake_session",
          entityId: updated.id,
          occurredAt: new Date().toISOString(),
          actor: { actorType: "integration", actorLabel: "twilio_voice" },
          context: createAuditContext(updated.organizationId, updated.officeId),
          changes: { capturedStep: session.currentStep, nextStep },
          metadata: { callSid: updated.callSid, ...(confidence !== undefined ? { confidence } : {}) }
        });
        return { kind: "continue" as const, session: updated };
      }

      const tenant = await getPublicTenantRepository(getRepositoryOptions()).getPublicContextByOfficeId({
        organizationId: session.organizationId,
        officeId: session.officeId
      });
      if (!tenant) throw new TwilioVoiceRequestError("Voice intake tenant context was not found", 500);
      const settings = await repositories.adminSettings.getByOrganization(session.organizationId);
      const completed = await completeVoiceIntake({
        repositories,
        session: voiceIntakeSessionSchema.parse({ ...session, collectedFields: fields, transcript, updatedAt: new Date().toISOString() }),
        tenant,
        fields,
        afterHours: !isWithinBusinessHours({ settings, now: new Date(session.startedAt) }),
        rawRequest: verified.params
      });
      return { kind: "completed" as const, completion: completed };
    });

    if (completion.kind === "completed") {
      await dispatchCompletionSideEffects(completion.completion);
      return xmlResponse([
        twimlSay("Thank you. I have the key details and the intake team will review this promptly. This is not legal advice, and the firm has not made any promises about your case. Goodbye."),
        twimlHangup()
      ]);
    }
    if (completion.kind === "already_completed") {
      return xmlResponse([twimlSay("Thank you. The intake team has your information and will follow up."), twimlHangup()]);
    }
    if (completion.kind === "emergency_redirected") {
      return xmlResponse([twimlSay(voiceIntakeEmergencyRedirectInstruction), twimlHangup()]);
    }
    return buildGatherForStep({
      sessionId: completion.session.id,
      step: completion.session.currentStep,
      prompt: completion.kind === "retry_step"
        ? `I want to make sure I heard you correctly. ${getVoiceIntakePrompt(completion.session.currentStep)}`
        : getVoiceIntakePrompt(completion.session.currentStep)
    });
  } catch (error) {
    if (error instanceof TwilioVoiceRequestError) return failureXml(error.message, error.status);
    throw error;
  }
}

export async function handleVoiceStatusCallbackRequest(request: Request): Promise<Response> {
  try {
    const verified = await verifyTwilioRequest(request);
    const tenant = await resolveVoiceTenant();
    const callSid = requireParam(verified.params, "CallSid");
    const callStatus = verified.params.CallStatus ?? "unknown";
    const durationSeconds = Number(verified.params.CallDuration ?? "0");

    await withWriteRepositories(async (repositories) => {
      const session = await repositories.voiceIntakeSessions.getByCallSid(callSid);
      await repositories.webhookDeliveries.record(
        createWebhookDelivery({
          tenant,
          eventType: "voice.status_callback",
          idempotencyKey: `twilio_voice:status:${callSid}:${callStatus}:${verified.params.CallDuration ?? "0"}`,
          requestBody: verified.params
        })
      );

      if (session) {
        await repositories.leads.recordCallEvent(
          callEventSchema.parse({
            id: generateId("call"),
            ...(session.leadId ? { leadId: session.leadId } : {}),
            organizationId: session.organizationId,
            officeId: session.officeId,
            provider: "twilio",
            callSid,
            fromPhone: session.fromPhone,
            toPhone: session.toPhone,
            direction: "inbound",
            answered: ["in-progress", "completed"].includes(callStatus),
            durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 0,
            ringDurationSeconds: 0,
            occurredAt: session.startedAt,
            sourceChannel: "after_hours_voice",
            transcriptReference: `voice-intake-session:${session.id}`,
            ...(verified.params.RecordingUrl ? { recordingReference: verified.params.RecordingUrl } : {})
          })
        );

        if (["failed", "busy", "no-answer", "canceled"].includes(callStatus) && session.status !== "completed") {
          await repositories.voiceIntakeSessions.update(
            voiceIntakeSessionSchema.parse({
              ...session,
              status: callStatus === "no-answer" ? "abandoned" : "failed",
              transferStatus: callStatus,
              updatedAt: new Date().toISOString()
            })
          );
        }
      }

      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "webhook",
        action: "twilio.voice.status_callback.accepted",
        entityType: session ? "voice_intake_session" : "call_event",
        entityId: session?.id ?? callSid,
        occurredAt: new Date().toISOString(),
        actor: { actorType: "integration", actorLabel: "twilio_voice" },
        context: createAuditContext(tenant.organizationId, tenant.officeId),
        changes: { callStatus, durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 0 },
        metadata: { callSid, requestBody: verified.params }
      });
    });

    return emptyResponse();
  } catch (error) {
    if (error instanceof TwilioVoiceRequestError) return failureXml(error.message, error.status);
    throw error;
  }
}
