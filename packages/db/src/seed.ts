import { sql } from "drizzle-orm";
import {
  hashPassword,
  normalizeEmail,
  permissionSchema,
  roleSchema
} from "@xenteck/auth";
import {
  defaultAdminSettings,
  demoIds,
  demoPublicContext,
  demoSnapshot,
  documentRequestRecordSchema,
  generateId,
  secureIntakePacketSchema,
  type LeadRecord,
  type PublicLeadIntakeInput
} from "@xenteck/core";
import { createDrizzleAuthRepository } from "./auth-repositories";
import { createDrizzleRepositories } from "./repositories";
import { createDbClient } from "./client";
import * as schema from "./schema";

const resetSql = `
TRUNCATE TABLE
  audit.audit_events,
  secure_intake.signatures,
  secure_intake.document_requests,
  secure_intake.documents,
  secure_intake.intake_packets,
  app.webhook_deliveries,
  app.outbound_templates,
  app.feature_flags,
  app.incidents,
  app.auth_sessions,
  app.workflow_events,
  app.workflow_runs,
  app.tasks,
  app.appointments,
  app.triage_assessments,
  app.intake_assignments,
  app.attribution_touches,
  app.form_submissions,
  app.message_events,
  app.call_events,
  app.voice_intake_sessions,
  app.lead_contacts,
  app.leads,
  app.admin_settings,
  app.campaigns,
  app.lead_sources,
  app.user_credentials,
  app.user_roles,
  app.permissions,
  app.roles,
  app.users,
  app.offices,
  app.organizations
RESTART IDENTITY CASCADE
`;

export const localDemoPassword = "ShieldPI-local-demo-2026!";

function buildSeedPayload(lead: LeadRecord): PublicLeadIntakeInput {
  return {
    organizationId: lead.organizationId,
    officeId: lead.officeId,
    firstName: lead.firstName,
    lastName: lead.lastName,
    phone: lead.phone,
    ...(lead.email ? { email: lead.email } : {}),
    preferredLanguage: "en",
    accidentDate: lead.accidentDate,
    accidentType: lead.accidentType,
    jurisdictionState: lead.jurisdictionState,
    injurySeverity: lead.injurySeverity,
    treatmentStatus: lead.treatmentStatus,
    liabilityClarity: lead.liabilityClarity,
    insuranceKnowledge: lead.insuranceKnowledge,
    representationStatus: lead.representationStatus,
    statuteConcern: lead.statuteConcern,
    incidentSummary: lead.incidentSummary,
    consentToText: true,
    consentToEmail: Boolean(lead.email),
    sourceChannel: lead.sourceChannel,
    sourceName: lead.sourceName,
    ...(lead.campaign ? { campaign: lead.campaign } : {}),
    ...(lead.keyword ? { keyword: lead.keyword } : {}),
    landingPage: "https://shield.local/intake"
  };
}

