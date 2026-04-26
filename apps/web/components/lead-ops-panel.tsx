"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@xenteck/ui";

export function LeadOpsPanel({ leadId }: { leadId: string }) {
  const [isInteractive, setIsInteractive] = useState(false);
  const [assignmentMessage, setAssignmentMessage] = useState("");
  const [triageMessage, setTriageMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setIsInteractive(true);
  }, []);

  async function assignLead() {
    setError("");
    const response = await fetch(`/api/internal/leads/${leadId}/assign`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        reason: "Round-robin override for serious after-hours intake."
      })
    });
    const body = (await response.json()) as { lead?: { status: string; assignedUserId?: string }; error?: string };
    if (!response.ok || !body.lead) {
      setError(body.error ?? "Lead assignment could not be completed.");
      return;
    }
    setAssignmentMessage(`Lead is now ${body.lead.status} with owner ${body.lead.assignedUserId}.`);
  }

  async function triageLead() {
    setError("");
    const response = await fetch(`/api/internal/leads/${leadId}/triage`, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        category: "likely_qualified",
        urgencyScore: 82,
        qualificationScore: 85,
        statuteConcern: false,
        factors: [
          {
            label: "Treatment",
            value: "ER and ongoing ortho care",
            impact: "positive",
            rationale: "Strong damages indicator."
          }
        ],
        summary: "Likely qualified PI matter with strong treatment profile.",
        staffEditable: true
      })
    });
    const body = (await response.json()) as { lead?: { status: string; qualificationCategory?: string }; error?: string };
    if (!response.ok || !body.lead) {
      setError(body.error ?? "Lead triage could not be completed.");
      return;
    }
    setTriageMessage(`Lead moved to ${body.lead.status} with category ${body.lead.qualificationCategory}.`);
  }

  return (
    <Card className="space-y-4">
      <h3 className="text-xl font-semibold text-white">Operator actions</h3>
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={assignLead} disabled={!isInteractive}>Assign owner</Button>
        <Button type="button" variant="secondary" onClick={triageLead} disabled={!isInteractive}>Run triage update</Button>
      </div>
      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      {assignmentMessage ? <p className="text-sm text-slate-300">{assignmentMessage}</p> : null}
      {triageMessage ? <p className="text-sm text-slate-300">{triageMessage}</p> : null}
    </Card>
  );
}
