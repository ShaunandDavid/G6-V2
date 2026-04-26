"use client";

import { useState } from "react";

const questions = [
  {
    answer:
      "No. The firm still gets first shot. PiShield protects overflow, after-hours, missed-call, and follow-up gaps so staff receives a clean handoff instead of a cold voicemail.",
    question: "Is this replacing my front desk?"
  },
  {
    answer:
      "No. The voice flow uses an emergency boundary, does not give legal advice, does not promise outcomes, and escalates urgent or unclear situations to human review.",
    question: "Does it give legal advice?"
  },
  {
    answer:
      "Identity, callback number, incident snapshot, injury and treatment basics, urgency, fit level, transfer status, recommended next action, and workflow/audit history.",
    question: "What does my team actually see?"
  },
  {
    answer:
      "Start with the phone lane, office hours, staff notification target, SMS language, emergency wording, and the intake handoff format. Provider smoke tests come before live use.",
    question: "What has to be configured first?"
  }
];

export function ProofOwnerQa() {
  const [activeQuestion, setActiveQuestion] = useState<(typeof questions)[number]>(questions[0]!);

  return (
    <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
      <div className="grid gap-2">
        {questions.map((item) => (
          <button
            key={item.question}
            className={`rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
              item.question === activeQuestion.question
                ? "border-sky-300/40 bg-sky-400/15 text-sky-100"
                : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:bg-white/[0.06]"
            }`}
            type="button"
            onClick={() => setActiveQuestion(item)}
          >
            {item.question}
          </button>
        ))}
      </div>
      <div className="rounded-[28px] border border-white/10 bg-slate-950/70 p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-sky-300">Owner answer</p>
        <h3 className="mt-3 text-2xl font-semibold text-white">{activeQuestion.question}</h3>
        <p className="mt-4 text-sm leading-7 text-slate-300">{activeQuestion.answer}</p>
      </div>
    </div>
  );
}
