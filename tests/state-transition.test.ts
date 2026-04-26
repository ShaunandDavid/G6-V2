import { describe, expect, it } from "vitest";
import { demoSnapshot } from "@xenteck/core";
import { canTransition, transitionLeadStatus } from "@xenteck/workflows";

describe("lead state transitions", () => {
  it("allows expected deterministic transitions", () => {
    expect(canTransition("acknowledged", "assigned")).toBe(true);
    expect(canTransition("retained", "qualified")).toBe(false);
  });

  it("creates an explicit workflow event", () => {
    const lead = demoSnapshot().leads[1];
    const result = transitionLeadStatus({
      lead,
      to: "assigned",
      actorType: "user",
      actorId: "user_1",
      reason: "Round-robin assignment"
    });

    expect(result.lead.status).toBe("assigned");
    expect(result.workflowEvent.previousStatus).toBe("acknowledged");
    expect(result.workflowEvent.nextStatus).toBe("assigned");
  });
});
