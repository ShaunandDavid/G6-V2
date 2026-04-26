import { beforeEach, describe, expect, it } from "vitest";
import { defaultAdminSettings } from "@xenteck/core";
import { readRuntimeSnapshot, resetRuntimeSnapshot } from "@xenteck/db";
import { createTwilioRequestSignature } from "@xenteck/integrations";
import { shouldOfferLiveTransfer } from "@xenteck/workflows";
import {
  handleVoiceInboundRequest,
  handleVoiceIntakeStepRequest,
  handleVoiceStatusCallbackRequest
} from "../apps/web/lib/voice-intake";

const baseUrl = "http://voice.test";
const authToken = "twilio-test-auth-token";

function configureVoiceEnv() {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/pisheild";
  process.env.SECURE_INTAKE_DATABASE_URL = process.env.DATABASE_URL;
  process.env.SESSION_SECRET = "s".repeat(32);
  process.env.ENCRYPTION_KEY = "e".repeat(32);
  process.env.AUDIT_SIGNING_KEY = "a".repeat(32);
  process.env.APP_BASE_URL = baseUrl;
  process.env.TWILIO_PUBLIC_WEBHOOK_BASE_URL = baseUrl;
  process.env.TWILIO_AUTH_TOKEN = authToken;
  process.env.VOICE_INTAKE_TENANT_KEY = "shield-demo";
  process.env.VOICE_INTAKE_OFFICE_KEY = "atlanta-intake";
  process.env.VOICE_INTAKE_TRANSFER_ENABLED = "false";
  process.env.VOICE_INTAKE_DEFAULT_STATE = "GA";
  process.env.SMS_PROVIDER = "local";
  process.env.EMAIL_PROVIDER = "local";
  process.env.DEMO_MODE = "true";
  process.env.SECURE_INTAKE_BUCKET = "secure-intake-local";
  process.env.SECURE_INTAKE_SIGNING_SECRET = "secure-signing-secret-1234567890";
  process.env.NEXT_PUBLIC_APP_NAME = "XenTeck Shield PI";
  process.env.DEFAULT_TIMEZONE = "America/New_York";
}

function signedRequest(path: string, params: Record<string, string>, signatureOverride?: string) {
  const url = `${baseUrl}${path}`;
  const body = new URLSearchParams(params).toString();
  const signature = signatureOverride ?? createTwilioRequestSignature({ authToken, url, params });
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-twilio-signature": signature
    },
    body
  });
}

async function postStep(sessionId: string, step: string, speechResult: string) {
  return handleVoiceIntakeStepRequest(
    signedRequest(`/api/voice/intake?sessionId=${encodeURIComponent(sessionId)}&step=${step}`, {
      CallSid: "CA-VOICE-INTAKE-1",
      SpeechResult: speechResult,
      Confidence: "0.91"
    })
  );
}

beforeEach(async () => {
  configureVoiceEnv();
  await resetRuntimeSnapshot();
});

