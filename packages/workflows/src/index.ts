import { appendImmutableEvent, type ImmutableEventEnvelope } from "@xenteck/audit";
import {
  callEventSchema,
  secureIntakePacketStatusSchema,
  generateId,
  leadStatusSchema,
  messageChannelSchema,
  type CallEvent,
  type LeadRecord,
  type LeadStatus,
  type SecureIntakePacket,
  type AdminSettings,
  type VoiceIntakeCollectedFields,
  type VoiceIntakeOutcome,
  type VoiceIntakeStep,
  type WorkflowEvent
} from "@xenteck/core";
import { z } from "zod";

export const leadTransitionMap: Record<LeadStatus, LeadStatus[]> = {
  new: ["acknowledged", "assigned", "archived"],
  acknowledged: ["assigned", "contacted", "booked", "archived"],
  assigned: ["contacted", "triaged", "booked", "archived"],
  contacted: ["triaged", "qualified", "booked", "disqualified", "archived"],
  triaged: ["qualified", "disqualified", "booked", "archived"],
  qualified: ["booked", "retained", "archived"],
  disqualified: ["archived"],
  booked: ["retained", "archived"],
  retained: ["archived"],
  archived: []
};

export const secureIntakePacketTransitionMap: Record<
  z.infer<typeof secureIntakePacketStatusSchema>,
  Array<z.infer<typeof secureIntakePacketStatusSchema>>
> = {
  draft: ["documents_requested", "canceled"],
  documents_requested: ["collecting_documents", "ready_for_signature", "canceled"],
  collecting_documents: ["ready_for_signature", "canceled"],
  ready_for_signature: ["signature_prepared", "canceled"],
  signature_prepared: ["completed", "canceled"],
  completed: [],
  canceled: []
};

export { workflowRunSchema } from "@xenteck/core";

export const followUpStepSchema = z.object({
  id: z.string().min(1),
  channel: messageChannelSchema,
  delayMinutes: z.number().int().min(0),
  templateKey: z.string().min(1),
  stopIfStatusIn: z.array(leadStatusSchema),
  quietHoursSafe: z.boolean()
});

export const operationalQueueNames = {
  followUpDispatch: "follow-up.send",
  webhookReplay: "webhook.replay",
  transcriptSummary: "transcript.summary"
} as const;

export const dispatchChannelSchema = z.enum(["sms", "email", "voice"]);
export const followUpDispatchKindSchema = z.enum(["day_zero_follow_up", "missed_call_recovery"]);

export const followUpJobPayloadSchema = z.object({
  kind: followUpDispatchKindSchema,
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  leadId: z.string().min(1),
  workflowRunId: z.string().min(1),
  workflowKey: z.union([z.literal("follow_up_day_zero"), z.literal("missed_call_recovery")]),
  channel: dispatchChannelSchema,
  to: z.string().min(1),
  body: z.string().min(1),
  subject: z.string().min(1).optional(),
  templateKey: z.string().min(1).optional(),
  actorId: z.string().min(1).optional(),
  queuedAt: z.string().datetime(),
  stopIfStatusIn: z.array(leadStatusSchema).default([])
});

export const replayWebhookJobPayloadSchema = z.object({
  deliveryId: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().min(1).optional(),
  provider: z.enum(["twilio_voice", "twilio_sms"]),
  eventType: z.string().min(1),
  requestedByUserId: z.string().min(1),
  reason: z.string().min(1),
  queuedAt: z.string().datetime(),
  replayAttempt: z.number().int().min(1)
});

export const transcriptSummaryJobPayloadSchema = z.object({
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  leadId: z.string().min(1),
  callEventId: z.string().min(1),
  workflowRunId: z.string().min(1),
  workflowKey: z.literal("transcript_summary"),
  sourceTextReference: z.string().min(1),
  actorType: z.enum(["user", "system", "integration"]).default("integration"),
  actorId: z.string().min(1).optional(),
  queuedAt: z.string().datetime()
});

