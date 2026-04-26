import { z } from "zod";

export const leadStatusSchema = z.enum([
  "new",
  "acknowledged",
  "assigned",
  "contacted",
  "triaged",
  "qualified",
  "disqualified",
  "booked",
  "retained",
  "archived"
]);

export const accidentTypeSchema = z.enum([
  "motor_vehicle",
  "truck",
  "motorcycle",
  "pedestrian",
  "slip_and_fall",
  "premises",
  "workplace",
  "medical_malpractice",
  "wrongful_death",
  "other"
]);

export const injurySeveritySchema = z.enum(["minor", "moderate", "serious", "catastrophic", "fatal"]);
export const treatmentStatusSchema = z.enum(["not_started", "evaluated", "ongoing", "completed", "unknown"]);
export const liabilityClaritySchema = z.enum(["clear", "mixed", "uncertain", "unknown"]);
export const insuranceKnowledgeSchema = z.enum(["known", "partial", "unknown"]);
export const representationStatusSchema = z.enum(["unrepresented", "previous_counsel", "currently_represented"]);
export const triageCategorySchema = z.enum([
  "urgent_review",
  "likely_qualified",
  "needs_more_info",
  "likely_disqualified"
]);

export const leadSourceChannelSchema = z.enum([
  "organic_search",
  "paid_search",
  "lsa",
  "social",
  "referral",
  "call_tracking",
  "website_form",
  "chat",
  "after_hours_voice",
  "manual"
]);

export const publicTenantKeySchema = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
export const publicOfficeKeySchema = z
  .string()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);

export const publicLeadIntakeSchema = z.object({
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  firstName: z.string().min(1).max(120),
  lastName: z.string().min(1).max(120),
  phone: z.string().min(10).max(24),
  email: z.email().max(255).optional(),
  preferredLanguage: z.string().max(64).default("en"),
  accidentDate: z.string().min(10),
  accidentType: accidentTypeSchema,
  jurisdictionState: z.string().length(2),
  injurySeverity: injurySeveritySchema,
  treatmentStatus: treatmentStatusSchema,
  liabilityClarity: liabilityClaritySchema,
  insuranceKnowledge: insuranceKnowledgeSchema,
  representationStatus: representationStatusSchema,
  statuteConcern: z.boolean(),
  incidentSummary: z.string().min(20).max(4000),
  consentToText: z.boolean(),
  consentToEmail: z.boolean(),
  sourceChannel: leadSourceChannelSchema,
  sourceName: z.string().min(1).max(160),
  campaign: z.string().max(160).optional(),
  keyword: z.string().max(160).optional(),
  callTrackingNumber: z.string().max(64).optional(),
  landingPage: z.url().optional()
});

export const publicLeadIntakeRequestSchema = publicLeadIntakeSchema
  .omit({
    organizationId: true,
    officeId: true
  })
  .extend({
    tenantKey: publicTenantKeySchema,
    officeKey: publicOfficeKeySchema.optional()
  });

export const callEventSchema = z.object({
  id: z.string().min(1),
  leadId: z.string().optional(),
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  provider: z.enum(["twilio", "local"]),
  callSid: z.string().min(1),
  fromPhone: z.string().min(4),
  toPhone: z.string().min(4),
  direction: z.enum(["inbound", "outbound"]),
  answered: z.boolean(),
  durationSeconds: z.number().int().min(0),
  ringDurationSeconds: z.number().int().min(0),
  occurredAt: z.string().datetime(),
  transcriptReference: z.string().optional(),
  recordingReference: z.string().optional(),
  sourceChannel: leadSourceChannelSchema.default("call_tracking")
});

export const voiceIntakeStatusSchema = z.enum([
  "offered_live_transfer",
  "collecting",
  "completed",
  "transferred",
  "voicemail",
  "emergency_redirected",
  "abandoned",
  "failed"
]);

export const voiceIntakeStepSchema = z.enum([
  "greeting",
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
  "confirm",
  "completed"
]);

