import { createHmac } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { demoIds, demoPublicContext } from "@xenteck/core";

async function loginAsStaff(
  page: Page,
  options: {
    email?: string;
    expectedUrl?: RegExp;
  } = {}
) {
  await page.goto("/login");
  await page.getByPlaceholder("Staff email").fill(options.email ?? "intake.manager@example.com");
  await page.getByPlaceholder("Password").fill("ShieldPI-local-demo-2026!");
  await page.getByRole("button", { name: "Continue to staff workspace" }).click();
  await expect(page).toHaveURL(options.expectedUrl ?? /\/dashboard$/, { timeout: 15_000 });
}

test("form lead submit redirects to status page", async ({ page }) => {
  await page.goto(`/intake/${demoPublicContext.tenantKey}`);
  await page.getByPlaceholder("First name").fill("Avery");
  await page.getByPlaceholder("Last name").fill("Cole");
  await page.getByPlaceholder("Phone number").fill("+14045550121");
  await page.getByPlaceholder("Email address").fill("avery@example.com");
  await page.getByLabel("Accident date").fill("2026-03-18");
  await page.getByPlaceholder("What happened and what treatment have you received?").fill("Rear-end collision with ER transport and follow-up care.");
  await page.getByRole("button", { name: "Submit protected intake" }).click();
  await expect(page).toHaveURL(/\/status\/[0-9a-f-]+(\?.*)?$/, { timeout: 15_000 });
});

test("missed-call recovery webhook is accepted with a valid signature", async ({ request }) => {
  const body = JSON.stringify({
    organizationId: demoIds.organizationId,
    officeId: demoIds.officeId,
    callSid: "CA123",
    fromPhone: "+14045550121",
    toPhone: "+14045550000",
    answered: false,
    durationSeconds: 0,
    ringDurationSeconds: 20,
    occurredAt: new Date().toISOString()
  });
  const timestamp = "1711111111";
  const secret = "development-secret";

  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  const response = await request.post("/api/webhooks/twilio/voice", {
    data: body,
    headers: {
      "content-type": "application/json",
      "x-signature": signature,
      "x-timestamp": timestamp
    }
  });

  expect(response.ok()).toBeTruthy();
});

test("lead assignment action shows a success message", async ({ page }) => {
  await loginAsStaff(page);
  await page.goto(`/leads/${demoIds.afterHoursLeadId}`);
  await page.getByRole("button", { name: "Assign owner" }).click();
  await expect(page.getByText("Lead is now")).toBeVisible();
});

test("triage action shows a success message", async ({ page }) => {
  await loginAsStaff(page);
  await page.goto(`/leads/${demoIds.afterHoursLeadId}`);
  await page.getByRole("button", { name: "Run triage update" }).click();
  await expect(page.getByText("Lead moved to")).toBeVisible();
});

test("booking flow confirms consult reservation", async ({ page }) => {
  await page.goto(
    `/booking?tenant=${demoPublicContext.tenantKey}&officeKey=${demoPublicContext.officeKey}&leadId=${demoIds.primaryLeadId}`
  );
  await page.getByRole("button", { name: "Book selected consult" }).click();
  await expect(page.getByText("Consult reserved")).toBeVisible();
});

test("secure upload flow generates a signed link", async ({ page }) => {
  await loginAsStaff(page);
  await page.goto("/upload");
  await page.getByRole("button", { name: "Generate signed upload link" }).click();
  await expect(page.getByText("Signed upload grant ready.")).toBeVisible({ timeout: 15_000 });
});

test("admin configuration change shows success state", async ({ page }) => {
  await loginAsStaff(page, {
    email: "admin@example.com"
  });
  await page.goto("/settings");
  await page.getByLabel("ring-timeout-seconds").fill("35");
  await page.getByRole("button", { name: "Save after-hours rules" }).click();
  await expect(page.getByText("Configuration changes staged successfully.")).toBeVisible();
});
