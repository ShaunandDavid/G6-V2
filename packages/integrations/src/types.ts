export interface SmsProvider {
  readonly providerName: string;
  send(input: { to: string; body: string }): Promise<{ providerMessageId: string }>;
}

export interface EmailProvider {
  readonly providerName: string;
  send(input: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<{ providerMessageId: string }>;
}

export interface VoiceProvider {
  readonly providerName: string;
  acknowledgeMissedCall(input: {
    to: string;
    leadId: string;
    message: string;
  }): Promise<{ callId: string }>;
}

export interface CalendarProvider {
  readonly providerName: string;
  createAppointment(input: {
    leadId: string;
    startsAt: string;
    endsAt: string;
    title: string;
    description?: string;
    attendeeEmail?: string;
  }): Promise<{ appointmentId: string; externalUrl?: string }>;
}

export interface ESignProvider {
  readonly providerName: string;
  createSignaturePacket(input: {
    leadId: string;
    title: string;
    signers: Array<{ name: string; email: string }>;
  }): Promise<{ packetId: string; signingUrl?: string }>;
}

export interface ObjectStorageProvider {
  readonly providerName: string;
  createUploadUrl(input: {
    objectKey: string;
    contentType: string;
    expiresInSeconds: number;
  }): Promise<string>;
  createDownloadUrl(input: { objectKey: string; expiresInSeconds: number }): Promise<string>;
}

export interface AnalyticsSink {
  readonly providerName: string;
  track(event: { name: string; properties: Record<string, unknown> }): Promise<void>;
}

export type IntegrationProviders = {
  sms: SmsProvider;
  email: EmailProvider;
  voice: VoiceProvider;
  calendar: CalendarProvider;
  eSign: ESignProvider;
  objectStorage: ObjectStorageProvider;
  analytics: AnalyticsSink;
};
