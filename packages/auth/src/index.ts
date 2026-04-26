import { createHash, createHmac, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";

const scrypt = promisify(nodeScrypt);

export const roleSchema = z.enum([
  "owner",
  "admin",
  "intake_manager",
  "intake_staff",
  "reviewer"
]);

export const permissionSchema = z.enum([
  "lead.read",
  "lead.write",
  "lead.assign",
  "triage.read",
  "triage.write",
  "booking.manage",
  "secure_intake.read",
  "secure_intake.write",
  "dashboard.read",
  "settings.manage",
  "audit.read",
  "webhook.replay"
]);

export type Role = z.infer<typeof roleSchema>;
export type Permission = z.infer<typeof permissionSchema>;

export const rolePermissions: Record<Role, Permission[]> = {
  owner: [...permissionSchema.options],
  admin: [
    "lead.read",
    "lead.write",
    "lead.assign",
    "triage.read",
    "triage.write",
    "booking.manage",
    "secure_intake.read",
    "secure_intake.write",
    "dashboard.read",
    "settings.manage",
    "audit.read",
    "webhook.replay"
  ],
  intake_manager: [
    "lead.read",
    "lead.write",
    "lead.assign",
    "triage.read",
    "triage.write",
    "booking.manage",
    "secure_intake.read",
    "secure_intake.write",
    "dashboard.read",
    "webhook.replay"
  ],
  intake_staff: [
    "dashboard.read",
    "lead.read",
    "lead.write",
    "triage.read",
    "triage.write",
    "booking.manage",
    "secure_intake.read",
    "secure_intake.write"
  ],
  reviewer: [
    "lead.read",
    "triage.read",
    "triage.write",
    "secure_intake.read",
    "audit.read"
  ]
};

export const crossOfficeRoles: Role[] = ["owner", "admin", "intake_manager"];

export const sessionCookieName = "xenteck_shield_session";

export const staffUserSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().optional(),
  email: z.email(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  roles: z.array(roleSchema).min(1),
  mfaEnabled: z.boolean()
});

export const userCredentialSchema = z.object({
  userId: z.string().min(1),
  passwordHash: z.string().min(1),
  passwordVersion: z.number().int().min(1),
  updatedAt: z.string().datetime()
});

export const storedAuthSessionSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  tokenHash: z.string().min(1),
  expiresAt: z.string().datetime(),
  mfaSatisfied: z.boolean(),
  deviceId: z.string().optional(),
  ipAddress: z.string().optional(),
  userAgent: z.string().optional(),
  createdAt: z.string().datetime(),
  lastSeenAt: z.string().datetime(),
  revokedAt: z.string().datetime().optional()
});

export const authenticatedSessionSchema = z.object({
  sessionId: z.string().min(1),
  userId: z.string().min(1),
  email: z.email(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().optional(),
  roles: z.array(roleSchema).min(1),
  mfaRequired: z.boolean(),
  mfaSatisfied: z.boolean(),
  deviceId: z.string().optional(),
  expiresAt: z.string().datetime()
});

export type StaffUser = z.infer<typeof staffUserSchema>;
export type UserCredential = z.infer<typeof userCredentialSchema>;
export type StoredAuthSession = z.infer<typeof storedAuthSessionSchema>;
export type AuthenticatedSession = z.infer<typeof authenticatedSessionSchema>;

export const loginInputSchema = z.object({
  email: z.email(),
  password: z.string().min(12)
});

export class AuthenticationError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "AuthenticationError";
  }
}

export class AuthorizationError extends Error {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "AuthorizationError";
  }
}

export function hasPermission(session: Pick<AuthenticatedSession, "roles">, permission: Permission): boolean {
  const permissions = new Set(session.roles.flatMap((role) => rolePermissions[role]));
  return permissions.has(permission);
}

export function hasCrossOfficeAccess(session: Pick<AuthenticatedSession, "roles">): boolean {
  return session.roles.some((role) => crossOfficeRoles.includes(role));
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function canAccessScope(
  session: Pick<AuthenticatedSession, "organizationId" | "officeId" | "roles">,
  input: { organizationId: string; officeId?: string }
): boolean {
  if (session.organizationId !== input.organizationId) {
    return false;
  }

  if (!input.officeId) {
    return true;
  }

  return hasCrossOfficeAccess(session) || session.officeId === input.officeId;
}

export function assertPermission(session: AuthenticatedSession, permission: Permission): void {
  if (!hasPermission(session, permission)) {
    throw new AuthorizationError(`Missing permission: ${permission}`);
  }

  if (session.mfaRequired && !session.mfaSatisfied) {
    throw new AuthorizationError("MFA is required for this operation");
  }
}

export function assertScopeAccess(
  session: AuthenticatedSession,
  input: { organizationId: string; officeId?: string }
): void {
  if (!canAccessScope(session, input)) {
    throw new AuthorizationError("Requested record is outside the authenticated organization scope");
  }
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12) {
    throw new Error("Passwords must be at least 12 characters");
  }

  const salt = randomBytes(16).toString("hex");
  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  const [algorithm, salt, derivedKeyHex] = passwordHash.split(":");
  if (algorithm !== "scrypt" || !salt || !derivedKeyHex) {
    return false;
  }

  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
  const storedKey = Buffer.from(derivedKeyHex, "hex");
  if (storedKey.length !== derivedKey.length) {
    return false;
  }

  return timingSafeEqual(storedKey, derivedKey);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createSessionCookieValue(token: string): string {
  return `${sessionCookieName}=${token}`;
}

export function signSessionToken(token: string, secret: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64url");
  return `${token}.${signature}`;
}

export function verifySignedSessionToken(signedToken: string, secret: string): string | null {
  const [token, signature] = signedToken.split(".");
  if (!token || !signature) {
    return null;
  }

  const expected = createHmac("sha256", secret).update(token).digest("base64url");
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);

  if (expectedBuffer.length !== actualBuffer.length) {
    return null;
  }

  return timingSafeEqual(expectedBuffer, actualBuffer) ? token : null;
}
