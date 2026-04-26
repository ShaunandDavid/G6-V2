import { NextResponse } from "next/server";
import { submitLeadIntake } from "../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await submitLeadIntake(body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Invalid lead intake request"
      },
      { status: 400 }
    );
  }
}
