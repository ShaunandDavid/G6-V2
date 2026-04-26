"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@xenteck/ui";

type BookingFlowProps = {
  tenantKey?: string;
  officeKey?: string;
  leadId?: string;
  leadLabel?: string;
};

function createFutureConsultSlots() {
  const slotHours = [
    { hour: 10, minute: 30 },
    { hour: 13, minute: 0 },
    { hour: 16, minute: 30 }
  ];

  return slotHours.map(({ hour, minute }, index) => {
    const slot = new Date();
    slot.setDate(slot.getDate() + (slot.getHours() >= hour ? 1 : 0));
    slot.setHours(hour, minute, 0, 0);
    if (index > 0 && slot <= new Date()) {
      slot.setDate(slot.getDate() + 1);
    }
    return slot.toISOString();
  });
}

export function BookingFlow({
  tenantKey,
  officeKey,
  leadId,
  leadLabel
}: BookingFlowProps) {
  const slots = createFutureConsultSlots();
  const [isInteractive, setIsInteractive] = useState(false);
  const [selected, setSelected] = useState<string>(slots[0] ?? new Date().toISOString());
  const [confirmed, setConfirmed] = useState<{
    startsAt: string;
    externalUrl?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsInteractive(true);
  }, []);

  async function bookSelectedConsult() {
    if (!tenantKey || !leadId) {
      setError("A tenant-scoped lead link is required before this consult can be booked.");
      return;
    }

    setError(null);
    const response = await fetch("/api/public/appointments", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        tenantKey,
        ...(officeKey ? { officeKey } : {}),
        leadId,
        startsAt: selected,
        durationMinutes: 30
      })
    });

    const body = (await response.json()) as {
      appointment?: { startsAt: string; externalUrl?: string };
      error?: string;
    };
    if (!response.ok || !body.appointment) {
      setError(body.error ?? "Consult reservation could not be completed.");
      return;
    }

    setConfirmed(
      body.appointment.externalUrl
        ? {
            startsAt: body.appointment.startsAt,
            externalUrl: body.appointment.externalUrl
          }
        : {
            startsAt: body.appointment.startsAt
          }
    );
  }

  return (
    <Card className="space-y-8 p-6 sm:p-8">
      <div className="space-y-3">
        <h2 className="text-2xl font-semibold text-white">Reserve a consult</h2>
        <p className="max-w-2xl text-sm leading-7 text-slate-400">
          The first-day booking flow stays intentionally short, mobile-native, and protective of the
          lead&apos;s momentum.
        </p>
        {leadLabel ? (
          <p className="text-xs uppercase tracking-[0.24em] text-slate-500">
            Booking for {leadLabel}
          </p>
        ) : null}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {slots.map((slot) => (
          <button
            key={slot}
            type="button"
            onClick={() => setSelected(slot)}
            disabled={!isInteractive}
            className={`rounded-[24px] border px-4 py-5 text-left transition ${selected === slot ? "border-sky-300 bg-sky-400/10" : "border-white/10 bg-white/[0.04] hover:bg-white/[0.07]"}`}
          >
            <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Consult slot</p>
            <p className="mt-2 text-lg font-semibold text-white">
              {new Date(slot).toLocaleString()}
            </p>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="button" onClick={bookSelectedConsult} disabled={!isInteractive}>
          Book selected consult
        </Button>
        {confirmed ? (
          <p className="text-sm text-emerald-300">
            Consult reserved for {new Date(confirmed.startsAt).toLocaleString()}.
          </p>
        ) : null}
      </div>
      {confirmed?.externalUrl ? (
        <p className="text-sm text-slate-300">Calendar event: {confirmed.externalUrl}</p>
      ) : null}
      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
    </Card>
  );
}
