import { Badge, Card, SectionHeader, StatCard } from "@xenteck/ui";
import { StaffSessionBar } from "../../../components/staff-session-bar";
import { requirePageSession } from "../../../lib/auth";
import { getDashboardView } from "../../../lib/platform";

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function formatSeconds(value: number) {
  if (value <= 0) return "0s";
  if (value < 60) return `${value}s`;
  return `${Math.round(value / 60)}m`;
}

export default async function StaffDashboardPage() {
  const session = await requirePageSession("dashboard.read");
  const data = await getDashboardView(session);

  return (
    <main className="space-y-8">
      <StaffSessionBar session={session} />
      <SectionHeader
        eyebrow="Staff Dashboard"
        title="Business visibility without extra CRM overhead"
        description="Review missed calls, recent call activity, and customer contacts from the existing intake records tied to your organization and office scope."
      />

      <section className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Missed Calls"
          value={String(data.missedCalls.length)}
          helper="Inbound calls that were not answered live"
        />
        <StatCard
          label="Recent Calls"
          value={String(data.recentCalls.length)}
          helper="Latest call records in this staff scope"
        />
        <StatCard
          label="Contacts"
          value={String(data.contacts.length)}
          helper="Customer and contact records from current leads"
        />
        <StatCard
          label="Missed Rate"
          value={`${Math.round(data.summary.missedCallRate * 100)}%`}
          helper="Share of inbound calls marked unanswered"
        />
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <Card className="space-y-4 xl:col-span-1">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold text-white">Missed Calls</h2>
            <Badge tone={data.missedCalls.length > 0 ? "warning" : "success"}>
              {data.missedCalls.length > 0 ? "Needs review" : "Clear"}
            </Badge>
          </div>
          {data.missedCalls.length === 0 ? (
            <p className="text-sm leading-6 text-slate-300">No missed or unanswered calls are in the current staff scope.</p>
          ) : (
            <div className="space-y-3">
              {data.missedCalls.map((call) => (
                <div key={call.id} className="rounded-[24px] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-lg font-semibold text-white">{call.contactName}</p>
                  <p className="text-sm text-slate-300">{call.fromPhone}</p>
                  <p className="text-sm text-slate-400">
                    {formatDateTime(call.occurredAt)} - ring {formatSeconds(call.ringDurationSeconds)}
                  </p>
                  <p className="text-sm text-slate-500">{call.sourceChannel}</p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-4 xl:col-span-1">
          <h2 className="text-2xl font-semibold text-white">Call History</h2>
          {data.recentCalls.length === 0 ? (
            <p className="text-sm leading-6 text-slate-300">No call history is available yet for this dashboard scope.</p>
          ) : (
            <div className="space-y-3">
              {data.recentCalls.map((call) => (
                <div key={call.id} className="rounded-[24px] border border-white/10 bg-white/[0.04] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-lg font-semibold text-white">{call.contactName}</p>
                    <Badge tone={call.answered ? "success" : "warning"}>{call.answered ? "Answered" : "Missed"}</Badge>
                  </div>
                  <p className="text-sm text-slate-300">{call.fromPhone} to {call.toPhone}</p>
                  <p className="text-sm text-slate-400">
                    {formatDateTime(call.occurredAt)} - duration {formatSeconds(call.durationSeconds)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-4 xl:col-span-1">
          <h2 className="text-2xl font-semibold text-white">Customers / Contacts</h2>
          {data.contacts.length === 0 ? (
            <p className="text-sm leading-6 text-slate-300">No customer or contact records are available yet in this staff scope.</p>
          ) : (
            <div className="space-y-3">
              {data.contacts.map((contact) => (
                <div key={contact.id} className="rounded-[24px] border border-white/10 bg-white/[0.04] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-lg font-semibold text-white">{contact.name}</p>
                    <Badge tone="neutral">{contact.statusLabel}</Badge>
                  </div>
                  <p className="text-sm text-slate-300">{contact.phone}</p>
                  <p className="text-sm text-slate-400">{contact.email ?? "No email on file"}</p>
                  <p className="text-sm text-slate-500">
                    {contact.sourceName} - {formatDateTime(contact.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>
    </main>
  );
}
