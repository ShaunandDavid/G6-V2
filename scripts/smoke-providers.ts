import {
  authenticatedSessionSchema,
  type AuthenticatedSession
} from "@xenteck/auth";
import { getAppEnv } from "@xenteck/config";
import {
  buildLeadRecord,
  demoIds,
  demoPublicContext,
  generateId,
  workflowRunSchema,
  type PublicLeadIntakeInput
} from "@xenteck/core";
import {
  closeDbConnections,
  createDbClient,
  createDrizzleRepositories
} from "@xenteck/db";
import {
  bookPublicAppointment,
  createSecureIntakeDocumentRequest,
  createSecureIntakePacket,
  createSecureUploadGrant,
  markDocumentRequestUploaded,
  prepareSecureIntakeSignaturePacket
} from "../apps/web/lib/platform";
import { processFollowUpJob } from "../apps/worker/src/index";

type ProviderKey = "sms" | "voice" | "email" | "storage" | "calendar" | "esign";

function getRequestedProviders(): ProviderKey[] {
  const argument = process.argv.find((value) => value.startsWith("--providers="));
  const rawValue = argument?.split("=")[1] ?? "sms,voice,email,storage,calendar,esign";
  return rawValue
    .split(",")
    .map((value) => value.trim())
    .filter((value): value is ProviderKey =>
      ["sms", "voice", "email", "storage", "calendar", "esign"].includes(value)
    );
}

function buildManagerSession(): AuthenticatedSession {
  return authenticatedSessionSchema.parse({
    sessionId: generateId("sess"),
    userId: demoIds.intakeManagerUserId,
    email: "intake.manager@example.com",
    firstName: "Taylor",
    lastName: "West",
    organizationId: demoIds.organizationId,
    officeId: demoIds.officeId,
    roles: ["intake_manager"],
    mfaRequired: false,
    mfaSatisfied: true,
    expiresAt: new Date(Date.now() + 60 * 60_000).toISOString()
  });
}

function requireSetting(value: string | undefined, message: string): string {
  if (!value) {
    throw new Error(message);
  }

  return value;
}

async function createQualifiedSmokeLead(input: {
  email: string;
  phone: string;
}) {
  const env = getAppEnv();
  const db = createDbClient(env.DATABASE_URL);
  const repositories = createDrizzleRepositories(db);
  const lead = buildLeadRecord({
    organizationId: demoIds.organizationId,
    officeId: demoIds.officeId,
    firstName: "Smoke",
    lastName: "Lead",
    phone: input.phone,
    email: input.email,
    preferredLanguage: "en",
    accidentDate: "2026-03-23",
    accidentType: "motor_vehicle",
    jurisdictionState: "GA",
    injurySeverity: "serious",
    treatmentStatus: "ongoing",
    liabilityClarity: "clear",
    insuranceKnowledge: "partial",
    representationStatus: "unrepresented",
    statuteConcern: false,
    incidentSummary:
      "Smoke-test lead created to verify live provider handoffs inside XenTeck Shield PI.",
    consentToText: false,
    consentToEmail: false,
    sourceChannel: "manual",
    sourceName: "Provider Smoke Test",
    landingPage: `${env.APP_BASE_URL}/intake/${demoPublicContext.tenantKey}`
  } satisfies PublicLeadIntakeInput);

  const created = await repositories.leads.createFromIntake({
    lead,
    rawPayload: {
      smokeTest: true
    }
  });

  return repositories.leads.update({
    ...created,
    status: "qualified",
    qualificationCategory: "likely_qualified",
    updatedAt: new Date().toISOString()
  });
}

async function smokeMessaging(provider: ProviderKey, input: {
  to: string;
  leadId: string;
}) {
  const env = getAppEnv();
  const db = createDbClient(env.DATABASE_URL);
  const repositories = createDrizzleRepositories(db);
  const workflowRun = await repositories.workflowRuns.create(
    workflowRunSchema.parse({
      id: generateId("wf_run"),
      leadId: input.leadId,
      workflowKey: "follow_up_day_zero",
      status: "pending",
      idempotencyKey: `provider_smoke:${provider}:${input.leadId}:${Date.now()}`,
      startedAt: new Date().toISOString()
    })
  );

  const channel = provider === "email" ? "email" : provider === "voice" ? "voice" : "sms";
  const subject = provider === "email" ? "Shield PI provider smoke test" : undefined;
  await processFollowUpJob({
    kind: "day_zero_follow_up",
    organizationId: demoIds.organizationId,
    officeId: demoIds.officeId,
    leadId: input.leadId,
    workflowRunId: workflowRun.id,
    workflowKey: "follow_up_day_zero",
    channel,
    to: input.to,
    body:
      provider === "voice"
        ? "This is a XenTeck Shield PI launch smoke test for missed-call recovery voice."
        : "This is a XenTeck Shield PI launch smoke test.",
    ...(subject ? { subject } : {}),
    templateKey: `provider_smoke_${provider}`,
    queuedAt: new Date().toISOString(),
    stopIfStatusIn: ["archived"]
  });

  return workflowRun.id;
}

