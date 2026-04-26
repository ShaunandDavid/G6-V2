import { Card, SectionHeader } from "@xenteck/ui";

const prompts = [
  "What is your full name?",
  "What type of incident was this?",
  "When and where did it happen?",
  "Were you injured, and have you started treatment?",
  "Was there a police report, and is another attorney involved?",
  "What is the best callback time, and may the team text you?"
];

export default function IntakeSnippetPage() {
  return (
    <main className="space-y-8">
      <SectionHeader
        eyebrow="Intake Snippet"
        title="Short, controlled questions that protect the handoff"
        description="The phone flow collects enough to prioritize and call back intelligently without sounding like a robot or drifting into legal advice."
      />
      <Card className="space-y-4">
        {prompts.map((prompt, index) => (
          <div key={prompt} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Question {index + 1}</p>
            <p className="mt-2 text-lg text-white">{prompt}</p>
          </div>
        ))}
      </Card>
    </main>
  );
}
