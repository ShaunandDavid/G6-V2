import { authenticatedSessionSchema, type AuthenticatedSession, type Role } from "@xenteck/auth";
import { demoIds } from "@xenteck/core";

type TestSessionInput = {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: Role[];
  organizationId?: string;
  officeId?: string;
  mfaRequired?: boolean;
  mfaSatisfied?: boolean;
};

export function buildAuthenticatedSession(input: TestSessionInput): AuthenticatedSession {
  return authenticatedSessionSchema.parse({
    sessionId: crypto.randomUUID(),
    userId: input.userId,
    email: input.email,
    firstName: input.firstName,
    lastName: input.lastName,
    organizationId: input.organizationId ?? demoIds.organizationId,
    officeId: input.officeId ?? demoIds.officeId,
    roles: input.roles,
    mfaRequired: input.mfaRequired ?? false,
    mfaSatisfied: input.mfaSatisfied ?? true,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString()
  });
}
