import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";
import type { Profile } from "@/types/database";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  fullName: string;
  createdAt: string;
}

export function getRequestMetadata(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const ipAddress = forwardedFor
    ? forwardedFor.split(",")[0]?.trim() || null
    : realIp?.trim() || null;
  const userAgent = request.headers.get("user-agent")?.slice(0, 300) || null;

  return { ipAddress, userAgent };
}

export async function ensureUserProfile(params: {
  userId: string;
  email: string;
  fullName?: string;
}): Promise<Profile | null> {
  const admin = createSupabaseAdminClient();
  const normalizedEmail = params.email.trim().toLowerCase();
  const fallbackName =
    params.fullName?.trim() || normalizedEmail.split("@")[0] || "TrustVault User";

  const { data: existing } = await admin
    .from("profiles")
    .select("*")
    .eq("id", params.userId)
    .maybeSingle<Profile>();

  if (existing) {
    return existing;
  }

  const { data: created } = await admin
    .from("profiles")
    .upsert(
      {
        id: params.userId,
        email: normalizedEmail,
        full_name: fallbackName,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single<Profile>();

  return created ?? null;
}

export async function getAuthenticatedUser(): Promise<AuthenticatedContext | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !user.email) {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, created_at")
    .eq("id", user.id)
    .maybeSingle<{ full_name: string; created_at: string }>();

  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "";

  return {
    userId: user.id,
    email: user.email.toLowerCase(),
    fullName:
      profile?.full_name ||
      metaName ||
      user.email.split("@")[0] ||
      "TrustVault User",
    createdAt: profile?.created_at || user.created_at,
  };
}

export async function requireApiUser() {
  if (!isSupabaseConfigured()) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Server Supabase configuration is missing." },
        { status: 503 }
      ),
    };
  }

  const authUser = await getAuthenticatedUser();
  if (!authUser) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  return { user: authUser, errorResponse: null };
}
