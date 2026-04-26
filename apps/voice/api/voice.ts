import type { IncomingMessage, ServerResponse } from "node:http";
import { handleVoiceRequest } from "../src/index";

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
) {
  await handleVoiceRequest(request, response);
}
