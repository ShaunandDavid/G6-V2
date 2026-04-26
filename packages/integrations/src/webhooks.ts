import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const signedWebhookPayloadSchema = z.object({
  timestamp: z.string().min(1),
  body: z.string().min(1),
  signature: z.string().min(1)
});

export function signWebhookPayload(secret: string, body: string, timestamp: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function verifyWebhookSignature(input: {
  secret: string;
  body: string;
  timestamp: string;
  signature: string;
}): boolean {
  return signWebhookPayload(input.secret, input.body, input.timestamp) === input.signature;
}

export function parseFormEncodedBody(body: string): Record<string, string> {
  const params = new URLSearchParams(body);
  const parsed: Record<string, string> = {};

  for (const [key, value] of params.entries()) {
    parsed[key] = value;
  }

  return parsed;
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function createTwilioRequestSignature(input: {
  authToken: string;
  url: string;
  params: Record<string, string>;
}): string {
  const sortedKeys = Object.keys(input.params).sort();
  const payload = sortedKeys.reduce(
    (accumulator, key) => `${accumulator}${key}${input.params[key] ?? ""}`,
    input.url
  );

  return createHmac("sha1", input.authToken).update(payload).digest("base64");
}

export function verifyTwilioFormRequest(input: {
  authToken: string;
  url: string;
  body: string;
  signature: string;
}): boolean {
  const expected = createTwilioRequestSignature({
    authToken: input.authToken,
    url: input.url,
    params: parseFormEncodedBody(input.body)
  });

  return safeEqual(expected, input.signature);
}

export function escapeTwiml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function twimlResponse(children: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${children.join("")}</Response>`;
}

export function twimlSay(message: string): string {
  return `<Say voice="Polly.Joanna-Neural">${escapeTwiml(message)}</Say>`;
}

export function twimlRedirect(url: string): string {
  return `<Redirect method="POST">${escapeTwiml(url)}</Redirect>`;
}

export function twimlHangup(): string {
  return "<Hangup/>";
}

export function twimlGather(input: {
  action: string;
  prompt: string;
  timeoutSeconds?: number;
  speechTimeout?: "auto" | number;
  hints?: string[];
}): string {
  const hintsAttribute =
    input.hints && input.hints.length > 0
      ? ` hints="${escapeTwiml(input.hints.join(", "))}"`
      : "";

  return `<Gather input="speech" method="POST" action="${escapeTwiml(input.action)}" actionOnEmptyResult="true" timeout="${input.timeoutSeconds ?? 5}" speechTimeout="${input.speechTimeout ?? "auto"}" speechModel="phone_call" enhanced="true" language="en-US"${hintsAttribute}>${twimlSay(input.prompt)}</Gather>`;
}

export function twimlDial(input: {
  phoneNumber: string;
  timeoutSeconds: number;
  action: string;
}): string {
  return `<Dial timeout="${input.timeoutSeconds}" method="POST" action="${escapeTwiml(input.action)}">${escapeTwiml(input.phoneNumber)}</Dial>`;
}
