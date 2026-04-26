import { describe, expect, it } from "vitest";
import { publicLeadIntakeSchema } from "@xenteck/core";

describe("publicLeadIntakeSchema", () => {
  it("accepts a complete PI intake payload", () => {
    const parsed = publicLeadIntakeSchema.parse({
      organizationId: "org_demo",
      officeId: "office_demo",
      firstName: "Avery",
      lastName: "Cole",
      phone: "+14045550121",
      email: "avery@example.com",
      preferredLanguage: "en",
      accidentDate: "2026-03-18",
      accidentType: "motor_vehicle",
      jurisdictionState: "GA",
      injurySeverity: "serious",
      treatmentStatus: "ongoing",
      liabilityClarity: "clear",
      insuranceKnowledge: "partial",
      representationStatus: "unrepresented",
      statuteConcern: false,
      incidentSummary: "Rear-end collision with ambulance transport and ongoing care.",
      consentToText: true,
      consentToEmail: true,
      sourceChannel: "website_form",
      sourceName: "Shield Intake"
    });

    expect(parsed.sourceChannel).toBe("website_form");
  });

  it("rejects incomplete payloads", () => {
    expect(() =>
      publicLeadIntakeSchema.parse({
        organizationId: "org_demo"
      }),
    ).toThrow();
  });
});
