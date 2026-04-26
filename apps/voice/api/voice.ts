import type { IncomingMessage, ServerResponse } from "node:http";

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
) {
  if (request.method === "GET" && request.url === "/health") {
    json(response, 200, { ok: true });
    return;
  }

  if (request.method === "GET" && request.url === "/") {
    json(response, 200, { ok: true, service: "voice-relay" });
    return;
  }

  const { handleVoiceRequest } = await import("../dist/index.js");
  await handleVoiceRequest(request, response);
}

function json(
  response: ServerResponse,
  statusCode: number,
  body: Record<string, unknown>,
) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(body));
}