export function getFollowUpQueuedAction(input: {
  kind: z.infer<typeof followUpDispatchKindSchema>;
  channel: z.infer<typeof dispatchChannelSchema>;
}) {
  return input.kind === "missed_call_recovery"
    ? "lead.missed_call.recovery_queued"
    : `lead.follow_up.${input.channel}.queued`;
}

export function getFollowUpSentAction(input: {
  kind: z.infer<typeof followUpDispatchKindSchema>;
  channel: z.infer<typeof dispatchChannelSchema>;
}) {
  return input.kind === "missed_call_recovery"
    ? "lead.missed_call.recovery_dispatched"
    : `lead.follow_up.${input.channel}.sent`;
}

export function getFollowUpSkippedAction(input: {
  kind: z.infer<typeof followUpDispatchKindSchema>;
  channel: z.infer<typeof dispatchChannelSchema>;
}) {
  return input.kind === "missed_call_recovery"
    ? "lead.missed_call.recovery_skipped"
    : `lead.follow_up.${input.channel}.skipped`;
}

export function getFollowUpMessageAuditAction(input: {
  kind: z.infer<typeof followUpDispatchKindSchema>;
  channel: z.infer<typeof dispatchChannelSchema>;
}) {
  return input.kind === "missed_call_recovery"
    ? `lead.message.${input.channel}.sent`
    : `lead.follow_up.${input.channel}.sent`;
}

export function getFollowUpWorkerActorLabel(kind: z.infer<typeof followUpDispatchKindSchema>) {
  return kind === "missed_call_recovery"
    ? "worker_missed_call_recovery_dispatch"
    : "worker_follow_up_dispatch";
}

export const transcriptSummaryQueuedAction = "lead.transcript.summary.queued";
export const transcriptSummaryCompletedAction = "lead.transcript.summary.completed";
export const transcriptSummaryFailedAction = "lead.transcript.summary.failed";
export const webhookReplayQueuedAction = "webhook.replay.queued";
export const webhookReplayProcessedAction = "webhook.replay.processed";
export const webhookReplayFailedAction = "webhook.replay.failed";

export type FollowUpJobPayload = z.infer<typeof followUpJobPayloadSchema>;
export type ReplayWebhookJobPayload = z.infer<typeof replayWebhookJobPayloadSchema>;
export type TranscriptSummaryJobPayload = z.infer<typeof transcriptSummaryJobPayloadSchema>;

export function canTransition(from: LeadStatus, to: LeadStatus): boolean {
  return leadTransitionMap[from]?.includes(to) ?? false;
}

export function canTransitionSecureIntakePacketStatus(
  from: SecureIntakePacket["status"],
  to: SecureIntakePacket["status"]
): boolean {
  return secureIntakePacketTransitionMap[from]?.includes(to) ?? false;
}

export function transitionSecureIntakePacketStatus(input: {
  packet: SecureIntakePacket;
  to: SecureIntakePacket["status"];
}): SecureIntakePacket {
  if (input.packet.status === input.to) {
    return input.packet;
  }

  if (!canTransitionSecureIntakePacketStatus(input.packet.status, input.to)) {
    throw new Error(`Invalid secure intake packet transition from ${input.packet.status} to ${input.to}`);
  }

  const now = new Date().toISOString();
  return {
    ...input.packet,
    status: input.to,
    completedAt: input.to === "completed" ? now : input.packet.completedAt,
    updatedAt: now
  };
}

