import { pathToFileURL } from "node:url";
import PgBoss from "pg-boss";
import type { ImmutableEventEnvelope } from "@xenteck/audit";
import { createDeterministicAiStub } from "@xenteck/ai";
import { getAppEnv, isDemoMode } from "@xenteck/config";
import {
  generateId,
  messageEventSchema,
  type LeadRecord,
  type MessageEventRecord,
  type WorkflowEvent,
  type WorkflowRun
} from "@xenteck/core";
import {
  withPlatformRepositoriesTransaction,
  type PlatformRepositories,
  type RepositoryMode
} from "@xenteck/db";
import {
  createIntegrationProviders,
  IntegrationProviderError
} from "@xenteck/integrations";
import { createRequestContext, log } from "@xenteck/observability";
import {
  followUpJobPayloadSchema,
  getFollowUpMessageAuditAction,
  getFollowUpSentAction,
  getFollowUpSkippedAction,
  getFollowUpWorkerActorLabel,
  operationalQueueNames,
  replayWebhookJobPayloadSchema,
  transcriptSummaryCompletedAction,
  transcriptSummaryFailedAction,
  transcriptSummaryJobPayloadSchema,
  webhookReplayFailedAction,
  webhookReplayProcessedAction,
  type FollowUpJobPayload,
  type ReplayWebhookJobPayload,
  type TranscriptSummaryJobPayload
} from "@xenteck/workflows";

function getProviders() {
  return createIntegrationProviders(getAppEnv());
}

function getIntegrationErrorMetadata(error: unknown): Record<string, unknown> {
  if (error instanceof IntegrationProviderError) {
    return {
      error: error.message,
      provider: error.provider,
      operation: error.operation,
      ...(error.statusCode ? { statusCode: error.statusCode } : {}),
      ...(error.details ? { details: error.details } : {})
    };
  }

  return {
    error: error instanceof Error ? error.message : "unknown_error"
  };
}

type AuditInput = Omit<ImmutableEventEnvelope, "hash" | "previousHash">;

function getRepositoryOptions(): {
  mode: RepositoryMode;
  connectionString?: string;
} {
  const env = getAppEnv();
  return {
    mode: isDemoMode() ? "demo" : "database",
    connectionString: env.DATABASE_URL
  };
}

async function withWriteRepositories<T>(handler: (repositories: PlatformRepositories) => Promise<T>) {
  return withPlatformRepositoriesTransaction(getRepositoryOptions(), handler);
}

function createAuditContext(organizationId: string, officeId?: string) {
  return {
    ...createRequestContext({
      organizationId,
      ...(officeId ? { officeId } : {})
    }),
    organizationId,
    ...(officeId ? { officeId } : {})
  };
}

function createWorkflowEventRecord(input: {
  lead: LeadRecord;
  runId: string;
  action: string;
  reason: string;
  actorType: WorkflowEvent["actorType"];
  actorId?: string;
  metadata?: Record<string, string>;
}) {
  return {
    id: generateId("wf_evt"),
    leadId: input.lead.id,
    runId: input.runId,
    action: input.action,
    previousStatus: input.lead.status,
    nextStatus: input.lead.status,
    occurredAt: new Date().toISOString(),
    actorType: input.actorType,
    ...(input.actorId ? { actorId: input.actorId } : {}),
    reason: input.reason,
    metadata: input.metadata ?? {}
  };
}

function createMessageEventRecord(input: {
  lead: LeadRecord;
  channel: MessageEventRecord["channel"];
  body: string;
  providerMessageId: string;
  templateKey?: string;
  actorId?: string;
}) {
  return messageEventSchema.parse({
    id: generateId("msg_evt"),
    leadId: input.lead.id,
    organizationId: input.lead.organizationId,
    officeId: input.lead.officeId,
    channel: input.channel,
    direction: "outbound",
    body: input.body,
    providerMessageId: input.providerMessageId,
    ...(input.templateKey ? { templateKey: input.templateKey } : {}),
    ...(input.actorId ? { actorId: input.actorId } : {}),
    deliveredAt: new Date().toISOString()
  });
}

async function persistWorkflowEventWithAudit(
  repositories: PlatformRepositories,
  input: {
    workflowEvent: WorkflowEvent;
    organizationId: string;
    officeId: string;
  }
) {
  const workflowEvent = await repositories.workflowEvents.record(input.workflowEvent);
  await repositories.auditEvents.append({
    id: generateId("audit"),
    category: "workflow",
    action: workflowEvent.action,
    entityType: "lead",
    entityId: workflowEvent.leadId,
    occurredAt: workflowEvent.occurredAt,
    actor: {
      actorType: workflowEvent.actorType,
      ...(workflowEvent.actorId ? { actorId: workflowEvent.actorId } : {})
    },
    context: createAuditContext(input.organizationId, input.officeId),
    changes: {
      previousStatus: workflowEvent.previousStatus ?? "",
      nextStatus: workflowEvent.nextStatus
    },
    metadata: workflowEvent.metadata
  });
}

