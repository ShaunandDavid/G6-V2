import type { AppEnv } from "@xenteck/config";
import {
  LocalAnalyticsSink,
  LocalCalendarProvider,
  LocalESignProvider,
  LocalEmailProvider,
  LocalObjectStorageProvider,
  LocalSmsProvider,
  LocalVoiceProvider
} from "./local";
import { DropboxSignESignProvider } from "./dropbox-sign";
import { GoogleCalendarProvider } from "./google-calendar";
import { ResendEmailProvider } from "./resend";
import { S3ObjectStorageProvider } from "./s3";
import type { IntegrationProviders } from "./types";
import { TwilioSmsProvider, TwilioVoiceProvider } from "./twilio";

let providerOverrides: Partial<IntegrationProviders> | undefined;

function requireValue(value: string | undefined, message: string): string {
  if (!value) {
    throw new Error(message);
  }

  return value;
}

function createBaseProviders(): IntegrationProviders {
  return {
    sms: new LocalSmsProvider(),
    email: new LocalEmailProvider(),
    voice: new LocalVoiceProvider(),
    calendar: new LocalCalendarProvider(),
    eSign: new LocalESignProvider(),
    objectStorage: new LocalObjectStorageProvider(),
    analytics: new LocalAnalyticsSink()
  };
}

export function createIntegrationProviders(env: AppEnv): IntegrationProviders {
  const providers = createBaseProviders();

  if (env.SMS_PROVIDER === "twilio") {
    providers.sms = new TwilioSmsProvider({
      accountSid: requireValue(
        env.TWILIO_ACCOUNT_SID,
        "TWILIO_ACCOUNT_SID is required when SMS_PROVIDER=twilio"
      ),
      authToken: requireValue(
        env.TWILIO_AUTH_TOKEN,
        "TWILIO_AUTH_TOKEN is required when SMS_PROVIDER=twilio"
      ),
      fromPhone: requireValue(
        env.TWILIO_SMS_FROM,
        "TWILIO_SMS_FROM is required when SMS_PROVIDER=twilio"
      )
    });
  }

  if (env.VOICE_PROVIDER === "twilio") {
    providers.voice = new TwilioVoiceProvider({
      accountSid: requireValue(
        env.TWILIO_ACCOUNT_SID,
        "TWILIO_ACCOUNT_SID is required when VOICE_PROVIDER=twilio"
      ),
      authToken: requireValue(
        env.TWILIO_AUTH_TOKEN,
        "TWILIO_AUTH_TOKEN is required when VOICE_PROVIDER=twilio"
      ),
      fromPhone: requireValue(
        env.TWILIO_VOICE_FROM,
        "TWILIO_VOICE_FROM is required when VOICE_PROVIDER=twilio"
      ),
      ...(env.TWILIO_STATUS_CALLBACK_URL
        ? { statusCallbackUrl: env.TWILIO_STATUS_CALLBACK_URL }
        : {})
    });
  }

  if (env.EMAIL_PROVIDER === "resend") {
    providers.email = new ResendEmailProvider({
      apiKey: requireValue(
        env.EMAIL_PROVIDER_API_KEY,
        "EMAIL_PROVIDER_API_KEY is required when EMAIL_PROVIDER=resend"
      ),
      fromAddress: requireValue(
        env.EMAIL_FROM_ADDRESS,
        "EMAIL_FROM_ADDRESS is required when EMAIL_PROVIDER=resend"
      )
    });
  }

  if (env.OBJECT_STORAGE_PROVIDER === "s3") {
    providers.objectStorage = new S3ObjectStorageProvider({
      bucket: env.OBJECT_STORAGE_BUCKET ?? env.SECURE_INTAKE_BUCKET,
      region: requireValue(
        env.OBJECT_STORAGE_REGION,
        "OBJECT_STORAGE_REGION is required when OBJECT_STORAGE_PROVIDER=s3"
      ),
      accessKeyId: requireValue(
        env.OBJECT_STORAGE_ACCESS_KEY,
        "OBJECT_STORAGE_ACCESS_KEY is required when OBJECT_STORAGE_PROVIDER=s3"
      ),
      secretAccessKey: requireValue(
        env.OBJECT_STORAGE_SECRET_KEY,
        "OBJECT_STORAGE_SECRET_KEY is required when OBJECT_STORAGE_PROVIDER=s3"
      ),
      ...(env.OBJECT_STORAGE_ENDPOINT
        ? { endpoint: env.OBJECT_STORAGE_ENDPOINT }
        : {}),
      forcePathStyle: env.OBJECT_STORAGE_FORCE_PATH_STYLE
    });
  }

  if (env.CALENDAR_PROVIDER === "google") {
    providers.calendar = new GoogleCalendarProvider({
      accessToken: requireValue(
        env.CALENDAR_PROVIDER_TOKEN,
        "CALENDAR_PROVIDER_TOKEN is required when CALENDAR_PROVIDER=google"
      ),
      calendarId: requireValue(
        env.CALENDAR_PROVIDER_CALENDAR_ID,
        "CALENDAR_PROVIDER_CALENDAR_ID is required when CALENDAR_PROVIDER=google"
      ),
      ...(env.CALENDAR_PROVIDER_SEND_UPDATES
        ? { sendUpdates: env.CALENDAR_PROVIDER_SEND_UPDATES }
        : {})
    });
  }

  if (env.ESIGN_PROVIDER === "dropbox_sign") {
    providers.eSign = new DropboxSignESignProvider({
      apiKey: requireValue(
        env.ESIGN_PROVIDER_TOKEN,
        "ESIGN_PROVIDER_TOKEN is required when ESIGN_PROVIDER=dropbox_sign"
      ),
      templateId: requireValue(
        env.ESIGN_TEMPLATE_ID,
        "ESIGN_TEMPLATE_ID is required when ESIGN_PROVIDER=dropbox_sign"
      ),
      signerRole: env.ESIGN_TEMPLATE_SIGNER_ROLE ?? "Client",
      testMode: env.ESIGN_TEST_MODE,
      ...(env.ESIGN_REDIRECT_URL ? { redirectUrl: env.ESIGN_REDIRECT_URL } : {})
    });
  }

  if (providerOverrides) {
    return {
      ...providers,
      ...providerOverrides
    };
  }

  return providers;
}

export function setIntegrationProviderOverridesForTests(
  overrides?: Partial<IntegrationProviders>
) {
  providerOverrides = overrides;
}