export const voiceIntakeOutcomeSchema = z.enum([
  "emergency_redirect",
  "good_fit_lead",
  "possible_fit_human_review",
  "urgent_callback",
  "live_transfer_now",
  "after_hours_intake_completed",
  "decline_not_fit",
  "voicemail_unreachable_follow_up"
]);

export const voiceIntakeCollectedFieldsSchema = z.object({
  callerFullName: z.string().optional(),
  callbackNumber: z.string().optional(),
  incidentType: z.string().optional(),
  incidentDate: z.string().optional(),
  incidentLocation: z.string().optional(),
  injuryDescription: z.string().optional(),
  treatmentStarted: z.boolean().optional(),
  policeReportExists: z.boolean().optional(),
  attorneyInvolved: z.boolean().optional(),
  urgencyLevel: z.enum(["low", "normal", "high", "critical"]).optional(),
  emergencyRedirect: z.boolean().optional(),
  emergencyReason: z.string().optional(),
  shortSummary: z.string().optional(),
  bestCallbackTime: z.string().optional(),
  consentToSms: z.boolean().optional()
});

export const voiceIntakeTranscriptEntrySchema = z.object({
  stepKey: voiceIntakeStepSchema,
  speaker: z.enum(["system", "caller"]),
  text: z.string().min(1),
  confidence: z.number().min(0).max(1).optional(),
  occurredAt: z.string().datetime()
});

export const voiceIntakeSessionSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  leadId: z.string().optional(),
  callSid: z.string().min(1),
  fromPhone: z.string().min(4),
  toPhone: z.string().min(4),
  status: voiceIntakeStatusSchema,
  currentStep: voiceIntakeStepSchema,
  collectedFields: voiceIntakeCollectedFieldsSchema.default({}),
  transcript: z.array(voiceIntakeTranscriptEntrySchema).default([]),
  handoffSummary: z.string().optional(),
  decisionOutcome: voiceIntakeOutcomeSchema.optional(),
  fitLevel: triageCategorySchema.optional(),
  transferStatus: z.string().optional(),
  startedAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional()
});


export const messageChannelSchema = z.enum(["sms", "email", "voice", "internal_note"]);
export const messageDirectionSchema = z.enum(["inbound", "outbound"]);
export const workflowKeySchema = z.enum([
  "intake_capture",
  "lead_assignment",
  "triage_review",
  "appointment_booking",
  "missed_call_recovery",
  "follow_up_day_zero",
  "secure_packet",
  "secure_upload",
  "signature_packet",
  "transcript_summary",
  "webhook_ingest",
  "voice_intake"
]);
export const workflowRunStatusSchema = z.enum(["pending", "running", "completed", "failed", "canceled"]);
export const documentStatusSchema = z.enum(["upload_granted", "available", "archived"]);
export const appointmentStatusSchema = z.enum(["scheduled", "canceled", "completed"]);
export const secureIntakePacketStatusSchema = z.enum([
  "draft",
  "documents_requested",
  "collecting_documents",
  "ready_for_signature",
  "signature_prepared",
  "completed",
  "canceled"
]);
export const documentRequestStatusSchema = z.enum([
  "requested",
  "upload_granted",
  "uploaded",
  "reviewed",
  "waived",
  "canceled"
]);
export const signaturePacketStatusSchema = z.enum([
  "prepared",
  "sent",
  "signed",
  "declined",
  "voided"
]);

export const triageFactorSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
  impact: z.enum(["positive", "neutral", "negative", "critical"]),
  rationale: z.string().min(1)
});

export const triageAssessmentSchema = z.object({
  id: z.string().min(1),
  leadId: z.string().min(1),
  category: triageCategorySchema,
  urgencyScore: z.number().int().min(0).max(100),
  qualificationScore: z.number().int().min(0).max(100),
  statuteConcern: z.boolean(),
  factors: z.array(triageFactorSchema).min(1),
  summary: z.string().min(10),
  staffEditable: z.literal(true),
  reviewedByUserId: z.string().optional(),
  reviewedAt: z.string().datetime().optional()
});

