import { beforeEach, describe, expect, it } from "vitest";
import { readRuntimeSnapshot, resetRuntimeSnapshot } from "@xenteck/db";
import {
  completeRealtimePiIntake,
  handleOpenAIRealtimeIncomingCall,
  openAIRealtimeIncomingCallEventSchema,
  recordRealtimeEmergencyRedirect,
  type OpenAIRealtimeAcceptPayload,
  type OpenAIRealtimeApi,
} from "../apps/voice/src/realtime";

type FakeRealtimeApi = OpenAIRealtimeApi & {
  accepted: Array<{ callId: string; payload: OpenAIRealtimeAcceptPayload }>;
  rejected: Array<{ callId: string; statusCode?: number }>;
  sidebands: Array<{
    callId: string;
    sessionId: string;
    organizationId: string;
    officeId: string;
  }>;
};

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/pisheild",
  SECURE_INTAKE_DATABASE_URL:
    "postgresql://postgres:postgres@localhost:5432/pisheild",
  SESSION_SECRET: "s".repeat(32),
  ENCRYPTION_KEY: "e".repeat(32),
  AUDIT_SIGNING_KEY: "a".repeat(32),
  APP_BASE_URL: "http://localhost:3000",
  VOICE_INTAKE_TENANT_KEY: "shield-demo",
  VOICE_INTAKE_OFFICE_KEY: "atlanta-intake",
  VOICE_INTAKE_DEFAULT_STATE: "GA",
  SMS_PROVIDER: "local",
  EMAIL_PROVIDER: "local",
  VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL: "intake-team@example.com",
  DEMO_MODE: "true",
  SECURE_INTAKE_BUCKET: "secure-intake-local",
  SECURE_INTAKE_SIGNING_SECRET: "secure-signing-secret-1234567890",
  NEXT_PUBLIC_APP_NAME: "XenTeck Shield PI",
  DEFAULT_TIMEZONE: "America/New_York",
  OPENAI_API_KEY: "sk-test-openai",
  OPENAI_WEBHOOK_SECRET: "whsec_test",
  OPENAI_REALTIME_MODEL: "gpt-realtime",
  OPENAI_REALTIME_SIP_ENABLED: "true",
  OPENAI_REALTIME_SIDEBAND_ENABLED: "true",
  VOICE_RELAY_PORT: "8787",
};

function configureRealtimeEnv(overrides: Record<string, string> = {}) {
  for (const [key, value] of Object.entries({ ...baseEnv, ...overrides })) {
    process.env[key] = value;
  }
}

function createFakeApi(): FakeRealtimeApi {
  const api: FakeRealtimeApi = {
    accepted: [],
    rejected: [],
    sidebands: [],
    async acceptCall(callId, payload) {
      api.accepted.push({ callId, payload });
    },
    async rejectCall(callId, statusCode) {
      api.rejected.push({ callId, statusCode });
    },
    connectSideband(callId, context) {
      api.sidebands.push({ callId, ...context });
    },
  };
  return api;
}

function incomingCallEvent(callId = "rtc_pi_123") {
  return openAIRealtimeIncomingCallEventSchema.parse({
    id: `evt_${callId}`,
    type: "realtime.call.incoming",
    data: {
      call_id: callId,
      sip_headers: [
        { name: "From", value: "sip:+14045550199@twilio.example" },
        { name: "To", value: "sip:+14045550000@sip.api.openai.com" },
      ],
    },
  });
}

beforeEach(async () => {
  configureRealtimeEnv();
  await resetRuntimeSnapshot();
});

