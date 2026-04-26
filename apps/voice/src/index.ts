import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { pathToFileURL } from "node:url";
import OpenAI from "openai";
import WebSocket from "ws";
import { getAppEnv } from "@xenteck/config";
import { log } from "@xenteck/observability";
import {
  createOpenAIRealtimeHttpApi,
  handleOpenAIRealtimeIncomingCall,
  handleRealtimeToolCall,
  openAIRealtimeIncomingCallEventSchema,
  type OpenAIRealtimeApi,
  type OpenAIRealtimeAcceptPayload,
  type RealtimeToolCallResult,
} from "./realtime";

class OpenAIWebhookVerificationError extends Error {
  constructor(message = "Invalid OpenAI webhook signature") {
    super(message);
    this.name = "OpenAIWebhookVerificationError";
  }
}

function jsonResponse(
  response: ServerResponse,
  statusCode: number,
  body: Record<string, unknown>,
) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(body));
}

function emptyResponse(response: ServerResponse, statusCode = 204) {
  response.writeHead(statusCode);
  response.end();
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function toHeaders(headers: IncomingHttpHeaders): Headers {
  const mapped = new Headers();
  for (const [key, value] of Object.entries(headers)) {
    if (Array.isArray(value)) {
      mapped.set(key, value.join(", "));
    } else if (value !== undefined) {
      mapped.set(key, value);
    }
  }
  return mapped;
}

function createVerifiedWebhookParser() {
  const env = getAppEnv();
  if (!env.OPENAI_WEBHOOK_SECRET) {
    throw new Error(
      "OPENAI_WEBHOOK_SECRET is required for OpenAI Realtime incoming call webhooks",
    );
  }

  const client = new OpenAI({
    apiKey: env.OPENAI_API_KEY ?? "missing-openai-api-key",
    webhookSecret: env.OPENAI_WEBHOOK_SECRET,
  });

  return async (body: string, headers: IncomingHttpHeaders) => {
    let event: unknown;
    try {
      event = await Promise.resolve(
        client.webhooks.unwrap(body, toHeaders(headers)),
      );
    } catch {
      throw new OpenAIWebhookVerificationError();
    }
    return openAIRealtimeIncomingCallEventSchema.parse(event);
  };
}

function getHealthPayload() {
  const env = getAppEnv();
  return {
    ok: true,
    app: "xenteck-voice",
    env: {
      OPENAI_API_KEY: Boolean(env.OPENAI_API_KEY),
      OPENAI_WEBHOOK_SECRET: Boolean(env.OPENAI_WEBHOOK_SECRET),
      VOICE_RELAY_PUBLIC_BASE_URL: Boolean(env.VOICE_RELAY_PUBLIC_BASE_URL),
      VOICE_INTAKE_TRANSFER_PHONE: Boolean(env.VOICE_INTAKE_TRANSFER_PHONE),
      TWILIO_ACCOUNT_SID: Boolean(env.TWILIO_ACCOUNT_SID),
      TWILIO_AUTH_TOKEN: Boolean(env.TWILIO_AUTH_TOKEN),
      TWILIO_VOICE_FROM: Boolean(env.TWILIO_VOICE_FROM),
      TWILIO_SMS_FROM: Boolean(env.TWILIO_SMS_FROM),
    },
  };
}

function sendSidebandToolOutput(
  ws: WebSocket,
  input: { functionCallId: string; output: RealtimeToolCallResult },
) {
  ws.send(
    JSON.stringify({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: input.functionCallId,
        output: JSON.stringify(input.output),
      },
    }),
  );
  ws.send(
    JSON.stringify({
      type: "response.create",
      response: {
        instructions:
          "Thank the caller, explain that the intake team has the information, and remind them this is not legal advice.",
      },
    }),
  );
}

