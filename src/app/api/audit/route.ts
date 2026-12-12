import { NextResponse } from "next/server";
import { fetchUserAuditLogs } from "@/lib/audit";
import { requireApiUser } from "@/lib/auth";

export async function GET() {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  const { logs, error } = await fetchUserAuditLogs(user.userId);
  if (error) {
    return NextResponse.json(
      { error },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { logs },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
