import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";

export async function GET() {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  return NextResponse.json(
    { user },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
