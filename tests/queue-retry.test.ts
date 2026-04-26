import { describe, expect, it } from "vitest";
import { demoSnapshot } from "@xenteck/core";
import { buildDayZeroFollowUpPlan, shouldScheduleStep } from "@xenteck/workflows";

describe("follow-up scheduling", () => {
  it("builds a deterministic day-zero sequence", () => {
    const plan = buildDayZeroFollowUpPlan({
      sourceChannel: "after_hours_voice",
      afterHours: true
    });

    expect(plan).toHaveLength(3);
    expect(plan[0]?.templateKey).toBe("after_hours_ack_sms");
  });

  it("respects quiet-hours guardrails", () => {
    const lead = demoSnapshot().leads[1];
    const voiceStep = buildDayZeroFollowUpPlan({
      sourceChannel: lead.sourceChannel,
      afterHours: true
    })[2];

    expect(shouldScheduleStep({ lead, step: voiceStep, currentHour: 23 })).toBe(false);
  });
});