export function transitionLeadStatus(input: {
  lead: LeadRecord;
  to: LeadStatus;
  actorType: WorkflowEvent["actorType"];
  actorId?: string;
  reason: string;
  runId?: string;
  metadata?: WorkflowEvent["metadata"];
}): { lead: LeadRecord; workflowEvent: WorkflowEvent } {
  if (!canTransition(input.lead.status, input.to)) {
    throw new Error(`Invalid transition from ${input.lead.status} to ${input.to}`);
  }

  const now = new Date().toISOString();
  const updatedLead: LeadRecord = {
    ...input.lead,
    status: input.to,
    updatedAt: now,
    firstContactAt: input.to === "contacted" && !input.lead.firstContactAt ? now : input.lead.firstContactAt,
    retainedAt: input.to === "retained" ? now : input.lead.retainedAt
  };

  return {
    lead: updatedLead,
    workflowEvent: {
      id: generateId("wf_evt"),
      leadId: input.lead.id,
      runId: input.runId ?? generateId("wf_run"),
      action: `lead.status.${input.to}`,
      previousStatus: input.lead.status,
      nextStatus: input.to,
      occurredAt: now,
      actorType: input.actorType,
      actorId: input.actorId,
      reason: input.reason,
      metadata: input.metadata ?? {}
    }
  };
}

export function detectMissedCall(callEvent: CallEvent, ringThresholdSeconds = 18): boolean {
  const parsed = callEventSchema.parse(callEvent);
  return parsed.direction === "inbound" && (!parsed.answered || parsed.ringDurationSeconds >= ringThresholdSeconds);
}

export function buildDayZeroFollowUpPlan(input: { sourceChannel: LeadRecord["sourceChannel"]; afterHours: boolean }) {
  return followUpStepSchema.array().parse([
    {
      id: generateId("step"),
      channel: "sms",
      delayMinutes: 0,
      templateKey: input.afterHours ? "after_hours_ack_sms" : "lead_ack_sms",
      stopIfStatusIn: ["contacted", "qualified", "booked", "retained", "disqualified", "archived"],
      quietHoursSafe: true
    },
    {
      id: generateId("step"),
      channel: "email",
      delayMinutes: 1,
      templateKey: "lead_ack_email",
      stopIfStatusIn: ["qualified", "booked", "retained", "disqualified", "archived"],
      quietHoursSafe: true
    },
    {
      id: generateId("step"),
      channel: "voice",
      delayMinutes: input.sourceChannel === "after_hours_voice" ? 2 : 5,
      templateKey: "priority_callback",
      stopIfStatusIn: ["contacted", "qualified", "booked", "retained", "disqualified", "archived"],
      quietHoursSafe: false
    }
  ]);
}

export function shouldScheduleStep(input: { lead: LeadRecord; step: z.infer<typeof followUpStepSchema>; currentHour: number }): boolean {
  if (input.step.stopIfStatusIn.includes(input.lead.status)) return false;
  const inQuietHours = input.currentHour < 8 || input.currentHour >= 21;
  return !inQuietHours || input.step.quietHoursSafe;
}

export function createWorkflowAuditEnvelope(input: {
  existing: ImmutableEventEnvelope[];
  workflowEvent: WorkflowEvent;
  organizationId: string;
  officeId: string;
}): ImmutableEventEnvelope {
  return appendImmutableEvent(input.existing, {
    id: generateId("audit"),
    category: "workflow",
    action: input.workflowEvent.action,
    entityType: "lead",
    entityId: input.workflowEvent.leadId,
    occurredAt: input.workflowEvent.occurredAt,
    actor: {
      actorType: input.workflowEvent.actorType,
      actorId: input.workflowEvent.actorId
    },
    context: {
      requestId: generateId("req"),
      correlationId: generateId("corr"),
      organizationId: input.organizationId,
      officeId: input.officeId
    },
    changes: {
      previousStatus: input.workflowEvent.previousStatus ?? "",
      nextStatus: input.workflowEvent.nextStatus
    },
    metadata: input.workflowEvent.metadata
  });
}


export const voiceIntakeEmergencyBoundaryLanguage =
  "Before we begin, if you are in immediate danger or need emergency medical help right now, please hang up and call 911. This line is for legal intake and cannot provide emergency assistance.";

export const voiceIntakeEmergencyRedirectInstruction =
  "Please hang up and call 911 immediately. If someone is with you, ask that person to call 911 now. This line cannot provide emergency assistance. Goodbye.";