function createSidebandConnector(api: OpenAIRealtimeApi): OpenAIRealtimeApi {
  const env = getAppEnv();
  if (!env.OPENAI_API_KEY) {
    return api;
  }

  return {
    ...api,
    connectSideband(callId, context) {
      const ws = new WebSocket(
        `wss://api.openai.com/v1/realtime?call_id=${encodeURIComponent(callId)}`,
        {
          headers: {
            Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          },
        },
      );

      ws.on("open", () => {
        log("info", "voice.sideband.connected", {
          callId,
          sessionId: context.sessionId,
        });
        ws.send(JSON.stringify({ type: "response.create" }));
      });

      ws.on("message", (data) => {
        void (async () => {
          const event = JSON.parse(data.toString()) as unknown;
          await handleRealtimeToolCall({
            event,
            realtimeCallId: callId,
            sendToolOutput: (output) => sendSidebandToolOutput(ws, output),
          });
        })().catch((error) => {
          log("error", "voice.sideband.tool_failed", {
            callId,
            sessionId: context.sessionId,
            error: error instanceof Error ? error.message : "unknown_error",
          });
        });
      });

      ws.on("error", (error) => {
        log("error", "voice.sideband.error", { callId, error: error.message });
      });

      ws.on("close", (code) => {
        log("info", "voice.sideband.closed", { callId, code });
      });
    },
  };
}

export function createVoiceServer(
  options: {
    api?: OpenAIRealtimeApi;
    parseWebhook?: (
      body: string,
      headers: IncomingHttpHeaders,
    ) => Promise<unknown>;
  } = {},
) {
  let api: OpenAIRealtimeApi | undefined;
  let parseWebhook:
    | ((body: string, headers: IncomingHttpHeaders) => Promise<unknown>)
    | undefined;

  function getApi() {
    api ??= createSidebandConnector(
      options.api ?? createOpenAIRealtimeHttpApi(getAppEnv()),
    );
    return api;
  }

  function getWebhookParser() {
    parseWebhook ??= options.parseWebhook ?? createVerifiedWebhookParser();
    return parseWebhook;
  }

  return createServer((request, response) => {
    void handleVoiceRequest(request, response, { getApi, getWebhookParser });
  });
}

export async function handleVoiceRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: {
    getApi?: () => OpenAIRealtimeApi;
    getWebhookParser?: () => (
      body: string,
      headers: IncomingHttpHeaders,
    ) => Promise<unknown>;
  } = {},
) {
  try {
    const url = new URL(
      request.url ?? "/",
      `http://${request.headers.host ?? "localhost"}`,
    );

    if (
      request.method === "GET" &&
      (url.pathname === "/" || url.pathname === "/health")
    ) {
      jsonResponse(response, 200, getHealthPayload());
      return;
    }

    if (
      request.method === "POST" &&
      url.pathname === "/webhooks/openai/realtime"
    ) {
      const api = options.getApi?.() ?? createSidebandConnector(
        createOpenAIRealtimeHttpApi(getAppEnv()),
      );
      const parseWebhook =
        options.getWebhookParser?.() ?? createVerifiedWebhookParser();
      const body = await readBody(request);
      const event = openAIRealtimeIncomingCallEventSchema.parse(
        await parseWebhook(body, request.headers),
      );
      const result = await handleOpenAIRealtimeIncomingCall({
        event,
        api,
      });
      log("info", "voice.openai_realtime.webhook_processed", result);
      emptyResponse(response, 200);
      return;
    }

    jsonResponse(response, 404, { error: "not_found" });
  } catch (error) {
    log("error", "voice.request_failed", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    if (error instanceof OpenAIWebhookVerificationError) {
      jsonResponse(response, 401, { error: "invalid_signature" });
      return;
    }
    jsonResponse(response, 500, { error: "voice_request_failed" });
  }
}

export async function startVoiceServer() {
  const env = getAppEnv();
  const server = createVoiceServer();
  server.listen(env.VOICE_RELAY_PORT, () => {
    log("info", "voice.started", { port: env.VOICE_RELAY_PORT });
  });
  return server;
}

async function main() {
  const server = await startVoiceServer();

  process.on("SIGINT", () => {
    server.close(() => process.exit(0));
  });

  process.on("SIGTERM", () => {
    server.close(() => process.exit(0));
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    log("error", "voice.failed", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    process.exit(1);
  });
}

export type { OpenAIRealtimeAcceptPayload, OpenAIRealtimeApi };
