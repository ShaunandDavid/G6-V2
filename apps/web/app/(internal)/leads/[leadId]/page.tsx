import { Card, SectionHeader } from "@xenteck/ui";
import { LeadOpsPanel } from "../../../../components/lead-ops-panel";
import { LeadStatusBadge } from "../../../../components/lead-status-badge";
import { SecureIntakePacketPanel } from "../../../../components/secure-intake-packet-panel";
import { StaffSessionBar } from "../../../../components/staff-session-bar";
import { requirePageSession } from "../../../../lib/auth";
import { getLeadById, getLeadSecureIntakeWorkspace } from "../../../../lib/platform";

export default async function LeadDetailPage({ params }: { params: Promise<{ leadId: string }> }) {
  const session = await requirePageSession("lead.read");
  const { leadId } = await params;
  const lead = await getLeadById(leadId, session);
  const packetWorkspace = await getLeadSecureIntakeWorkspace(leadId, session);

  return (
    <main className="space-y-8">
      <StaffSessionBar session={session} />
      <SectionHeader
        eyebrow="Lead Detail"
        title={`${lead.firstName} ${lead.lastName}`}
        description="The staff workspace keeps source context, status progression, triage facts, and secure intake actions together so no warm lead gets stranded between teams."
      />
      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <LeadStatusBadge status={lead.status} />
            <p className="text-sm text-slate-400">Source: {lead.sourceName}</p>
            <p className="text-sm text-slate-400">Owner: {lead.assignedUserId ?? "Pending"}</p>
          </div>
          <h2 className="text-3xl font-semibold text-white">Incident summary</h2>
          <p className="text-sm leading-7 text-slate-300">{lead.incidentSummary}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Triage facts</p>
              <p className="mt-2 text-sm text-slate-300">Accident: {lead.accidentType.replaceAll("_", " ")}</p>
              <p className="text-sm text-slate-300">Treatment: {lead.treatmentStatus.replaceAll("_", " ")}</p>
              <p className="text-sm text-slate-300">Liability: {lead.liabilityClarity}</p>
            </div>
            <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Source metadata</p>
              <p className="mt-2 text-sm text-slate-300">Campaign: {lead.campaign ?? "Not captured"}</p>
              <p className="text-sm text-slate-300">Keyword: {lead.keyword ?? "Not captured"}</p>
              <p className="text-sm text-slate-300">Response due: {new Date(lead.responseDueAt).toLocaleString()}</p>
            </div>
          </div>
        </Card>
        <div className="grid gap-6">
          <LeadOpsPanel leadId={lead.id} />
          <SecureIntakePacketPanel
            leadId={lead.id}
            leadStatus={lead.status}
            eligibleForPacket={packetWorkspace.eligibleForPacket}
            packet={packetWorkspace.packet}
            documentRequests={packetWorkspace.documentRequests}
            latestSignature={packetWorkspace.latestSignature}
          />
          <Card className="space-y-4">
            <h3 className="text-xl font-semibold text-white">Action history</h3>
            <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
              <p>Lead created from {lead.sourceName}.</p>
              <p className="mt-2">Secure packet can be requested after qualification or booking.</p>
              <p className="mt-2">Every protected action is expected to emit an immutable audit envelope.</p>
            </div>
          </Card>
        </div>
      </section>
    </main>
  );
}