export const voiceIntakeEmergencyTriggerExamples = [
  "immediate danger",
  "needs ambulance or ER now",
  "passed out or losing consciousness",
  "trouble breathing",
  "severe bleeding",
  "head injury with confusion",
  "child involved and unstable",
  "caller too distressed, disoriented, or impaired to proceed safely"
] as const;

export const voiceIntakeStepOrder: VoiceIntakeStep[] = [
  "emergency_check",
  "full_name",
  "incident_type",
  "incident_date",
  "incident_location",
  "injury",
  "treatment",
  "police_report",
  "attorney_involved",
  "best_callback_time",
  "sms_consent",
  "confirm"
];

export function getNextVoiceIntakeStep(step: VoiceIntakeStep): VoiceIntakeStep {
  const index = voiceIntakeStepOrder.indexOf(step);
  return index === -1 || index === voiceIntakeStepOrder.length - 1
    ? "completed"
    : voiceIntakeStepOrder[index + 1] ?? "completed";
}

export function getVoiceIntakePrompt(step: VoiceIntakeStep): string {
  const emergencyCheck = `${voiceIntakeEmergencyBoundaryLanguage} Are you in immediate danger or do you need emergency medical help right now? Please say yes or no.`;
  const prompts: Record<VoiceIntakeStep, string> = {
    greeting: emergencyCheck,
    emergency_check: emergencyCheck,
    full_name: "Thank you. What is your full name?",
    incident_type: "Briefly, what type of incident was this? For example, a car crash, truck crash, motorcycle crash, fall, or something else.",
    incident_date: "When did the incident happen? If you do not know the exact date, tell me your best estimate.",
    incident_location: "Where did it happen? A city, street, intersection, or business name is enough.",
    injury: "Were you injured? Please briefly describe the injuries or pain you are dealing with.",
    treatment: "Have you received medical treatment yet, such as an ambulance, emergency room, urgent care, doctor visit, or physical therapy?",
    police_report: "Was there a police report or incident report? You can say yes, no, or not sure.",
    attorney_involved: "Are you already represented by another attorney for this incident?",
    best_callback_time: "What is the best time for the intake team to call you back?",
    sms_consent: "May the team send you a follow-up text message at this number if needed? Please say yes or no.",
    confirm: "Last question. In one sentence, is there anything urgent the intake team should know before they call you back?",
    completed: "Thank you. The intake team has the details and will follow up as soon as possible."
  };

  return prompts[step];
}

