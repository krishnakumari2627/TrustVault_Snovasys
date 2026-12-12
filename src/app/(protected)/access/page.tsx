import { UserCog } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { fetchOwnedShares } from "@/lib/shares";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AccessManagementPanel } from "@/components/AccessManagementPanel";
import type { DocumentRecord } from "@/types/database";

export default async function AccessManagementPage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: ownedDocs, error: docsError }, { shares, error: sharesError }] =
    await Promise.all([
      supabase
        .from("documents")
        .select("id, title, original_filename")
        .eq("owner_id", user.userId)
        .order("created_at", { ascending: false })
        .returns<Pick<DocumentRecord, "id" | "title" | "original_filename">[]>(),
      fetchOwnedShares(user.userId),
    ]);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#0B1220] p-6 text-white shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
          <UserCog className="h-3.5 w-3.5" />
          Owner Access Controls
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">
          Access Management
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          Share your documents with registered users, adjust View-only vs. View
          + Download permissions, or revoke access immediately.
        </p>
      </div>

      <AccessManagementPanel
        ownedDocuments={ownedDocs ?? []}
        initialShares={shares}
        initialError={
          sharesError || (docsError ? "Unable to load your documents." : null)
        }
      />
    </div>
  );
}
