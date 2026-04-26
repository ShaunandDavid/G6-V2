import {
  type AnyPgColumn,
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from "drizzle-orm/pg-core";

const app = pgSchema("app");
const secureIntake = pgSchema("secure_intake");
const audit = pgSchema("audit");

export const leadStatusEnum = pgEnum("lead_status", [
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
export const triageCategoryEnum = pgEnum("triage_category", [
  "urgent_review",
  "likely_qualified",
  "needs_more_info",
  "likely_disqualified"
]);
export const workflowStatusEnum = pgEnum("workflow_status", ["pending", "running", "completed", "failed", "canceled"]);
export const messageChannelEnum = pgEnum("message_channel", ["sms", "email", "voice", "internal_note"]);
export const documentStatusEnum = pgEnum("document_status", ["upload_granted", "available", "archived"]);
export const intakePacketStatusEnum = pgEnum("intake_packet_status", [
  "draft",
  "documents_requested",
  "collecting_documents",
  "ready_for_signature",
  "signature_prepared",
  "completed",
  "canceled"
]);
export const documentRequestStatusEnum = pgEnum("document_request_status", [
  "requested",
  "upload_granted",
  "uploaded",
  "reviewed",
  "waived",
  "canceled"
]);
export const signatureStatusEnum = pgEnum("signature_status", [
  "prepared",
  "sent",
  "signed",
  "declined",
  "voided"
]);

export const organizations = app.table("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 160 }).notNull(),
  publicKey: varchar("public_key", { length: 80 }).notNull(),
  timezone: varchar("timezone", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  publicKeyIdx: uniqueIndex("organizations_public_key_idx").on(table.publicKey)
}));

export const offices = app.table("offices", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  publicKey: varchar("public_key", { length: 80 }).notNull(),
  acceptsPublicIntake: boolean("accepts_public_intake").notNull().default(true),
  isPrimaryPublicIntake: boolean("is_primary_public_intake").notNull().default(false),
  stateCode: varchar("state_code", { length: 2 }).notNull(),
  phone: varchar("phone", { length: 24 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  organizationPublicKeyIdx: uniqueIndex("offices_organization_public_key_idx").on(
    table.organizationId,
    table.publicKey
  )
}));

export const users = app.table("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id),
  email: varchar("email", { length: 255 }).notNull(),
  firstName: varchar("first_name", { length: 120 }).notNull(),
  lastName: varchar("last_name", { length: 120 }).notNull(),
  mfaEnabled: boolean("mfa_enabled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  emailIdx: uniqueIndex("users_email_idx").on(table.email)
}));

export const roles = app.table("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 80 }).notNull(),
  name: varchar("name", { length: 120 }).notNull()
}, (table) => ({
  keyIdx: uniqueIndex("roles_key_idx").on(table.key)
}));

export const permissions = app.table("permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 80 }).notNull(),
  name: varchar("name", { length: 120 }).notNull()
}, (table) => ({
  keyIdx: uniqueIndex("permissions_key_idx").on(table.key)
}));

export const userRoles = app.table("user_roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id).notNull(),
  roleId: uuid("role_id").references(() => roles.id).notNull(),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  userRoleIdx: uniqueIndex("user_roles_user_role_idx").on(table.userId, table.roleId)
}));

export const userCredentials = app.table("user_credentials", {
  userId: uuid("user_id").primaryKey().references(() => users.id).notNull(),
  passwordHash: text("password_hash").notNull(),
  passwordVersion: integer("password_version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const authSessions = app.table("auth_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id).notNull(),
  tokenHash: varchar("token_hash", { length: 128 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  mfaSatisfied: boolean("mfa_satisfied").notNull().default(false),
  deviceId: varchar("device_id", { length: 120 }),
  ipAddress: varchar("ip_address", { length: 64 }),
  userAgent: varchar("user_agent", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true })
}, (table) => ({
  tokenHashIdx: uniqueIndex("auth_sessions_token_hash_idx").on(table.tokenHash)
}));

export const leadSources = app.table("lead_sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  channel: varchar("channel", { length: 80 }).notNull(),
  defaultOwnerUserId: uuid("default_owner_user_id").references(() => users.id),
  afterHoursFlowKey: varchar("after_hours_flow_key", { length: 80 })
});

export const campaigns = app.table("campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  leadSourceId: uuid("lead_source_id").references(() => leadSources.id).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  keyword: varchar("keyword", { length: 160 })
});

