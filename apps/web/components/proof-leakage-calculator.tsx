"use client";

import { useState } from "react";
import { Card } from "@xenteck/ui";

const currency = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 0,
  style: "currency"
});

function clampNumber(value: number, min: number, max: number) {
  if (Number.isNaN(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, value));
}

function NumberField(input: {
  label: string;
  max: number;
  min: number;
  prefix?: string;
  suffix?: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <span className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">{input.label}</span>
      <div className="flex items-center gap-2">
        {input.prefix ? <span className="text-slate-400">{input.prefix}</span> : null}
        <input
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-lg font-semibold text-white outline-none focus:border-sky-300"
          max={input.max}
          min={input.min}
          type="number"
          value={input.value}
          onChange={(event) => input.onChange(clampNumber(Number(event.target.value), input.min, input.max))}
        />
        {input.suffix ? <span className="text-slate-400">{input.suffix}</span> : null}
      </div>
      <input
        aria-label={`${input.label} slider`}
        className="accent-sky-400"
        max={input.max}
        min={input.min}
        type="range"
        value={input.value}
        onChange={(event) => input.onChange(clampNumber(Number(event.target.value), input.min, input.max))}
      />
    </label>
  );
}

export function ProofLeakageCalculator() {
  const [missedCalls, setMissedCalls] = useState(18);
  const [qualifiedRate, setQualifiedRate] = useState(25);
  const [retainedRate, setRetainedRate] = useState(20);
  const [recoveryRate, setRecoveryRate] = useState(50);
  const [averageFee, setAverageFee] = useState(8500);

  const qualifiedLeads = missedCalls * (qualifiedRate / 100);
  const expectedRetainers = qualifiedLeads * (retainedRate / 100);
  const recoveredRetainers = expectedRetainers * (recoveryRate / 100);
  const monthlyRecovery = recoveredRetainers * averageFee;
  const annualRecovery = monthlyRecovery * 12;

  return (
    <Card className="grid gap-6 border-sky-300/20 bg-[radial-gradient(circle_at_top_right,rgba(14,165,233,0.18),transparent_34%),rgba(2,6,23,0.88)] lg:grid-cols-[1.05fr_0.95fr]">
      <div className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.26em] text-sky-300">Interactive leakage model</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">What could a missed-call gap be worth?</h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            This is not a guarantee or legal marketing claim. It is a quick owner conversation model: plug in conservative numbers and see why intake discipline matters.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField label="Missed or overflow calls per month" max={100} min={0} value={missedCalls} onChange={setMissedCalls} />
          <NumberField label="Qualified lead rate" max={100} min={0} suffix="%" value={qualifiedRate} onChange={setQualifiedRate} />
          <NumberField label="Retained rate after qualification" max={100} min={0} suffix="%" value={retainedRate} onChange={setRetainedRate} />
          <NumberField label="Recovered by PiShield" max={100} min={0} suffix="%" value={recoveryRate} onChange={setRecoveryRate} />
          <div className="sm:col-span-2">
            <NumberField label="Average fee value per retained matter" max={50000} min={500} prefix="$" value={averageFee} onChange={setAverageFee} />
          </div>
        </div>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-[28px] border border-white/10 bg-slate-950/80 p-5">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.26em] text-slate-400">Illustrative output</p>
          <div className="rounded-3xl border border-emerald-300/20 bg-emerald-400/10 p-5">
            <p className="text-sm text-emerald-200">Potential recovered value</p>
            <p className="mt-2 text-4xl font-semibold text-white">{currency.format(monthlyRecovery)}</p>
            <p className="mt-1 text-sm text-slate-300">per month, or {currency.format(annualRecovery)} per year</p>
          </div>
        </div>
        <div className="grid gap-3 text-sm text-slate-300">
          <div className="flex items-center justify-between rounded-2xl bg-white/[0.04] px-4 py-3">
            <span>Qualified leads exposed</span>
            <strong className="text-white">{qualifiedLeads.toFixed(1)}</strong>
          </div>
          <div className="flex items-center justify-between rounded-2xl bg-white/[0.04] px-4 py-3">
            <span>Expected retainers at risk</span>
            <strong className="text-white">{expectedRetainers.toFixed(1)}</strong>
          </div>
          <div className="flex items-center justify-between rounded-2xl bg-white/[0.04] px-4 py-3">
            <span>Recovered retainers modeled</span>
            <strong className="text-white">{recoveredRetainers.toFixed(1)}</strong>
          </div>
        </div>
        <p className="text-xs leading-5 text-slate-500">
          Use this as a discussion tool. Real output depends on lead mix, jurisdiction, case value, staff follow-up, and firm acceptance criteria.
        </p>
      </div>
    </Card>
  );
}
