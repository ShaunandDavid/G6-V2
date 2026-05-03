import type { ImmutableEventEnvelope } from "@xenteck/audit";
import { getAppEnv, isDemoMode, type AppEnv } from "@xenteck/config";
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
  type WorkflowEvent,
  type WorkflowRun,
} from "@xenteck/core";
import {
  getPublicTenantRepository,
  withPlatformRepositoriesTransaction,
  type PlatformRepositories,
  type RepositoryMode,
} from "@xenteck/db";
import {
  createIntegrationProviders,
  IntegrationProviderError,
} from "@xenteck/integrations";
import { createRequestContext, log } from "@xenteck/observability";
import {
  buildVoiceStaffHandoff,
  classifyVoiceIntake,
  voiceIntakeEmergencyBoundaryLanguage,
  voiceIntakeEmergencyRedirectInstruction,
  voiceIntakeEmergencyTriggerExamples,
} from "@xenteck/workflows";
import { z } from "zod";

const piIntakeToolName = "complete_pi_intake";
const emergencyRedirectToolName = "record_emergency_redirect";

type AuditInput = Omit<ImmutableEventEnvelope, "hash" | "previousHash">;

export type OpenAIRealtimeApi = {
  acceptCall(
    callId: string,
    payload: OpenAIRealtimeAcceptPayload,
  ): Promise<void>;
  rejectCall(callId: string, statusCode?: number): Promise<void>;
  connectSideband?(callId: string, context: RealtimeSidebandContext): void;
};

type RealtimeSidebandContext = {
  sessionId: string;
  organizationId: string;
  officeId: string;
};

const sipHeaderSchema = z.object({
  name: z.string(),
  value: z.string(),
});

export const openAIRealtimeIncomingCallEventSchema = z
  .object({
    object: z.string().optional(),
    id: z.string().optional(),
    type: z.literal("realtime.call.incoming"),
    created_at: z.number().optional(),
    data: z
      .object({
        call_id: z.string().min(1),
        sip_headers: z.array(sipHeaderSchema).default([]),
      })
      .passthrough(),
  })
  .passthrough();

export const realtimeEmergencyRedirectToolArgumentsSchema = z.object({
  emergencyReason: z.string().min(1),
  callerFullName: z.string().optional(),
  callbackNumber: z.string().min(4).optional(),
  confidence: z.number().min(0).max(1).optional(),
});

export const realtimePiIntakeToolArgumentsSchema = z.object({
  callerFullName: z.string().min(1),
  callbackNumber: z.string().min(4),
  incidentType: z.string().min(1),
  incidentDate: z.string().min(4),
  incidentLocation: z.string().min(1),
  injuryDescription: z.string().min(1),
  treatmentStarted: z.boolean(),
  policeReportExists: z.boolean().optional(),
  attorneyInvolved: z.boolean(),
  urgencyLevel: z.enum(["low", "normal", "high", "critical"]),
  shortFreeformSummary: z.string().min(10),
  bestCallbackTime: z.string().min(1),
  consentToSms: z.boolean(),
  confidence: z.number().min(0).max(1).optional(),
});

export type OpenAIRealtimeIncomingCallEvent = z.infer<
  typeof openAIRealtimeIncomingCallEventSchema
>;
export type RealtimeEmergencyRedirectToolArguments = z.infer<
  typeof realtimeEmergencyRedirectToolArgumentsSchema
>;
export type RealtimePiIntakeToolArguments = z.infer<
  typeof realtimePiIntakeToolArgumentsSchema
>;

export type OpenAIRealtimeAcceptPayload = {
  type: "realtime";
  model: string;
  instructions: string;
  voice?: string;
  tools: Array<{
    type: "function";
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }>;
  tool_choice: "auto";
};

export type RealtimeCompletedToolCallResult = {
  ok: true;
  kind: "intake_completed";
  leadId: string;
  sessionId: string;
  recommendedNextAction: string;
};

export type RealtimeEmergencyRedirectToolCallResult = {
  ok: true;
  kind: "emergency_redirect";
  sessionId: string;
  recommendedNextAction: string;
};

export type RealtimeToolCallResult =
  | RealtimeCompletedToolCallResult
  | RealtimeEmergencyRedirectToolCallResult;

function getRepositoryOptions(): {
  mode: RepositoryMode;
  connectionString?: string;
} {
  const env = getAppEnv();
  return {
    mode: isDemoMode() ? "demo" : "database",
    connectionString: env.DATABASE_URL,
  };
}

async function withWriteRepositories<T>(
  handler: (repositories: PlatformRepositories) => Promise<T>,
) {
  return withPlatformRepositoriesTransaction(getRepositoryOptions(), handler);
}

function getProviders() {
  return createIntegrationProviders(getAppEnv());
}

function createAuditContext(organizationId: string, officeId?: string) {
  return {
    ...createRequestContext({
      organizationId,
      ...(officeId ? { officeId } : {}),
    }),
    organizationId,
    ...(officeId ? { officeId } : {}),
  };
}

function getIntegrationErrorMetadata(error: unknown): Record<string, unknown> {
  if (error instanceof IntegrationProviderError) {
    return {
      error: error.message,
      provider: error.provider,
      operation: error.operation,
      ...(error.statusCode ? { statusCode: error.statusCode } : {}),
      ...(error.details ? { details: error.details } : {}),
    };
  }

  return {
    error: error instanceof Error ? error.message : "unknown_error",
  };
}

