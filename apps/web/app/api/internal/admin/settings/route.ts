import { NextResponse } from "next/server";
import { createApiErrorResponse, requireApiSession } from "../../../../../lib/auth";
import { getAdminSettings, saveAdminSettings } from "../../../../../lib/platform";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const session = await requireApiSession(request, "settings.manage");
    return NextResponse.json(await getAdminSettings(session));
  } catch (error) {
    return createApiErrorResponse(error, "Unable to load admin settings");
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireApiSession(request, "settings.manage");
    const body = await request.json();
    return NextResponse.json(await saveAdminSettings(body, session), { status: 200 });
  } catch (error) {
    return createApiErrorResponse(error, "Unable to save admin settings");
  }
}
