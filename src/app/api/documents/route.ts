import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { DocumentRecord } from "@/types/database";

export async function GET() {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .eq("owner_id", user.userId)
    .order("created_at", { ascending: false })
    .returns<DocumentRecord[]>();

  if (error) {
    return NextResponse.json(
      { error: "Unable to load your documents." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { documents: data ?? [] },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
