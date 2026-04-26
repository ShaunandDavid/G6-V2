import { IntegrationProviderError } from "./errors";
import type { ESignProvider } from "./types";

export class DropboxSignESignProvider implements ESignProvider {
  readonly providerName = "dropbox_sign";

  constructor(
    private readonly config: {
      apiKey: string;
      templateId: string;
      signerRole: string;
      testMode?: boolean;
      apiBaseUrl?: string;
      redirectUrl?: string;
    }
  ) {}

  async createSignaturePacket(input: {
    leadId: string;
    title: string;
    signers: Array<{ name: string; email: string }>;
  }): Promise<{ packetId: string; signingUrl?: string }> {
    const primarySigner = input.signers[0];
    if (!primarySigner) {
      throw new IntegrationProviderError({
        provider: this.providerName,
        operation: "create_signature_packet",
        message: "At least one signer is required to create a signature packet"
      });
    }

    const response = await fetch(
      `${this.config.apiBaseUrl ?? "https://api.hellosign.com"}/v3/signature_request/send_with_template`,
      {
        method: "POST",
        headers: {
          authorization: `Basic ${Buffer.from(`${this.config.apiKey}:`).toString("base64")}`,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          template_ids: [this.config.templateId],
          title: input.title,
          subject: input.title,
          message: "Please review and sign your secure intake packet.",
          test_mode: this.config.testMode ?? false,
          ...(this.config.redirectUrl
            ? {
                signing_redirect_url: this.config.redirectUrl
              }
            : {}),
          signers: [
            {
              role: this.config.signerRole,
              name: primarySigner.name,
              email_address: primarySigner.email
            }
          ],
          metadata: {
            leadId: input.leadId
          }
        })
      }
    );

    const data = (await response.json().catch(() => null)) as
      | {
          signature_request?: {
            signature_request_id?: string;
            signing_url?: string;
            details_url?: string;
          };
          error?: { error_msg?: string; error_name?: string };
        }
      | null;

    const request = data?.signature_request;
    if (!response.ok || !request?.signature_request_id) {
      throw new IntegrationProviderError({
        provider: this.providerName,
        operation: "create_signature_packet",
        message:
          data?.error?.error_msg ??
          "Dropbox Sign signature packet creation failed",
        statusCode: response.status,
        ...(data ? { details: data as Record<string, unknown> } : {})
      });
    }

    const signingUrl = request.signing_url ?? request.details_url;
    return signingUrl
      ? {
          packetId: request.signature_request_id,
          signingUrl
        }
      : {
          packetId: request.signature_request_id
        };
  }
}
