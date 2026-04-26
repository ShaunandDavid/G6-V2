import { Buffer } from "node:buffer";
import { IntegrationProviderError } from "./errors";
import type { SmsProvider, VoiceProvider } from "./types";

type TwilioConfig = {
  accountSid: string;
  authToken: string;
  apiBaseUrl?: string;
};

function createTwilioAuthorizationHeader(config: TwilioConfig): string {
  return `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`;
}

function parseTwilioErrorBody(body: unknown): string {
  if (body && typeof body === "object") {
    const message =
      "message" in body && typeof body.message === "string"
        ? body.message
        : "Twilio request failed";
    const code =
      "code" in body && typeof body.code === "number" ? ` (code ${body.code})` : "";
    return `${message}${code}`;
  }

  return "Twilio request failed";
}

function encodeTwilioBody(fields: Record<string, string>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    params.set(key, value);
  }
  return params.toString();
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export class TwilioSmsProvider implements SmsProvider {
  readonly providerName = "twilio_sms";

  constructor(
    private readonly config: TwilioConfig & {
      fromPhone: string;
    }
  ) {}

  async send(input: { to: string; body: string }): Promise<{ providerMessageId: string }> {
    const response = await fetch(
      `${this.config.apiBaseUrl ?? "https://api.twilio.com"}/2010-04-01/Accounts/${this.config.accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          authorization: createTwilioAuthorizationHeader(this.config),
          "content-type": "application/x-www-form-urlencoded"
        },
        body: encodeTwilioBody({
          To: input.to,
          From: this.config.fromPhone,
          Body: input.body
        })
      }
    );

    const data = (await response.json().catch(() => null)) as
      | { sid?: string; message?: string; code?: number }
      | null;

    if (!response.ok || !data?.sid) {
      throw new IntegrationProviderError({
        provider: this.providerName,
        operation: "send_sms",
        message: parseTwilioErrorBody(data),
        statusCode: response.status,
        ...(data ? { details: data as Record<string, unknown> } : {})
      });
    }

    return { providerMessageId: data.sid };
  }
}

export class TwilioVoiceProvider implements VoiceProvider {
  readonly providerName = "twilio_voice";

  constructor(
    private readonly config: TwilioConfig & {
      fromPhone: string;
      statusCallbackUrl?: string;
    }
  ) {}

  async acknowledgeMissedCall(input: {
    to: string;
    leadId: string;
    message: string;
  }): Promise<{ callId: string }> {
    const fields: Record<string, string> = {
      To: input.to,
      From: this.config.fromPhone,
      Twiml: `<Response><Say>${escapeXml(input.message)}</Say></Response>`
    };

    if (this.config.statusCallbackUrl) {
      fields.StatusCallback = this.config.statusCallbackUrl;
    }

    const response = await fetch(
      `${this.config.apiBaseUrl ?? "https://api.twilio.com"}/2010-04-01/Accounts/${this.config.accountSid}/Calls.json`,
      {
        method: "POST",
        headers: {
          authorization: createTwilioAuthorizationHeader(this.config),
          "content-type": "application/x-www-form-urlencoded"
        },
        body: encodeTwilioBody(fields)
      }
    );

    const data = (await response.json().catch(() => null)) as
      | { sid?: string; message?: string; code?: number }
      | null;

    if (!response.ok || !data?.sid) {
      throw new IntegrationProviderError({
        provider: this.providerName,
        operation: "create_voice_call",
        message: parseTwilioErrorBody(data),
        statusCode: response.status,
        ...(data ? { details: data as Record<string, unknown> } : {})
      });
    }

    return { callId: data.sid };
  }
}
