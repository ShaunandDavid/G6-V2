import { describe, expect, it } from "vitest";
import { assertPermission, canAccessScope, hasPermission } from "@xenteck/auth";

describe("RBAC", () => {
  const managerSession = {
    sessionId: "session_1",
    userId: "user_1",
    email: "manager@example.com",
    firstName: "Taylor",
    lastName: "West",
    organizationId: "org_demo",
    officeId: "office_demo",
    roles: ["intake_manager"] as const,
    mfaRequired: true,
    mfaSatisfied: true,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString()
  };

  it("grants manager access to lead assignment", () => {
    expect(hasPermission(managerSession, "lead.assign")).toBe(true);
  });

  it("requires MFA for sensitive roles", () => {
    expect(() =>
      assertPermission(
        {
          ...managerSession,
          mfaRequired: true,
          mfaSatisfied: false
        },
        "lead.assign"
      ),
    ).toThrow("MFA");
  });

  it("blocks office-scoped staff from other offices", () => {
    expect(
      canAccessScope(managerSession, {
        organizationId: "org_demo",
        officeId: "office_other"
      })
    ).toBe(true);

    expect(
      canAccessScope(
        {
          ...managerSession,
          roles: ["reviewer"] as const
        },
        {
          organizationId: "org_demo",
          officeId: "office_other"
        }
      )
    ).toBe(false);
  });
});