export async function seedPlatformDemoData(connectionString: string) {
  const db = createDbClient(connectionString);
  const seed = demoSnapshot();
  const passwordHash = await hashPassword(localDemoPassword);

  await db.transaction(async (tx) => {
    await tx.execute(sql.raw(resetSql));

    await tx.insert(schema.organizations).values({
      id: demoIds.organizationId,
      name: "XenTeck Shield PI Demo Firm",
      publicKey: demoPublicContext.tenantKey,
      timezone: "America/New_York"
    });

    await tx.insert(schema.offices).values({
      id: demoIds.officeId,
      organizationId: demoIds.organizationId,
      name: "Atlanta Intake HQ",
      publicKey: demoPublicContext.officeKey,
      acceptsPublicIntake: true,
      isPrimaryPublicIntake: true,
      stateCode: "GA",
      phone: "+14045550000"
    });

    await tx.insert(schema.users).values([
      {
        id: demoIds.ownerUserId,
        organizationId: demoIds.organizationId,
        officeId: demoIds.officeId,
        email: normalizeEmail("owner@example.com"),
        firstName: "Alex",
        lastName: "Morgan",
        mfaEnabled: false
      },
      {
        id: demoIds.intakeManagerUserId,
        organizationId: demoIds.organizationId,
        officeId: demoIds.officeId,
        email: normalizeEmail("intake.manager@example.com"),
        firstName: "Taylor",
        lastName: "West",
        mfaEnabled: false
      },
      {
        id: demoIds.adminUserId,
        organizationId: demoIds.organizationId,
        officeId: demoIds.officeId,
        email: normalizeEmail("admin@example.com"),
        firstName: "Casey",
        lastName: "Lane",
        mfaEnabled: false
      },
      {
        id: demoIds.intakeStaffUserId,
        organizationId: demoIds.organizationId,
        officeId: demoIds.officeId,
        email: normalizeEmail("intake.staff@example.com"),
        firstName: "Morgan",
        lastName: "Reed",
        mfaEnabled: false
      },
      {
        id: demoIds.reviewerUserId,
        organizationId: demoIds.organizationId,
        officeId: demoIds.officeId,
        email: normalizeEmail("reviewer@example.com"),
        firstName: "Sydney",
        lastName: "Hayes",
        mfaEnabled: false
      },
      {
        id: demoIds.afterHoursUserId,
        organizationId: demoIds.organizationId,
        officeId: demoIds.officeId,
        email: normalizeEmail("afterhours.operator@example.com"),
        firstName: "Jordan",
        lastName: "Blake",
        mfaEnabled: false
      }
    ]);

    const roles = await tx
      .insert(schema.roles)
      .values(
        roleSchema.options.map((role) => ({
          key: role,
          name: role.replaceAll("_", " ")
        }))
      )
      .returning({
        id: schema.roles.id,
        key: schema.roles.key
      });

    await tx.insert(schema.permissions).values(
      permissionSchema.options.map((permission) => ({
        key: permission,
        name: permission.replaceAll(".", " ")
      }))
    );

    const roleIdByKey = new Map(roles.map((role) => [role.key, role.id]));
    const userRoles = [
      { userId: demoIds.ownerUserId, role: "owner" as const },
      { userId: demoIds.intakeManagerUserId, role: "intake_manager" as const },
      { userId: demoIds.adminUserId, role: "admin" as const },
      { userId: demoIds.intakeStaffUserId, role: "intake_staff" as const },
      { userId: demoIds.reviewerUserId, role: "reviewer" as const },
      { userId: demoIds.afterHoursUserId, role: "intake_staff" as const }
    ];

    await tx.insert(schema.userRoles).values(
      userRoles.map((entry) => {
        const roleId = roleIdByKey.get(entry.role);
        if (!roleId) {
          throw new Error(`Role ${entry.role} was not seeded`);
        }

        return {
          userId: entry.userId,
          roleId
        };
      })
    );

    await tx.insert(schema.leadSources).values([
      {
        id: demoIds.googleLeadSourceId,
        organizationId: demoIds.organizationId,
        name: "Google Ads",
        channel: "paid_search",
        defaultOwnerUserId: demoIds.intakeManagerUserId,
        afterHoursFlowKey: null
      },
      {
        id: demoIds.afterHoursLeadSourceId,
        organizationId: demoIds.organizationId,
        name: "After-Hours Overflow",
        channel: "after_hours_voice",
        defaultOwnerUserId: demoIds.afterHoursUserId,
        afterHoursFlowKey: "after_hours_protective_voice"
      }
    ]);

    await tx.insert(schema.campaigns).values({
      id: demoIds.googleCampaignId,
      organizationId: demoIds.organizationId,
      leadSourceId: demoIds.googleLeadSourceId,
      name: "PI Atlanta - Auto",
      keyword: "car accident lawyer near me"
    });

    const repositories = createDrizzleRepositories(tx);
    const authRepository = createDrizzleAuthRepository(tx);

    await repositories.adminSettings.upsert(demoIds.organizationId, demoIds.officeId, defaultAdminSettings);

    for (const userId of [
      demoIds.ownerUserId,
      demoIds.intakeManagerUserId,
      demoIds.adminUserId,
      demoIds.intakeStaffUserId,
      demoIds.reviewerUserId,
      demoIds.afterHoursUserId
    ]) {
      await authRepository.upsertCredential({
        userId,
        passwordHash,
        passwordVersion: 1,
        updatedAt: new Date().toISOString()
      });
    }

    for (const lead of seed.leads) {
      await repositories.leads.createFromIntake({
        lead,
        rawPayload: buildSeedPayload(lead)
      });

      if (lead.assignedUserId) {
        await repositories.leads.recordAssignment({
          leadId: lead.id,
          assignedUserId: lead.assignedUserId,
          assignedByUserId: lead.assignedUserId,
          reason: "Seeded intake assignment",
          assignedAt: lead.updatedAt
        });
      }

      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "lead",
        action: "lead.created",
        entityType: "lead",
        entityId: lead.id,
        occurredAt: lead.createdAt,
        actor: {
          actorType: "system",
          actorLabel: "seed_script"
        },
        context: {
          requestId: generateId("req"),
          correlationId: generateId("corr"),
          organizationId: lead.organizationId,
          officeId: lead.officeId
        },
        changes: {
          status: lead.status,
          sourceChannel: lead.sourceChannel
        },
        metadata: {
          sourceName: lead.sourceName
        }
      });
    }

    for (const callEvent of seed.calls.map((call) => ({
      ...call,
      leadId: seed.leads.find((lead) => lead.phone === call.fromPhone)?.id
    }))) {
      await repositories.leads.recordCallEvent(callEvent);
    }

    for (const assessment of seed.triageAssessments) {
      await repositories.leads.createTriageAssessment(assessment);
    }

    const primaryLead = seed.leads.find((lead) => lead.id === demoIds.primaryLeadId);
    if (primaryLead) {
      const packetCreatedAt = new Date().toISOString();
      const packet = await repositories.secureIntake.createPacket(
        secureIntakePacketSchema.parse({
          id: generateId("pkt"),
          leadId: primaryLead.id,
          organizationId: primaryLead.organizationId,
          officeId: primaryLead.officeId,
          status: "documents_requested",
          packetVersion: "pi-intake-v1",
          createdByUserId: demoIds.intakeManagerUserId,
          createdAt: packetCreatedAt,
          updatedAt: packetCreatedAt
        })
      );

      await repositories.secureIntake.createDocumentRequest(
        documentRequestRecordSchema.parse({
          id: generateId("doc_req"),
          leadId: primaryLead.id,
          intakePacketId: packet.id,
          organizationId: primaryLead.organizationId,
          officeId: primaryLead.officeId,
          documentKind: "accident_report",
          title: "Accident report",
          instructions: "Upload the police report, incident report, or any written summary of the collision.",
          required: true,
          status: "requested",
          requestedByUserId: demoIds.intakeManagerUserId,
          requestedAt: packetCreatedAt,
          createdAt: packetCreatedAt,
          updatedAt: packetCreatedAt
        })
      );
    }
  });

  return {
    organizations: 1,
    offices: 1,
    users: 6,
    leads: seed.leads.length,
    calls: seed.calls.length,
    triageAssessments: seed.triageAssessments.length
  };
}
