import { NextResponse } from "next/server";
import { createApiErrorResponse, requireApiSession } from "../../../../../../lib/auth";
import { assignLead } from "../../../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ leadId: string }> }) {
  try {
    const session = await requireApiSession(request, "lead.assign");
    const { leadId } = await params;
    const body = await request.json();
    return NextResponse.json(
      await assignLead(
        {
          leadId,
          assignedUserId: typeof body.assignedUserId === "string" ? body.assignedUserId : undefined,
          reason: body.reason
        },
        session
      )
    );
  } catch (error) {
    return createApiErrorResponse(error, "Unable to assign lead");
  }
}
