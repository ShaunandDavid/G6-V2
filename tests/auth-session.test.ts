import { describe, expect, it } from "vitest";
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySignedSessionToken
} from "@xenteck/auth";

describe("auth session primitives", () => {
  it("hashes and verifies passwords with scrypt", async () => {
    const password = "ShieldPI-local-demo-2026!";
    const hash = await hashPassword(password);

    await expect(verifyPassword(password, hash)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password-value", hash)).resolves.toBe(false);
  });

  it("signs and verifies opaque session tokens", () => {
    const rawToken = "raw-session-token";
    const secret = "s".repeat(32);
    const signedToken = signSessionToken(rawToken, secret);

    expect(verifySignedSessionToken(signedToken, secret)).toBe(rawToken);
    expect(verifySignedSessionToken(`${signedToken}tamper`, secret)).toBeNull();
  });
});
