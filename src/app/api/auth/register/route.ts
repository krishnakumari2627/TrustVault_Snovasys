import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { ensureUserProfile, getRequestMetadata } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import {
  isValidEmail,
  normalizeEmail,
  validateFullName,
  validatePassword,
} from "@/lib/validation";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Server Supabase configuration is missing." },
      { status: 503 }
    );
  }

  let body: { fullName?: string; email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const rawEmail = typeof body.email === "string" ? body.email : "";
  const email = normalizeEmail(rawEmail);
  const password = typeof body.password === "string" ? body.password : "";

  const nameError = validateFullName(fullName);
  if (nameError) {
    return NextResponse.json({ error: nameError }, { status: 400 });
  }

  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const passwordError = validatePassword(password);
  if (passwordError) {
    return NextResponse.json({ error: passwordError }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
      },
    },
  });

  if (error) {
    const status = error.message.toLowerCase().includes("already") ? 409 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  if (!data.user) {
    return NextResponse.json(
      { error: "Unable to complete account registration." },
      { status: 500 }
    );
  }

  // Supabase returns an empty identities array if the email already exists when confirmation is on.
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  await ensureUserProfile({
    userId: data.user.id,
    email,
    fullName,
  });

  const { ipAddress, userAgent } = getRequestMetadata(request);
  await recordAuditLog({
    actorId: data.user.id,
    actorEmail: email,
    action: "auth_register",
    ipAddress,
    userAgent,
    details: {
      full_name: fullName,
      email_confirmation_required: !data.session,
    },
  });

  return NextResponse.json(
    {
      user: {
        id: data.user.id,
        email,
        fullName,
      },
      requiresEmailConfirmation: !data.session,
      message: data.session
        ? "Account created successfully."
        : "Account created. Please check your email to confirm your address before signing in.",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
