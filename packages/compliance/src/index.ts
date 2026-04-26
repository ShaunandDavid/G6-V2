import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  publicSecureUploadAccessTokenSchema,
  type PublicSecureUploadAccessToken
} from "@xenteck/core";

export const secureIntakeNamespaces = {
  envPrefix: "SECURE_INTAKE_",
  dbSchema: "secure_intake",
  storagePrefix: "secure-intake"
} as const;

export const dataClassificationSchema = z.enum(["public", "internal", "pii", "phi", "restricted"]);
export type DataClassification = z.infer<typeof dataClassificationSchema>;

const redactionPatternMap: Record<string, RegExp> = {
  phone: /\+?\d[\d\s().-]{7,}\d/g,
  email: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
  ssn: /\b\d{3}-\d{2}-\d{4}\b/g
};

export function redactText(input: string): string {
  return Object.values(redactionPatternMap).reduce((value, pattern) => value.replace(pattern, "[REDACTED]"), input);
}

export function redactObject<T extends Record<string, unknown>>(input: T, sensitiveKeys: string[] = ["phone", "email", "incidentSummary", "body", "notes", "summary"]): T {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => {
      if (value === null || value === undefined) return [key, value];
      if (sensitiveKeys.includes(key)) return [key, "[REDACTED]"];
      if (typeof value === "object" && !Array.isArray(value)) return [key, redactObject(value as Record<string, unknown>, sensitiveKeys)];
      return [key, value];
    })
  ) as T;
}

export function sanitizeAnalyticsPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const denyList = new Set(["email", "phone", "incidentSummary", "notes", "documentUrl", "signedUrl"]);
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !denyList.has(key)));
}

export function assertNoSensitiveQueryParams(url: URL): void {
  const forbidden = ["email", "phone", "incidentSummary", "medical", "injury"];
  for (const key of forbidden) {
    if (url.searchParams.has(key)) {
      throw new Error(`Sensitive query parameter rejected: ${key}`);
    }
  }
}

export function buildSignedObjectPath(input: {
  organizationId: string;
  leadId: string;
  documentKind: string;
  fileName: string;
  intakePacketId?: string;
  documentRequestId?: string;
}): string {
  const safeFileName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const packetPath = input.intakePacketId ? `/${input.intakePacketId}` : "";
  const requestPath = input.documentRequestId ? `/${input.documentRequestId}` : "";
  return `${secureIntakeNamespaces.storagePrefix}/${input.organizationId}/${input.leadId}${packetPath}${requestPath}/${input.documentKind}/${safeFileName}`;
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function decodeBase64Url(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function signPublicSecureUploadAccessToken(
  payload: PublicSecureUploadAccessToken,
  secret: string
): string {
  const serializedPayload = JSON.stringify(publicSecureUploadAccessTokenSchema.parse(payload));
  const encodedPayload = encodeBase64Url(serializedPayload);
  const signature = createHmac("sha256", secret).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifyPublicSecureUploadAccessToken(
  token: string,
  secret: string
): PublicSecureUploadAccessToken | null {
  const [encodedPayload, signature] = token.split(".");
  if (!encodedPayload || !signature) {
    return null;
  }

  const expectedSignature = createHmac("sha256", secret).update(encodedPayload).digest("base64url");
  const providedBuffer = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expectedSignature, "utf8");

  if (providedBuffer.length !== expectedBuffer.length) {
    return null;
  }

  if (!timingSafeEqual(providedBuffer, expectedBuffer)) {
    return null;
  }

  try {
    const parsed = publicSecureUploadAccessTokenSchema.parse(
      JSON.parse(decodeBase64Url(encodedPayload))
    );
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}
