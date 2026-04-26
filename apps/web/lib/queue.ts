import PgBoss from "pg-boss";
import { getAppEnv, isDemoMode } from "@xenteck/config";
import {
  followUpJobPayloadSchema,
  operationalQueueNames,
  replayWebhookJobPayloadSchema,
  transcriptSummaryJobPayloadSchema,
  type FollowUpJobPayload,
  type ReplayWebhookJobPayload,
  type TranscriptSummaryJobPayload
} from "@xenteck/workflows";

declare global {
  var __xenteckQueueProducerPromise__: Promise<PgBoss> | undefined;
}

async function createQueueProducer() {
  if (isDemoMode()) {
    throw new Error("Operational queue producers require DEMO_MODE=false");
  }

  const env = getAppEnv();
  const boss = new PgBoss({
    connectionString: env.DATABASE_URL,
    schema: env.PG_BOSS_SCHEMA
  });
  await boss.start();
  await Promise.all(
    Object.values(operationalQueueNames).map(async (queueName) => {
      try {
        await boss.createQueue(queueName);
      } catch {
        // Queue creation is idempotent; existing queues are expected on repeated boots.
      }
    })
  );
  return boss;
}

async function getQueueProducer() {
  globalThis.__xenteckQueueProducerPromise__ ??= createQueueProducer();
  return globalThis.__xenteckQueueProducerPromise__;
}

export async function stopQueueProducer() {
  if (!globalThis.__xenteckQueueProducerPromise__) {
    return;
  }

  const boss = await globalThis.__xenteckQueueProducerPromise__;
  await boss.stop();
  globalThis.__xenteckQueueProducerPromise__ = undefined;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getDefaultSendOptions(singletonKey: string): PgBoss.SendOptions {
  return {
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    singletonKey,
    singletonSeconds: 900
  };
}

async function enqueueJob<TPayload extends object>(input: {
  queueName: string;
  payload: TPayload;
  singletonKey: string;
  startAfterSeconds?: number;
}) {
  const boss = await getQueueProducer();
  const options = getDefaultSendOptions(input.singletonKey);
  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const jobId =
        input.startAfterSeconds && input.startAfterSeconds > 0
          ? await boss.sendAfter(input.queueName, input.payload, options, input.startAfterSeconds)
          : await boss.send(input.queueName, input.payload, options);

      if (jobId) {
        return jobId;
      }

      lastError = new Error(`Queue dispatch for ${input.queueName} returned no job id`);
    } catch (error) {
      lastError = error;
    }

    if (attempt < 3) {
      await sleep(100 * attempt);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Queue dispatch for ${input.queueName} failed`);
}

export async function enqueueFollowUpJob(
  payload: FollowUpJobPayload,
  input: { startAfterSeconds?: number } = {}
) {
  const parsedPayload = followUpJobPayloadSchema.parse(payload);
  return enqueueJob({
    queueName: operationalQueueNames.followUpDispatch,
    payload: parsedPayload,
    singletonKey: `${parsedPayload.workflowRunId}:${parsedPayload.channel}`,
    ...(input.startAfterSeconds ? { startAfterSeconds: input.startAfterSeconds } : {})
  });
}

export async function enqueueReplayWebhookJob(payload: ReplayWebhookJobPayload) {
  const parsedPayload = replayWebhookJobPayloadSchema.parse(payload);
  return enqueueJob({
    queueName: operationalQueueNames.webhookReplay,
    payload: parsedPayload,
    singletonKey: `${parsedPayload.deliveryId}:${parsedPayload.replayAttempt}`
  });
}

export async function enqueueTranscriptSummaryJob(payload: TranscriptSummaryJobPayload) {
  const parsedPayload = transcriptSummaryJobPayloadSchema.parse(payload);
  return enqueueJob({
    queueName: operationalQueueNames.transcriptSummary,
    payload: parsedPayload,
    singletonKey: `${parsedPayload.workflowRunId}:${parsedPayload.callEventId}`
  });
}