export const leads = app.table("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  firstName: varchar("first_name", { length: 120 }).notNull(),
  lastName: varchar("last_name", { length: 120 }).notNull(),
  phone: varchar("phone", { length: 24 }).notNull(),
  email: varchar("email", { length: 255 }),
  status: leadStatusEnum("status").notNull().default("new"),
  leadSourceId: uuid("lead_source_id").references(() => leadSources.id),
  campaignId: uuid("campaign_id").references(() => campaigns.id),
  sourceName: varchar("source_name", { length: 160 }).notNull(),
  sourceChannel: varchar("source_channel", { length: 80 }).notNull(),
  campaign: varchar("campaign", { length: 160 }),
  keyword: varchar("keyword", { length: 160 }),
  accidentDate: varchar("accident_date", { length: 32 }).notNull(),
  accidentType: varchar("accident_type", { length: 80 }).notNull(),
  jurisdictionState: varchar("jurisdiction_state", { length: 2 }).notNull(),
  injurySeverity: varchar("injury_severity", { length: 32 }).notNull(),
  treatmentStatus: varchar("treatment_status", { length: 32 }).notNull(),
  liabilityClarity: varchar("liability_clarity", { length: 32 }).notNull(),
  insuranceKnowledge: varchar("insurance_knowledge", { length: 32 }).notNull(),
  representationStatus: varchar("representation_status", { length: 32 }).notNull(),
  statuteConcern: boolean("statute_concern").notNull().default(false),
  incidentSummary: text("incident_summary").notNull(),
  urgencyScore: integer("urgency_score").notNull().default(0),
  qualificationCategory: triageCategoryEnum("qualification_category"),
  assignedUserId: uuid("assigned_user_id").references(() => users.id),
  firstContactAt: timestamp("first_contact_at", { withTimezone: true }),
  retainedAt: timestamp("retained_at", { withTimezone: true }),
  responseDueAt: timestamp("response_due_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const leadContacts = app.table("lead_contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  kind: varchar("kind", { length: 32 }).notNull(),
  value: varchar("value", { length: 255 }).notNull(),
  isPrimary: boolean("is_primary").notNull().default(false)
});

export const callEvents = app.table("call_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  provider: varchar("provider", { length: 32 }).notNull(),
  callSid: varchar("call_sid", { length: 128 }).notNull(),
  fromPhone: varchar("from_phone", { length: 24 }).notNull(),
  toPhone: varchar("to_phone", { length: 24 }).notNull(),
  direction: varchar("direction", { length: 16 }).notNull(),
  answered: boolean("answered").notNull().default(false),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  ringDurationSeconds: integer("ring_duration_seconds").notNull().default(0),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  sourceChannel: varchar("source_channel", { length: 80 }).notNull(),
  transcriptReference: varchar("transcript_reference", { length: 255 }),
  recordingReference: varchar("recording_reference", { length: 255 })
}, (table) => ({
  providerCallSidIdx: uniqueIndex("call_events_provider_call_sid_idx").on(table.provider, table.callSid)
}));

export const voiceIntakeSessions = app.table("voice_intake_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  leadId: uuid("lead_id").references(() => leads.id),
  callSid: varchar("call_sid", { length: 128 }).notNull(),
  fromPhone: varchar("from_phone", { length: 24 }).notNull(),
  toPhone: varchar("to_phone", { length: 24 }).notNull(),
  status: varchar("status", { length: 48 }).notNull(),
  currentStep: varchar("current_step", { length: 64 }).notNull(),
  collectedFields: jsonb("collected_fields").notNull().default({}),
  transcript: jsonb("transcript").notNull().default([]),
  handoffSummary: text("handoff_summary"),
  decisionOutcome: varchar("decision_outcome", { length: 80 }),
  fitLevel: triageCategoryEnum("fit_level"),
  transferStatus: varchar("transfer_status", { length: 64 }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true })
}, (table) => ({
  callSidIdx: uniqueIndex("voice_intake_sessions_call_sid_idx").on(table.callSid)
}));

export const messageEvents = app.table("message_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  channel: messageChannelEnum("channel").notNull(),
  direction: varchar("direction", { length: 16 }).notNull(),
  body: text("body").notNull(),
  templateKey: varchar("template_key", { length: 120 }),
  providerMessageId: varchar("provider_message_id", { length: 128 }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }).notNull(),
  actorId: uuid("actor_id").references(() => users.id)
});

export const formSubmissions = app.table("form_submissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  rawPayload: jsonb("raw_payload").notNull(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow()
});

