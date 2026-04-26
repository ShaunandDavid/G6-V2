import { NextResponse } from "next/server";
import { clearSessionCookie, destroySession } from "../../../../lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  await destroySession(request);
  const response = NextResponse.redirect(new URL("/staff", request.url), 303);
  clearSessionCookie(response);
  return response;
}