function findSipHeader(
  event: OpenAIRealtimeIncomingCallEvent,
  name: string,
): string | undefined {
  return event.data.sip_headers.find(
    (header) => header.name.toLowerCase() === name.toLowerCase(),
  )?.value;
}

function extractPhoneFromSip(
  value: string | undefined,
  fallback: string,
): string {
  if (!value) {
    return fallback;
  }

  const telMatch = /(?:sip:|tel:)(\+?[0-9][0-9(). -]{6,})/iu.exec(value);
  if (telMatch?.[1]) {
    return telMatch[1].replace(/[().\s-]/gu, "");
  }

  return value.slice(0, 24) || fallback;
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: "Unknown", lastName: "Caller" };
  }

  if (parts.length === 1) {
    return { firstName: parts[0] ?? "Unknown", lastName: "Caller" };
  }

  return {
    firstName: parts[0] ?? "Unknown",
    lastName: parts.slice(1).join(" ") || "Caller",
  };
}

function mapIncidentType(value: string) {
  const normalized = value.toLowerCase();
  if (
    normalized.includes("auto") ||
    normalized.includes("car") ||
    normalized.includes("truck") ||
    normalized.includes("motor")
  ) {
    return "motor_vehicle" as const;
  }
  if (normalized.includes("slip") || normalized.includes("fall")) {
    return "slip_and_fall" as const;
  }
  if (normalized.includes("work")) {
    return "workplace" as const;
  }
  if (normalized.includes("death")) {
    return "wrongful_death" as const;
  }
  if (normalized.includes("medical")) {
    return "medical_malpractice" as const;
  }
  if (normalized.includes("premises")) {
    return "premises" as const;
  }
  return "other" as const;
}

function mapInjurySeverity(
  value: RealtimePiIntakeToolArguments["urgencyLevel"],
) {
  if (value === "critical") return "catastrophic" as const;
  if (value === "high") return "serious" as const;
  if (value === "low") return "minor" as const;
  return "moderate" as const;
}

function buildCollectedFields(
  input: RealtimePiIntakeToolArguments,
): VoiceIntakeCollectedFields {
  return {
    callerFullName: input.callerFullName,
    callbackNumber: input.callbackNumber,
    incidentType: input.incidentType,
    incidentDate: input.incidentDate,
    incidentLocation: input.incidentLocation,
    injuryDescription: input.injuryDescription,
    treatmentStarted: input.treatmentStarted,
    policeReportExists: input.policeReportExists,
    attorneyInvolved: input.attorneyInvolved,
    urgencyLevel: input.urgencyLevel,
    shortSummary: input.shortFreeformSummary,
    bestCallbackTime: input.bestCallbackTime,
    consentToSms: input.consentToSms,
  };
}

function getRealtimeQualificationScore(
  fitLevel: ReturnType<typeof classifyVoiceIntake>["fitLevel"],
): number {
  switch (fitLevel) {
    case "urgent_review":
      return 82;
    case "likely_qualified":
      return 78;
    case "needs_more_info":
      return 58;
    case "likely_disqualified":
      return 25;
  }
}

function buildRealtimeTriageFactors(input: {
  args: RealtimePiIntakeToolArguments;
  decision: ReturnType<typeof classifyVoiceIntake>;
}) {
  return [
    {
      label: "Realtime voice outcome",
      value: input.decision.fitLevel,
      impact:
        input.decision.fitLevel === "urgent_review"
          ? "critical"
          : input.decision.fitLevel === "likely_qualified"
            ? "positive"
            : input.decision.fitLevel === "likely_disqualified"
              ? "negative"
              : "neutral",
      rationale: input.decision.recommendedNextAction,
    },
    {
      label: "Injury and treatment",
      value: `${input.args.injuryDescription}; treatment started: ${input.args.treatmentStarted ? "yes" : "no"}`,
      impact: input.args.treatmentStarted ? "positive" : "neutral",
      rationale:
        "Captured during the live Realtime intake and remains editable by staff.",
    },
    {
      label: "Representation status",
      value: input.args.attorneyInvolved
        ? "already represented"
        : "not represented",
      impact: input.args.attorneyInvolved ? "negative" : "positive",
      rationale: input.args.attorneyInvolved
        ? "Caller reported another attorney is already involved, requiring careful human review."
        : "Caller did not report existing counsel during intake.",
    },
  ] as const;
}

function mapIncidentTypeToMakeCaseType(incidentType: string): string {
  const n = incidentType.toLowerCase();
  if (n.includes("auto") || n.includes("car") || n.includes("motor") || n.includes("truck") || n.includes("vehicle")) return "auto_accident";
  if (n.includes("slip") || n.includes("fall")) return "slip_and_fall";
  if (n.includes("medical") || n.includes("malpractice")) return "medical_malpractice";
  if (n.includes("wrongful") || n.includes("death")) return "wrongful_death";
  if (n.includes("dog") || n.includes("bite")) return "dog_bite";
  if (n.includes("premises")) return "premises_liability";
  if (n.includes("product")) return "product_liability";
  return "other";
}

