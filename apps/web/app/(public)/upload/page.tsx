import { SectionHeader } from "@xenteck/ui";
import { SecureUploadCard } from "../../../components/secure-upload-card";
import { StaffSessionBar } from "../../../components/staff-session-bar";
import { requirePageSession } from "../../../lib/auth";
import { getDefaultStaffSecureUploadContext } from "../../../lib/platform";

export default async function UploadPage() {
  const session = await requirePageSession("secure_intake.write");
  const defaultContext = await getDefaultStaffSecureUploadContext(session);

  return (
    <main className="space-y-6">
      <StaffSessionBar session={session} />
      <SectionHeader
        eyebrow="Secure Intake Lane"
        title="Signed upload workflow"
        description="Protected uploads now attach to a real secure intake packet and document request, not loose document metadata."
      />
      {defaultContext ? (
        <SecureUploadCard
          leadId={defaultContext.lead.id}
          leadLabel={`${defaultContext.lead.firstName} ${defaultContext.lead.lastName}`}
          intakePacketId={defaultContext.packet.id}
          documentRequestId={defaultContext.documentRequest.id}
          documentKind={defaultContext.documentRequest.documentKind}
          requestTitle={defaultContext.documentRequest.title}
        />
      ) : (
        <div className="rounded-[24px] border border-dashed border-white/15 bg-white/[0.03] p-6 text-sm text-slate-300">
          No open packet document requests are ready for upload. Create a secure intake packet from a qualified lead and add a document request first.
        </div>
      )}
    </main>
  );
}
