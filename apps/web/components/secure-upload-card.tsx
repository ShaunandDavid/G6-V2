"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@xenteck/ui";

type SecureUploadCardProps = {
  leadId?: string;
  leadLabel?: string;
  intakePacketId?: string;
  documentRequestId?: string;
  documentKind?: string;
  requestTitle?: string;
  mode?: "staff" | "public";
  tenantKey?: string;
  uploadToken?: string;
  referenceId?: string;
};

export function SecureUploadCard({
  leadId,
  leadLabel,
  intakePacketId,
  documentRequestId,
  documentKind,
  requestTitle,
  mode = "staff",
  tenantKey,
  uploadToken,
  referenceId
}: SecureUploadCardProps) {
  const [isInteractive, setIsInteractive] = useState(false);
  const [result, setResult] = useState<{ objectKey: string; signedUploadUrl: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsInteractive(true);
  }, []);

  async function handleGenerate() {
    if (!leadId || !intakePacketId || !documentRequestId || !documentKind) {
      setError("No lead is available yet for secure upload.");
      return;
    }

    if (mode === "public" && (!tenantKey || !uploadToken)) {
      setError("This secure upload link is incomplete or expired.");
      return;
    }

    setError(null);
    const response = await fetch("/api/public/uploads", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        ...(mode === "public"
          ? {
              tenantKey,
              intakePacketId,
              documentRequestId,
              uploadToken
            }
          : {}),
        leadId,
        intakePacketId,
        documentRequestId,
        documentKind,
        fileName: `${documentKind.replaceAll("_", "-")}.pdf`,
        contentType: "application/pdf"
      })
    });
    const body = (await response.json()) as { objectKey?: string; signedUploadUrl?: string; error?: string };
    if (!response.ok || !body.objectKey || !body.signedUploadUrl) {
      setError(body.error ?? "Signed upload grant could not be created.");
      return;
    }
    setResult({
      objectKey: body.objectKey,
      signedUploadUrl: body.signedUploadUrl
    });
  }

  return (
    <Card className="space-y-4">
      <h2 className="text-2xl font-semibold text-white">Secure upload lane</h2>
      <p className="text-sm leading-6 text-slate-300">Uploads stay inside the secure intake namespace with signed URLs, PHI-safe object keys, and no sensitive fields in query parameters.</p>
      <p className="text-sm text-slate-400">
        {mode === "public"
          ? `Reference ID: ${referenceId ?? "Unavailable"}`
          : `Lead context: ${leadLabel ?? "No active lead available"}`}
      </p>
      {requestTitle ? <p className="text-sm text-slate-400">Packet request: {requestTitle}</p> : null}
      <Button type="button" onClick={handleGenerate} disabled={!isInteractive}>Generate signed upload link</Button>
      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      {result ? (
        <div className="rounded-[24px] border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <p className="font-medium">Signed upload grant ready.</p>
          <p className="mt-2 break-all">Object key: {result.objectKey}</p>
          <p className="mt-2 break-all">URL: {result.signedUploadUrl}</p>
        </div>
      ) : null}
    </Card>
  );
}
