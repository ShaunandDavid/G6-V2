import {
  demoIds,
  demoPublicContext,
  publicTenantContextSchema,
  type PublicTenantContext
} from "@xenteck/core";
import { and, asc, desc, eq } from "drizzle-orm";
import type { DbExecutor } from "./client";
import * as schema from "./schema";

type OrganizationRow = typeof schema.organizations.$inferSelect;
type OfficeRow = typeof schema.offices.$inferSelect;

function mapPublicTenantContext(
  organization: OrganizationRow,
  office: OfficeRow
): PublicTenantContext {
  return publicTenantContextSchema.parse({
    tenantKey: organization.publicKey,
    organizationId: organization.id,
    organizationName: organization.name,
    timezone: organization.timezone,
    officeId: office.id,
    officeName: office.name,
    officeKey: office.publicKey
  });
}

export interface PublicTenantRepository {
  resolvePublicContext(input: {
    tenantKey: string;
    officeKey?: string;
  }): Promise<PublicTenantContext | null>;
  getPublicContextByOfficeId(input: {
    organizationId: string;
    officeId: string;
  }): Promise<PublicTenantContext | null>;
}

class DrizzlePublicTenantRepository implements PublicTenantRepository {
  constructor(private readonly db: DbExecutor) {}

  async resolvePublicContext(input: {
    tenantKey: string;
    officeKey?: string;
  }): Promise<PublicTenantContext | null> {
    const [organization] = await this.db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.publicKey, input.tenantKey))
      .limit(1);

    if (!organization) {
      return null;
    }

    const [office] = await this.db
      .select()
      .from(schema.offices)
      .where(
        input.officeKey
          ? and(
              eq(schema.offices.organizationId, organization.id),
              eq(schema.offices.publicKey, input.officeKey),
              eq(schema.offices.acceptsPublicIntake, true)
            )
          : and(
              eq(schema.offices.organizationId, organization.id),
              eq(schema.offices.acceptsPublicIntake, true)
            )
      )
      .orderBy(desc(schema.offices.isPrimaryPublicIntake), asc(schema.offices.createdAt))
      .limit(1);

    if (!office) {
      return null;
    }

    return mapPublicTenantContext(organization, office);
  }

  async getPublicContextByOfficeId(input: {
    organizationId: string;
    officeId: string;
  }): Promise<PublicTenantContext | null> {
    const rows = await this.db
      .select({
        organization: schema.organizations,
        office: schema.offices
      })
      .from(schema.offices)
      .innerJoin(
        schema.organizations,
        eq(schema.offices.organizationId, schema.organizations.id)
      )
      .where(
        and(
          eq(schema.offices.organizationId, input.organizationId),
          eq(schema.offices.id, input.officeId),
          eq(schema.offices.acceptsPublicIntake, true)
        )
      )
      .limit(1);

    const [row] = rows;
    if (!row) {
      return null;
    }

    return mapPublicTenantContext(row.organization, row.office);
  }
}

class RuntimePublicTenantRepository implements PublicTenantRepository {
  async resolvePublicContext(input: {
    tenantKey: string;
    officeKey?: string;
  }): Promise<PublicTenantContext | null> {
    if (input.tenantKey !== demoPublicContext.tenantKey) {
      return null;
    }

    if (input.officeKey && input.officeKey !== demoPublicContext.officeKey) {
      return null;
    }

    return publicTenantContextSchema.parse({
      tenantKey: demoPublicContext.tenantKey,
      organizationId: demoIds.organizationId,
      organizationName: "XenTeck Shield PI Demo Firm",
      timezone: "America/New_York",
      officeId: demoIds.officeId,
      officeName: "Atlanta Intake HQ",
      officeKey: demoPublicContext.officeKey
    });
  }

  async getPublicContextByOfficeId(input: {
    organizationId: string;
    officeId: string;
  }): Promise<PublicTenantContext | null> {
    if (
      input.organizationId !== demoIds.organizationId ||
      input.officeId !== demoIds.officeId
    ) {
      return null;
    }

    return this.resolvePublicContext({
      tenantKey: demoPublicContext.tenantKey,
      officeKey: demoPublicContext.officeKey
    });
  }
}

export function createDrizzlePublicTenantRepository(
  db: DbExecutor
): PublicTenantRepository {
  return new DrizzlePublicTenantRepository(db);
}

export function createRuntimePublicTenantRepository(): PublicTenantRepository {
  return new RuntimePublicTenantRepository();
}
