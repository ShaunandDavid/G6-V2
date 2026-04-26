import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  immutableEventEnvelopeSchema,
  type ImmutableEventEnvelope
} from "@xenteck/audit";
import {
  adminSettingsSchema,
  appointmentRecordSchema,
  callEventSchema,
  computeDashboardSummary,
  defaultAdminSettings,
  demoSnapshot,
  documentRequestRecordSchema,
  documentRecordSchema,
  leadRecordSchema,
  messageEventSchema,
  secureIntakePacketSchema,
  signatureRecordSchema,
  triageAssessmentSchema,
  voiceIntakeSessionSchema,
  webhookDeliveryRecordSchema,
  workflowEventSchema,
  workflowRunSchema,
  type AdminSettings,
  type AppointmentRecord,
  type CallEvent,
  type DashboardSummary,
  type DocumentRequestRecord,
  type DocumentRecord,
  type LeadRecord,
  type MessageEventRecord,
  type SecureIntakePacket,
  type SignatureRecord,
  type TriageAssessment,
  type VoiceIntakeSession,
  type WebhookDeliveryRecord
} from "@xenteck/core";
import { z } from "zod";

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(moduleDirectory, "..", "..", "..");
const runtimeDirectory = path.join(repoRoot, "runtime");
const runtimeSnapshotPath = path.join(runtimeDirectory, "demo-snapshot.json");

const runtimeSnapshotFileSchema = z.object({
  leads: leadRecordSchema.array(),
  calls: callEventSchema.array(),
  triageAssessments: triageAssessmentSchema.array(),
  voiceIntakeSessions: voiceIntakeSessionSchema.array().default([]),
  workflowRuns: workflowRunSchema.array().default([]),
  workflowEvents: workflowEventSchema.array().default([]),
  messageEvents: messageEventSchema.array().default([]),
  appointments: appointmentRecordSchema.array().default([]),
  intakePackets: secureIntakePacketSchema.array().default([]),
  documentRequests: documentRequestRecordSchema.array().default([]),
  signatures: signatureRecordSchema.array().default([]),
  documents: documentRecordSchema.array().default([]),
  auditEnvelopes: immutableEventEnvelopeSchema.array().default([]),
  webhookDeliveries: webhookDeliveryRecordSchema.array().default([]),
  adminSettings: adminSettingsSchema.default(defaultAdminSettings),
  lastUpdatedAt: z.string().datetime().optional()
});

export type RuntimeSnapshot = {
  leads: LeadRecord[];
  calls: CallEvent[];
  triageAssessments: TriageAssessment[];
  voiceIntakeSessions: VoiceIntakeSession[];
  workflowRuns: z.infer<typeof workflowRunSchema>[];
  workflowEvents: z.infer<typeof workflowEventSchema>[];
  messageEvents: MessageEventRecord[];
  appointments: AppointmentRecord[];
  intakePackets: SecureIntakePacket[];
  documentRequests: DocumentRequestRecord[];
  signatures: SignatureRecord[];
  documents: DocumentRecord[];
  auditEnvelopes: ImmutableEventEnvelope[];
  webhookDeliveries: WebhookDeliveryRecord[];
  adminSettings: AdminSettings;
  lastUpdatedAt: string;
};

export type DashboardSnapshot = RuntimeSnapshot & {
  summary: DashboardSummary;
};

function normalizeRuntimeSnapshot(input: unknown): RuntimeSnapshot {
  const parsed = runtimeSnapshotFileSchema.parse(input);
  return {
    ...parsed,
    lastUpdatedAt: parsed.lastUpdatedAt ?? new Date().toISOString()
  };
}

function createDefaultRuntimeSnapshot(): RuntimeSnapshot {
  const seed = demoSnapshot();
  return normalizeRuntimeSnapshot({
    leads: seed.leads,
    calls: seed.calls,
    triageAssessments: seed.triageAssessments,
    voiceIntakeSessions: [],
    workflowRuns: [],
    workflowEvents: [],
    messageEvents: [],
    appointments: [],
    intakePackets: [],
    documentRequests: [],
    signatures: [],
    documents: [],
    auditEnvelopes: [],
    webhookDeliveries: [],
    adminSettings: defaultAdminSettings,
    lastUpdatedAt: new Date().toISOString()
  });
}

export function getRuntimeSnapshotPath(): string {
  return runtimeSnapshotPath;
}

export async function readRuntimeSnapshot(): Promise<RuntimeSnapshot> {
  try {
    const raw = await readFile(runtimeSnapshotPath, "utf8");
    return normalizeRuntimeSnapshot(JSON.parse(raw));
  } catch (error) {
    const missing = error instanceof Error && "code" in error && error.code === "ENOENT";
    if (!missing) {
      throw error;
    }

    const snapshot = createDefaultRuntimeSnapshot();
    await writeRuntimeSnapshot(snapshot);
    return snapshot;
  }
}

export async function writeRuntimeSnapshot(snapshot: RuntimeSnapshot): Promise<void> {
  await mkdir(runtimeDirectory, { recursive: true });
  const normalized = normalizeRuntimeSnapshot(snapshot);
  await writeFile(runtimeSnapshotPath, JSON.stringify(normalized, null, 2), "utf8");
}

export async function mutateRuntimeSnapshot<T>(mutator: (snapshot: RuntimeSnapshot) => Promise<T> | T): Promise<T> {
  const snapshot = await readRuntimeSnapshot();
  const result = await mutator(snapshot);
  snapshot.lastUpdatedAt = new Date().toISOString();
  await writeRuntimeSnapshot(snapshot);
  return result;
}

export async function resetRuntimeSnapshot(): Promise<RuntimeSnapshot> {
  const snapshot = createDefaultRuntimeSnapshot();
  await writeRuntimeSnapshot(snapshot);
  return snapshot;
}

export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  const snapshot = await readRuntimeSnapshot();
  return {
    ...snapshot,
    summary: computeDashboardSummary({
      leads: snapshot.leads,
      calls: snapshot.calls
    })
  };
}
