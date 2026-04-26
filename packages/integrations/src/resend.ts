import { IntegrationProviderError } from "./errors";
import type { EmailProvider } from "./types";

export class ResendEmailProvider implements EmailProvider {
  readonly providerName = "resend";

  constructor(
    private readonly config: {
      apiKey: string;
      fromAddress: string;
      apiBaseUrl?: string;
    }
  ) {}

  async send(input: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<{ providerMessageId: string }> {
    const response = await fetch(
      `${this.config.apiBaseUrl ?? "https://api.resend.com"}/emails`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.config.apiKey}`,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          from: this.config.fromAddress,
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text
        })
      }
    );

    const data = (await response.json().catch(() => null)) as
      | { id?: string; message?: string; name?: string }
      | null;

    if (!response.ok || !data?.id) {
      throw new IntegrationProviderError({
        provider: this.providerName,
        operation: "send_email",
        message:
          (data?.message && typeof data.message === "string" && data.message) ||
          "Resend email request failed",
        statusCode: response.status,
        ...(data ? { details: data as Record<string, unknown> } : {})
      });
    }

    return { providerMessageId: data.id };
  }
}
