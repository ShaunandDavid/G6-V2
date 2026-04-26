import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import {
  AuthenticationError,
  AuthorizationError,
  assertPermission,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  loginInputSchema,
  normalizeEmail,
  sessionCookieName,
  signSessionToken,
  verifyPassword,
  verifySignedSessionToken,
  authenticatedSessionSchema,
  type AuthenticatedSession,
  type Permission
} from "@xenteck/auth";
import { getAppEnv, isDemoMode } from "@xenteck/config";
import { demoPublicContext } from "@xenteck/core";
import {
  createDrizzleAuthRepository,
  getDbClient,
  getPublicTenantRepository,
  type RepositoryMode
} from "@xenteck/db";
import { z } from "zod";

const sessionMaxAgeSeconds = 60 * 60 * 12;

function getAuthRepository() {
  const env = getAppEnv();
  return createDrizzleAuthRepository(getDbClient(env.DATABASE_URL));
}

function getRepositoryOptions(): { mode: RepositoryMode; connectionString?: string } {
  const env = getAppEnv();
  const mode: RepositoryMode = isDemoMode() ? "demo" : "database";
  return {
    mode,
    connectionString: env.DATABASE_URL
  };
}

function parseCookieValue(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  for (const chunk of cookieHeader.split(";")) {
    const [rawKey, ...rawValueParts] = chunk.trim().split("=");
    if (rawKey !== name) {
      continue;
    }

    const rawValue = rawValueParts.join("=");
    return rawValue ? decodeURIComponent(rawValue) : undefined;
  }

  return undefined;
}

function buildAuthenticatedSession(input: Parameters<typeof authenticatedSessionSchema.parse>[0]): AuthenticatedSession {
  return authenticatedSessionSchema.parse(input);
}

function buildSessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt
  };
}

function getRequestIpAddress(request: Request): string | undefined {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim();
  }

  return request.headers.get("x-real-ip") ?? undefined;
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost";
}

function isEquivalentOrigin(leftOrigin: string, rightOrigin: string): boolean {
  if (leftOrigin === rightOrigin) {
    return true;
  }

  const left = new URL(leftOrigin);
  const right = new URL(rightOrigin);
  return (
    left.protocol === right.protocol &&
    left.port === right.port &&
    isLoopbackHost(left.hostname) &&
    isLoopbackHost(right.hostname)
  );
}

function assertSameOrigin(request: Request) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method.toUpperCase())) {
    return;
  }

  const env = getAppEnv();
  const allowedOrigins = new Set([new URL(env.APP_BASE_URL).origin, new URL(request.url).origin]);
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");

  if (origin && ![...allowedOrigins].some((allowedOrigin) => isEquivalentOrigin(origin, allowedOrigin))) {
    throw new AuthorizationError("Cross-site request blocked");
  }

  if (
    !origin &&
    referer &&
    ![...allowedOrigins].some((allowedOrigin) => referer.startsWith(allowedOrigin) || (referer.startsWith("http") && isEquivalentOrigin(new URL(referer).origin, allowedOrigin)))
  ) {
    throw new AuthorizationError("Cross-site request blocked");
  }
}

async function getSessionFromSignedToken(signedToken: string | undefined): Promise<AuthenticatedSession | null> {
  if (!signedToken) {
    return null;
  }

  const env = getAppEnv();
  const rawToken = verifySignedSessionToken(signedToken, env.SESSION_SECRET);
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const authRepository = getAuthRepository();
  const bundle = await authRepository.getSessionBundleByTokenHash(tokenHash);
  if (!bundle) {
    return null;
  }

  if (new Date(bundle.session.expiresAt).getTime() <= Date.now()) {
    await authRepository.revokeSessionById(bundle.session.id);
    return null;
  }

  return buildAuthenticatedSession({
    sessionId: bundle.session.id,
    userId: bundle.user.id,
    email: bundle.user.email,
    firstName: bundle.user.firstName,
    lastName: bundle.user.lastName,
    organizationId: bundle.user.organizationId,
    officeId: bundle.user.officeId,
    roles: bundle.user.roles,
    mfaRequired: bundle.user.mfaEnabled,
    mfaSatisfied: bundle.session.mfaSatisfied,
    deviceId: bundle.session.deviceId,
    expiresAt: bundle.session.expiresAt
  });
}

