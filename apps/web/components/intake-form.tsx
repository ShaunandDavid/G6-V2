"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card } from "@xenteck/ui";

export function IntakeForm({
  tenantKey,
  officeKey
}: {
  tenantKey: string;
  officeKey?: string;
}) {
  const router = useRouter();
  const [isInteractive, setIsInteractive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsInteractive(true);
  }, []);

  async function handleSubmit(formData: FormData) {
    setSubmitting(true);
    setError(null);

    const payload = {
      tenantKey,
      ...(officeKey ? { officeKey } : {}),
      firstName: formData.get("firstName"),
      lastName: formData.get("lastName"),
      phone: formData.get("phone"),
      email: formData.get("email") || undefined,
      preferredLanguage: "en",
      accidentDate: formData.get("accidentDate"),
      accidentType: formData.get("accidentType"),
      jurisdictionState: formData.get("jurisdictionState"),
      injurySeverity: formData.get("injurySeverity"),
      treatmentStatus: formData.get("treatmentStatus"),
      liabilityClarity: formData.get("liabilityClarity"),
      insuranceKnowledge: formData.get("insuranceKnowledge"),
      representationStatus: formData.get("representationStatus"),
      statuteConcern: formData.get("statuteConcern") === "on",
      incidentSummary: formData.get("incidentSummary"),
      consentToText: formData.get("consentToText") === "on",
      consentToEmail: formData.get("consentToEmail") === "on",
      sourceChannel: "website_form",
      sourceName: "Shield Intake",
      landingPage:
        typeof window === "undefined"
          ? undefined
          : new URL(window.location.pathname, window.location.origin).toString()
    };

    const response = await fetch("/api/public/leads", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      setSubmitting(false);
      setError("We could not submit your intake. Please review the form and try again.");
      return;
    }

    const result = (await response.json()) as {
      lead: { id: string };
      recommendedStatusPage?: string;
    };
    router.push(result.recommendedStatusPage ?? `/status/${result.lead.id}`);
  }

  return (
    <Card className="space-y-8 p-6 sm:p-8">
      <div className="space-y-3">
        <h2 className="text-2xl font-semibold text-white">Start protected intake</h2>
        <p className="max-w-2xl text-sm leading-7 text-slate-400">Mobile-first intake designed to reduce abandonment, capture PI specifics quickly, and hand a clean case summary to staff.</p>
      </div>
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          await handleSubmit(new FormData(event.currentTarget));
        }}
      >
        <input name="firstName" placeholder="First name" className="field-input" required />
        <input name="lastName" placeholder="Last name" className="field-input" required />
        <input name="phone" placeholder="Phone number" className="field-input" required />
        <input name="email" placeholder="Email address" type="email" className="field-input" />
        <input aria-label="Accident date" name="accidentDate" type="date" className="field-input" required />
        <input aria-label="Jurisdiction state" name="jurisdictionState" defaultValue="GA" maxLength={2} className="field-input" required />
        <select aria-label="Accident type" name="accidentType" className="field-select" defaultValue="motor_vehicle">
          <option value="motor_vehicle">Motor vehicle</option>
          <option value="truck">Truck</option>
          <option value="slip_and_fall">Slip and fall</option>
          <option value="medical_malpractice">Medical malpractice</option>
          <option value="other">Other</option>
        </select>
        <select aria-label="Injury severity" name="injurySeverity" className="field-select" defaultValue="moderate">
          <option value="minor">Minor</option>
          <option value="moderate">Moderate</option>
          <option value="serious">Serious</option>
          <option value="catastrophic">Catastrophic</option>
        </select>
        <select aria-label="Treatment status" name="treatmentStatus" className="field-select" defaultValue="evaluated">
          <option value="not_started">Not started</option>
          <option value="evaluated">Evaluated</option>
          <option value="ongoing">Ongoing</option>
          <option value="completed">Completed</option>
        </select>
        <select aria-label="Liability clarity" name="liabilityClarity" className="field-select" defaultValue="uncertain">
          <option value="clear">Clear</option>
          <option value="mixed">Mixed</option>
          <option value="uncertain">Uncertain</option>
          <option value="unknown">Unknown</option>
        </select>
        <select aria-label="Insurance knowledge" name="insuranceKnowledge" className="field-select" defaultValue="unknown">
          <option value="known">Known</option>
          <option value="partial">Partial</option>
          <option value="unknown">Unknown</option>
        </select>
        <select aria-label="Representation status" name="representationStatus" className="field-select" defaultValue="unrepresented">
          <option value="unrepresented">Unrepresented</option>
          <option value="previous_counsel">Previous counsel</option>
          <option value="currently_represented">Currently represented</option>
        </select>
        <textarea name="incidentSummary" placeholder="What happened and what treatment have you received?" className="field-textarea min-h-32 md:col-span-2" required />
        <label className="flex items-center gap-3 rounded-2xl bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
          <input name="statuteConcern" type="checkbox" className="h-4 w-4 rounded border-white/20 bg-white/5" />
          There is a statute or deadline concern.
        </label>
        <label className="flex items-center gap-3 rounded-2xl bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
          <input name="consentToText" type="checkbox" defaultChecked className="h-4 w-4 rounded border-white/20 bg-white/5" />
          I consent to text follow-up.
        </label>
        <label className="flex items-center gap-3 rounded-2xl bg-white/[0.03] px-4 py-3 text-sm text-slate-300 md:col-span-2">
          <input name="consentToEmail" type="checkbox" defaultChecked className="h-4 w-4 rounded border-white/20 bg-white/5" />
          I consent to email follow-up and secure intake instructions.
        </label>
        {error ? <p className="text-sm text-rose-300 md:col-span-2">{error}</p> : null}
        <div className="md:col-span-2">
          <Button type="submit" disabled={submitting || !isInteractive}>
            {submitting ? "Submitting..." : "Submit protected intake"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
