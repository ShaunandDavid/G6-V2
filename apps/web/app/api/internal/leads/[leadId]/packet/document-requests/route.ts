import { NextResponse } from "next/server";
import { createApiErrorResponse, requireApiSession } from "../../../../../../../lib/auth";
import { createSecureIntakeDocumentRequest } from "../../../../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ leadId: string }> }) {
  try {
    const session = await requireApiSession(request, "secure_intake.write");
    const { leadId } = await params;
    const body = (await request.json()) as {
      intakePacketId?: string;
      documentKind?: string;
      title?: string;
      instructions?: string;
      required?: boolean;
    };

    return NextResponse.json(await createSecureIntakeDocumentRequest({
      leadId,
      ...(body.intakePacketId ? { intakePacketId: body.intakePacketId } : {}),
      documentKind: body.documentKind ?? "",
      title: body.title ?? "",
      ...(body.instructions ? { instructions: body.instructions } : {}),
      ...(typeof body.required === "boolean" ? { required: body.required } : {})
    }, session));
  } catch (error) {
    return createApiErrorResponse(error, "Unable to create secure intake document request");
  }
}