async function createStaffSessionForUser(input: {
  request: Request;
  user: Awaited<ReturnType<ReturnType<typeof getAuthRepository>["getUserByEmail"]>>;
}) {
  if (!input.user) {
    throw new AuthenticationError("Authentication required");
  }

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const signedToken = signSessionToken(rawToken, getAppEnv().SESSION_SECRET);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + sessionMaxAgeSeconds * 1000);
  const authRepository = getAuthRepository();

  const session = await authRepository.createSession({
    id: randomUUID(),
    userId: input.user.id,
    tokenHash,
    expiresAt: expiresAt.toISOString(),
    mfaSatisfied: !input.user.mfaEnabled,
    deviceId: input.request.headers.get("x-device-id") ?? undefined,
    ipAddress: getRequestIpAddress(input.request),
    userAgent: input.request.headers.get("user-agent") ?? undefined,
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString()
  });

  return {
    session: buildAuthenticatedSession({
      sessionId: session.id,
      userId: input.user.id,
      email: input.user.email,
      firstName: input.user.firstName,
      lastName: input.user.lastName,
      organizationId: input.user.organizationId,
      officeId: input.user.officeId,
      roles: input.user.roles,
      mfaRequired: input.user.mfaEnabled,
      mfaSatisfied: session.mfaSatisfied,
      deviceId: session.deviceId,
      expiresAt: session.expiresAt
    }),
    cookie: {
      name: sessionCookieName,
      value: signedToken,
      options: buildSessionCookieOptions(expiresAt)
    }
  };
}

const registerStaffAccountInputSchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: loginInputSchema.shape.email,
  password: loginInputSchema.shape.password
});

async function resolveStaffRegistrationTenant() {
  const env = getAppEnv();
  const tenantKey =
    env.DEFAULT_PUBLIC_TENANT_KEY ??
    env.VOICE_INTAKE_TENANT_KEY ??
    (isDemoMode() ? demoPublicContext.tenantKey : undefined);
  const officeKey = env.VOICE_INTAKE_OFFICE_KEY ?? (isDemoMode() ? demoPublicContext.officeKey : undefined);

  if (!tenantKey) {
    throw new Error("Staff account creation is not configured for a tenant");
  }

  const tenant = await getPublicTenantRepository(getRepositoryOptions()).resolvePublicContext({
    tenantKey,
    ...(officeKey ? { officeKey } : {})
  });

  if (!tenant) {
    throw new Error("Staff account creation could not resolve the configured tenant");
  }

  return tenant;
}

export async function authenticateWithPassword(request: Request, rawInput: unknown) {
  const input = loginInputSchema.parse(rawInput);
  const authRepository = getAuthRepository();
  const user = await authRepository.getUserByEmail(normalizeEmail(input.email));

  if (!user) {
    throw new AuthenticationError("Invalid email or password");
  }

  const credential = await authRepository.getCredentialByUserId(user.id);
  if (!credential) {
    throw new AuthenticationError("Invalid email or password");
  }

  const passwordValid = await verifyPassword(input.password, credential.passwordHash);
  if (!passwordValid) {
    throw new AuthenticationError("Invalid email or password");
  }

  return createStaffSessionForUser({ request, user });
}

