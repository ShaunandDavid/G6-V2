import { describe, expect, it } from "vitest";
import { assertNoSensitiveQueryParams, redactObject, redactText } from "@xenteck/compliance";

describe("redaction helpers", () => {
  it("redacts sensitive strings", () => {
    expect(redactText("Call me at +1 (404) 555-0121")).toContain("[REDACTED]");
  });

  it("redacts nested objects", () => {
    const payload = redactObject({
      phone: "+14045550121",
      nested: {
        summary: "Hospital transport after crash"
      }
    });

    expect(payload.phone).toBe("[REDACTED]");
    expect((payload.nested as { summary: string }).summary).toBe("[REDACTED]");
  });

  it("rejects sensitive query params", () => {
    expect(() => assertNoSensitiveQueryParams(new URL("https://example.com?phone=123"))).toThrow();
  });
});
