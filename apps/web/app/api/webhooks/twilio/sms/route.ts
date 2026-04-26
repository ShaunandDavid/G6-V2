import { NextResponse } from "next/server";
import { processSmsWebhook } from "../../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const signature = request.headers.get("x-signature");
  const timestamp = request.headers.get("x-timestamp");
  const body = await request.text();

  if (!signature || !timestamp) {
    return NextResponse.json({ error: "Missing signature headers" }, { status: 401 });
  }

  const result = await processSmsWebhook({
    body,
    signature,
    timestamp,
    secret: process.env.TWILIO_WEBHOOK_SECRET ?? "development-secret"
  });

  if (!result.valid) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  return NextResponse.json({ ok: true, replayable: true }, { status: 202 });
}
