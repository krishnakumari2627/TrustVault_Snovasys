import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  DocumentRecord,
  DocumentShare,
  OwnedShareItem,
  Profile,
  SharePermission,
  SharedWithMeItem,
} from "@/types/database";

export function parseSharePermission(value: unknown): SharePermission | null {
  if (value === "view" || value === "view_download") {
    return value;
  }
  return null;
}

export function permissionToFlags(permission: SharePermission) {
  return {
    can_view: true,
    can_download: permission === "view_download",
  };
}

export async function fetchOwnedShares(
  ownerId: string
): Promise<{ shares: OwnedShareItem[]; error: string | null }> {
  const supabase = await createSupabaseServerClient();

  const { data: shareRows, error: shareError } = await supabase
    .from("document_shares")
    .select("*")
    .eq("owner_id", ownerId)
    .order("updated_at", { ascending: false })
    .returns<DocumentShare[]>();

  if (shareError) {
    return { shares: [], error: "Unable to load sharing records." };
  }

  const rows = shareRows ?? [];
  if (rows.length === 0) {
    return { shares: [], error: null };
  }

  const docIds = Array.from(new Set(rows.map((row) => row.document_id)));
  const recipientIds = Array.from(
    new Set(rows.map((row) => row.shared_with_user_id))
  );

  const [{ data: docs }, { data: profiles }] = await Promise.all([
    supabase
      .from("documents")
      .select("id, title, original_filename, mime_type, size_bytes")
      .in("id", docIds)
      .returns<
        Pick<
          DocumentRecord,
          "id" | "title" | "original_filename" | "mime_type" | "size_bytes"
        >[]
      >(),
    supabase
      .from("profiles")
      .select("id, email, full_name")
      .in("id", recipientIds)
      .returns<Pick<Profile, "id" | "email" | "full_name">[]>(),
  ]);

  const docMap = new Map((docs ?? []).map((doc) => [doc.id, doc]));
  const profileMap = new Map(
    (profiles ?? []).map((profile) => [profile.id, profile])
  );

  const shares: OwnedShareItem[] = rows.map((row) => {
    const doc = docMap.get(row.document_id);
    const recipient = profileMap.get(row.shared_with_user_id);
    return {
      id: row.id,
      document_id: row.document_id,
      document_title: doc?.title ?? "Untitled Document",
      document_filename: doc?.original_filename ?? "unknown",
      document_mime_type: doc?.mime_type ?? "application/octet-stream",
      document_size_bytes: Number(doc?.size_bytes ?? 0),
      shared_with_user_id: row.shared_with_user_id,
      recipient_email: recipient?.email ?? "Unknown user",
      recipient_full_name: recipient?.full_name ?? "TrustVault User",
      can_view: row.can_view,
      can_download: row.can_download,
      revoked_at: row.revoked_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });

  return { shares, error: null };
}

export async function fetchSharedWithMe(
  userId: string
): Promise<{ items: SharedWithMeItem[]; error: string | null }> {
  const supabase = await createSupabaseServerClient();

  const { data: shareRows, error: shareError } = await supabase
    .from("document_shares")
    .select("*")
    .eq("shared_with_user_id", userId)
    .is("revoked_at", null)
    .order("updated_at", { ascending: false })
    .returns<DocumentShare[]>();

  if (shareError) {
    return { items: [], error: "Unable to load shared documents." };
  }

  const activeRows = (shareRows ?? []).filter(
    (row) => row.can_view || row.can_download
  );
  if (activeRows.length === 0) {
    return { items: [], error: null };
  }

  const docIds = Array.from(new Set(activeRows.map((row) => row.document_id)));
  const ownerIds = Array.from(new Set(activeRows.map((row) => row.owner_id)));

  const [{ data: docs, error: docsError }, { data: owners }] = await Promise.all([
    supabase
      .from("documents")
      .select("*")
      .in("id", docIds)
      .returns<DocumentRecord[]>(),
    supabase
      .from("profiles")
      .select("id, email, full_name")
      .in("id", ownerIds)
      .returns<Pick<Profile, "id" | "email" | "full_name">[]>(),
  ]);

  if (docsError) {
    return { items: [], error: "Unable to load shared document details." };
  }

  const docMap = new Map((docs ?? []).map((doc) => [doc.id, doc]));
  const ownerMap = new Map(
    (owners ?? []).map((owner) => [owner.id, owner])
  );

  const items: SharedWithMeItem[] = [];
  for (const row of activeRows) {
    const doc = docMap.get(row.document_id);
    if (!doc) {
      continue;
    }
    const owner = ownerMap.get(row.owner_id);
    items.push({
      share_id: row.id,
      document_id: doc.id,
      title: doc.title,
      description: doc.description,
      original_filename: doc.original_filename,
      mime_type: doc.mime_type,
      size_bytes: Number(doc.size_bytes),
      sha256_hash: doc.sha256_hash,
      document_created_at: doc.created_at,
      owner_id: row.owner_id,
      owner_email: owner?.email ?? "Document Owner",
      owner_full_name: owner?.full_name ?? "TrustVault Owner",
      can_view: row.can_view,
      can_download: row.can_download,
      shared_at: row.updated_at || row.created_at,
    });
  }

  return { items, error: null };
}
