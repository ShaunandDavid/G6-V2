import { NextResponse } from "next/server";
import { createApiErrorResponse, requireApiSession } from "../../../../../../lib/auth";
import { createSecureIntakePacket } from "../../../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ leadId: string }> }) {
  try {
    const session = await requireApiSession(request, "secure_intake.write");
    const { leadId } = await params;
    const body = await request.json().catch(() => ({}));
    return NextResponse.json(await createSecureIntakePacket({
      leadId,
      ...(typeof body.packetVersion === "string" ? { packetVersion: body.packetVersion } : {})
    }, session));
  } catch (error) {
    return createApiErrorResponse(error, "Unable to create secure intake packet");
  }
}
