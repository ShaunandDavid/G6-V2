import { NextResponse } from "next/server";
import { bookPublicAppointment } from "../../../../lib/platform";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await bookPublicAppointment(body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to complete booking"
      },
      { status: 400 }
    );
  }
}
