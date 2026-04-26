import { NextResponse } from "next/server";
import { z } from "zod";
import { applySessionCookie, createApiErrorResponse, registerStaffAccount } from "../../../../lib/auth";

export const runtime = "nodejs";

const registerRequestSchema = z
  .object({
    firstName: z.string().trim().min(1),
    lastName: z.string().trim().min(1),
    email: z.email(),
    password: z.string().min(12),
    confirmPassword: z.string().min(12).optional(),
    redirectTo: z.string().startsWith("/").optional()
  })
  .superRefine((value, context) => {
    if (value.confirmPassword !== undefined && value.password !== value.confirmPassword) {
      context.addIssue({
        code: "custom",
        message: "Passwords must match",
        path: ["confirmPassword"]
      });
    }
  });

async function parseRegisterRequest(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return registerRequestSchema.parse(await request.json());
  }

  const formData = await request.formData();
  return registerRequestSchema.parse({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    redirectTo: formData.get("redirectTo")
  });
}

export async function POST(request: Request) {
  try {
    const body = await parseRegisterRequest(request);
    const result = await registerStaffAccount(request, body);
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
    return createApiErrorResponse(error, "Unable to create account");
  }
}
