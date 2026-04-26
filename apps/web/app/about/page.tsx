import { Card, SectionHeader } from "@xenteck/ui";

export default function AboutPage() {
  return (
    <main className="space-y-8">
      <SectionHeader
        eyebrow="About"
        title="Built for PI intake leakage, not AI novelty"
        description="XenTeck Shield PI is a focused revenue-capture system for personal injury firms that cannot afford slow response, missed calls, or messy handoffs."
      />
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <h2 className="text-2xl font-semibold text-white">Narrow by design</h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">The first deployment is one firm, one office, one phone lane, and one strong general PI intake path.</p>
        </Card>
        <Card>
          <h2 className="text-2xl font-semibold text-white">Operationally serious</h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">Every important action lands in persistence, workflow history, and audit records instead of disappearing into a sidecar.</p>
        </Card>
        <Card>
          <h2 className="text-2xl font-semibold text-white">Human handoff first</h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">The product helps staff call back faster with better context. It does not give legal advice or promise outcomes.</p>
        </Card>
      </div>
    </main>
  );
}
