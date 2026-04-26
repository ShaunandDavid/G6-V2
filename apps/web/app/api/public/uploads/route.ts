import { NextResponse } from "next/server";
import {
  createApiErrorResponse,
  getOptionalApiSession
} from "../../../../lib/auth";
import {
  createPublicSecureUploadGrant,
  createSecureUploadGrant
} from "../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const session = await getOptionalApiSession(request, "secure_intake.write");
    const result = session
      ? await createSecureUploadGrant(body, session)
      : await createPublicSecureUploadGrant(body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return createApiErrorResponse(error, "Unable to create signed upload grant");
  }
}
