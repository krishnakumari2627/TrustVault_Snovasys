import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AuditAction, AuditLog } from "@/types/database";

export interface RecordAuditParams {
  actorId?: string | null;
  actorEmail: string;
  action: AuditAction;
  documentId?: string | null;
  documentTitle?: string | null;
  documentOwnerId?: string | null;
  targetUserId?: string | null;
  targetUserEmail?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown>;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("audit_logs").insert({
      actor_id: params.actorId ?? null,
      actor_email: params.actorEmail,
      action: params.action,
      document_id: params.documentId ?? null,
      document_title: params.documentTitle ?? null,
      document_owner_id: params.documentOwnerId ?? null,
      target_user_id: params.targetUserId ?? null,
      target_user_email: params.targetUserEmail ?? null,
      ip_address: params.ipAddress ?? null,
      user_agent: params.userAgent ?? null,
      details: params.details ?? {},
    });

    if (error) {
      console.error("[TrustVault Audit] Failed to record audit log:", error.message);
    }
  } catch (err) {
    console.error("[TrustVault Audit] Unexpected error recording audit log:", err);
  }
}

export async function fetchUserAuditLogs(
  userId: string
): Promise<{ logs: AuditLog[]; error: string | null }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select(
      "id, actor_id, actor_email, action, document_id, document_title, document_owner_id, target_user_id, target_user_email, ip_address, user_agent, details, created_at"
    )
    .or(
      `actor_id.eq.${userId},document_owner_id.eq.${userId},target_user_id.eq.${userId}`
    )
    .order("created_at", { ascending: false })
    .limit(200)
    .returns<AuditLog[]>();

  if (error) {
    return { logs: [], error: "Unable to load audit history." };
  }

  return { logs: data ?? [], error: null };
}