async function dispatchMakePostCallWebhook(input: {
  callId: string;
  args: RealtimePiIntakeToolArguments;
  session: VoiceIntakeSession;
  decision: ReturnType<typeof classifyVoiceIntake>;
}): Promise<void> {
  const webhookUrl = getAppEnv().MAKE_POST_CALL_WEBHOOK_URL;
  if (!webhookUrl) return;

  const { callId, args, session, decision } = input;
  const baseUrl = getAppEnv().VOICE_RELAY_PUBLIC_BASE_URL ?? "";

  const payload = {
    call_id: session.id,
    twilio_sid: session.callSid,
    started_at: session.startedAt,
    ended_at: session.completedAt ?? new Date().toISOString(),
    duration_seconds: 0,
    caller: {
      phone: session.fromPhone,
      name: args.callerFullName,
      email: "",
    },
    intake: {
      case_type: mapIncidentTypeToMakeCaseType(args.incidentType),
      incident_date: args.incidentDate ?? "",
      injuries: args.injuryDescription,
      treatment_status: args.treatmentStarted ? "ER_only" : "none",
      fault_party: "unclear",
      fault_party_insurance: "",
      police_report: args.policeReportExists ?? false,
      prior_attorney_contact: args.attorneyInvolved,
      statute_clock_days_remaining: 0,
    },
    qualification: {
      qualified: decision.fitLevel === "urgent_review" || decision.fitLevel === "likely_qualified",
      score: getRealtimeQualificationScore(decision.fitLevel),
      reasons: [] as string[],
    },
    outcome: {
      transferred: false,
      voicemail: false,
      completed_intake: true,
    },
    transcript_summary: args.shortFreeformSummary,
    transcript_url: baseUrl ? `${baseUrl}/transcripts/${callId}` : "",
    recording_url: "",
  };

  const attemptPost = async () => {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Make webhook returned ${res.status}`);
    }
  };

  try {
    await attemptPost();
  } catch (firstError) {
    log("warn", "voice.make_webhook.first_attempt_failed", {
      callId,
      error: firstError instanceof Error ? firstError.message : "unknown",
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
    try {
      await attemptPost();
    } catch (secondError) {
      log("warn", "voice.make_webhook.final_failure", {
        callId,
        error: secondError instanceof Error ? secondError.message : "unknown",
      });
    }
  }
}

export function buildRealtimeVoiceInstructions(): string {
  return [
    "You are XenTeck Shield G6, a professional legal intake voice agent. You are not a lawyer and do not provide legal advice. If the caller is in immediate danger or needs emergency medical help, instruct them to hang up and call 911. Collect caller name, phone number, incident type, incident date, location, brief facts, injury status, and whether they want a human callback. Be calm, concise, and respectful.",
    "Open every call with the emergency boundary before normal intake: " +
      voiceIntakeEmergencyBoundaryLanguage,
    "After the boundary, ask whether the caller is in immediate danger or needs emergency medical help right now. This is the first gate.",
    "If the caller indicates immediate danger or urgent medical need, stop normal intake, tell the caller to hang up and call 911 immediately, and if someone is with them ask that person to call 911. Do not continue gathering detailed case facts.",
    `Emergency trigger examples: ${voiceIntakeEmergencyTriggerExamples.join("; ")}.`,
    `When an emergency redirect is needed, call the ${emergencyRedirectToolName} tool with the reason and any safe minimal callback/name already known.`,
    "Do not give medical advice. Do not give legal advice. Do not promise representation, case value, or outcome.",
    "If no emergency is indicated, collect: full name, callback number, incident type, incident date, incident location, injury description, treatment status, police report, attorney involvement, urgency, best callback time, and SMS consent.",
    "If the caller asks for a human, acknowledge the request, keep intake concise, collect the best callback number, and mark that human callback is requested in the structured summary.",
    "Confirm the key facts before ending. Serious facts without an active emergency are urgent legal callback, not emergency redirect.",
    `When confirmed, call the ${piIntakeToolName} tool with structured fields. XenTeck, not the model, owns workflow state and audit records.`,
  ].join("\n");
}

export const realtimeEmergencyRedirectToolDefinition = {
  type: "function" as const,
  name: emergencyRedirectToolName,
  description:
    "Record that normal legal intake was stopped because the caller may need immediate emergency help.",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["emergencyReason"],
    properties: {
      emergencyReason: { type: "string" },
      callerFullName: { type: "string" },
      callbackNumber: { type: "string" },
      confidence: { type: "number", minimum: 0, maximum: 1 },
    },
  },
};

export const realtimePiIntakeToolDefinition = {
  type: "function" as const,
  name: piIntakeToolName,
  description:
    "Create the structured PI intake handoff after confirming key facts with the caller.",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: [
      "callerFullName",
      "callbackNumber",
      "incidentType",
      "incidentDate",
      "incidentLocation",
      "injuryDescription",
      "treatmentStarted",
      "attorneyInvolved",
      "urgencyLevel",
      "shortFreeformSummary",
      "bestCallbackTime",
      "consentToSms",
    ],
    properties: {
      callerFullName: { type: "string" },
      callbackNumber: { type: "string" },
      incidentType: { type: "string" },
      incidentDate: { type: "string" },
      incidentLocation: { type: "string" },
      injuryDescription: { type: "string" },
      treatmentStarted: { type: "boolean" },
      policeReportExists: { type: "boolean" },
      attorneyInvolved: { type: "boolean" },
      urgencyLevel: {
        type: "string",
        enum: ["low", "normal", "high", "critical"],
      },
      shortFreeformSummary: { type: "string" },
      bestCallbackTime: { type: "string" },
      consentToSms: { type: "boolean" },
      confidence: { type: "number", minimum: 0, maximum: 1 },
    },
  },
};

export function buildOpenAIRealtimeAcceptPayload(
  env: Pick<
    AppEnv,
    | "OPENAI_REALTIME_MODEL"
    | "OPENAI_REALTIME_VOICE"
    | "VOICE_INTAKE_TRANSFER_PHONE"
  >,
): OpenAIRealtimeAcceptPayload {
  const transferInstruction = env.VOICE_INTAKE_TRANSFER_PHONE
    ? "Human transfer support is configured. If the caller wants a human callback, capture the request and callback number for staff handoff."
    : "Human transfer support is not configured yet. If the caller wants a human callback, capture the request and callback number for staff handoff.";

  return {
    type: "realtime",
    model: env.OPENAI_REALTIME_MODEL,
    instructions: `${buildRealtimeVoiceInstructions()}\n${transferInstruction}`,
    ...(env.OPENAI_REALTIME_VOICE ? { voice: env.OPENAI_REALTIME_VOICE } : {}),
    tools: [realtimePiIntakeToolDefinition, realtimeEmergencyRedirectToolDefinition],
    tool_choice: "auto",
  };
}

async function resolveConfiguredTenantOrThrow(
  env: AppEnv,
): Promise<PublicTenantContext> {
  const tenantKey =
    env.VOICE_INTAKE_TENANT_KEY ?? env.DEFAULT_PUBLIC_TENANT_KEY;
  if (!tenantKey) {
    throw new Error(
      "VOICE_INTAKE_TENANT_KEY or DEFAULT_PUBLIC_TENANT_KEY is required for Realtime voice intake",
    );
  }

  const tenant = await getPublicTenantRepository(
    getRepositoryOptions(),
  ).resolvePublicContext({
    tenantKey,
    ...(env.VOICE_INTAKE_OFFICE_KEY
      ? { officeKey: env.VOICE_INTAKE_OFFICE_KEY }
      : {}),
  });
  if (!tenant) {
    throw new Error(
      `Configured Realtime voice tenant ${tenantKey} was not found or is inactive`,
    );
  }

  return tenant;
}

function createVoiceSession(input: {
  tenant: PublicTenantContext;
  callId: string;
  fromPhone: string;
  toPhone: string;
  now: string;
}): VoiceIntakeSession {
  return voiceIntakeSessionSchema.parse({
    id: generateId("voice"),
    organizationId: input.tenant.organizationId,
    officeId: input.tenant.officeId,
    callSid: input.callId,
    fromPhone: input.fromPhone,
    toPhone: input.toPhone,
    status: "collecting",
    currentStep: "greeting",
    collectedFields: {},
    transcript: [
      {
        stepKey: "greeting",
        speaker: "system",
        text: "OpenAI Realtime SIP intake accepted and connected to PiShield voice controller.",
        occurredAt: input.now,
      },
    ],
    startedAt: input.now,
    updatedAt: input.now,
  });
}

function buildWorkflowRun(input: {
  leadId: string;
  callId: string;
  status?: WorkflowRun["status"];
  completedAt?: string;
}): WorkflowRun {
  const now = new Date().toISOString();
  return workflowRunSchema.parse({
    id: generateId("wf_run"),
    leadId: input.leadId,
    workflowKey: "voice_intake",
    status: input.status ?? "running",
    idempotencyKey: `openai_realtime_voice:${input.callId}`,
    startedAt: now,
    ...(input.completedAt ? { completedAt: input.completedAt } : {}),
  });
}

function buildWorkflowEvent(input: {
  lead: LeadRecord;
  runId: string;
  action: string;
  reason: string;
  metadata?: Record<string, string>;
}): WorkflowEvent {
  return workflowEventSchema.parse({
    id: generateId("wf_evt"),
    leadId: input.lead.id,
    runId: input.runId,
    action: input.action,
    previousStatus: "new",
    nextStatus: input.lead.status,
    actorType: "integration",
    reason: input.reason,
    occurredAt: new Date().toISOString(),
    metadata: input.metadata ?? {},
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
    actor: { actorType: "integration", actorLabel: "openai_realtime" },
    context: createAuditContext(input.organizationId, input.officeId),
    changes: {
      nextStatus: input.workflowEvent.nextStatus,
    },
    metadata: input.workflowEvent.metadata,
  };
}

async function persistWorkflowEventWithAudit(
  repositories: PlatformRepositories,
  input: {
    workflowEvent: WorkflowEvent;
    organizationId: string;
    officeId: string;
  },
) {
  const storedEvent = await repositories.workflowEvents.record(
    input.workflowEvent,
  );
  await repositories.auditEvents.append(
    buildWorkflowAuditInput({
      workflowEvent: storedEvent,
      organizationId: input.organizationId,
      officeId: input.officeId,
    }),
  );
  return storedEvent;
}

function buildMessageAuditInput(input: {
  messageEvent: MessageEventRecord;
  category: AuditInput["category"];
  action: string;
  organizationId: string;
  officeId: string;
  metadata?: Record<string, unknown>;
}): AuditInput {
  return {
    id: generateId("audit"),
    category: input.category,
    action: input.action,
    entityType: "message_event",
    entityId: input.messageEvent.id,
    occurredAt: input.messageEvent.deliveredAt,
    actor: { actorType: "system", actorLabel: "openai_realtime_voice" },
    context: createAuditContext(input.organizationId, input.officeId),
    changes: {
      channel: input.messageEvent.channel,
      direction: input.messageEvent.direction,
      templateKey: input.messageEvent.templateKey ?? "",
    },
    metadata: {
      ...(input.messageEvent.leadId
        ? { leadId: input.messageEvent.leadId }
        : {}),
      ...(input.messageEvent.providerMessageId
        ? { providerMessageId: input.messageEvent.providerMessageId }
        : {}),
      ...(input.metadata ?? {}),
    },
  };
}

async function persistMessageEventWithAudit(
  repositories: PlatformRepositories,
  input: {
    messageEvent: MessageEventRecord;
    category: AuditInput["category"];
    action: string;
    organizationId: string;
    officeId: string;
    metadata?: Record<string, unknown>;
  },
) {
  const storedEvent = await repositories.messageEvents.record(
    input.messageEvent,
  );
  await repositories.auditEvents.append(
    buildMessageAuditInput({ ...input, messageEvent: storedEvent }),
  );
  return storedEvent;
}

export async function handleOpenAIRealtimeIncomingCall(input: {
  event: OpenAIRealtimeIncomingCallEvent;
  api: OpenAIRealtimeApi;
  env?: AppEnv;
  connectSideband?: boolean;
}): Promise<{
  accepted: boolean;
  callId: string;
  sessionId?: string;
  rejectedReason?: string;
}> {
  const env = input.env ?? getAppEnv();
  const event = openAIRealtimeIncomingCallEventSchema.parse(input.event);
  const callId = event.data.call_id;

  const tenant = await resolveConfiguredTenantOrThrow(env);
  const fromPhone = extractPhoneFromSip(
    findSipHeader(event, "From"),
    "unknown-caller",
  );
  const toPhone = extractPhoneFromSip(
    findSipHeader(event, "To"),
    "unknown-destination",
  );
  const now = new Date().toISOString();

  if (!env.OPENAI_REALTIME_SIP_ENABLED) {
    await withWriteRepositories(async (repositories) => {
      await repositories.webhookDeliveries.record(
        webhookDeliveryRecordSchema.parse({
          id: generateId("wh"),
          organizationId: tenant.organizationId,
          officeId: tenant.officeId,
          provider: "openai_realtime",
          eventType: event.type,
          idempotencyKey: event.id ?? `openai_realtime:${callId}`,
          requestBody: event as unknown as Record<string, unknown>,
          signatureValid: true,
          deliveryStatus: "rejected",
          errorMessage: "openai_realtime_sip_disabled",
          replayCount: 0,
          receivedAt: now,
        }),
      );
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "webhook",
        action: "openai.realtime.call.rejected",
        entityType: "openai_realtime_call",
        entityId: callId,
        occurredAt: now,
        actor: { actorType: "integration", actorLabel: "openai_realtime" },
        context: createAuditContext(tenant.organizationId, tenant.officeId),
        changes: { status: "rejected" },
        metadata: {
          callId,
          fromPhone,
          toPhone,
          reason: "openai_realtime_sip_disabled",
        },
      });
    });
    await input.api.rejectCall(callId, 486);
    return {
      accepted: false,
      callId,
      rejectedReason: "openai_realtime_sip_disabled",
    };
  }

  const session = createVoiceSession({
    tenant,
    callId,
    fromPhone,
    toPhone,
    now,
  });
  const payload = buildOpenAIRealtimeAcceptPayload(env);

  await withWriteRepositories(async (repositories) => {
    await repositories.webhookDeliveries.record(
      webhookDeliveryRecordSchema.parse({
        id: generateId("wh"),
        organizationId: tenant.organizationId,
        officeId: tenant.officeId,
        provider: "openai_realtime",
        eventType: event.type,
        idempotencyKey: event.id ?? `openai_realtime:${callId}`,
        requestBody: event as unknown as Record<string, unknown>,
        signatureValid: true,
        deliveryStatus: "accepted",
        replayCount: 0,
        receivedAt: now,
      }),
    );
    await repositories.voiceIntakeSessions.create(session);
    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "webhook",
      action: "openai.realtime.call.accepted",
      entityType: "voice_intake_session",
      entityId: session.id,
      occurredAt: now,
      actor: { actorType: "integration", actorLabel: "openai_realtime" },
      context: createAuditContext(tenant.organizationId, tenant.officeId),
      changes: { status: session.status },
      metadata: {
        callId,
        fromPhone,
        toPhone,
        model: payload.model,
        transferReady: Boolean(env.VOICE_INTAKE_TRANSFER_PHONE),
        sidebandEnabled:
          input.connectSideband ?? env.OPENAI_REALTIME_SIDEBAND_ENABLED,
      },
    });
  });

  await input.api.acceptCall(callId, payload);

  if (input.connectSideband ?? env.OPENAI_REALTIME_SIDEBAND_ENABLED) {
    input.api.connectSideband?.(callId, {
      sessionId: session.id,
      organizationId: tenant.organizationId,
      officeId: tenant.officeId,
    });
  }

  return { accepted: true, callId, sessionId: session.id };
}

export async function completeRealtimePiIntake(input: {
  callId: string;
  arguments: RealtimePiIntakeToolArguments;
}): Promise<RealtimeCompletedToolCallResult> {
  const args = realtimePiIntakeToolArgumentsSchema.parse(input.arguments);
  const now = new Date().toISOString();
  const collectedFields = buildCollectedFields(args);
  const decision = classifyVoiceIntake({ fields: collectedFields, afterHours: true });
  let isNewCompletion = false;

  const completion = await withWriteRepositories(async (repositories) => {
    const existingSession = await repositories.voiceIntakeSessions.getByCallSid(
      input.callId,
    );
    if (!existingSession) {
      throw new Error(
        `Realtime voice session for call ${input.callId} was not found`,
      );
    }

    if (existingSession.status === "completed" && existingSession.leadId) {
      return {
        leadId: existingSession.leadId,
        session: existingSession,
        handoffSummary:
          existingSession.handoffSummary ??
          "Realtime voice intake was already completed.",
      };
    }

    const { firstName, lastName } = splitName(args.callerFullName);
    const lead = buildLeadRecord({
      organizationId: existingSession.organizationId,
      officeId: existingSession.officeId,
      firstName,
      lastName,
      phone: args.callbackNumber,
      preferredLanguage: "en",
      accidentDate: args.incidentDate,
      accidentType: mapIncidentType(args.incidentType),
      jurisdictionState: getAppEnv().VOICE_INTAKE_DEFAULT_STATE,
      injurySeverity: mapInjurySeverity(args.urgencyLevel),
      treatmentStatus: args.treatmentStarted ? "evaluated" : "not_started",
      liabilityClarity: args.policeReportExists ? "clear" : "unknown",
      insuranceKnowledge: "unknown",
      representationStatus: args.attorneyInvolved
        ? "currently_represented"
        : "unrepresented",
      statuteConcern: args.urgencyLevel === "critical",
      incidentSummary: `${args.shortFreeformSummary} Location: ${args.incidentLocation}. Injury: ${args.injuryDescription}.`,
      consentToText: args.consentToSms,
      consentToEmail: false,
      sourceChannel: "after_hours_voice",
      sourceName: "OpenAI Realtime SIP",
      campaign: "Realtime Voice Intake",
      callTrackingNumber: existingSession.toPhone,
    });
    lead.status = "acknowledged";
    lead.firstContactAt = now;
    lead.updatedAt = now;

    const storedLead = await repositories.leads.createFromIntake({
      lead,
      rawPayload: {
        provider: "openai_realtime",
        callId: input.callId,
        collectedFields,
        confidence: args.confidence,
      },
    });

    const handoffSummary = buildVoiceStaffHandoff({
      fields: collectedFields,
      callbackNumber: args.callbackNumber,
      outcome: decision.outcome,
      fitLevel: decision.fitLevel,
      recommendedNextAction: decision.recommendedNextAction,
      transferStatus: "openai_realtime_sip",
    });
    const completedSession = voiceIntakeSessionSchema.parse({
      ...existingSession,
      leadId: storedLead.id,
      status: "completed",
      currentStep: "completed",
      collectedFields,
      handoffSummary,
      decisionOutcome: decision.outcome,
      fitLevel: decision.fitLevel,
      transcript: [
        ...existingSession.transcript,
        {
          stepKey: "confirm",
          speaker: "caller",
          text: args.shortFreeformSummary,
          ...(args.confidence ? { confidence: args.confidence } : {}),
          occurredAt: now,
        },
      ],
      updatedAt: now,
      completedAt: now,
    });

    const workflowRun = await repositories.workflowRuns.create(
      buildWorkflowRun({
        leadId: storedLead.id,
        callId: input.callId,
        completedAt: now,
      }),
    );
    await repositories.workflowRuns.updateStatus({
      runId: workflowRun.id,
      status: "completed",
      completedAt: now,
    });

    await repositories.leads.recordCallEvent(
      callEventSchema.parse({
        id: generateId("call"),
        leadId: storedLead.id,
        organizationId: storedLead.organizationId,
        officeId: storedLead.officeId,
        provider: "twilio",
        callSid: input.callId,
        fromPhone: existingSession.fromPhone,
        toPhone: existingSession.toPhone,
        direction: "inbound",
        answered: true,
        durationSeconds: 0,
        ringDurationSeconds: 0,
        occurredAt: existingSession.startedAt,
        transcriptReference: `openai-realtime://${input.callId}`,
        sourceChannel: "after_hours_voice",
      }),
    );

    await repositories.leads.createTriageAssessment(
      triageAssessmentSchema.parse({
        id: generateId("triage"),
        leadId: storedLead.id,
        category: decision.fitLevel,
        urgencyScore: decision.urgencyScore,
        qualificationScore: getRealtimeQualificationScore(decision.fitLevel),
        statuteConcern: args.urgencyLevel === "critical",
        summary: decision.recommendedNextAction,
        factors: buildRealtimeTriageFactors({ args, decision }),
        staffEditable: true,
        reviewedAt: now,
      }),
    );

    await persistWorkflowEventWithAudit(repositories, {
      workflowEvent: buildWorkflowEvent({
        lead: storedLead,
        runId: workflowRun.id,
        action: "lead.voice.realtime_intake_completed",
        reason: "OpenAI Realtime SIP intake completed and handed off to staff",
        metadata: {
          callId: input.callId,
          provider: "openai_realtime",
          fitLevel: decision.fitLevel,
          outcome: decision.outcome,
        },
      }),
      organizationId: storedLead.organizationId,
      officeId: storedLead.officeId,
    });

    await repositories.voiceIntakeSessions.update(completedSession);

    await persistMessageEventWithAudit(repositories, {
      messageEvent: messageEventSchema.parse({
        id: generateId("msg_evt"),
        leadId: storedLead.id,
        organizationId: storedLead.organizationId,
        officeId: storedLead.officeId,
        channel: "internal_note",
        direction: "inbound",
        body: handoffSummary,
        templateKey: "openai_realtime_voice_handoff",
        providerMessageId: `openai-realtime-handoff:${input.callId}`,
        deliveredAt: now,
      }),
      category: "lead",
      action: "lead.voice.realtime_handoff_created",
      organizationId: storedLead.organizationId,
      officeId: storedLead.officeId,
      metadata: { callId: input.callId },
    });

    isNewCompletion = true;
    return { leadId: storedLead.id, session: completedSession, handoffSummary };
  });

  if (args.consentToSms) {
    await dispatchRealtimeAcknowledgement({
      leadId: completion.leadId,
      session: completion.session,
      callId: input.callId,
    });
  }

  await dispatchRealtimeStaffNotification({
    leadId: completion.leadId,
    session: completion.session,
    callId: input.callId,
    handoffSummary: completion.handoffSummary,
  });

  if (isNewCompletion) {
    void dispatchMakePostCallWebhook({
      callId: input.callId,
      args,
      session: completion.session,
      decision,
    }).catch(() => {
      // Errors are logged inside dispatchMakePostCallWebhook
    });
  }

  return {
    ok: true,
    kind: "intake_completed",
    leadId: completion.leadId,
    sessionId: completion.session.id,
    recommendedNextAction: completion.handoffSummary,
  };
}

