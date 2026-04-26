import { handleVoiceStatusCallbackRequest } from "../../../../lib/voice-intake";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleVoiceStatusCallbackRequest(request);
}
