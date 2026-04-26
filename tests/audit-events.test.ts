import { describe, expect, it } from "vitest";
import { appendImmutableEvent } from "@xenteck/audit";

describe("audit envelopes", () => {
  it("chains hashes across appended events", () => {
    const first = appendImmutableEvent([], {
      id: "audit_1",
      category: "lead",
      action: "lead.created",
      entityType: "lead",
      entityId: "lead_1",
      occurredAt: new Date().toISOString(),
      actor: { actorType: "system" },
      context: {
        requestId: "req_1",
        correlationId: "corr_1",
        organizationId: "org_1"
      },
      changes: {},
      metadata: {}
    });

    const second = appendImmutableEvent([first], {
      id: "audit_2",
      category: "workflow",
      action: "lead.assigned",
      entityType: "lead",
      entityId: "lead_1",
      occurredAt: new Date().toISOString(),
      actor: { actorType: "user", actorId: "user_1" },
      context: {
        requestId: "req_2",
        correlationId: "corr_2",
        organizationId: "org_1"
      },
      changes: {},
      metadata: {}
    });

    expect(second.previousHash).toBe(first.hash);
  });
});