export async function recordRealtimeEmergencyRedirect(input: {
  callId: string;
  arguments: RealtimeEmergencyRedirectToolArguments;
}): Promise<RealtimeEmergencyRedirectToolCallResult> {
  const args = realtimeEmergencyRedirectToolArgumentsSchema.parse(input.arguments);
  const now = new Date().toISOString();

  const session = await withWriteRepositories(async (repositories) => {
    const existingSession = await repositories.voiceIntakeSessions.getByCallSid(input.callId);
    if (!existingSession) {
      throw new Error(`Realtime voice session for call ${input.callId} was not found`);
    }

    if (existingSession.status === "emergency_redirected") {
      return existingSession;
    }

    const collectedFields: VoiceIntakeCollectedFields = {
      ...existingSession.collectedFields,
      ...(args.callerFullName ? { callerFullName: args.callerFullName } : {}),
      callbackNumber: args.callbackNumber ?? existingSession.fromPhone,
      emergencyRedirect: true,
      emergencyReason: args.emergencyReason,
      shortSummary: args.emergencyReason,
    };
    const handoffSummary = buildVoiceStaffHandoff({
      fields: collectedFields,
      callbackNumber: collectedFields.callbackNumber ?? existingSession.fromPhone,
      outcome: "emergency_redirect",
      fitLevel: "urgent_review",
      recommendedNextAction:
        "Emergency redirect. Intake was intentionally stopped and caller was instructed to call 911 immediately.",
      transferStatus: "openai_realtime_sip",
    });
    const updatedSession = await repositories.voiceIntakeSessions.update(
      voiceIntakeSessionSchema.parse({
        ...existingSession,
        status: "emergency_redirected",
        currentStep: "completed",
        collectedFields,
        handoffSummary,
        decisionOutcome: "emergency_redirect",
        fitLevel: "urgent_review",
        transcript: [
          ...existingSession.transcript,
          {
            stepKey: "emergency_check",
            speaker: "caller" as const,
            text: args.emergencyReason,
            ...(args.confidence ? { confidence: args.confidence } : {}),
            occurredAt: now,
          },
        ],
        updatedAt: now,
        completedAt: now,
      }),
    );

    await persistMessageEventWithAudit(repositories, {
      messageEvent: messageEventSchema.parse({
        id: generateId("msg_evt"),
        organizationId: updatedSession.organizationId,
        officeId: updatedSession.officeId,
        channel: "internal_note",
        direction: "inbound",
        body: handoffSummary,
        templateKey: "openai_realtime_emergency_redirect",
        providerMessageId: `openai-realtime-emergency:${input.callId}`,
        deliveredAt: now,
      }),
      category: "workflow",
      action: "voice_intake.emergency_redirect.handoff_created",
      organizationId: updatedSession.organizationId,
      officeId: updatedSession.officeId,
      metadata: { callId: input.callId, reason: args.emergencyReason },
    });

    await repositories.auditEvents.append({
      id: generateId("audit"),
      category: "workflow",
      action: "voice_intake.emergency_redirect",
      entityType: "voice_intake_session",
      entityId: updatedSession.id,
      occurredAt: now,
      actor: { actorType: "integration", actorLabel: "openai_realtime" },
      context: createAuditContext(updatedSession.organizationId, updatedSession.officeId),
      changes: { status: updatedSession.status, outcome: "emergency_redirect" },
      metadata: { callId: input.callId, reason: args.emergencyReason },
    });

    return updatedSession;
  });

  return {
    ok: true,
    kind: "emergency_redirect",
    sessionId: session.id,
    recommendedNextAction: voiceIntakeEmergencyRedirectInstruction,
  };
}