export const leadRecordSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phone: z.string().min(4),
  email: z.string().optional(),
  status: leadStatusSchema,
  sourceChannel: leadSourceChannelSchema,
  sourceName: z.string().min(1),
  campaign: z.string().optional(),
  keyword: z.string().optional(),
  accidentDate: z.string(),
  accidentType: accidentTypeSchema,
  jurisdictionState: z.string().length(2),
  injurySeverity: injurySeveritySchema,
  treatmentStatus: treatmentStatusSchema,
  liabilityClarity: liabilityClaritySchema,
  insuranceKnowledge: insuranceKnowledgeSchema,
  representationStatus: representationStatusSchema,
  statuteConcern: z.boolean(),
  incidentSummary: z.string().min(1),
  urgencyScore: z.number().int().min(0).max(100),
  qualificationCategory: triageCategorySchema.optional(),
  assignedUserId: z.string().optional(),
  responseDueAt: z.string().datetime(),
  firstContactAt: z.string().datetime().optional(),
  retainedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const workflowEventSchema = z.object({
  id: z.string().min(1),
  leadId: z.string().min(1),
  runId: z.string().min(1),
  action: z.string().min(1),
  previousStatus: leadStatusSchema.optional(),
  nextStatus: leadStatusSchema,
  occurredAt: z.string().datetime(),
  actorType: z.enum(["system", "user", "integration", "ai"]),
  actorId: z.string().optional(),
  reason: z.string().min(1),
  metadata: z.record(z.string(), z.string()).default({})
});

export const workflowRunSchema = z.object({
  id: z.string().min(1),
  leadId: z.string().min(1),
  workflowKey: workflowKeySchema,
  status: workflowRunStatusSchema,
  idempotencyKey: z.string().min(1),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional()
});

export const messageEventSchema = z.object({
  id: z.string().min(1),
  leadId: z.string().optional(),
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  channel: messageChannelSchema,
  direction: messageDirectionSchema,
  body: z.string().min(1),
  templateKey: z.string().max(120).optional(),
  providerMessageId: z.string().max(128).optional(),
  deliveredAt: z.string().datetime(),
  actorId: z.string().optional()
});