export const attributionTouches = app.table("attribution_touches", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  sourceName: varchar("source_name", { length: 160 }).notNull(),
  sourceChannel: varchar("source_channel", { length: 80 }).notNull(),
  campaign: varchar("campaign", { length: 160 }),
  keyword: varchar("keyword", { length: 160 }),
  landingPage: varchar("landing_page", { length: 255 }),
  touchedAt: timestamp("touched_at", { withTimezone: true }).notNull()
});

export const intakeAssignments = app.table("intake_assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  assignedUserId: uuid("assigned_user_id").references(() => users.id).notNull(),
  assignedByUserId: uuid("assigned_by_user_id").references(() => users.id),
  assignmentReason: text("assignment_reason").notNull(),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull()
});

export const triageAssessments = app.table("triage_assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  category: triageCategoryEnum("category").notNull(),
  urgencyScore: integer("urgency_score").notNull(),
  qualificationScore: integer("qualification_score").notNull(),
  statuteConcern: boolean("statute_concern").notNull(),
  factors: jsonb("factors").notNull(),
  summary: text("summary").notNull(),
  reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true })
});

export const appointments = app.table("appointments", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  bookingChannel: varchar("booking_channel", { length: 32 }).notNull(),
  calendarProvider: varchar("calendar_provider", { length: 32 }).notNull(),
  providerEventId: varchar("provider_event_id", { length: 128 }),
  externalUrl: varchar("external_url", { length: 255 }),
  status: varchar("status", { length: 32 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  leadStartIdx: uniqueIndex("appointments_lead_start_idx").on(table.leadId, table.startsAt)
}));

export const intakePackets = secureIntake.table("intake_packets", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  status: intakePacketStatusEnum("status").notNull().default("draft"),
  packetVersion: varchar("packet_version", { length: 32 }).notNull(),
  createdByUserId: uuid("created_by_user_id").references(() => users.id),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const documents = secureIntake.table("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  intakePacketId: uuid("intake_packet_id").references(() => intakePackets.id),
  documentRequestId: uuid("document_request_id").references((): AnyPgColumn => documentRequests.id),
  storageBucket: varchar("storage_bucket", { length: 120 }).notNull(),
  storageKey: varchar("storage_key", { length: 255 }).notNull(),
  documentKind: varchar("document_kind", { length: 64 }).notNull(),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  contentType: varchar("content_type", { length: 120 }).notNull(),
  status: documentStatusEnum("status").notNull().default("upload_granted"),
  uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id),
  uploadGrantedAt: timestamp("upload_granted_at", { withTimezone: true }).notNull().defaultNow(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  storageKeyIdx: uniqueIndex("documents_storage_key_idx").on(table.storageKey)
}));

export const documentRequests = secureIntake.table("document_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  intakePacketId: uuid("intake_packet_id").references(() => intakePackets.id).notNull(),
  documentKind: varchar("document_kind", { length: 64 }).notNull(),
  title: varchar("title", { length: 180 }).notNull(),
  instructions: text("instructions"),
  required: boolean("required").notNull().default(true),
  status: documentRequestStatusEnum("status").notNull().default("requested"),
  requestedByUserId: uuid("requested_by_user_id").references(() => users.id),
  linkedDocumentId: uuid("linked_document_id").references((): AnyPgColumn => documents.id),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  uploadGrantedAt: timestamp("upload_granted_at", { withTimezone: true }),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  fulfilledAt: timestamp("fulfilled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const signatures = secureIntake.table("signatures", {
  id: uuid("id").primaryKey().defaultRandom(),
  intakePacketId: uuid("intake_packet_id").references(() => intakePackets.id).notNull(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id).notNull(),
  provider: varchar("provider", { length: 64 }).notNull(),
  providerPacketId: varchar("provider_packet_id", { length: 128 }).notNull(),
  signingUrl: varchar("signing_url", { length: 255 }),
  status: signatureStatusEnum("status").notNull().default("prepared"),
  preparedByUserId: uuid("prepared_by_user_id").references(() => users.id),
  preparedAt: timestamp("prepared_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  signedAt: timestamp("signed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  providerPacketIdIdx: uniqueIndex("signatures_provider_packet_id_idx").on(table.providerPacketId)
}));

export const tasks = app.table("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  title: varchar("title", { length: 180 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  priority: varchar("priority", { length: 16 }).notNull(),
  assigneeUserId: uuid("assignee_user_id").references(() => users.id),
  dueAt: timestamp("due_at", { withTimezone: true })
});