async function dispatchRealtimeStaffNotification(input: {
  leadId: string;
  session: VoiceIntakeSession;
  callId: string;
  handoffSummary: string;
}) {
  const env = getAppEnv();
  if (!env.VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL) {
    return;
  }

  const escaped = input.handoffSummary
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const subject = `New PI Realtime voice intake: ${input.session.collectedFields.callerFullName ?? input.leadId}`;

  try {
    const { email } = getProviders();
    const result = await email.send({
      to: env.VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL,
      subject,
      text: input.handoffSummary,
      html: `<pre style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap;">${escaped}</pre>`,
    });

    await withWriteRepositories(async (repositories) => {
      await persistMessageEventWithAudit(repositories, {
        messageEvent: messageEventSchema.parse({
          id: generateId("msg_evt"),
          leadId: input.leadId,
          organizationId: input.session.organizationId,
          officeId: input.session.officeId,
          channel: "email",
          direction: "outbound",
          body: input.handoffSummary,
          templateKey: "openai_realtime_voice_staff_notification",
          providerMessageId: result.providerMessageId,
          deliveredAt: new Date().toISOString(),
        }),
        category: "lead",
        action: "lead.voice.realtime_staff_notification.sent",
        organizationId: input.session.organizationId,
        officeId: input.session.officeId,
        metadata: {
          callId: input.callId,
          provider: "openai_realtime",
          recipient: env.VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL,
        },
      });
    });
  } catch (error) {
    const metadata = getIntegrationErrorMetadata(error);
    await withWriteRepositories(async (repositories) => {
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "lead",
        action: "lead.voice.realtime_staff_notification.failed",
        entityType: "lead",
        entityId: input.leadId,
        occurredAt: new Date().toISOString(),
        actor: { actorType: "system", actorLabel: "openai_realtime_voice" },
        context: createAuditContext(
          input.session.organizationId,
          input.session.officeId,
        ),
        changes: {},
        metadata: { callId: input.callId, ...metadata },
      });
    });
  }
}
async function dispatchRealtimeAcknowledgement(input: {
  leadId: string;
  session: VoiceIntakeSession;
  callId: string;
}) {
  const body =
    "Thank you for calling. We captured your intake details and the intake team will review them promptly. This text is for follow-up only and is not legal advice.";
  try {
    const { sms } = getProviders();
    const result = await sms.send({
      to: input.session.fromPhone,
      body,
    });

    await withWriteRepositories(async (repositories) => {
      await persistMessageEventWithAudit(repositories, {
        messageEvent: messageEventSchema.parse({
          id: generateId("msg_evt"),
          leadId: input.leadId,
          organizationId: input.session.organizationId,
          officeId: input.session.officeId,
          channel: "sms",
          direction: "outbound",
          body,
          templateKey: "openai_realtime_voice_ack",
          providerMessageId: result.providerMessageId,
          deliveredAt: new Date().toISOString(),
        }),
        category: "lead",
        action: "lead.message.sms.sent",
        organizationId: input.session.organizationId,
        officeId: input.session.officeId,
        metadata: { callId: input.callId, provider: "openai_realtime" },
      });
    });
  } catch (error) {
    const metadata = getIntegrationErrorMetadata(error);
    await withWriteRepositories(async (repositories) => {
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "lead",
        action: "lead.message.sms.failed",
        entityType: "lead",
        entityId: input.leadId,
        occurredAt: new Date().toISOString(),
        actor: { actorType: "system", actorLabel: "openai_realtime_voice" },
        context: createAuditContext(
          input.session.organizationId,
          input.session.officeId,
        ),
        changes: {},
        metadata: { callId: input.callId, ...metadata },
      });
    });
  }
}