export const documentRecordSchema = z.object({
  id: z.string().min(1),
  leadId: z.string().min(1),
  intakePacketId: z.string().optional(),
  documentRequestId: z.string().optional(),
  storageBucket: z.string().min(1),
  storageKey: z.string().min(1).max(255),
  documentKind: z.string().min(1).max(64),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(1).max(120),
  status: documentStatusSchema,
  uploadedByUserId: z.string().optional(),
  uploadGrantedAt: z.string().datetime(),
  uploadedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const secureIntakePacketSchema = z.object({
  id: z.string().min(1),
  leadId: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  status: secureIntakePacketStatusSchema,
  packetVersion: z.string().min(1).max(32),
  createdByUserId: z.string().optional(),
  completedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const documentRequestRecordSchema = z.object({
  id: z.string().min(1),
  leadId: z.string().min(1),
  intakePacketId: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  documentKind: z.string().min(1).max(64),
  title: z.string().min(1).max(180),
  instructions: z.string().max(2000).optional(),
  required: z.boolean(),
  status: documentRequestStatusSchema,
  requestedByUserId: z.string().optional(),
  linkedDocumentId: z.string().optional(),
  requestedAt: z.string().datetime(),
  uploadGrantedAt: z.string().datetime().optional(),
  uploadedAt: z.string().datetime().optional(),
  reviewedAt: z.string().datetime().optional(),
  fulfilledAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const signatureRecordSchema = z.object({
  id: z.string().min(1),
  intakePacketId: z.string().min(1),
  leadId: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  provider: z.string().min(1).max(64),
  providerPacketId: z.string().min(1).max(128),
  signingUrl: z.url().optional(),
  status: signaturePacketStatusSchema,
  preparedByUserId: z.string().optional(),
  preparedAt: z.string().datetime(),
  sentAt: z.string().datetime().optional(),
  signedAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime()
});

export const publicTenantContextSchema = z.object({
  tenantKey: publicTenantKeySchema,
  organizationId: z.string().min(1),
  organizationName: z.string().min(1).max(160),
  timezone: z.string().min(1),
  officeId: z.string().min(1),
  officeName: z.string().min(1).max(160),
  officeKey: publicOfficeKeySchema
});

export const publicSecureUploadAccessTokenSchema = z.object({
  purpose: z.literal("public_secure_upload"),
  tenantKey: publicTenantKeySchema,
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  leadId: z.string().min(1),
  intakePacketId: z.string().min(1),
  documentRequestId: z.string().min(1),
  expiresAt: z.string().datetime()
});

export const publicSecureUploadGrantRequestSchema = z.object({
  tenantKey: publicTenantKeySchema,
  leadId: z.string().min(1),
  intakePacketId: z.string().min(1),
  documentRequestId: z.string().min(1),
  uploadToken: z.string().min(24),
  documentKind: z.string().min(1).max(64),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(1).max(120)
});

export const appointmentRecordSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().min(1),
  leadId: z.string().min(1),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  bookingChannel: z.string().min(1).max(32),
  calendarProvider: z.string().min(1).max(64),
  providerEventId: z.string().max(128).optional(),
  externalUrl: z.url().optional(),
  status: appointmentStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export const publicAppointmentBookingRequestSchema = z.object({
  tenantKey: publicTenantKeySchema,
  officeKey: publicOfficeKeySchema.optional(),
  leadId: z.string().min(1),
  startsAt: z.string().datetime(),
  durationMinutes: z.number().int().min(15).max(120).default(30)
});

export const dashboardSummarySchema = z.object({
  medianSpeedToLeadMinutes: z.number().min(0),
  missedCallRate: z.number().min(0).max(1),
  firstContactResolutionRate: z.number().min(0).max(1),
  assignmentLagMinutes: z.number().min(0),
  contactRate: z.number().min(0).max(1),
  qualificationRate: z.number().min(0).max(1),
  bookedRate: z.number().min(0).max(1),
  retainedRate: z.number().min(0).max(1),
  afterHoursCaptureRate: z.number().min(0).max(1),
  activeExceptions: z.number().int().min(0)
});

export const adminSettingsSchema = z.object({
  ringTimeoutSeconds: z.number().int().min(5).max(120),
  missedCallThresholdSeconds: z.number().int().min(5).max(120),
  quietHoursStartHour: z.number().int().min(0).max(23),
  quietHoursEndHour: z.number().int().min(0).max(23),
  officeHoursTimeZone: z.string().min(1),
  officeHoursWeekdaysStart: z.string().regex(/^\d{2}:\d{2}$/),
  officeHoursWeekdaysEnd: z.string().regex(/^\d{2}:\d{2}$/),
  afterHoursAcknowledgementSms: z.string().min(10),
  acknowledgementEmailSubject: z.string().min(3),
  acknowledgementEmailBody: z.string().min(10)
});

export const adminSettingsPatchSchema = adminSettingsSchema.partial();

export const webhookDeliveryStatusSchema = z.enum([
  "accepted",
  "replay_queued",
  "replayed",
  "replay_failed",
  "rejected"
]);

export const webhookDeliveryRecordSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().optional(),
  provider: z.string().min(1),
  eventType: z.string().min(1),
  idempotencyKey: z.string().min(1),
  requestBody: z.record(z.string(), z.unknown()),
  signatureValid: z.boolean(),
  deliveryStatus: webhookDeliveryStatusSchema,
  errorMessage: z.string().optional(),
  replayCount: z.number().int().min(0),
  receivedAt: z.string().datetime()
});

export type LeadStatus = z.infer<typeof leadStatusSchema>;
export type PublicLeadIntakeInput = z.infer<typeof publicLeadIntakeSchema>;
export type PublicLeadIntakeRequest = z.infer<typeof publicLeadIntakeRequestSchema>;
export type LeadRecord = z.infer<typeof leadRecordSchema>;
export type CallEvent = z.infer<typeof callEventSchema>;
export type VoiceIntakeSession = z.infer<typeof voiceIntakeSessionSchema>;
export type VoiceIntakeCollectedFields = z.infer<typeof voiceIntakeCollectedFieldsSchema>;
export type VoiceIntakeStep = z.infer<typeof voiceIntakeStepSchema>;
export type VoiceIntakeOutcome = z.infer<typeof voiceIntakeOutcomeSchema>;
export type TriageAssessment = z.infer<typeof triageAssessmentSchema>;
export type WorkflowEvent = z.infer<typeof workflowEventSchema>;
export type WorkflowRun = z.infer<typeof workflowRunSchema>;
export type MessageEventRecord = z.infer<typeof messageEventSchema>;
export type DocumentRecord = z.infer<typeof documentRecordSchema>;
export type SecureIntakePacket = z.infer<typeof secureIntakePacketSchema>;
export type DocumentRequestRecord = z.infer<typeof documentRequestRecordSchema>;
export type SignatureRecord = z.infer<typeof signatureRecordSchema>;
export type PublicTenantContext = z.infer<typeof publicTenantContextSchema>;
export type PublicSecureUploadAccessToken = z.infer<typeof publicSecureUploadAccessTokenSchema>;
export type PublicSecureUploadGrantRequest = z.infer<typeof publicSecureUploadGrantRequestSchema>;
export type AppointmentRecord = z.infer<typeof appointmentRecordSchema>;
export type PublicAppointmentBookingRequest = z.infer<typeof publicAppointmentBookingRequestSchema>;
export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;
export type AdminSettings = z.infer<typeof adminSettingsSchema>;
export type WebhookDeliveryRecord = z.infer<typeof webhookDeliveryRecordSchema>;

export const demoIds = {
  organizationId: "00000000-0000-0000-0000-000000000001",
  officeId: "00000000-0000-0000-0000-000000000011",
  ownerUserId: "00000000-0000-0000-0000-000000000100",
  intakeManagerUserId: "00000000-0000-0000-0000-000000000101",
  adminUserId: "00000000-0000-0000-0000-000000000102",
  reviewerUserId: "00000000-0000-0000-0000-000000000103",
  intakeStaffUserId: "00000000-0000-0000-0000-000000000104",
  afterHoursUserId: "00000000-0000-0000-0000-000000000105",
  primaryLeadId: "00000000-0000-0000-0000-000000001001",
  afterHoursLeadId: "00000000-0000-0000-0000-000000001002",
  primaryCallEventId: "00000000-0000-0000-0000-000000002001",
  primaryTriageAssessmentId: "00000000-0000-0000-0000-000000003001",
  googleLeadSourceId: "00000000-0000-0000-0000-000000004001",
  afterHoursLeadSourceId: "00000000-0000-0000-0000-000000004002",
  googleCampaignId: "00000000-0000-0000-0000-000000005001"
} as const;

export const demoPublicContext = {
  tenantKey: "shield-demo",
  officeKey: "atlanta-intake"
} as const;

export const defaultAdminSettings: AdminSettings = adminSettingsSchema.parse({
  ringTimeoutSeconds: 30,
  missedCallThresholdSeconds: 18,
  quietHoursStartHour: 21,
  quietHoursEndHour: 8,
  officeHoursTimeZone: "America/New_York",
  officeHoursWeekdaysStart: "08:00",
  officeHoursWeekdaysEnd: "18:00",
  afterHoursAcknowledgementSms:
    "We just received your call and intake details. A XenTeck Shield PI intake specialist will follow up as soon as possible.",
  acknowledgementEmailSubject: "Your XenTeck Shield PI intake was received",
  acknowledgementEmailBody:
    "We received your intake and an intake specialist is reviewing it now. We will follow up as soon as possible."
});

export const generateId = (_prefix: string): string => crypto.randomUUID();

export function scoreUrgency(input: Pick<PublicLeadIntakeInput, "injurySeverity" | "statuteConcern" | "treatmentStatus" | "liabilityClarity" | "representationStatus">): number {
  let score = 40;
  const severityDelta: Record<z.infer<typeof injurySeveritySchema>, number> = {
    minor: 5,
    moderate: 15,
    serious: 25,
    catastrophic: 35,
    fatal: 40
  };
  score += severityDelta[input.injurySeverity];
  if (input.statuteConcern) score += 20;
  if (input.treatmentStatus === "ongoing") score += 10;
  if (input.liabilityClarity === "clear") score += 8;
  if (input.representationStatus === "currently_represented") score -= 20;
  return Math.max(0, Math.min(100, score));
}

export function buildLeadRecord(input: PublicLeadIntakeInput): LeadRecord {
  const now = new Date().toISOString();
  return leadRecordSchema.parse({
    id: generateId("lead"),
    organizationId: input.organizationId,
    officeId: input.officeId,
    firstName: input.firstName,
    lastName: input.lastName,
    phone: input.phone,
    email: input.email,
    status: "new",
    sourceChannel: input.sourceChannel,
    sourceName: input.sourceName,
    campaign: input.campaign,
    keyword: input.keyword,
    accidentDate: input.accidentDate,
    accidentType: input.accidentType,
    jurisdictionState: input.jurisdictionState,
    injurySeverity: input.injurySeverity,
    treatmentStatus: input.treatmentStatus,
    liabilityClarity: input.liabilityClarity,
    insuranceKnowledge: input.insuranceKnowledge,
    representationStatus: input.representationStatus,
    statuteConcern: input.statuteConcern,
    incidentSummary: input.incidentSummary,
    urgencyScore: scoreUrgency(input),
    responseDueAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    createdAt: now,
    updatedAt: now
  });
}

export function resolvePublicLeadIntakeInput(
  request: PublicLeadIntakeRequest,
  tenant: Pick<PublicTenantContext, "organizationId" | "officeId">
): PublicLeadIntakeInput {
  return publicLeadIntakeSchema.parse({
    ...request,
    organizationId: tenant.organizationId,
    officeId: tenant.officeId
  });
}

export function computeDashboardSummary({ leads, calls }: { leads: LeadRecord[]; calls: CallEvent[] }): DashboardSummary {
  const responseMinutes = leads
    .map((lead) => {
      if (!lead.firstContactAt) return undefined;
      return (new Date(lead.firstContactAt).getTime() - new Date(lead.createdAt).getTime()) / (1000 * 60);
    })
    .filter((value): value is number => value !== undefined)
    .sort((a, b) => a - b);

  const median =
    responseMinutes.length === 0
      ? 0
      : responseMinutes[Math.floor(responseMinutes.length / 2)] ?? responseMinutes[0] ?? 0;

  const inboundCalls = calls.filter((call) => call.direction === "inbound");
  const missedCalls = inboundCalls.filter((call) => !call.answered).length;
  const contacted = leads.filter((lead) => lead.status !== "new" && lead.status !== "acknowledged").length;
  const qualified = leads.filter((lead) => ["qualified", "booked", "retained"].includes(lead.status)).length;
  const booked = leads.filter((lead) => ["booked", "retained"].includes(lead.status)).length;
  const retained = leads.filter((lead) => lead.status === "retained").length;
  const afterHoursLeads = leads.filter((lead) => lead.sourceChannel === "after_hours_voice");

  return dashboardSummarySchema.parse({
    medianSpeedToLeadMinutes: Math.round(median),
    missedCallRate: inboundCalls.length === 0 ? 0 : missedCalls / inboundCalls.length,
    firstContactResolutionRate: leads.length === 0 ? 0 : booked / leads.length,
    assignmentLagMinutes: 6,
    contactRate: leads.length === 0 ? 0 : contacted / leads.length,
    qualificationRate: leads.length === 0 ? 0 : qualified / leads.length,
    bookedRate: leads.length === 0 ? 0 : booked / leads.length,
    retainedRate: leads.length === 0 ? 0 : retained / leads.length,
    afterHoursCaptureRate: afterHoursLeads.length === 0 ? 1 : afterHoursLeads.filter((lead) => lead.status !== "new").length / afterHoursLeads.length,
    activeExceptions: leads.filter((lead) => lead.status === "new").length
  });
}

export function demoSnapshot() {
  const now = Date.now();
  const leads: LeadRecord[] = [
    leadRecordSchema.parse({
      id: demoIds.primaryLeadId,
      organizationId: demoIds.organizationId,
      officeId: demoIds.officeId,
      firstName: "Avery",
      lastName: "Cole",
      phone: "+14045550121",
      email: "avery@example.com",
      status: "qualified",
      sourceChannel: "paid_search",
      sourceName: "Google Ads",
      campaign: "PI Atlanta - Auto",
      keyword: "car accident lawyer near me",
      accidentDate: "2026-03-18",
      accidentType: "motor_vehicle",
      jurisdictionState: "GA",
      injurySeverity: "serious",
      treatmentStatus: "ongoing",
      liabilityClarity: "clear",
      insuranceKnowledge: "partial",
      representationStatus: "unrepresented",
      statuteConcern: false,
      incidentSummary: "Rear-end collision with ambulance transport and ongoing orthopedic care.",
      urgencyScore: 84,
      qualificationCategory: "likely_qualified",
      assignedUserId: demoIds.intakeManagerUserId,
      responseDueAt: new Date(now + 5 * 60_000).toISOString(),
      firstContactAt: new Date(now - 25 * 60_000).toISOString(),
      createdAt: new Date(now - 47 * 60_000).toISOString(),
      updatedAt: new Date(now - 12 * 60_000).toISOString()
    }),
    leadRecordSchema.parse({
      id: demoIds.afterHoursLeadId,
      organizationId: demoIds.organizationId,
      officeId: demoIds.officeId,
      firstName: "Jordan",
      lastName: "Miles",
      phone: "+14045550122",
      email: "jordan@example.com",
      status: "acknowledged",
      sourceChannel: "after_hours_voice",
      sourceName: "After-Hours Overflow",
      campaign: "Night Coverage",
      accidentDate: "2026-03-21",
      accidentType: "slip_and_fall",
      jurisdictionState: "GA",
      injurySeverity: "moderate",
      treatmentStatus: "evaluated",
      liabilityClarity: "uncertain",
      insuranceKnowledge: "unknown",
      representationStatus: "unrepresented",
      statuteConcern: true,
      incidentSummary: "Restaurant slip and fall with head injury, ER visit, photos available.",
      urgencyScore: 72,
      qualificationCategory: "urgent_review",
      assignedUserId: demoIds.afterHoursUserId,
      responseDueAt: new Date(now + 3 * 60_000).toISOString(),
      createdAt: new Date(now - 8 * 60_000).toISOString(),
      updatedAt: new Date(now - 4 * 60_000).toISOString()
    })
  ];

  const calls: CallEvent[] = [
    callEventSchema.parse({
      id: demoIds.primaryCallEventId,
      organizationId: demoIds.organizationId,
      officeId: demoIds.officeId,
      provider: "local",
      callSid: "CADEMO1",
      fromPhone: "+14045550121",
      toPhone: "+14045550000",
      direction: "inbound",
      answered: false,
      durationSeconds: 0,
      ringDurationSeconds: 24,
      occurredAt: new Date(now - 9 * 60_000).toISOString(),
      sourceChannel: "after_hours_voice"
    })
  ];

  const triageAssessments: TriageAssessment[] = [
    triageAssessmentSchema.parse({
      id: demoIds.primaryTriageAssessmentId,
      leadId: demoIds.primaryLeadId,
      category: "likely_qualified",
      urgencyScore: 84,
      qualificationScore: 88,
      statuteConcern: false,
      summary: "Clear liability, active treatment, and strong damages profile.",
      staffEditable: true,
      reviewedByUserId: demoIds.intakeManagerUserId,
      reviewedAt: new Date(now - 15 * 60_000).toISOString(),
      factors: [
        {
          label: "Liability",
          value: "Rear-end collision",
          impact: "positive",
          rationale: "Police report and rear-end fact pattern support fault."
        }
      ]
    })
  ];

  return { leads, calls, triageAssessments, summary: computeDashboardSummary({ leads, calls }) };
}