function parseBooleanIntent(value: string): boolean | undefined {
  const normalized = value.toLowerCase();
  if (/\b(no|nope|not|don't|do not|dont|none|not right now)\b/u.test(normalized)) {
    return false;
  }
  if (/\b(yes|yeah|yep|correct|please|sure|ok|okay)\b/u.test(normalized)) {
    return true;
  }
  return undefined;
}

function hasNegatedEmergencyPhrase(value: string): boolean {
  return /\b(no|not|don't|do not|dont)\b.{0,24}\b(911|ambulance|emergency|er|danger|medical help)\b/iu.test(value);
}

export function detectVoiceEmergencyRedirect(input: {
  speechResult: string;
  emergencyCheckStep?: boolean;
}): boolean {
  const normalized = input.speechResult.trim().toLowerCase();
  if (!normalized) return false;

  const emergencyPattern = /\b(immediate danger|danger right now|call 911|911|need(?:s)? (?:an )?ambulance|need(?:s)? (?:the )?er now|need(?:s)? emergency medical help|emergency medical help right now|passed out|passing out|losing consciousness|can't breathe|cannot breathe|trouble breathing|severe bleeding|bleeding badly|head injury.{0,40}confus|confus.{0,40}head injury|child.{0,40}(unstable|not breathing|passed out)|too distressed|disoriented|impaired)\b/iu;

  if (emergencyPattern.test(normalized) && !hasNegatedEmergencyPhrase(normalized)) {
    return true;
  }

  if (!input.emergencyCheckStep) {
    return false;
  }

  return parseBooleanIntent(normalized) === true;
}

export function applyVoiceIntakeAnswer(input: {
  fields: VoiceIntakeCollectedFields;
  step: VoiceIntakeStep;
  speechResult: string;
}): VoiceIntakeCollectedFields {
  const answer = input.speechResult.trim();
  const fields = { ...input.fields };

  switch (input.step) {
    case "emergency_check":
      fields.emergencyRedirect = detectVoiceEmergencyRedirect({ speechResult: answer, emergencyCheckStep: true });
      fields.emergencyReason = fields.emergencyRedirect ? answer : undefined;
      break;
    case "full_name":
      fields.callerFullName = answer;
      break;
    case "incident_type":
      fields.incidentType = answer;
      break;
    case "incident_date":
      fields.incidentDate = answer;
      break;
    case "incident_location":
      fields.incidentLocation = answer;
      break;
    case "injury":
      fields.injuryDescription = answer;
      fields.urgencyLevel = /\b(head|brain|spine|neck|back|broken|fracture|surgery|ambulance|hospital|er|emergency|death|fatal|can't walk|cannot walk)\b/iu.test(answer)
        ? "high"
        : parseBooleanIntent(answer) === false
          ? "low"
          : "normal";
      break;
    case "treatment":
      fields.treatmentStarted = parseBooleanIntent(answer) ?? /\b(er|hospital|doctor|clinic|therapy|urgent|ambulance|treated|treatment)\b/iu.test(answer);
      break;
    case "police_report":
      fields.policeReportExists = parseBooleanIntent(answer);
      break;
    case "attorney_involved":
      fields.attorneyInvolved = parseBooleanIntent(answer);
      break;
    case "best_callback_time":
      fields.bestCallbackTime = answer;
      break;
    case "sms_consent":
      fields.consentToSms = parseBooleanIntent(answer) ?? false;
      break;
    case "confirm":
      fields.shortSummary = answer;
      break;
    case "greeting":
    case "completed":
      break;
  }

  return fields;
}

function parseTimeToMinutes(value: string): number {
  const parts = value.split(":").map((part) => Number(part));
  const hours = parts[0] ?? 0;
  const minutes = parts[1] ?? 0;
  return (Number.isFinite(hours) ? hours : 0) * 60 + (Number.isFinite(minutes) ? minutes : 0);
}

export function getLocalBusinessClock(input: { now: Date; timeZone: string }) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: input.timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(input.now);
  const getPart = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(getPart("hour"));
  const minute = Number(getPart("minute"));

  return {
    weekday: getPart("weekday"),
    minutesSinceMidnight: (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0)
  };
}

export function isWithinBusinessHours(input: { settings: AdminSettings; now: Date }): boolean {
  const clock = getLocalBusinessClock({
    now: input.now,
    timeZone: input.settings.officeHoursTimeZone
  });
  if (["Sat", "Sun"].includes(clock.weekday)) {
    return false;
  }

  return (
    clock.minutesSinceMidnight >= parseTimeToMinutes(input.settings.officeHoursWeekdaysStart) &&
    clock.minutesSinceMidnight < parseTimeToMinutes(input.settings.officeHoursWeekdaysEnd)
  );
}

export function shouldOfferLiveTransfer(input: {
  settings: AdminSettings;
  now: Date;
  transferEnabled: boolean;
  transferPhone?: string;
}): boolean {
  return Boolean(input.transferEnabled && input.transferPhone && isWithinBusinessHours({ settings: input.settings, now: input.now }));
}

export function classifyVoiceIntake(input: {
  fields: VoiceIntakeCollectedFields;
  afterHours: boolean;
}): { outcome: VoiceIntakeOutcome; fitLevel: "urgent_review" | "likely_qualified" | "needs_more_info" | "likely_disqualified"; urgencyScore: number; recommendedNextAction: string } {
  if (input.fields.emergencyRedirect) {
    return {
      outcome: "emergency_redirect",
      fitLevel: "urgent_review",
      urgencyScore: 100,
      recommendedNextAction: "Emergency redirect. Intake was intentionally stopped and caller was instructed to call 911 immediately."
    };
  }

  const hasInjury = Boolean(input.fields.injuryDescription && !/^no\b/iu.test(input.fields.injuryDescription));
  const represented = input.fields.attorneyInvolved === true;
  const treated = input.fields.treatmentStarted === true;
  const highUrgency = input.fields.urgencyLevel === "high" || input.fields.urgencyLevel === "critical";

  if (represented) {
    return {
      outcome: "decline_not_fit",
      fitLevel: "likely_disqualified",
      urgencyScore: 30,
      recommendedNextAction: "Human review before any follow-up because caller may already be represented."
    };
  }

  if (highUrgency) {
    return {
      outcome: "urgent_callback",
      fitLevel: "urgent_review",
      urgencyScore: 88,
      recommendedNextAction: "Call immediately. Caller reported high-urgency injury indicators, but no active emergency redirect was triggered."
    };
  }

  if (hasInjury && treated) {
    return {
      outcome: input.afterHours ? "after_hours_intake_completed" : "good_fit_lead",
      fitLevel: "likely_qualified",
      urgencyScore: 76,
      recommendedNextAction: "Call back promptly and complete attorney review."
    };
  }

  return {
    outcome: "possible_fit_human_review",
    fitLevel: "needs_more_info",
    urgencyScore: hasInjury ? 62 : 45,
    recommendedNextAction: "Call back to clarify injuries, treatment status, and liability details."
  };
}

export function buildVoiceStaffHandoff(input: {
  fields: VoiceIntakeCollectedFields;
  callbackNumber: string;
  outcome: VoiceIntakeOutcome;
  fitLevel: string;
  recommendedNextAction: string;
  transferStatus?: string;
}) {
  if (input.outcome === "emergency_redirect") {
    return [
      "Emergency redirect: yes",
      `Callback info: ${input.callbackNumber}; caller name: ${input.fields.callerFullName ?? "not safely captured"}`,
      `Reason captured: ${input.fields.emergencyReason ?? input.fields.shortSummary ?? "caller indicated possible immediate danger or emergency medical need"}`,
      "Intake status: intentionally stopped before normal legal intake for caller safety",
      `Transfer status: ${input.transferStatus ?? "not transferred"}`,
      `Recommended next action: ${input.recommendedNextAction}`,
      "Boundary: PiShield instructed the caller to hang up and call 911 immediately. No legal advice or medical advice was provided."
    ].join("\n");
  }

  return [
    `Lead identity: ${input.fields.callerFullName ?? "Unknown caller"}`,
    `Callback info: ${input.callbackNumber}; best time: ${input.fields.bestCallbackTime ?? "not captured"}`,
    `Case snapshot: ${input.fields.incidentType ?? "incident type not captured"}; date: ${input.fields.incidentDate ?? "not captured"}; location: ${input.fields.incidentLocation ?? "not captured"}`,
    `Injury/treatment: ${input.fields.injuryDescription ?? "not captured"}; treatment started: ${input.fields.treatmentStarted === undefined ? "unknown" : input.fields.treatmentStarted ? "yes" : "no"}`,
    `Police report: ${input.fields.policeReportExists === undefined ? "unknown" : input.fields.policeReportExists ? "yes" : "no"}; attorney involved: ${input.fields.attorneyInvolved === undefined ? "unknown" : input.fields.attorneyInvolved ? "yes" : "no"}`,
    `Urgency: ${input.fields.urgencyLevel ?? "normal"}; fit level: ${input.fitLevel}; outcome: ${input.outcome}`,
    `Transfer status: ${input.transferStatus ?? "not transferred"}`,
    `Recommended next action: ${input.recommendedNextAction}`,
    `Caller summary: ${input.fields.shortSummary ?? "No additional urgent note captured."}`
  ].join("\n");
}
