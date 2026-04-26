import type {
  AnalyticsSink,
  CalendarProvider,
  ESignProvider,
  EmailProvider,
  ObjectStorageProvider,
  SmsProvider,
  VoiceProvider
} from "./types";

export class LocalSmsProvider implements SmsProvider {
  readonly providerName = "local_sms";

  async send(input: { to: string; body: string }) {
    console.log(`[LOCAL_SMS] ${input.to}: ${input.body}`);
    return { providerMessageId: crypto.randomUUID() };
  }
}

export class LocalEmailProvider implements EmailProvider {
  readonly providerName = "local_email";

  async send(input: { to: string; subject: string; html: string; text: string }) {
    console.log(`[LOCAL_EMAIL] ${input.to}: ${input.subject}`);
    return { providerMessageId: crypto.randomUUID() };
  }
}

export class LocalVoiceProvider implements VoiceProvider {
  readonly providerName = "local_voice";

  async acknowledgeMissedCall(input: { to: string; leadId: string; message: string }) {
    console.log(`[LOCAL_VOICE] ${input.to} (${input.leadId}): ${input.message}`);
    return { callId: crypto.randomUUID() };
  }
}

export class LocalCalendarProvider implements CalendarProvider {
  readonly providerName = "local_calendar";

  async createAppointment(input: {
    leadId: string;
    startsAt: string;
    endsAt: string;
    title: string;
    description?: string;
    attendeeEmail?: string;
  }) {
    console.log(
      `[LOCAL_CALENDAR] ${input.leadId}: ${input.title} ${input.startsAt} -> ${input.endsAt}`
    );
    return {
      appointmentId: crypto.randomUUID(),
      externalUrl: "https://local-calendar.example/appointments/demo"
    };
  }
}

export class LocalESignProvider implements ESignProvider {
  readonly providerName = "local_esign";

  async createSignaturePacket(input: {
    leadId: string;
    title: string;
    signers: Array<{ name: string; email: string }>;
  }) {
    console.log(`[LOCAL_ESIGN] ${input.leadId}: ${input.title}`);
    return {
      packetId: crypto.randomUUID(),
      signingUrl: `https://local-signing.example/${input.leadId}`
    };
  }
}

export class LocalObjectStorageProvider implements ObjectStorageProvider {
  readonly providerName = "local_storage";

  async createUploadUrl(input: {
    objectKey: string;
    contentType: string;
    expiresInSeconds: number;
  }) {
    return `https://local-storage.example/upload/${encodeURIComponent(input.objectKey)}?expires=${input.expiresInSeconds}&type=${encodeURIComponent(input.contentType)}`;
  }

  async createDownloadUrl(input: { objectKey: string; expiresInSeconds: number }) {
    return `https://local-storage.example/download/${encodeURIComponent(input.objectKey)}?expires=${input.expiresInSeconds}`;
  }
}

export class LocalAnalyticsSink implements AnalyticsSink {
  readonly providerName = "local_analytics";

  async track(event: { name: string; properties: Record<string, unknown> }) {
    console.log(`[LOCAL_ANALYTICS] ${event.name}`, event.properties);
  }
}
