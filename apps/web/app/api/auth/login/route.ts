import { NextResponse } from "next/server";
import { z } from "zod";
import { applySessionCookie, authenticateWithPassword, createApiErrorResponse } from "../../../../lib/auth";

export const runtime = "nodejs";

const loginRequestSchema = z.object({
  email: z.email(),
  password: z.string().min(12),
  redirectTo: z.string().startsWith("/").optional()
});

async function parseLoginRequest(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return loginRequestSchema.parse(await request.json());
  }

  const formData = await request.formData();
  return loginRequestSchema.parse({
    email: formData.get("email"),
    password: formData.get("password"),
    redirectTo: formData.get("redirectTo")
  });
}

export async function POST(request: Request) {
  try {
    const body = await parseLoginRequest(request);
    const result = await authenticateWithPassword(request, body);
    const redirectTo = body.redirectTo ?? "/staff/dashboard";
    const contentType = request.headers.get("content-type") ?? "";
    const response = contentType.includes("application/json")
      ? NextResponse.json({
          redirectTo
        })
      : NextResponse.redirect(new URL(redirectTo, request.url));

    applySessionCookie(response, result.cookie);
    return response;
  } catch (error) {
    return createApiErrorResponse(error, "Unable to sign in");
  }
}
