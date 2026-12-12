import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { getRequestMetadata } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Server Supabase configuration is missing." },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user && user.email) {
    const { ipAddress, userAgent } = getRequestMetadata(request);
    await recordAuditLog({
      actorId: user.id,
      actorEmail: user.email.toLowerCase(),
      action: "auth_logout",
      ipAddress,
      userAgent,
      details: {},
    });
  }

  await supabase.auth.signOut();

  return NextResponse.json(
    { message: "Signed out successfully." },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