describe("Twilio voice intake front door", () => {
  it("rejects inbound voice requests with an invalid Twilio signature", async () => {
    const response = await handleVoiceInboundRequest(
      signedRequest(
        "/api/voice/inbound",
        { CallSid: "CA-BAD-SIGNATURE", From: "+14045550199", To: "+14045550000" },
        "bad-signature"
      )
    );

    expect(response.status).toBe(403);
    await expect(response.text()).resolves.toContain("Invalid Twilio signature");
  });

  it("returns TwiML Gather and persists the initial voice session", async () => {
    const response = await handleVoiceInboundRequest(
      signedRequest("/api/voice/inbound", {
        CallSid: "CA-VOICE-INTAKE-1",
        From: "+14045550199",
        To: "+14045550000"
      })
    );
    const body = await response.text();
    const snapshot = await readRuntimeSnapshot();

    expect(response.status).toBe(200);
    expect(body).toContain("<Gather");
    expect(body).toContain("immediate danger or need emergency medical help right now");
    expect(snapshot.voiceIntakeSessions).toHaveLength(1);
    expect(snapshot.voiceIntakeSessions[0]?.callSid).toBe("CA-VOICE-INTAKE-1");
    expect(snapshot.webhookDeliveries.some((delivery) => delivery.eventType === "voice.inbound")).toBe(true);
    expect(snapshot.auditEnvelopes.some((event) => event.action === "twilio.voice.inbound.accepted")).toBe(true);
  });

  it("stops normal intake and audits an emergency redirect", async () => {
    await handleVoiceInboundRequest(
      signedRequest("/api/voice/inbound", {
        CallSid: "CA-VOICE-EMERGENCY-1",
        From: "+14045550197",
        To: "+14045550000"
      })
    );
    const initial = await readRuntimeSnapshot();
    const sessionId = initial.voiceIntakeSessions[0]?.id;
    expect(sessionId).toBeTruthy();

    const response = await postStep(
      sessionId!,
      "emergency_check",
      "Yes, I am having trouble breathing and need an ambulance right now"
    );
    const body = await response.text();
    const snapshot = await readRuntimeSnapshot();
    const session = snapshot.voiceIntakeSessions.find((item) => item.id === sessionId);

    expect(body).toContain("call 911 immediately");
    expect(session?.status).toBe("emergency_redirected");
    expect(session?.decisionOutcome).toBe("emergency_redirect");
    expect(session?.handoffSummary).toContain("Intake status: intentionally stopped");
    expect(snapshot.leads).toHaveLength(initial.leads.length);
    expect(snapshot.messageEvents.some((event) => event.templateKey === "voice_intake_emergency_redirect")).toBe(true);
    expect(snapshot.auditEnvelopes.some((event) => event.action === "voice_intake.emergency_redirect")).toBe(true);
  });

  it("progresses intake, creates the lead handoff, and triggers SMS follow-up", async () => {
    await handleVoiceInboundRequest(
      signedRequest("/api/voice/inbound", {
        CallSid: "CA-VOICE-INTAKE-1",
        From: "+14045550199",
        To: "+14045550000"
      })
    );
    const initial = await readRuntimeSnapshot();
    const sessionId = initial.voiceIntakeSessions[0]?.id;
    expect(sessionId).toBeTruthy();

    const answers = [
      ["emergency_check", "No, I do not need emergency help right now"],
      ["full_name", "Maria Lane"],
      ["incident_type", "I was rear ended in a car crash"],
      ["incident_date", "April fifteenth"],
      ["incident_location", "near Main Street in Atlanta"],
      ["injury", "My neck and back hurt and I went to the emergency room"],
      ["treatment", "Yes I went to the hospital"],
      ["police_report", "Yes"],
      ["attorney_involved", "No"],
      ["best_callback_time", "Any time this afternoon"],
      ["sms_consent", "Yes"],
      ["confirm", "I am worried because the insurance company already called me"]
    ] as const;

    for (const [step, answer] of answers) {
      await postStep(sessionId!, step, answer);
    }

    const snapshot = await readRuntimeSnapshot();
    const lead = snapshot.leads.find((item) => item.phone === "+14045550199");
    const session = snapshot.voiceIntakeSessions.find((item) => item.id === sessionId);

    expect(lead?.firstName).toBe("Maria");
    expect(lead?.status).toBe("acknowledged");
    expect(lead?.qualificationCategory).toBe("urgent_review");
    expect(session?.status).toBe("completed");
    expect(session?.handoffSummary).toContain("Recommended next action");
    expect(snapshot.workflowRuns.some((run) => run.workflowKey === "voice_intake" && run.status === "completed")).toBe(true);
    expect(snapshot.workflowEvents.some((event) => event.action === "lead.voice_intake.completed")).toBe(true);
    expect(snapshot.messageEvents.some((event) => event.templateKey === "voice_intake_staff_handoff")).toBe(true);
    expect(snapshot.messageEvents.some((event) => event.templateKey === "voice_intake_ack_sms")).toBe(true);
    expect(snapshot.auditEnvelopes.some((event) => event.action === "voice_intake.session.completed")).toBe(true);
  });

  it("persists Twilio status callbacks against the voice session", async () => {
    await handleVoiceInboundRequest(
      signedRequest("/api/voice/inbound", {
        CallSid: "CA-VOICE-STATUS-1",
        From: "+14045550198",
        To: "+14045550000"
      })
    );

    const response = await handleVoiceStatusCallbackRequest(
      signedRequest("/api/voice/status", {
        CallSid: "CA-VOICE-STATUS-1",
        CallStatus: "completed",
        CallDuration: "61"
      })
    );
    const snapshot = await readRuntimeSnapshot();

    expect(response.status).toBe(204);
    expect(snapshot.calls.some((call) => call.callSid === "CA-VOICE-STATUS-1" && call.durationSeconds === 61)).toBe(true);
    expect(snapshot.webhookDeliveries.some((delivery) => delivery.eventType === "voice.status_callback")).toBe(true);
  });

  it("uses deterministic business-hours routing for live transfer decisions", () => {
    expect(
      shouldOfferLiveTransfer({
        settings: defaultAdminSettings,
        now: new Date("2026-04-16T15:00:00.000Z"),
        transferEnabled: true,
        transferPhone: "+14045550001"
      })
    ).toBe(true);
    expect(
      shouldOfferLiveTransfer({
        settings: defaultAdminSettings,
        now: new Date("2026-04-19T02:00:00.000Z"),
        transferEnabled: true,
        transferPhone: "+14045550001"
      })
    ).toBe(false);
  });
});
