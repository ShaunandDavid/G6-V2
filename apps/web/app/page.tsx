import Image from "next/image";
import Link from "next/link";
import { Button, Card, SectionHeader, StatCard } from "@xenteck/ui";

const intakeSteps = [
  "Firm gets first shot during office hours.",
  "Overflow answers before the lead cools off.",
  "Structured PI facts become a clean staff handoff.",
  "Caller receives immediate follow-up SMS when consented."
];

export default function HomePage() {
  return (
    <main className="space-y-12">
      <section className="grid items-center gap-10 lg:grid-cols-[1fr_0.95fr] lg:gap-12">
        <div className="max-w-3xl space-y-8 py-2 sm:py-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden">
              <Image
                src="/brand/xenteck-mark-transparent.png"
                alt="XenTeck logo"
                width={54}
                height={54}
                className="h-14 w-14 object-contain"
                priority
              />
            </div>
            <p className="rounded-full border border-sky-300/15 bg-white/[0.05] px-4 py-2 text-sm text-slate-300 shadow-[0_10px_30px_rgba(15,23,42,0.18)]">
              Fast protected intake for personal injury firms
            </p>
          </div>
          <div className="space-y-6">
            <h1 className="font-display text-[3.35rem] leading-[1.02] text-white sm:text-[4.35rem] xl:text-[4.9rem]">
              Stop losing PI calls between the first ring and the first follow-up.
            </h1>
            <p className="max-w-2xl text-base leading-8 text-slate-300 sm:text-lg">
              XenTeck Shield G6 protects one law firm&apos;s inbound phone lane: first the front desk gets a fair shot, then overflow voice intake captures the facts, alerts staff, and keeps the lead moving before another firm answers.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/demo">See the call flow</Link>
            </Button>
            <Button variant="secondary" asChild>
              <Link href="/proof">Open QR proof page</Link>
            </Button>
          </div>
        </div>
        <div className="space-y-5 lg:pl-4 lg:pt-20">
          <div className="space-y-1 text-center lg:text-left">
            <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Call flow preview</p>
            <p className="text-sm leading-6 text-slate-400">A simple view of the live intake lane staff receives.</p>
          </div>
          <div className="max-w-[520px] space-y-4 text-left">
            <div className="rounded-[28px] border border-white/8 bg-[linear-gradient(180deg,rgba(15,23,42,0.72),rgba(15,23,42,0.46))] p-5 shadow-[0_18px_60px_rgba(2,6,23,0.18)]">
              <div className="rounded-[22px] border border-sky-400/12 bg-[linear-gradient(180deg,rgba(14,25,46,0.9),rgba(10,18,35,0.82))] p-4">
                <div className="space-y-3 rounded-[18px] bg-slate-950/55 p-4">
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-slate-400">Incoming PI lead</p>
                    <p className="text-xl font-semibold text-white">Missed call becomes structured intake</p>
                  </div>
                  <div className="space-y-2">
                    <div className="rounded-full bg-white/[0.08] px-4 py-2 text-sm text-slate-300">Ring threshold reached</div>
                    <div className="rounded-full bg-sky-500/20 px-4 py-2 text-sm text-sky-100">Voice intake answers calmly</div>
                    <div className="rounded-full bg-white/[0.08] px-4 py-2 text-sm text-slate-300">Staff handoff ready</div>
                  </div>
                </div>
              </div>
            </div>
            <p className="max-w-md text-sm leading-6 text-slate-500">
              This preview stays focused on one clean intake path instead of a cluttered generic platform story.
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <StatCard label="First response" value="Seconds" helper="Voice overflow starts the moment configured routing says the call is at risk." />
        <StatCard label="Primary lane" value="Phone" helper="Built for inbound PI calls first, not generic CRM activity." />
        <StatCard label="Handoff" value="Clean" helper="Identity, callback, case snapshot, urgency, fit, and next action." />
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <SectionHeader
          eyebrow="How It Works"
          title="A narrow intake weapon for one firm"
          description="The system keeps the existing org, office, audit, workflow, and queue architecture, but runs as a single-client deployment with one configured tenant and one configured phone workflow."
        />
        <div className="grid gap-3">
          {intakeSteps.map((step, index) => (
            <Card key={step} className="flex items-center gap-4 p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-sm font-bold text-sky-100">{index + 1}</span>
              <p className="text-sm leading-6 text-slate-300">{step}</p>
            </Card>
          ))}
        </div>
      </section>
    </main>
  );
}