async function smokeStorageAndPacket(input: {
  leadId: string;
  session: AuthenticatedSession;
}) {
  const packetResult = await createSecureIntakePacket(
    {
      leadId: input.leadId
    },
    input.session
  );
  const documentRequestResult = await createSecureIntakeDocumentRequest(
    {
      leadId: input.leadId,
      intakePacketId: packetResult.packet.id,
      documentKind: "provider_smoke_packet",
      title: "Provider smoke intake packet",
      instructions: "Upload the provider smoke verification PDF."
    },
    input.session
  );
  const uploadGrant = await createSecureUploadGrant(
    {
      leadId: input.leadId,
      intakePacketId: packetResult.packet.id,
      documentRequestId: documentRequestResult.documentRequest.id,
      documentKind: "provider_smoke_packet",
      fileName: "provider-smoke.pdf",
      contentType: "application/pdf"
    },
    input.session
  );

  const uploadResponse = await fetch(uploadGrant.signedUploadUrl, {
    method: "PUT",
    headers: {
      "content-type": "application/pdf"
    },
    body: Buffer.from("%PDF-1.4\n% XenTeck Shield PI provider smoke test\n")
  });
  if (!uploadResponse.ok) {
    throw new Error(`Signed upload PUT failed with status ${uploadResponse.status}`);
  }

  await markDocumentRequestUploaded(
    {
      leadId: input.leadId,
      intakePacketId: packetResult.packet.id,
      documentRequestId: documentRequestResult.documentRequest.id
    },
    input.session
  );

  return {
    packetId: packetResult.packet.id,
    documentRequestId: documentRequestResult.documentRequest.id,
    objectKey: uploadGrant.objectKey
  };
}

async function smokeSignature(input: {
  leadId: string;
  packetId: string;
  session: AuthenticatedSession;
}) {
  const result = await prepareSecureIntakeSignaturePacket(
    {
      leadId: input.leadId,
      intakePacketId: input.packetId
    },
    input.session
  );
  return result.latestSignature?.providerPacketId ?? "missing_signature_packet_id";
}

async function smokeCalendar(input: {
  leadId: string;
}) {
  const result = await bookPublicAppointment({
    tenantKey: demoPublicContext.tenantKey,
    officeKey: demoPublicContext.officeKey,
    leadId: input.leadId,
    startsAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
    durationMinutes: 30
  });

  return result.appointment.id;
}

async function main() {
  const env = getAppEnv();
  if (env.DEMO_MODE) {
    throw new Error("Set DEMO_MODE=false before running provider smoke tests.");
  }

  const requestedProviders = getRequestedProviders();
  const requiresLiveLeadEmail = requestedProviders.some((provider) =>
    ["email", "calendar", "esign"].includes(provider)
  );
  const smokeEmail = requiresLiveLeadEmail
    ? requireSetting(
        env.PROVIDER_SMOKE_EMAIL_TO,
        "PROVIDER_SMOKE_EMAIL_TO is required for email, calendar, or e-sign smoke tests."
      )
    : env.PROVIDER_SMOKE_EMAIL_TO ?? "provider-smoke@example.com";
  const smokeLead = await createQualifiedSmokeLead({
    email: smokeEmail,
    phone: env.PROVIDER_SMOKE_SMS_TO ?? "+14045550199"
  });
  const session = buildManagerSession();
  const results: Record<string, string> = {};

  if (requestedProviders.includes("sms")) {
    if (env.SMS_PROVIDER === "local") {
      throw new Error("Set SMS_PROVIDER=twilio before running SMS smoke tests.");
    }
    results.smsWorkflowRunId = await smokeMessaging("sms", {
      to: requireSetting(env.PROVIDER_SMOKE_SMS_TO, "PROVIDER_SMOKE_SMS_TO is required."),
      leadId: smokeLead.id
    });
  }

  if (requestedProviders.includes("voice")) {
    if (env.VOICE_PROVIDER === "local") {
      throw new Error("Set VOICE_PROVIDER=twilio before running voice smoke tests.");
    }
    results.voiceWorkflowRunId = await smokeMessaging("voice", {
      to: requireSetting(env.PROVIDER_SMOKE_VOICE_TO, "PROVIDER_SMOKE_VOICE_TO is required."),
      leadId: smokeLead.id
    });
  }

  if (requestedProviders.includes("email")) {
    if (env.EMAIL_PROVIDER === "local") {
      throw new Error("Set EMAIL_PROVIDER=resend before running email smoke tests.");
    }
    results.emailWorkflowRunId = await smokeMessaging("email", {
      to: smokeEmail,
      leadId: smokeLead.id
    });
  }

  let packetContext: {
    packetId: string;
    documentRequestId: string;
    objectKey: string;
  } | null = null;

  if (requestedProviders.includes("storage") || requestedProviders.includes("esign")) {
    if (env.OBJECT_STORAGE_PROVIDER === "local") {
      throw new Error("Set OBJECT_STORAGE_PROVIDER=s3 before running storage smoke tests.");
    }

    packetContext = await smokeStorageAndPacket({
      leadId: smokeLead.id,
      session
    });
    results.storageObjectKey = packetContext.objectKey;
  }

  if (requestedProviders.includes("calendar")) {
    if (env.CALENDAR_PROVIDER === "local") {
      throw new Error("Set CALENDAR_PROVIDER=google before running calendar smoke tests.");
    }
    results.calendarAppointmentId = await smokeCalendar({
      leadId: smokeLead.id
    });
  }

  if (requestedProviders.includes("esign")) {
    if (env.ESIGN_PROVIDER === "local") {
      throw new Error("Set ESIGN_PROVIDER=dropbox_sign before running e-sign smoke tests.");
    }
    if (!packetContext) {
      throw new Error("Storage packet context was not created before the e-sign smoke step.");
    }

    results.signaturePacketId = await smokeSignature({
      leadId: smokeLead.id,
      packetId: packetContext.packetId,
      session
    });
  }

  console.log(
    JSON.stringify(
      {
        smokeLeadId: smokeLead.id,
        requestedProviders,
        results
      },
      null,
      2
    )
  );
}

main()
  .catch((error) => {
    console.error(
      error instanceof Error ? error.message : "Provider smoke test failed unexpectedly"
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDbConnections();
  });
