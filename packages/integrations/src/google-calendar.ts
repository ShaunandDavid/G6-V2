import { IntegrationProviderError } from "./errors";
import type { CalendarProvider } from "./types";

export class GoogleCalendarProvider implements CalendarProvider {
  readonly providerName = "google_calendar";

  constructor(
    private readonly config: {
      accessToken: string;
      calendarId: string;
      apiBaseUrl?: string;
      sendUpdates?: "all" | "externalOnly" | "none";
    }
  ) {}

  async createAppointment(input: {
    leadId: string;
    startsAt: string;
    endsAt: string;
    title: string;
    description?: string;
    attendeeEmail?: string;
  }): Promise<{ appointmentId: string; externalUrl?: string }> {
    const url = new URL(
      `${this.config.apiBaseUrl ?? "https://www.googleapis.com/calendar/v3"}/calendars/${encodeURIComponent(this.config.calendarId)}/events`
    );
    url.searchParams.set("sendUpdates", this.config.sendUpdates ?? "none");

    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.config.accessToken}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        summary: input.title,
        description: input.description ?? `Shield PI consult for lead ${input.leadId}`,
        start: {
          dateTime: input.startsAt
        },
        end: {
          dateTime: input.endsAt
        },
        ...(input.attendeeEmail
          ? {
              attendees: [
                {
                  email: input.attendeeEmail
                }
              ]
            }
          : {})
      })
    });

    const data = (await response.json().catch(() => null)) as
      | { id?: string; htmlLink?: string; error?: { message?: string } }
      | null;

    if (!response.ok || !data?.id) {
      throw new IntegrationProviderError({
        provider: this.providerName,
        operation: "create_calendar_event",
        message:
          data?.error?.message ??
          "Google Calendar event creation failed",
        statusCode: response.status,
        ...(data ? { details: data as Record<string, unknown> } : {})
      });
    }

    return data.htmlLink
      ? {
          appointmentId: data.id,
          externalUrl: data.htmlLink
        }
      : {
          appointmentId: data.id
        };
  }
}