describe("OpenAI Realtime SIP voice controller", () => {
  it("accepts a tenant-scoped incoming SIP call and stores webhook, session, and audit records", async () => {
    const api = createFakeApi();

    const result = await handleOpenAIRealtimeIncomingCall({
      event: incomingCallEvent(),
      api,
    });

    const snapshot = await readRuntimeSnapshot();

    expect(result.accepted).toBe(true);
    expect(result.callId).toBe("rtc_pi_123");
    expect(api.accepted).toHaveLength(1);
    expect(api.accepted[0]?.payload.model).toBe("gpt-realtime");
    expect(api.accepted[0]?.payload.instructions).toContain("immediate danger or need emergency medical help right now");
    expect(api.accepted[0]?.payload.tools[0]?.name).toBe("complete_pi_intake");
    expect(api.accepted[0]?.payload.tools.some((tool) => tool.name === "record_emergency_redirect")).toBe(true);
    expect(api.sidebands[0]?.callId).toBe("rtc_pi_123");
    expect(snapshot.voiceIntakeSessions[0]?.callSid).toBe("rtc_pi_123");
    expect(snapshot.voiceIntakeSessions[0]?.fromPhone).toBe("+14045550199");
    expect(
      snapshot.webhookDeliveries.some(
        (delivery) => delivery.provider === "openai_realtime",
      ),
    ).toBe(true);
    expect(
      snapshot.auditEnvelopes.some(
        (event) => event.action === "openai.realtime.call.accepted",
      ),
    ).toBe(true);
  });

  it("rejects inbound SIP calls safely when Realtime SIP is disabled", async () => {
    configureRealtimeEnv({ OPENAI_REALTIME_SIP_ENABLED: "false" });
    const api = createFakeApi();

    const result = await handleOpenAIRealtimeIncomingCall({
      event: incomingCallEvent("rtc_disabled_123"),
      api,
    });

    const snapshot = await readRuntimeSnapshot();

    expect(result.accepted).toBe(false);
    expect(result.rejectedReason).toBe("openai_realtime_sip_disabled");
    expect(api.rejected).toEqual([
      { callId: "rtc_disabled_123", statusCode: 486 },
    ]);
    expect(api.accepted).toHaveLength(0);
    expect(
      snapshot.voiceIntakeSessions.some(
        (session) => session.callSid === "rtc_disabled_123",
      ),
    ).toBe(false);
    expect(
      snapshot.webhookDeliveries.some(
        (delivery) =>
          delivery.provider === "openai_realtime" &&
          delivery.deliveryStatus === "rejected",
      ),
    ).toBe(true);
    expect(
      snapshot.auditEnvelopes.some(
        (event) => event.action === "openai.realtime.call.rejected",
      ),
    ).toBe(true);
  });

  it("turns a completed Realtime tool call into lead, triage, workflow, handoff, SMS, and audit records", async () => {
    const api = createFakeApi();
    await handleOpenAIRealtimeIncomingCall({
      event: incomingCallEvent("rtc_complete_123"),
      api,
      connectSideband: false,
    });

    const result = await completeRealtimePiIntake({
      callId: "rtc_complete_123",
      arguments: {
        callerFullName: "Maria Lane",
        callbackNumber: "+14045550199",
        incidentType: "rear-end auto accident",
        incidentDate: "2026-04-15",
        incidentLocation: "Main Street in Atlanta",
        injuryDescription: "Neck and back pain after the crash",
        treatmentStarted: true,
        policeReportExists: true,
        attorneyInvolved: false,
        urgencyLevel: "high",
        shortFreeformSummary:
          "Caller says the other driver hit her from behind and insurance has already called.",
        bestCallbackTime: "this afternoon",
        consentToSms: true,
        confidence: 0.9,
      },
    });

    const snapshot = await readRuntimeSnapshot();
    const lead = snapshot.leads.find((item) => item.id === result.leadId);
    const session = snapshot.voiceIntakeSessions.find(
      (item) => item.callSid === "rtc_complete_123",
    );

    expect(result.ok).toBe(true);
    expect(lead?.firstName).toBe("Maria");
    expect(lead?.status).toBe("acknowledged");
    expect(lead?.sourceName).toBe("OpenAI Realtime SIP");
    expect(session?.status).toBe("completed");
    expect(session?.handoffSummary).toContain("Recommended next action");
    expect(
      snapshot.calls.some(
        (call) =>
          call.callSid === "rtc_complete_123" &&
          call.transcriptReference === "openai-realtime://rtc_complete_123",
      ),
    ).toBe(true);
    expect(
      snapshot.triageAssessments.some(
        (triage) =>
          triage.leadId === result.leadId &&
          triage.category === "urgent_review",
      ),
    ).toBe(true);
    expect(
      snapshot.workflowRuns.some(
        (run) =>
          run.workflowKey === "voice_intake" && run.status === "completed",
      ),
    ).toBe(true);
    expect(
      snapshot.workflowEvents.some(
        (event) => event.action === "lead.voice.realtime_intake_completed",
      ),
    ).toBe(true);
    expect(
      snapshot.messageEvents.some(
        (event) => event.templateKey === "openai_realtime_voice_handoff",
      ),
    ).toBe(true);
    expect(
      snapshot.messageEvents.some(
        (event) => event.templateKey === "openai_realtime_voice_ack",
      ),
    ).toBe(true);
    expect(
      snapshot.auditEnvelopes.some(
        (event) => event.action === "lead.voice.realtime_handoff_created",
      ),
    ).toBe(true);
    expect(
      snapshot.auditEnvelopes.some(
        (event) => event.action === "lead.message.sms.sent",
      ),
    ).toBe(true);
  });


  it("records emergency redirects without completing normal legal intake", async () => {
    const api = createFakeApi();
    await handleOpenAIRealtimeIncomingCall({
      event: incomingCallEvent("rtc_emergency_123"),
      api,
      connectSideband: false,
    });

    const beforeRedirect = await readRuntimeSnapshot();

    const result = await recordRealtimeEmergencyRedirect({
      callId: "rtc_emergency_123",
      arguments: {
        emergencyReason: "Caller said they are having trouble breathing and need an ambulance right now.",
        confidence: 0.95,
      },
    });

    const snapshot = await readRuntimeSnapshot();
    const session = snapshot.voiceIntakeSessions.find(
      (item) => item.callSid === "rtc_emergency_123",
    );

    expect(result.ok).toBe(true);
    expect(result.kind).toBe("emergency_redirect");
    expect(session?.status).toBe("emergency_redirected");
    expect(session?.decisionOutcome).toBe("emergency_redirect");
    expect(session?.handoffSummary).toContain("Intake status: intentionally stopped");
    expect(snapshot.leads).toHaveLength(beforeRedirect.leads.length);
    expect(
      snapshot.messageEvents.some(
        (event) => event.templateKey === "openai_realtime_emergency_redirect",
      ),
    ).toBe(true);
    expect(
      snapshot.auditEnvelopes.some(
        (event) => event.action === "voice_intake.emergency_redirect",
      ),
    ).toBe(true);
  });
});
