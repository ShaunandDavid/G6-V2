import Link from "next/link";
import { Button, Card, SectionHeader } from "@xenteck/ui";
import { ProofOwnerQa } from "../../components/proof-owner-qa";

const proofStats = [
  {
    label: "Phone reachability",
    value: "48%",
    body: "of firms were effectively unreachable by phone in Clio's 2024 secret-shopper research.",
    source: "Clio Legal Trends Report, 2024"
  },
  {
    label: "PI response gap",
    value: "26%",
    body: "of personal injury firms in a 1,333-firm study never responded to a web-form lead.",
    source: "Hennessey Digital, 2025"
  },
  {
    label: "Median PI response",
    value: "13 min",
    body: "was the median personal injury firm response time in the same large-sample audit.",
    source: "Hennessey Digital, 2025"
  },
  {
    label: "Speed-to-lead curve",
    value: "7x",
    body: "higher qualification likelihood when businesses responded within one hour in HBR-published research.",
    source: "Harvard Business Review / Oldroyd et al., 2011"
  }
];

const leakPoints = [
  ["Lunch", "The front desk is busy, one call rolls to voicemail, and the lead keeps searching."],
  ["After hours", "A caller with a fresh crash asks for help while competitors are still reachable."],
  ["Weak handoff", "A transcript exists, but staff still has to hunt for urgency, callback, and next action."],
  ["No attribution", "Marketing spend created the call, but source-to-retained tracking stays blurry."]
];

const caseSignals = [
  {
    firm: "Whitley Law Firm",
    metric: "+49% converted leads",
    note: "Named PI firm case study tied to intake workflow and attribution improvements.",
    source: "Lead Docket case study"
  },
  {
    firm: "Walter Clark Legal Group",
    metric: "+47% cases opened",
    note: "Vendor-hosted PI testimonial connected to outsourced intake and bilingual coverage.",
    source: "Alert Communications testimonial"
  },
  {
    firm: "Phillips Law Firm",
    metric: "50% intake time cut",
    note: "Reported intake time reduction from roughly 45-60 minutes to 25-30 minutes.",
    source: "Litify case study"
  },
  {
    firm: "Goldenfarb",
    metric: "$2M reported lift",
    note: "Data-driven intake and operations case study with a concrete revenue claim.",
    source: "Filevine case study"
  }
];

const flowSteps = [
  ["1", "Firm gets first shot", "During business hours, the law firm still owns the first answer."],
  ["2", "Overflow protects the lead", "Missed, after-hours, or ring-threshold calls move into controlled intake."],
  ["3", "Facts become structure", "Name, callback, incident, injury, treatment, police report, attorney status, urgency, and SMS consent are captured."],
  ["4", "Staff gets the next move", "The handoff shows urgency, fit, transfer status, summary, and recommended callback action."]
];

const evidenceNotes = [
  "Use the defensible stats: Clio, Hennessey, HBR/Oldroyd, Martindale-Avvo, and named case studies.",
  "Avoid weak viral claims like '78% of deals go to the first responder' unless a primary source can be verified.",
  "Keep all result language framed as benchmarks, examples, and models - not guarantees."
];

export default function ProofPage() {
  return (
    <main className="space-y-10">
      <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <Card className="border-sky-300/20 bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.22),transparent_38%),rgba(2,6,23,0.9)]">
          <div className="space-y-7">
            <SectionHeader
              eyebrow="QR Proof Page"
              title="Your firm may not need more leads. It may need fewer leaks."
              description="Built for the owner who scans a pamphlet at lunch and wants the intake math fast: missed calls, slow response, after-hours coverage, clean handoff, and the cost of letting paid PI leads go cold."
            />
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" asChild>
                <Link href="/demo">See the voice flow</Link>
              </Button>
            </div>
          </div>
        </Card>
        <Card className="space-y-4 bg-slate-950/80">
          <p className="text-xs font-semibold uppercase tracking-[0.26em] text-sky-300">60-second owner brief</p>
          <div className="grid gap-3">
            {leakPoints.map(([title, body]) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-base font-semibold text-white">{title}</p>
                <p className="mt-2 text-sm leading-6 text-slate-300">{body}</p>
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {proofStats.map((stat) => (
          <Card key={stat.label} className="flex min-h-[260px] flex-col justify-between bg-white/[0.03]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">{stat.label}</p>
              <p className="mt-4 text-5xl font-semibold tracking-tight text-white">{stat.value}</p>
              <p className="mt-4 text-sm leading-6 text-slate-300">{stat.body}</p>
            </div>
            <p className="mt-5 text-xs leading-5 text-slate-500">Source: {stat.source}</p>
          </Card>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <SectionHeader
          eyebrow="Before / After"
          title="A clean intake lane beats a bigger ad budget"
          description="The QR pitch should not say 'AI receptionist.' It should show the operational leak, then show how PiShield protects the first contact without taking control away from the firm."
        />
        <div className="grid gap-3">
          {flowSteps.map(([number, title, body]) => (
            <Card key={title} className="grid gap-4 bg-white/[0.03] sm:grid-cols-[56px_1fr] sm:items-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-400 text-base font-bold text-slate-950">{number}</span>
              <div>
                <h3 className="text-xl font-semibold text-white">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">{body}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <Card className="space-y-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.26em] text-sky-300">Case-study signals</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">Use named examples, but do not oversell them.</h2>
          </div>
          <p className="max-w-xl text-sm leading-6 text-slate-400">
            These are vendor-hosted or industry case studies, so they belong on a proof page as directional evidence - not guaranteed outcomes.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {caseSignals.map((item) => (
            <div key={item.firm} className="rounded-[24px] border border-white/10 bg-white/[0.03] p-5">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">{item.firm}</p>
              <p className="mt-3 text-3xl font-semibold text-white">{item.metric}</p>
              <p className="mt-3 text-sm leading-6 text-slate-300">{item.note}</p>
              <p className="mt-4 text-xs text-slate-500">Source: {item.source}</p>
            </div>
          ))}
        </div>
      </Card>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.26em] text-sky-300">Owner Q&A</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">The compact answer deck for skeptical partners</h2>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              This is a deterministic Q&A panel for the QR page. A live AI sales assistant can come later after the launch content and compliance boundaries are locked.
            </p>
          </div>
          <ProofOwnerQa />
        </Card>
        <Card className="space-y-4 bg-slate-950/80">
          <p className="text-xs font-semibold uppercase tracking-[0.26em] text-sky-300">Proof hygiene</p>
          <h2 className="text-2xl font-semibold text-white">Packed with info, not padded with claims</h2>
          <div className="grid gap-3">
            {evidenceNotes.map((note) => (
              <p key={note} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-6 text-slate-300">
                {note}
              </p>
            ))}
          </div>
        </Card>
      </section>
    </main>
  );
}
