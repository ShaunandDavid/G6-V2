import { NextResponse } from "next/server";
import { createApiErrorResponse, requireApiSession } from "../../../../../../lib/auth";
import { triageLead } from "../../../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ leadId: string }> }) {
  try {
    const session = await requireApiSession(request, "triage.write");
    const { leadId } = await params;
    const body = await request.json();
    return NextResponse.json(await triageLead(leadId, body, session));
  } catch (error) {
    return createApiErrorResponse(error, "Unable to triage lead");
  }
}
