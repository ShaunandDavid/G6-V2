import { SectionHeader } from "@xenteck/ui";
import { SecureUploadCard } from "../../../../components/secure-upload-card";
import { getPublicSecureUploadPageContext } from "../../../../lib/platform";

export default async function PublicUploadPage({
  params,
  searchParams
}: {
  params: Promise<{ tenantKey: string }>;
  searchParams: Promise<{ leadId?: string; packetId?: string; requestId?: string; token?: string }>;
}) {
  const { tenantKey } = await params;
  const { leadId, packetId, requestId, token } = await searchParams;

  if (!leadId || !packetId || !requestId || !token) {
    throw new Error("Secure upload link is incomplete or expired");
  }

  const context = await getPublicSecureUploadPageContext({
    tenantKey,
    leadId,
    intakePacketId: packetId,
    documentRequestId: requestId,
    uploadToken: token
  });

  return (
    <main className="space-y-6">
      <SectionHeader
        eyebrow="Secure Intake"
        title={`${context.tenant.organizationName} secure uploads`}
        description={`This upload lane is pinned to ${context.tenant.officeName} and only grants signed object paths inside the secure intake boundary.`}
      />
      <SecureUploadCard
        mode="public"
        leadId={context.leadId}
        intakePacketId={context.packetId}
        documentRequestId={context.documentRequest.id}
        documentKind={context.documentRequest.documentKind}
        requestTitle={context.documentRequest.title}
        tenantKey={context.tenant.tenantKey}
        uploadToken={token}
        referenceId={context.leadId}
      />
    </main>
  );
}
