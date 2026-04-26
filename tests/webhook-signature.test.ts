import { describe, expect, it } from "vitest";
import {
  createTwilioRequestSignature,
  signWebhookPayload,
  verifyTwilioFormRequest,
  verifyWebhookSignature
} from "@xenteck/integrations";

describe("webhook signatures", () => {
  it("verifies a correctly signed payload", () => {
    const body = JSON.stringify({ hello: "world" });
    const timestamp = "1711111111";
    const secret = "top-secret";
    const signature = signWebhookPayload(secret, body, timestamp);

    expect(verifyWebhookSignature({ secret, body, timestamp, signature })).toBe(true);
  });

  it("rejects a tampered payload", () => {
    expect(
      verifyWebhookSignature({
        secret: "top-secret",
        body: "{}",
        timestamp: "1711111111",
        signature: "bad-signature"
      }),
    ).toBe(false);
  });

  it("verifies Twilio form-encoded webhook signatures", () => {
    const authToken = "twilio-auth-token";
    const url = "https://voice.example.com/api/voice/inbound";
    const params = {
      CallSid: "CA123",
      From: "+14045550199",
      To: "+14045550000"
    };
    const body = new URLSearchParams(params).toString();
    const signature = createTwilioRequestSignature({ authToken, url, params });

    expect(verifyTwilioFormRequest({ authToken, url, body, signature })).toBe(true);
    expect(verifyTwilioFormRequest({ authToken, url, body: `${body}&Extra=tampered`, signature })).toBe(false);
  });
});
