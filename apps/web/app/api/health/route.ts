import { NextResponse } from "next/server";
import { healthSnapshot } from "@xenteck/observability";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(healthSnapshot());
}
