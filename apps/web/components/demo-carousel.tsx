"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Button, Card } from "@xenteck/ui";

type DemoStep = {
  title: string;
  body: string;
};

export function DemoCarousel({ steps }: { steps: DemoStep[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const pointerStartX = useRef<number | null>(null);

  const totalSteps = steps.length;
  const progressPercent = ((activeIndex + 1) / totalSteps) * 100;

  function goToStep(index: number) {
    setActiveIndex(Math.max(0, Math.min(index, totalSteps - 1)));
  }

  function goToPreviousStep() {
    goToStep(activeIndex - 1);
  }

  function goToNextStep() {
    goToStep(activeIndex + 1);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    pointerStartX.current = event.clientX;
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (pointerStartX.current === null) {
      return;
    }

    const deltaX = event.clientX - pointerStartX.current;
    pointerStartX.current = null;

    if (Math.abs(deltaX) < 48) {
      return;
    }

    if (deltaX < 0) {
      goToNextStep();
      return;
    }

    goToPreviousStep();
  }

  function handlePointerCancel() {
    pointerStartX.current = null;
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goToPreviousStep();
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      goToNextStep();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-[28px] border border-white/10 bg-white/[0.03] p-4 shadow-[0_18px_44px_rgba(8,15,30,0.18)] sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-sky-300">Guided walkthrough</p>
            <div className="flex items-center gap-3">
              <p className="text-3xl font-semibold text-white">
                {activeIndex + 1} / {totalSteps}
              </p>
              <p className="text-sm text-slate-400">Follow the protected call path from first ring to staff follow-up.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={goToPreviousStep}
              disabled={activeIndex === 0}
              aria-label="Go to previous step"
            >
              Previous
            </Button>
            <Button
              type="button"
              onClick={goToNextStep}
              disabled={activeIndex === totalSteps - 1}
              aria-label="Go to next step"
            >
              Next
            </Button>
          </div>
        </div>

        <div aria-hidden="true" className="h-2 rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-300 transition-[width] duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Demo steps">
        {steps.map((step, index) => {
          const isActive = index === activeIndex;
          return (
            <button
              key={step.title}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-current={isActive ? "step" : undefined}
              onClick={() => goToStep(index)}
              className={[
                "rounded-full border px-4 py-2 text-sm font-medium transition",
                isActive
                  ? "border-sky-300 bg-sky-400/12 text-sky-100"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:bg-white/[0.08]"
              ].join(" ")}
            >
              Step {index + 1}
            </button>
          );
        })}
      </div>

      <div
        className="overflow-hidden"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <div
          className="flex touch-pan-y transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {steps.map((step, index) => {
            const isFinalStep = index === totalSteps - 1;
            return (
              <div key={step.title} className="w-full shrink-0">
                <Card className="min-h-[460px] overflow-hidden bg-[linear-gradient(145deg,rgba(2,6,23,0.97),rgba(15,23,42,0.92))] p-0">
                  <div className="grid gap-0 lg:grid-cols-[1.05fr_0.95fr]">
                    <div className="space-y-6 p-6 sm:p-8 lg:p-10">
                      <div className="space-y-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.32em] text-sky-300">
                          Step {index + 1}
                        </p>
                        <h2 className="text-4xl font-semibold leading-tight text-white sm:text-5xl">
                          {step.title}
                        </h2>
                      </div>
                      <p className="max-w-2xl text-base leading-8 text-slate-200 sm:text-lg">{step.body}</p>
                      {isFinalStep ? (
                        <div className="flex flex-wrap gap-3 pt-4">
                          <Button asChild size="lg">
                            <Link href="/staff">Open staff workspace</Link>
                          </Button>
                          <Button asChild variant="secondary" size="lg">
                            <Link href="/intake">Review intake entry point</Link>
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex min-h-[260px] items-end bg-gradient-to-br from-slate-900/40 via-slate-900/20 to-sky-950/40 p-6 sm:p-8 lg:p-10">
                      <div className="w-full rounded-[28px] border border-white/10 bg-white/[0.04] p-6">
                        <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Outcome in focus</p>
                        <p className="mt-4 text-2xl font-semibold leading-snug text-white">{step.title}</p>
                        <p className="mt-4 text-sm leading-7 text-slate-300">
                          {isFinalStep
                            ? "The firm ends with a protected staff-ready record instead of a missed opportunity."
                            : "Each step preserves momentum so the call stays inside one controlled intake lane."}
                        </p>
                      </div>
                    </div>
                  </div>
                </Card>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
