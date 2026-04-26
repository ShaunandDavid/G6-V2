import {
  normalizeEmail,
  roleSchema,
  staffUserSchema,
  storedAuthSessionSchema,
  userCredentialSchema,
  type Role,
  type StaffUser,
  type StoredAuthSession,
  type UserCredential
} from "@xenteck/auth";
import { and, eq, isNull } from "drizzle-orm";
import type { DbExecutor } from "./client";
import * as schema from "./schema";

type UserRow = typeof schema.users.$inferSelect;
type UserCredentialRow = typeof schema.userCredentials.$inferSelect;
type AuthSessionRow = typeof schema.authSessions.$inferSelect;

type UserRoleJoinRow = {
  user: UserRow;
  roleKey: string | null;
};

type SessionBundleJoinRow = {
  authSession: AuthSessionRow;
  user: UserRow;
  roleKey: string | null;
};

function toIso(value: Date | string | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function mapUserCredential(row: UserCredentialRow): UserCredential {
  return userCredentialSchema.parse({
    userId: row.userId,
    passwordHash: row.passwordHash,
    passwordVersion: row.passwordVersion,
    updatedAt: row.updatedAt.toISOString()
  });
}

function mapStoredAuthSession(row: AuthSessionRow): StoredAuthSession {
  return storedAuthSessionSchema.parse({
    id: row.id,
    userId: row.userId,
    tokenHash: row.tokenHash,
    expiresAt: row.expiresAt.toISOString(),
    mfaSatisfied: row.mfaSatisfied,
    deviceId: row.deviceId ?? undefined,
    ipAddress: row.ipAddress ?? undefined,
    userAgent: row.userAgent ?? undefined,
    createdAt: row.createdAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    revokedAt: toIso(row.revokedAt)
  });
}

function mapStaffUserRows(rows: UserRoleJoinRow[]): StaffUser | null {
  const [first] = rows;
  if (!first) {
    return null;
  }

  const roles = [...new Set(rows.map((row) => row.roleKey).filter((value): value is Role => roleSchema.safeParse(value).success))];
  return staffUserSchema.parse({
    id: first.user.id,
    organizationId: first.user.organizationId,
    officeId: first.user.officeId ?? undefined,
    email: normalizeEmail(first.user.email),
    firstName: first.user.firstName,
    lastName: first.user.lastName,
    roles,
    mfaEnabled: first.user.mfaEnabled
  });
}

function mapSessionBundleRows(rows: SessionBundleJoinRow[]): { session: StoredAuthSession; user: StaffUser } | null {
  const [first] = rows;
  if (!first) {
    return null;
  }

  const session = mapStoredAuthSession(first.authSession);
  const user = mapStaffUserRows(rows.map((row) => ({ user: row.user, roleKey: row.roleKey })));
  if (!user) {
    return null;
  }

  return { session, user };
}

export interface AuthRepository {
  getUserByEmail(email: string): Promise<StaffUser | null>;
  getUserById(userId: string): Promise<StaffUser | null>;
  getUserByIdInOrganization(userId: string, organizationId: string): Promise<StaffUser | null>;
  createUser(input: {
    id: string;
    organizationId: string;
    officeId?: string;
    email: string;
    firstName: string;
    lastName: string;
    mfaEnabled?: boolean;
  }): Promise<void>;
  grantRoleToUser(input: { userId: string; roleKey: Role; roleName: string }): Promise<void>;
  getCredentialByUserId(userId: string): Promise<UserCredential | null>;
  upsertCredential(input: UserCredential): Promise<UserCredential>;
  createSession(input: StoredAuthSession): Promise<StoredAuthSession>;
  getSessionBundleByTokenHash(tokenHash: string): Promise<{ session: StoredAuthSession; user: StaffUser } | null>;
  touchSession(sessionId: string, expiresAt: string): Promise<StoredAuthSession>;
  revokeSessionById(sessionId: string): Promise<void>;
  revokeSessionByTokenHash(tokenHash: string): Promise<void>;
}

class DrizzleAuthRepository implements AuthRepository {
  constructor(private readonly db: DbExecutor) {}

  private async selectUserByWhere(whereClause: ReturnType<typeof eq>): Promise<StaffUser | null> {
    const rows = await this.db
      .select({
        user: schema.users,
        roleKey: schema.roles.key
      })
      .from(schema.users)
      .leftJoin(schema.userRoles, eq(schema.users.id, schema.userRoles.userId))
      .leftJoin(schema.roles, eq(schema.userRoles.roleId, schema.roles.id))
      .where(whereClause);

    return mapStaffUserRows(rows);
  }

  async getUserByEmail(email: string): Promise<StaffUser | null> {
    return this.selectUserByWhere(eq(schema.users.email, normalizeEmail(email)));
  }

  async getUserById(userId: string): Promise<StaffUser | null> {
    return this.selectUserByWhere(eq(schema.users.id, userId));
  }

  async getUserByIdInOrganization(userId: string, organizationId: string): Promise<StaffUser | null> {
    const rows = await this.db
      .select({
        user: schema.users,
        roleKey: schema.roles.key
      })
      .from(schema.users)
      .leftJoin(schema.userRoles, eq(schema.users.id, schema.userRoles.userId))
      .leftJoin(schema.roles, eq(schema.userRoles.roleId, schema.roles.id))
      .where(and(eq(schema.users.id, userId), eq(schema.users.organizationId, organizationId)));

    return mapStaffUserRows(rows);
  }

  async createUser(input: {
    id: string;
    organizationId: string;
    officeId?: string;
    email: string;
    firstName: string;
    lastName: string;
    mfaEnabled?: boolean;
  }): Promise<void> {
    await this.db.insert(schema.users).values({
      id: input.id,
      organizationId: input.organizationId,
      officeId: input.officeId ?? null,
      email: normalizeEmail(input.email),
      firstName: input.firstName,
      lastName: input.lastName,
      mfaEnabled: input.mfaEnabled ?? false
    });
  }

  async grantRoleToUser(input: { userId: string; roleKey: Role; roleName: string }): Promise<void> {
    await this.db
      .insert(schema.roles)
      .values({
        key: input.roleKey,
        name: input.roleName
      })
      .onConflictDoNothing({
        target: schema.roles.key
      });

    const [role] = await this.db.select().from(schema.roles).where(eq(schema.roles.key, input.roleKey)).limit(1);
    if (!role) {
      throw new Error(`Role ${input.roleKey} was not found`);
    }

    await this.db
      .insert(schema.userRoles)
      .values({
        userId: input.userId,
        roleId: role.id
      })
      .onConflictDoNothing({
        target: [schema.userRoles.userId, schema.userRoles.roleId]
      });
  }

  async getCredentialByUserId(userId: string): Promise<UserCredential | null> {
    const [row] = await this.db
      .select()
      .from(schema.userCredentials)
      .where(eq(schema.userCredentials.userId, userId))
      .limit(1);

    return row ? mapUserCredential(row) : null;
  }

  async upsertCredential(input: UserCredential): Promise<UserCredential> {
    const [row] = await this.db
      .insert(schema.userCredentials)
      .values({
        userId: input.userId,
        passwordHash: input.passwordHash,
        passwordVersion: input.passwordVersion,
        updatedAt: new Date(input.updatedAt)
      })
      .onConflictDoUpdate({
        target: schema.userCredentials.userId,
        set: {
          passwordHash: input.passwordHash,
          passwordVersion: input.passwordVersion,
          updatedAt: new Date(input.updatedAt)
        }
      })
      .returning();

    if (!row) {
      throw new Error(`Credential record for user ${input.userId} could not be saved`);
    }

    return mapUserCredential(row);
  }

  async createSession(input: StoredAuthSession): Promise<StoredAuthSession> {
    const [row] = await this.db
      .insert(schema.authSessions)
      .values({
        id: input.id,
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: new Date(input.expiresAt),
        mfaSatisfied: input.mfaSatisfied,
        deviceId: input.deviceId ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        createdAt: new Date(input.createdAt),
        lastSeenAt: new Date(input.lastSeenAt),
        revokedAt: input.revokedAt ? new Date(input.revokedAt) : null
      })
      .returning();

    if (!row) {
      throw new Error(`Auth session ${input.id} could not be created`);
    }

    return mapStoredAuthSession(row);
  }

  async getSessionBundleByTokenHash(tokenHash: string): Promise<{ session: StoredAuthSession; user: StaffUser } | null> {
    const rows = await this.db
      .select({
        authSession: schema.authSessions,
        user: schema.users,
        roleKey: schema.roles.key
      })
      .from(schema.authSessions)
      .innerJoin(schema.users, eq(schema.authSessions.userId, schema.users.id))
      .leftJoin(schema.userRoles, eq(schema.users.id, schema.userRoles.userId))
      .leftJoin(schema.roles, eq(schema.userRoles.roleId, schema.roles.id))
      .where(and(eq(schema.authSessions.tokenHash, tokenHash), isNull(schema.authSessions.revokedAt)));

    return mapSessionBundleRows(rows);
  }

  async touchSession(sessionId: string, expiresAt: string): Promise<StoredAuthSession> {
    const [row] = await this.db
      .update(schema.authSessions)
      .set({
        expiresAt: new Date(expiresAt),
        lastSeenAt: new Date()
      })
      .where(eq(schema.authSessions.id, sessionId))
      .returning();

    if (!row) {
      throw new Error(`Auth session ${sessionId} was not found`);
    }

    return mapStoredAuthSession(row);
  }

  async revokeSessionById(sessionId: string): Promise<void> {
    await this.db
      .update(schema.authSessions)
      .set({
        revokedAt: new Date()
      })
      .where(eq(schema.authSessions.id, sessionId));
  }

  async revokeSessionByTokenHash(tokenHash: string): Promise<void> {
    await this.db
      .update(schema.authSessions)
      .set({
        revokedAt: new Date()
      })
      .where(eq(schema.authSessions.tokenHash, tokenHash));
  }
}

export function createDrizzleAuthRepository(db: DbExecutor): AuthRepository {
  return new DrizzleAuthRepository(db);
}