async function persistMessageEventWithAudit(
  repositories: PlatformRepositories,
  input: {
    messageEvent: MessageEventRecord;
    actorType: AuditInput["actor"]["actorType"];
    actorId?: string;
    actorLabel: string;
    auditAction: string;
    metadata?: Record<string, unknown>;
  }
) {
  const messageEvent = await repositories.messageEvents.record(input.messageEvent);
  await repositories.auditEvents.append({
    id: generateId("audit"),
    category: "lead",
    action: input.auditAction,
    entityType: "message_event",
    entityId: messageEvent.id,
    occurredAt: messageEvent.deliveredAt,
    actor: {
      actorType: input.actorType,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      actorLabel: input.actorLabel
    },
    context: createAuditContext(messageEvent.organizationId, messageEvent.officeId),
    changes: {
      channel: messageEvent.channel,
      templateKey: messageEvent.templateKey ?? ""
    },
    metadata: {
      ...(messageEvent.providerMessageId ? { providerMessageId: messageEvent.providerMessageId } : {}),
      ...(input.metadata ?? {})
    }
  });
  return messageEvent;
}

async function completeWorkflowRun(
  repositories: PlatformRepositories,
  runId: string,
  status: Extract<WorkflowRun["status"], "completed" | "failed" | "canceled">
) {
  await repositories.workflowRuns.updateStatus({
    runId,
    status,
    completedAt: new Date().toISOString()
  });
}

async function markFirstContactIfNeeded(repositories: PlatformRepositories, lead: LeadRecord, firstContactAt: string) {
  if (lead.firstContactAt) {
    return lead;
  }

  return repositories.leads.update({
    ...lead,
    firstContactAt,
    updatedAt: firstContactAt
  });
}

function buildFollowUpFailureAction(payload: FollowUpJobPayload) {
  return payload.kind === "missed_call_recovery"
    ? "lead.missed_call.recovery_dispatch_failed"
    : "lead.follow_up.dispatch_failed";
}

