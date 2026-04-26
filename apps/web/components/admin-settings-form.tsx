"use client";

import { useEffect, useState } from "react";
import type { AdminSettings } from "@xenteck/core";
import { Button, Card } from "@xenteck/ui";

const fallbackSettings: AdminSettings = {
  ringTimeoutSeconds: 30,
  missedCallThresholdSeconds: 18,
  quietHoursStartHour: 21,
  quietHoursEndHour: 8,
  officeHoursTimeZone: "America/New_York",
  officeHoursWeekdaysStart: "08:00",
  officeHoursWeekdaysEnd: "18:00",
  afterHoursAcknowledgementSms:
    "We just received your call and intake details. A XenTeck Shield PI intake specialist will follow up as soon as possible.",
  acknowledgementEmailSubject: "Your XenTeck Shield PI intake was received",
  acknowledgementEmailBody:
    "We received your intake and an intake specialist is reviewing it now. We will follow up as soon as possible."
};

export function AdminSettingsForm() {
  const [settings, setSettings] = useState<AdminSettings>(fallbackSettings);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      try {
        const response = await fetch("/api/internal/admin/settings", {
          method: "GET"
        });
        if (!response.ok) {
          throw new Error(response.status === 403 ? "You do not have permission to view settings." : "Unable to load settings");
        }

        const nextSettings = (await response.json()) as AdminSettings;
        if (active) {
          setSettings(nextSettings);
        }
      } catch {
        if (active) {
          setError("Unable to load settings. Using local fallback values.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadSettings();

    return () => {
      active = false;
    };
  }, []);

  async function handleSave() {
    setSaved(false);
    setError(null);

    const response = await fetch("/api/internal/admin/settings", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(settings)
    });

    if (!response.ok) {
      setError(response.status === 403 ? "You do not have permission to update settings." : "Configuration changes could not be saved.");
      return;
    }

    const nextSettings = (await response.json()) as AdminSettings;
    setSettings(nextSettings);
    setSaved(true);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="space-y-4">
        <h2 className="text-2xl font-semibold text-white">After-hours protection</h2>
        <div className="grid gap-4">
          <label className="grid gap-2 text-sm text-slate-300">
            Ring timeout seconds
            <input
              aria-label="ring-timeout-seconds"
              value={settings.ringTimeoutSeconds}
              onChange={(event) => setSettings((current) => ({ ...current, ringTimeoutSeconds: Number(event.target.value) }))}
              className="rounded-2xl border bg-white/5 px-4 py-3 text-white"
            />
          </label>
          <label className="grid gap-2 text-sm text-slate-300">
            Missed call threshold seconds
            <input
              aria-label="missed-call-threshold-seconds"
              value={settings.missedCallThresholdSeconds}
              onChange={(event) =>
                setSettings((current) => ({ ...current, missedCallThresholdSeconds: Number(event.target.value) }))
              }
              className="rounded-2xl border bg-white/5 px-4 py-3 text-white"
            />
          </label>
          <label className="grid gap-2 text-sm text-slate-300">
            Quiet hours start hour
            <input
              aria-label="quiet-hours-start-hour"
              value={settings.quietHoursStartHour}
              onChange={(event) => setSettings((current) => ({ ...current, quietHoursStartHour: Number(event.target.value) }))}
              className="rounded-2xl border bg-white/5 px-4 py-3 text-white"
            />
          </label>
          <label className="grid gap-2 text-sm text-slate-300">
            Quiet hours end hour
            <input
              aria-label="quiet-hours-end-hour"
              value={settings.quietHoursEndHour}
              onChange={(event) => setSettings((current) => ({ ...current, quietHoursEndHour: Number(event.target.value) }))}
              className="rounded-2xl border bg-white/5 px-4 py-3 text-white"
            />
          </label>
          <label className="grid gap-2 text-sm text-slate-300">
            Office hours timezone
            <input
              aria-label="office-hours-timezone"
              value={settings.officeHoursTimeZone}
              onChange={(event) => setSettings((current) => ({ ...current, officeHoursTimeZone: event.target.value }))}
              className="rounded-2xl border bg-white/5 px-4 py-3 text-white"
            />
          </label>
        </div>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-2xl font-semibold text-white">Message templates</h2>
        <label className="grid gap-2 text-sm text-slate-300">
          After-hours acknowledgement SMS
          <textarea
            aria-label="after-hours-acknowledgement-sms"
            value={settings.afterHoursAcknowledgementSms}
            onChange={(event) =>
              setSettings((current) => ({ ...current, afterHoursAcknowledgementSms: event.target.value }))
            }
            className="min-h-28 rounded-[24px] border bg-white/5 px-4 py-3 text-white"
          />
        </label>
        <label className="grid gap-2 text-sm text-slate-300">
          Acknowledgement email subject
          <input
            aria-label="acknowledgement-email-subject"
            value={settings.acknowledgementEmailSubject}
            onChange={(event) =>
              setSettings((current) => ({ ...current, acknowledgementEmailSubject: event.target.value }))
            }
            className="rounded-2xl border bg-white/5 px-4 py-3 text-white"
          />
        </label>
        <label className="grid gap-2 text-sm text-slate-300">
          Acknowledgement email body
          <textarea
            aria-label="acknowledgement-email-body"
            value={settings.acknowledgementEmailBody}
            onChange={(event) =>
              setSettings((current) => ({ ...current, acknowledgementEmailBody: event.target.value }))
            }
            className="min-h-40 rounded-[24px] border bg-white/5 px-4 py-3 text-white"
          />
        </label>
      </Card>
      <div className="lg:col-span-2">
        <Button type="button" onClick={() => void handleSave()} disabled={loading}>
          {loading ? "Loading settings..." : "Save after-hours rules"}
        </Button>
      </div>
      {saved ? <p className="text-sm text-emerald-300 lg:col-span-2">Configuration changes staged successfully.</p> : null}
      {error ? <p className="text-sm text-amber-300 lg:col-span-2">{error}</p> : null}
    </div>
  );
}