export const workflowRuns = app.table("workflow_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  workflowKey: varchar("workflow_key", { length: 64 }).notNull(),
  status: workflowStatusEnum("status").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true })
}, (table) => ({
  idempotencyIdx: uniqueIndex("workflow_runs_idempotency_idx").on(table.idempotencyKey)
}));

export const workflowEvents = app.table("workflow_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").references(() => leads.id).notNull(),
  runId: uuid("run_id").references(() => workflowRuns.id).notNull(),
  action: varchar("action", { length: 120 }).notNull(),
  previousStatus: leadStatusEnum("previous_status"),
  nextStatus: leadStatusEnum("next_status").notNull(),
  actorType: varchar("actor_type", { length: 32 }).notNull(),
  actorId: uuid("actor_id").references(() => users.id),
  reason: text("reason").notNull(),
  metadata: jsonb("metadata").notNull().default({}),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow()
});

export const auditEvents = audit.table("audit_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  category: varchar("category", { length: 32 }).notNull(),
  action: varchar("action", { length: 120 }).notNull(),
  entityType: varchar("entity_type", { length: 64 }).notNull(),
  entityId: varchar("entity_id", { length: 128 }).notNull(),
  actorType: varchar("actor_type", { length: 32 }).notNull(),
  actorId: uuid("actor_id").references(() => users.id),
  actorLabel: varchar("actor_label", { length: 120 }),
  requestId: varchar("request_id", { length: 128 }).notNull(),
  correlationId: varchar("correlation_id", { length: 128 }).notNull(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id),
  ipAddress: varchar("ip_address", { length: 64 }),
  userAgent: varchar("user_agent", { length: 255 }),
  changes: jsonb("changes").notNull().default({}),
  metadata: jsonb("metadata").notNull().default({}),
  previousHash: varchar("previous_hash", { length: 128 }),
  hash: varchar("hash", { length: 128 }).notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow()
});

export const incidents = app.table("incidents", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  severity: varchar("severity", { length: 16 }).notNull(),
  title: varchar("title", { length: 180 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  details: text("details").notNull(),
  openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true })
});

export const adminSettings = app.table("admin_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id),
  ringTimeoutSeconds: integer("ring_timeout_seconds").notNull(),
  missedCallThresholdSeconds: integer("missed_call_threshold_seconds").notNull(),
  quietHoursStartHour: integer("quiet_hours_start_hour").notNull(),
  quietHoursEndHour: integer("quiet_hours_end_hour").notNull(),
  officeHoursTimeZone: varchar("office_hours_time_zone", { length: 64 }).notNull(),
  officeHoursWeekdaysStart: varchar("office_hours_weekdays_start", { length: 5 }).notNull(),
  officeHoursWeekdaysEnd: varchar("office_hours_weekdays_end", { length: 5 }).notNull(),
  afterHoursAcknowledgementSms: text("after_hours_acknowledgement_sms").notNull(),
  acknowledgementEmailSubject: varchar("acknowledgement_email_subject", { length: 180 }).notNull(),
  acknowledgementEmailBody: text("acknowledgement_email_body").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  organizationIdx: uniqueIndex("admin_settings_organization_idx").on(table.organizationId)
}));

export const featureFlags = app.table("feature_flags", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id),
  key: varchar("key", { length: 120 }).notNull(),
  enabled: boolean("enabled").notNull().default(false),
  description: text("description").notNull()
});

export const outboundTemplates = app.table("outbound_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  key: varchar("key", { length: 120 }).notNull(),
  channel: messageChannelEnum("channel").notNull(),
  subject: varchar("subject", { length: 180 }),
  body: text("body").notNull(),
  quietHoursSafe: boolean("quiet_hours_safe").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const webhookDeliveries = app.table("webhook_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  officeId: uuid("office_id").references(() => offices.id),
  provider: varchar("provider", { length: 64 }).notNull(),
  eventType: varchar("event_type", { length: 120 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 180 }).notNull(),
  requestBody: jsonb("request_body").notNull(),
  signatureValid: boolean("signature_valid").notNull().default(false),
  deliveryStatus: varchar("delivery_status", { length: 32 }).notNull(),
  errorMessage: text("error_message"),
  replayCount: integer("replay_count").notNull().default(0),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  idempotencyIdx: uniqueIndex("webhook_deliveries_idempotency_idx").on(table.idempotencyKey)
}));
