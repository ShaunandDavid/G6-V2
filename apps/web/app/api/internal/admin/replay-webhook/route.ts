import { NextResponse } from "next/server";
import { createApiErrorResponse, requireApiSession } from "../../../../../lib/auth";
import { replayWebhookDelivery } from "../../../../../lib/platform";
import { z } from "zod";

export const runtime = "nodejs";

const replaySchema = z.object({
  deliveryId: z.string().min(1),
  reason: z.string().min(1)
});

export async function POST(request: Request) {
  try {
    const session = await requireApiSession(request, "webhook.replay");
    const body = replaySchema.parse(await request.json());
    return NextResponse.json(await replayWebhookDelivery(body, session), { status: 202 });
  } catch (error) {
    return createApiErrorResponse(error, "Unable to replay webhook");
  }
}
