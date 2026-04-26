"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card } from "@xenteck/ui";

export function LoginForm({ redirectTo = "/staff/dashboard" }: { redirectTo?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(formData: FormData) {
    setSubmitting(true);
    setError(null);

    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        email: formData.get("email"),
        password: formData.get("password"),
        redirectTo
      })
    });

    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setSubmitting(false);
      setError(body.error ?? "Unable to sign in");
      return;
    }

    const body = (await response.json()) as { redirectTo: string };
    window.location.assign(body.redirectTo);
  }

  return (
    <Card className="space-y-7 p-6 sm:p-8">
      <p className="text-xs uppercase tracking-[0.28em] text-sky-300">Staff access</p>
      <div className="space-y-3">
        <h1 className="font-display text-4xl font-semibold text-white">Sign in to Shield PI</h1>
        <p className="max-w-2xl text-sm leading-7 text-slate-400">
          Sign in to your staff workspace to review missed calls, recent call activity, and customer contacts in
          the correct office scope.
        </p>
      </div>
      <form
        className="grid gap-4"
        method="post"
        action="/api/auth/login"
        onSubmit={async (event) => {
          event.preventDefault();
          await handleSubmit(new FormData(event.currentTarget));
        }}
      >
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <input name="email" type="email" placeholder="Staff email" className="field-input" required />
        <input name="password" type="password" placeholder="Password" className="field-input" required />
        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? "Signing in..." : "Continue to dashboard"}
        </Button>
      </form>
      <div className="space-y-3 border-t border-white/10 pt-5">
        <p className="text-sm text-slate-400">Need a business account?</p>
        <Button asChild variant="secondary">
          <Link href="/staff/create-account">Create account</Link>
        </Button>
      </div>
    </Card>
  );
}