export async function processFollowUpJob(rawPayload: FollowUpJobPayload, jobId?: string) {
  const payload = followUpJobPayloadSchema.parse(rawPayload);

  const jobContext = await withWriteRepositories(async (repositories) => {
    const lead = await repositories.leads.getByIdInOrganization(payload.leadId, payload.organizationId);
    if (!lead || lead.officeId !== payload.officeId) {
      throw new Error(`Lead ${payload.leadId} is not available in the queued follow-up scope`);
    }

    await repositories.workflowRuns.updateStatus({
      runId: payload.workflowRunId,
      status: "running"
    });

    if (payload.stopIfStatusIn.includes(lead.status)) {
      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: payload.workflowRunId,
          action: getFollowUpSkippedAction(payload),
          reason: "Follow-up step skipped because lead status no longer requires outreach",
          actorType: "system",
          ...(payload.actorId ? { actorId: payload.actorId } : {}),
          metadata: {
            ...(jobId ? { jobId } : {}),
            currentStatus: lead.status,
            ...(payload.templateKey ? { templateKey: payload.templateKey } : {})
          }
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });
      await completeWorkflowRun(repositories, payload.workflowRunId, "canceled");
      return {
        lead,
        skipped: true
      };
    }

    return {
      lead,
      skipped: false
    };
  });

  if (jobContext.skipped) {
    return {
      skipped: true,
      leadId: jobContext.lead.id
    };
  }

  try {
    const { sms, email, voice } = getProviders();
    const selectedProviderName =
      payload.channel === "sms"
        ? sms.providerName
        : payload.channel === "email"
          ? email.providerName
          : voice.providerName;
    const providerMessageId =
      payload.channel === "sms"
        ? (await sms.send({ to: payload.to, body: payload.body })).providerMessageId
        : payload.channel === "email"
          ? (
              await email.send({
                to: payload.to,
                subject: payload.subject ?? "XenTeck Shield PI follow-up",
                html: `<p>${payload.body}</p>`,
                text: payload.body
              })
            ).providerMessageId
          : (await voice.acknowledgeMissedCall({
              to: payload.to,
              leadId: payload.leadId,
              message: payload.body
            })).callId;

    await withWriteRepositories(async (repositories) => {
      const lead = await repositories.leads.getByIdInOrganization(payload.leadId, payload.organizationId);
      if (!lead || lead.officeId !== payload.officeId) {
        throw new Error(`Lead ${payload.leadId} is not available in the queued follow-up scope`);
      }

      const messageEvent = await persistMessageEventWithAudit(repositories, {
        messageEvent: createMessageEventRecord({
          lead,
          channel: payload.channel,
          body: payload.body,
          providerMessageId,
          ...(payload.templateKey ? { templateKey: payload.templateKey } : {}),
          ...(payload.actorId ? { actorId: payload.actorId } : {})
        }),
        actorType: "system",
        actorLabel: getFollowUpWorkerActorLabel(payload.kind),
        auditAction: getFollowUpMessageAuditAction(payload),
        ...(payload.actorId ? { actorId: payload.actorId } : {}),
        metadata: {
          ...(jobId ? { jobId } : {}),
          ...(payload.templateKey ? { templateKey: payload.templateKey } : {}),
          provider: selectedProviderName
        }
      });

      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: payload.workflowRunId,
          action: getFollowUpSentAction(payload),
          reason:
            payload.kind === "missed_call_recovery"
              ? "Protective missed-call recovery dispatched"
              : "Day-zero follow-up dispatched",
          actorType: "system",
          ...(payload.actorId ? { actorId: payload.actorId } : {}),
          metadata: {
            ...(jobId ? { jobId } : {}),
            ...(payload.templateKey ? { templateKey: payload.templateKey } : {}),
            providerMessageId,
            provider: selectedProviderName
          }
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });

      await markFirstContactIfNeeded(repositories, lead, messageEvent.deliveredAt);
      await completeWorkflowRun(repositories, payload.workflowRunId, "completed");
    });
  } catch (error) {
    await withWriteRepositories(async (repositories) => {
      await completeWorkflowRun(repositories, payload.workflowRunId, "failed");
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "system",
        action: buildFollowUpFailureAction(payload),
        entityType: "lead",
        entityId: payload.leadId,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "system",
          ...(payload.actorId ? { actorId: payload.actorId } : {}),
          actorLabel: getFollowUpWorkerActorLabel(payload.kind)
        },
        context: createAuditContext(payload.organizationId, payload.officeId),
        changes: {
          channel: payload.channel
        },
        metadata: {
          ...getIntegrationErrorMetadata(error),
          ...(jobId ? { jobId } : {})
        }
      });
    });
    throw error;
  }

  return {
    skipped: false,
    leadId: payload.leadId
  };
}

export async function processReplayWebhookJob(rawPayload: ReplayWebhookJobPayload, jobId?: string) {
  const payload = replayWebhookJobPayloadSchema.parse(rawPayload);

  try {
    await withWriteRepositories(async (repositories) => {
      const delivery = await repositories.webhookDeliveries.getById(payload.deliveryId);
      if (!delivery) {
        throw new Error(`Webhook delivery ${payload.deliveryId} was not found`);
      }

      if (delivery.organizationId !== payload.organizationId || delivery.officeId !== payload.officeId) {
        throw new Error(`Webhook delivery ${payload.deliveryId} is outside the queued replay scope`);
      }

      await repositories.webhookDeliveries.updateStatus({
        deliveryId: payload.deliveryId,
        deliveryStatus: "replayed",
        errorMessage: null,
        replayCount: payload.replayAttempt
      });

      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "admin",
        action: webhookReplayProcessedAction,
        entityType: "webhook_delivery",
        entityId: payload.deliveryId,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "system",
          actorLabel: "worker_webhook_replay"
        },
        context: createAuditContext(payload.organizationId, payload.officeId),
        changes: {
          replayAttempt: payload.replayAttempt,
          reason: payload.reason
        },
        metadata: {
          ...(jobId ? { jobId } : {}),
          provider: payload.provider,
          eventType: payload.eventType,
          requestedByUserId: payload.requestedByUserId,
          replayMode: "queued_trace"
        }
      });
    });
  } catch (error) {
    await withWriteRepositories(async (repositories) => {
      await repositories.webhookDeliveries.updateStatus({
        deliveryId: payload.deliveryId,
        deliveryStatus: "replay_failed",
        errorMessage: error instanceof Error ? error.message : "unknown_error",
        replayCount: payload.replayAttempt
      });

      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "admin",
        action: webhookReplayFailedAction,
        entityType: "webhook_delivery",
        entityId: payload.deliveryId,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "system",
          actorLabel: "worker_webhook_replay"
        },
        context: createAuditContext(payload.organizationId, payload.officeId),
        changes: {
          replayAttempt: payload.replayAttempt
        },
        metadata: {
          ...(jobId ? { jobId } : {}),
          error: error instanceof Error ? error.message : "unknown_error",
          provider: payload.provider,
          eventType: payload.eventType
        }
      });
    });
    throw error;
  }
}

