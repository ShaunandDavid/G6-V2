import { handleFirmDialResultRequest } from "../../../../lib/voice-intake";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleFirmDialResultRequest(request);
}
