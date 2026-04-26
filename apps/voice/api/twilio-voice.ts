import type { IncomingMessage, ServerResponse } from "node:http";

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
) {
  if (request.method !== "POST") {
    xml(response, 405, "<Response />");
    return;
  }

  const projectId = process.env.OPENAI_PROJECT_ID;
  if (!projectId) {
    xml(response, 500, "<Response><Reject /></Response>");
    return;
  }

  const sipTarget = `sip:${escapeXml(projectId)}@sip.api.openai.com;transport=tls`;
  xml(response, 200, `<Response><Dial><Sip>${sipTarget}</Sip></Dial></Response>`);
}

function xml(response: ServerResponse, statusCode: number, body: string) {
  response.writeHead(statusCode, {
    "content-type": "text/xml; charset=utf-8",
  });
  response.end(body);
}

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
