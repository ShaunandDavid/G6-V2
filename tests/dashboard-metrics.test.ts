import { describe, expect, it } from "vitest";
import { computeDashboardSummary, demoSnapshot } from "@xenteck/core";

describe("dashboard metrics", () => {
  it("computes summary metrics from a lead set", () => {
    const snapshot = demoSnapshot();
    const summary = computeDashboardSummary({
      leads: snapshot.leads,
      calls: snapshot.calls
    });

    expect(summary.medianSpeedToLeadMinutes).toBeGreaterThanOrEqual(0);
    expect(summary.missedCallRate).toBeGreaterThanOrEqual(0);
    expect(summary.afterHoursCaptureRate).toBeGreaterThan(0);
  });
});
