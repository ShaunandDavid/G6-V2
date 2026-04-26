import { SectionHeader } from "@xenteck/ui";
import { DemoCarousel } from "../../components/demo-carousel";

const steps = [
  {
    title: "Call arrives",
    body: "Twilio posts the inbound call to the verified voice intake route so the system can start from a trusted, signed request."
  },
  {
    title: "Firm first shot",
    body: "During business hours, the configured live transfer target rings first so the firm keeps a fair chance to answer the call directly."
  },
  {
    title: "Overflow intake",
    body: "If the call is unanswered or arrives after hours, voice intake gathers the essential PI facts in a calm, structured sequence before the lead cools off."
  },
  {
    title: "Staff handoff",
    body: "The system stores the lead, triage result, call record, workflow history, audit trail, and a clean staff note so the next action is ready immediately."
  },
  {
    title: "Follow-up",
    body: "When SMS consent is captured, the acknowledgement is sent or queued through the existing delivery path so the caller gets a prompt next step without manual chasing."
  }
];

export default function DemoPage() {
  return (
    <main className="space-y-8">
      <SectionHeader
        eyebrow="Live Flow Demo"
        title="One inbound PI call, one protected lane"
        description="Walk through the launch-scope PI phone path step by step with a cleaner, calmer view of how one protected intake lane behaves."
      />
      <DemoCarousel steps={steps} />
    </main>
  );
}