export async function registerStaffAccount(
  request: Request,
  rawInput: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
  }
) {
  const input = registerStaffAccountInputSchema.parse(rawInput);

  const tenant = await resolveStaffRegistrationTenant();
  const env = getAppEnv();
  const db = getDbClient(env.DATABASE_URL);
  const userId = randomUUID();
  const hashedPassword = await hashPassword(input.password);

  await db.transaction(async (tx) => {
    const authRepository = createDrizzleAuthRepository(tx);
    const existing = await authRepository.getUserByEmail(input.email);
    if (existing) {
      throw new Error("An account with this email already exists");
    }

    await authRepository.createUser({
      id: userId,
      organizationId: tenant.organizationId,
      officeId: tenant.officeId,
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName
    });
    await authRepository.grantRoleToUser({
      userId,
      roleKey: "intake_staff",
      roleName: "Intake Staff"
    });
    await authRepository.upsertCredential({
      userId,
      passwordHash: hashedPassword,
      passwordVersion: 1,
      updatedAt: new Date().toISOString()
    });
  });

  const authRepository = getAuthRepository();
  const user = await authRepository.getUserByEmail(input.email);
  return createStaffSessionForUser({ request, user });
}

export async function getOptionalServerSession(): Promise<AuthenticatedSession | null> {
  const cookieStore = await cookies();
  const signedToken = cookieStore.get(sessionCookieName)?.value;
  return getSessionFromSignedToken(signedToken);
}

export async function requirePageSession(permission?: Permission): Promise<AuthenticatedSession> {
  const session = await getOptionalServerSession();
  if (!session) {
    redirect("/staff");
  }

  try {
    if (permission) {
      assertPermission(session, permission);
    }
  } catch (error) {
    if (error instanceof AuthorizationError) {
      redirect("/forbidden");
    }

    throw error;
  }

  return session;
}

export async function requireApiSession(request: Request, permission?: Permission): Promise<AuthenticatedSession> {
  assertSameOrigin(request);
  const signedToken = parseCookieValue(request.headers.get("cookie"), sessionCookieName);
  const session = await getSessionFromSignedToken(signedToken);
  if (!session) {
    throw new AuthenticationError();
  }

  if (permission) {
    assertPermission(session, permission);
  }

  return session;
}

export async function getOptionalApiSession(
  request: Request,
  permission?: Permission
): Promise<AuthenticatedSession | null> {
  assertSameOrigin(request);
  const signedToken = parseCookieValue(request.headers.get("cookie"), sessionCookieName);
  const session = await getSessionFromSignedToken(signedToken);
  if (session && permission) {
    assertPermission(session, permission);
  }

  return session;
}

export async function destroySession(request: Request): Promise<void> {
  const signedToken = parseCookieValue(request.headers.get("cookie"), sessionCookieName);
  if (!signedToken) {
    return;
  }

  const rawToken = verifySignedSessionToken(signedToken, getAppEnv().SESSION_SECRET);
  if (!rawToken) {
    return;
  }

  await getAuthRepository().revokeSessionByTokenHash(hashSessionToken(rawToken));
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set({
    name: sessionCookieName,
    value: "",
    ...buildSessionCookieOptions(new Date(0))
  });
}

export function applySessionCookie(
  response: NextResponse,
  cookie: Awaited<ReturnType<typeof authenticateWithPassword>>["cookie"]
) {
  response.cookies.set({
    name: cookie.name,
    value: cookie.value,
    ...cookie.options
  });
}

export function createApiErrorResponse(error: unknown, fallbackMessage: string) {
  if (error instanceof AuthenticationError) {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }

  if (error instanceof AuthorizationError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  if (
    error instanceof z.ZodError &&
    error.issues.some(
      (issue) => typeof issue.path[0] === "string" && /^[A-Z0-9_]+$/u.test(String(issue.path[0]))
    )
  ) {
    return NextResponse.json(
      {
        error: "Staff authentication is not configured for this environment"
      },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      error: error instanceof Error ? error.message : fallbackMessage
    },
    { status: 400 }
  );
}

export function getSessionFingerprint(session: AuthenticatedSession): string {
  return createHash("sha256")
    .update(`${session.userId}:${session.organizationId}:${session.roles.join(",")}`)
    .digest("hex");
}
