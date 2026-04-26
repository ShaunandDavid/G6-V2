"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card } from "@xenteck/ui";

export function CreateAccountForm({ redirectTo = "/staff/dashboard" }: { redirectTo?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(formData: FormData) {
    const password = String(formData.get("password") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");

    if (password !== confirmPassword) {
      setError("Passwords must match");
      return;
    }

    setSubmitting(true);
    setError(null);

    const response = await fetch("/api/auth/register", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        firstName: formData.get("firstName"),
        lastName: formData.get("lastName"),
        email: formData.get("email"),
        password,
        redirectTo
      })
    });

    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setSubmitting(false);
      setError(body.error ?? "Unable to create account");
      return;
    }

    const body = (await response.json()) as { redirectTo: string };
    window.location.assign(body.redirectTo);
  }

  return (
    <Card className="space-y-7 p-6 sm:p-8">
      <p className="text-xs uppercase tracking-[0.28em] text-sky-300">Business account</p>
      <div className="space-y-3">
        <h1 className="font-display text-4xl font-semibold text-white">Create your staff account</h1>
        <p className="max-w-2xl text-sm leading-7 text-slate-400">
          Create a business account for the configured firm so you can sign in and work from the protected staff
          dashboard.
        </p>
      </div>
      <form
        className="grid gap-4"
        method="post"
        action="/api/auth/register"
        onSubmit={async (event) => {
          event.preventDefault();
          await handleSubmit(new FormData(event.currentTarget));
        }}
      >
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <div className="grid gap-4 md:grid-cols-2">
          <input name="firstName" placeholder="First name" className="field-input" required />
          <input name="lastName" placeholder="Last name" className="field-input" required />
        </div>
        <input name="email" type="email" placeholder="Work email" className="field-input" required />
        <input name="password" type="password" placeholder="Password" className="field-input" minLength={12} required />
        <input name="confirmPassword" type="password" placeholder="Confirm password" className="field-input" minLength={12} required />
        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? "Creating account..." : "Create account"}
        </Button>
      </form>
      <div className="space-y-3 border-t border-white/10 pt-5">
        <p className="text-sm text-slate-400">Already have an account?</p>
        <Button asChild variant="secondary">
          <Link href="/staff">Back to sign in</Link>
        </Button>
      </div>
    </Card>
  );
}