export async function processTranscriptSummaryJob(rawPayload: TranscriptSummaryJobPayload, jobId?: string) {
  const payload = transcriptSummaryJobPayloadSchema.parse(rawPayload);

  try {
    const summary = createDeterministicAiStub(payload.sourceTextReference);

    await withWriteRepositories(async (repositories) => {
      const lead = await repositories.leads.getByIdInOrganization(payload.leadId, payload.organizationId);
      if (!lead || lead.officeId !== payload.officeId) {
        throw new Error(`Lead ${payload.leadId} is not available in the queued transcript scope`);
      }

      await repositories.workflowRuns.updateStatus({
        runId: payload.workflowRunId,
        status: "running"
      });

      await persistWorkflowEventWithAudit(repositories, {
        workflowEvent: createWorkflowEventRecord({
          lead,
          runId: payload.workflowRunId,
          action: transcriptSummaryCompletedAction,
          reason: "Transcript summary generated for operational review",
          actorType: payload.actorType,
          ...(payload.actorId ? { actorId: payload.actorId } : {}),
          metadata: {
            ...(jobId ? { jobId } : {}),
            sourceTextReference: summary.metadata.sourceTextReference,
            modelName: summary.metadata.modelName,
            version: summary.metadata.version,
            confidence: String(summary.metadata.confidence)
          }
        }),
        organizationId: lead.organizationId,
        officeId: lead.officeId
      });

      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "system",
        action: "transcript.summary.generated",
        entityType: "call_event",
        entityId: payload.callEventId,
        occurredAt: summary.metadata.createdAt,
        actor: {
          actorType: payload.actorType,
          ...(payload.actorId ? { actorId: payload.actorId } : {}),
          actorLabel: "worker_transcript_summary"
        },
        context: createAuditContext(payload.organizationId, payload.officeId),
        changes: {
          modelName: summary.metadata.modelName,
          version: summary.metadata.version
        },
        metadata: {
          ...(jobId ? { jobId } : {}),
          sourceTextReference: summary.metadata.sourceTextReference,
          confidence: summary.metadata.confidence,
          summary: summary.summary,
          urgencySignals: summary.urgencySignals,
          nextStepSuggestions: summary.nextStepSuggestions
        }
      });

      await completeWorkflowRun(repositories, payload.workflowRunId, "completed");
    });

    log("info", "worker.transcript_summary", {
      sourceTextReference: summary.metadata.sourceTextReference,
      model: summary.metadata.modelName
    });

    return summary;
  } catch (error) {
    await withWriteRepositories(async (repositories) => {
      await completeWorkflowRun(repositories, payload.workflowRunId, "failed");
      await repositories.auditEvents.append({
        id: generateId("audit"),
        category: "system",
        action: transcriptSummaryFailedAction,
        entityType: "call_event",
        entityId: payload.callEventId,
        occurredAt: new Date().toISOString(),
        actor: {
          actorType: "system",
          actorLabel: "worker_transcript_summary"
        },
        context: createAuditContext(payload.organizationId, payload.officeId),
        changes: {},
        metadata: {
          ...(jobId ? { jobId } : {}),
          error: error instanceof Error ? error.message : "unknown_error",
          sourceTextReference: payload.sourceTextReference
        }
      });
    });
    throw error;
  }
}

export async function startWorker() {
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
        // Queues are created idempotently on startup; existing queues are expected in dev/prod.
      }
    })
  );
  log("info", "worker.started", { schema: env.PG_BOSS_SCHEMA });

  await boss.work(operationalQueueNames.followUpDispatch, async ([job]) => {
    if (!job) {
      return;
    }

    await processFollowUpJob(job.data as FollowUpJobPayload, job.id);
  });

  await boss.work(operationalQueueNames.webhookReplay, async ([job]) => {
    if (!job) {
      return;
    }

    await processReplayWebhookJob(job.data as ReplayWebhookJobPayload, job.id);
  });

  await boss.work(operationalQueueNames.transcriptSummary, async ([job]) => {
    if (!job) {
      return;
    }

    return processTranscriptSummaryJob(job.data as TranscriptSummaryJobPayload, job.id);
  });

  return boss;
}

async function main() {
  const boss = await startWorker();

  process.on("SIGINT", async () => {
    await boss.stop();
    process.exit(0);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    log("error", "worker.failed", {
      error: error instanceof Error ? error.message : "unknown_error"
    });
    process.exit(1);
  });
}
