import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { ensureUserProfile, getRequestMetadata } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { isValidEmail, normalizeEmail } from "@/lib/validation";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Server Supabase configuration is missing." },
      { status: 503 }
    );
  }

  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const email = normalizeEmail(typeof body.email === "string" ? body.email : "");
  const password = typeof body.password === "string" ? body.password : "";

  if (!isValidEmail(email) || !password) {
    return NextResponse.json(
      { error: "Valid email and password are required." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    const isUnconfirmed =
      error?.message.toLowerCase().includes("email not confirmed") ?? false;
    return NextResponse.json(
      {
        error: isUnconfirmed
          ? "Please confirm your email address before signing in."
          : "Invalid email or password.",
      },
      { status: isUnconfirmed ? 403 : 401 }
    );
  }

  const metaName =
    typeof data.user.user_metadata?.full_name === "string"
      ? data.user.user_metadata.full_name
      : undefined;

  const profile = await ensureUserProfile({
    userId: data.user.id,
    email,
    fullName: metaName,
  });

  const { ipAddress, userAgent } = getRequestMetadata(request);
  await recordAuditLog({
    actorId: data.user.id,
    actorEmail: email,
    action: "auth_login",
    ipAddress,
    userAgent,
    details: { method: "password" },
  });

  return NextResponse.json(
    {
      user: {
        id: data.user.id,
        email,
        fullName: profile?.full_name || metaName || email.split("@")[0],
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
