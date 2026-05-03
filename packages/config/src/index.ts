import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";

let environmentLoaded = false;

function parseEnvironmentFile(content: string): Record<string, string> {
  const entries: Record<string, string> = {};

  for (const rawLine of content.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const rawValue = line.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/gu, "");

    if (key) {
      entries[key] = value;
    }
  }

  return entries;
}

function findEnvironmentFile(fileName: string): string | undefined {
  let currentDirectory = process.cwd();

  while (true) {
    const candidatePath = resolve(currentDirectory, fileName);
    if (existsSync(candidatePath)) {
      return candidatePath;
    }

    const parentDirectory = dirname(currentDirectory);
    if (parentDirectory === currentDirectory) {
      return undefined;
    }

    currentDirectory = parentDirectory;
  }
}

function loadEnvironmentFiles() {
  if (environmentLoaded) {
    return;
  }

  environmentLoaded = true;
  const preservedKeys = new Set(Object.keys(process.env));

  for (const fileName of [".env", ".env.local"]) {
    const filePath = findEnvironmentFile(fileName);
    if (!filePath) {
      continue;
    }

    const entries = parseEnvironmentFile(readFileSync(filePath, "utf8"));
    for (const [key, value] of Object.entries(entries)) {
      if (preservedKeys.has(key) && process.env[key]) {
        continue;
      }

      process.env[key] = value;
    }
  }
}

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.string().min(1),
  SECURE_INTAKE_DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  DATABASE_CONNECTION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(5_000),
  SESSION_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().min(32),
  AUDIT_SIGNING_KEY: z.string().min(32),
  APP_BASE_URL: z.url(),
  NEXT_PUBLIC_APP_NAME: z.string().default("XenTeck Shield PI"),
  REDIS_URL: z.string().optional(),
  SMS_PROVIDER: z.enum(["local", "twilio"]).default("local"),
  VOICE_PROVIDER: z.enum(["local", "twilio"]).default("local"),
  EMAIL_PROVIDER: z.enum(["local", "resend"]).default("local"),
  OBJECT_STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  CALENDAR_PROVIDER: z.enum(["local", "google"]).default("local"),
  ESIGN_PROVIDER: z.enum(["local", "dropbox_sign"]).default("local"),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_SMS_FROM: z.string().optional(),
  TWILIO_VOICE_FROM: z.string().optional(),
  TWILIO_STATUS_CALLBACK_URL: z.url().optional(),
  TWILIO_WEBHOOK_SECRET: z.string().optional(),
  TWILIO_PUBLIC_WEBHOOK_BASE_URL: z.url().optional(),
  VOICE_INTAKE_TENANT_KEY: z.string().optional(),
  VOICE_INTAKE_OFFICE_KEY: z.string().optional(),
  VOICE_INTAKE_TRANSFER_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  VOICE_INTAKE_TRANSFER_PHONE: z.string().optional(),
  VOICE_INTAKE_STATUS_CALLBACK_URL: z.url().optional(),
  VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL: z.string().optional(),
  VOICE_INTAKE_DEFAULT_STATE: z.string().length(2).default("GA"),
  EMAIL_PROVIDER_API_KEY: z.string().optional(),
  EMAIL_FROM_ADDRESS: z.string().optional(),
  CALENDAR_PROVIDER_TOKEN: z.string().optional(),
  CALENDAR_PROVIDER_CALENDAR_ID: z.string().optional(),
  CALENDAR_PROVIDER_SEND_UPDATES: z
    .enum(["all", "externalOnly", "none"])
    .optional(),
  ESIGN_PROVIDER_TOKEN: z.string().optional(),
  ESIGN_TEMPLATE_ID: z.string().optional(),
  ESIGN_TEMPLATE_SIGNER_ROLE: z.string().optional(),
  ESIGN_TEST_MODE: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  ESIGN_REDIRECT_URL: z.url().optional(),
  OBJECT_STORAGE_BUCKET: z.string().optional(),
  OBJECT_STORAGE_ENDPOINT: z.string().optional(),
  OBJECT_STORAGE_ACCESS_KEY: z.string().optional(),
  OBJECT_STORAGE_SECRET_KEY: z.string().optional(),
  OBJECT_STORAGE_REGION: z.string().optional(),
  OBJECT_STORAGE_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  ANALYTICS_SIGNING_KEY: z.string().optional(),
  PROVIDER_SMOKE_SMS_TO: z.string().optional(),
  PROVIDER_SMOKE_VOICE_TO: z.string().optional(),
  PROVIDER_SMOKE_EMAIL_TO: z.string().optional(),
  PG_BOSS_SCHEMA: z.string().default("jobs"),
  DEMO_MODE: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  SECURE_INTAKE_BUCKET: z.string().min(1),
  SECURE_INTAKE_SIGNING_SECRET: z.string().min(1),
  DEFAULT_PUBLIC_TENANT_KEY: z.string().optional(),
  DEFAULT_TIMEZONE: z.string().default("America/New_York"),
  SENTRY_DSN: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_WEBHOOK_SECRET: z.string().optional(),
  OPENAI_REALTIME_MODEL: z.string().default("gpt-realtime"),
  OPENAI_REALTIME_VOICE: z.string().optional(),
  OPENAI_REALTIME_SIP_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  OPENAI_REALTIME_SIDEBAND_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  VOICE_RELAY_PORT: z.coerce.number().int().positive().default(8787),
  VOICE_RELAY_PUBLIC_BASE_URL: z.url().optional(),
  VOICE_RELAY_FALLBACK_URL: z.url().optional(),
  MAKE_POST_CALL_WEBHOOK_URL: z.url().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | undefined;

export function getAppEnv(): AppEnv {
  loadEnvironmentFiles();
  if (process.env.NODE_ENV === "test") {
    return envSchema.parse(process.env);
  }

  cachedEnv ??= envSchema.parse(process.env);
  return cachedEnv;
}

export function isDemoMode(): boolean {
  return getAppEnv().DEMO_MODE;
}