export function parseRealtimeToolCallEvent(event: unknown): {
  functionCallId: string;
  name: string;
  arguments: Record<string, unknown>;
} | null {
  const parsed = z
    .object({
      type: z.string(),
      name: z.string().optional(),
      call_id: z.string().optional(),
      item_id: z.string().optional(),
      arguments: z
        .union([z.string(), z.record(z.string(), z.unknown())])
        .optional(),
    })
    .passthrough()
    .safeParse(event);

  if (
    !parsed.success ||
    parsed.data.type !== "response.function_call_arguments.done"
  ) {
    return null;
  }

  const rawArguments = parsed.data.arguments ?? {};
  const parsedArguments =
    typeof rawArguments === "string" ? JSON.parse(rawArguments) : rawArguments;
  return {
    functionCallId:
      parsed.data.call_id ?? parsed.data.item_id ?? generateId("tool_call"),
    name: parsed.data.name ?? piIntakeToolName,
    arguments: z.record(z.string(), z.unknown()).parse(parsedArguments),
  };
}

export async function handleRealtimeToolCall(input: {
  event: unknown;
  realtimeCallId: string;
  sendToolOutput?: (output: {
    functionCallId: string;
    output: RealtimeToolCallResult;
  }) => void;
}): Promise<RealtimeToolCallResult | null> {
  const toolCall = parseRealtimeToolCallEvent(input.event);
  if (!toolCall) {
    return null;
  }

  const result =
    toolCall.name === piIntakeToolName
      ? await completeRealtimePiIntake({
          callId: input.realtimeCallId,
          arguments: realtimePiIntakeToolArgumentsSchema.parse(toolCall.arguments),
        })
      : toolCall.name === emergencyRedirectToolName
        ? await recordRealtimeEmergencyRedirect({
            callId: input.realtimeCallId,
            arguments: realtimeEmergencyRedirectToolArgumentsSchema.parse(toolCall.arguments),
          })
        : null;

  if (!result) {
    return null;
  }
  input.sendToolOutput?.({
    functionCallId: toolCall.functionCallId,
    output: result,
  });
  return result;
}

export function createOpenAIRealtimeHttpApi(
  env: Pick<AppEnv, "OPENAI_API_KEY">,
): OpenAIRealtimeApi {
  if (!env.OPENAI_API_KEY) {
    throw new Error(
      "OPENAI_API_KEY is required for the OpenAI Realtime voice controller",
    );
  }

  async function postCallAction(
    callId: string,
    action: "accept" | "reject" | "hangup",
    body?: Record<string, unknown>,
  ) {
    const response = await fetch(
      `https://api.openai.com/v1/realtime/calls/${encodeURIComponent(callId)}/${action}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          "Content-Type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );

    if (!response.ok) {
      throw new Error(
        `OpenAI Realtime ${action} failed with ${response.status}: ${await response.text()}`,
      );
    }
  }

  return {
    acceptCall: (callId, payload) => postCallAction(callId, "accept", payload),
    rejectCall: (callId, statusCode = 486) =>
      postCallAction(callId, "reject", { status_code: statusCode }),
  };
}
