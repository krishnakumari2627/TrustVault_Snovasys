import { FolderLock } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { MyDocumentsList } from "@/components/MyDocumentsList";
import type { DocumentRecord } from "@/types/database";

export default async function MyDocumentsPage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .eq("owner_id", user.userId)
    .order("created_at", { ascending: false })
    .returns<DocumentRecord[]>();

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#0B1220] p-6 text-white shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
          <FolderLock className="h-3.5 w-3.5" />
          Owner Vault
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">
          My Documents
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          Inspect SHA-256 fingerprints, view or download your stored files via
          authenticated server streams, or permanently remove documents.
        </p>
      </div>

      <MyDocumentsList
        initialDocuments={data ?? []}
        initialError={error ? "Unable to load your documents." : null}
      />
    </div>
  );
}
