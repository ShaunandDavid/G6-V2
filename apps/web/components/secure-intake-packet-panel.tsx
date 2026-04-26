"use client";

import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  DocumentRequestRecord,
  LeadRecord,
  SecureIntakePacket,
  SignatureRecord
} from "@xenteck/core";
import { Badge, Button, Card } from "@xenteck/ui";

type SecureIntakePacketPanelProps = {
  leadId: string;
  leadStatus: LeadRecord["status"];
  eligibleForPacket: boolean;
  packet: SecureIntakePacket | null;
  documentRequests: DocumentRequestRecord[];
  latestSignature: SignatureRecord | null;
};

export function SecureIntakePacketPanel({
  leadId,
  leadStatus,
  eligibleForPacket,
  packet,
  documentRequests,
  latestSignature
}: SecureIntakePacketPanelProps) {
  const router = useRouter();
  const [notice, setNotice] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [generatedLink, setGeneratedLink] = useState<string>("");
  const [pendingAction, setPendingAction] = useState<string>("");

  async function postJson(url: string, body: Record<string, unknown>, successMessage: string) {
    setPendingAction(url);
    setError("");
    setNotice("");

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(body)
    });
    const payload = (await response.json()) as { error?: string; uploadUrl?: string; signingUrl?: string };

    if (!response.ok) {
      setPendingAction("");
      setError(payload.error ?? "The secure intake action could not be completed.");
      return;
    }

    if (payload.uploadUrl) {
      setGeneratedLink(payload.uploadUrl);
    }

    if (payload.signingUrl) {
      setGeneratedLink(payload.signingUrl);
    }

    setNotice(successMessage);
    setPendingAction("");
    startTransition(() => {
      router.refresh();
    });
  }

  const canManageRequests =
    packet && ["draft", "documents_requested", "collecting_documents"].includes(packet.status);
  const canPrepareSignature = packet?.status === "ready_for_signature" && !latestSignature;

  return (
    <Card className="space-y-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-xl font-semibold text-white">Secure intake packet</h3>
          {packet ? <Badge tone="neutral">{packet.status.replaceAll("_", " ")}</Badge> : null}
        </div>
        <p className="text-sm leading-6 text-slate-300">
          Packets turn secure intake into a real controlled lane: requested documents, upload context, and signature preparation all stay tied to the same lead, office, and audit trail.
        </p>
      </div>

      {!packet ? (
        <div className="space-y-3 rounded-[24px] border border-dashed border-white/15 bg-white/[0.03] p-4">
          <p className="text-sm text-slate-300">
            {eligibleForPacket
              ? "This lead is eligible for a secure intake packet."
              : `Packets unlock once the lead reaches a qualified, booked, or retained state. Current lead status: ${leadStatus}.`}
          </p>
          <Button
            type="button"
            disabled={!eligibleForPacket || Boolean(pendingAction)}
            onClick={() =>
              void postJson(
                `/api/internal/leads/${leadId}/packet`,
                {},
                "Secure intake packet created."
              )
            }
          >
            Create secure intake packet
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
            <p>Packet version: {packet.packetVersion}</p>
            <p className="mt-2">Created: {new Date(packet.createdAt).toLocaleString()}</p>
            {latestSignature?.signingUrl ? (
              <p className="mt-2 break-all">Signing URL: {latestSignature.signingUrl}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={!canManageRequests || Boolean(pendingAction)}
              onClick={() =>
                void postJson(
                  `/api/internal/leads/${leadId}/packet/document-requests`,
                  {
                    intakePacketId: packet.id,
                    documentKind: "accident_report",
                    title: "Accident report",
                    instructions: "Upload the police report, incident report, or any written summary of the event."
                  },
                  "Accident report request added."
                )
              }
            >
              Request accident report
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!canManageRequests || Boolean(pendingAction)}
              onClick={() =>
                void postJson(
                  `/api/internal/leads/${leadId}/packet/document-requests`,
                  {
                    intakePacketId: packet.id,
                    documentKind: "treatment_records",
                    title: "Treatment records",
                    instructions: "Upload ER discharge paperwork, provider notes, imaging reports, and bills if available."
                  },
                  "Treatment records request added."
                )
              }
            >
              Request treatment records
            </Button>
            <Button
              type="button"
              disabled={!canPrepareSignature || Boolean(pendingAction)}
              onClick={() =>
                void postJson(
                  `/api/internal/leads/${leadId}/packet/signature`,
                  {
                    intakePacketId: packet.id
                  },
                  "Signature packet prepared."
                )
              }
            >
              Prepare signature packet
            </Button>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
              Document requests
            </h4>
            {documentRequests.length === 0 ? (
              <p className="text-sm text-slate-400">No document requests have been added to this packet yet.</p>
            ) : (
              documentRequests.map((request) => (
                <div
                  key={request.id}
                  className="space-y-3 rounded-[24px] border border-white/10 bg-white/[0.03] p-4"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm font-medium text-white">{request.title}</p>
                    <Badge tone="neutral">{request.status.replaceAll("_", " ")}</Badge>
                  </div>
                  {request.instructions ? (
                    <p className="text-sm leading-6 text-slate-300">{request.instructions}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={!packet || !["requested", "upload_granted"].includes(request.status) || Boolean(pendingAction)}
                      onClick={() =>
                        void postJson(
                          `/api/internal/leads/${leadId}/packet/document-requests/${request.id}/link`,
                          {
                            intakePacketId: packet.id
                          },
                          "Public secure upload link generated."
                        )
                      }
                    >
                      Generate public upload link
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={!packet || request.status !== "upload_granted" || Boolean(pendingAction)}
                      onClick={() =>
                        void postJson(
                          `/api/internal/leads/${leadId}/packet/document-requests/${request.id}/upload`,
                          {
                            intakePacketId: packet.id
                          },
                          "Document request marked as uploaded."
                        )
                      }
                    >
                      Mark upload received
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          {generatedLink ? (
            <div className="rounded-[24px] border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              <p className="font-medium">Latest packet action link</p>
              <p className="mt-2 break-all">{generatedLink}</p>
            </div>
          ) : null}
        </div>
      )}

      {notice ? <p className="text-sm text-emerald-300">{notice}</p> : null}
      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
    </Card>
  );
}
