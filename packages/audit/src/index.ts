import { createHash } from "node:crypto";
import { z } from "zod";

export const auditActorSchema = z.object({
  actorType: z.enum(["system", "user", "integration", "ai"]),
  actorId: z.string().optional(),
  actorLabel: z.string().optional()
});

export const auditContextSchema = z.object({
  requestId: z.string().min(1),
  correlationId: z.string().min(1),
  organizationId: z.string().min(1),
  officeId: z.string().optional(),
  ipAddress: z.string().optional(),
  userAgent: z.string().optional()
});

export const immutableEventEnvelopeSchema = z.object({
  id: z.string().min(1),
  category: z.enum(["lead", "workflow", "security", "admin", "system", "webhook"]),
  action: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  occurredAt: z.string().datetime(),
  actor: auditActorSchema,
  context: auditContextSchema,
  changes: z.record(z.string(), z.unknown()).default({}),
  metadata: z.record(z.string(), z.unknown()).default({}),
  previousHash: z.string().optional(),
  hash: z.string().min(1)
});

export type ImmutableEventEnvelope = z.infer<typeof immutableEventEnvelopeSchema>;

export function createImmutableEnvelope(input: Omit<ImmutableEventEnvelope, "hash">): ImmutableEventEnvelope {
  const payload = JSON.stringify(input);
  const hash = createHash("sha256").update(payload).digest("hex");
  return immutableEventEnvelopeSchema.parse({ ...input, hash });
}

export function appendImmutableEvent(existing: ImmutableEventEnvelope[], next: Omit<ImmutableEventEnvelope, "hash" | "previousHash">): ImmutableEventEnvelope {
  const previous = existing.at(-1);
  return createImmutableEnvelope({
    ...next,
    previousHash: previous?.hash
  });
}
