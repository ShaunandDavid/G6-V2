import { NextResponse } from "next/server";
import { createApiErrorResponse, requireApiSession } from "../../../../../../../../../lib/auth";
import { createPublicDocumentRequestUploadLink } from "../../../../../../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ leadId: string; requestId: string }> }
) {
  try {
    const session = await requireApiSession(request, "secure_intake.write");
    const { leadId, requestId } = await params;
    const body = (await request.json()) as { intakePacketId?: string };

    return NextResponse.json(await createPublicDocumentRequestUploadLink({
      leadId,
      intakePacketId: body.intakePacketId ?? "",
      documentRequestId: requestId
    }, session));
  } catch (error) {
    return createApiErrorResponse(error, "Unable to create public secure upload link");
  }
}
