import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/audit";
import { getRequestMetadata, requireApiUser } from "@/lib/auth";
import { parseSharePermission, permissionToFlags } from "@/lib/shares";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/validation";
import type { DocumentRecord, DocumentShare, Profile } from "@/types/database";

async function loadShareContext(shareId: string) {
  const admin = createSupabaseAdminClient();
  const { data: share, error } = await admin
    .from("document_shares")
    .select("*")
    .eq("id", shareId)
    .maybeSingle<DocumentShare>();

  if (error || !share) {
    return { share: null, doc: null, recipient: null, error };
  }

  const [{ data: doc }, { data: recipient }] = await Promise.all([
    admin
      .from("documents")
      .select("id, title, owner_id")
      .eq("id", share.document_id)
      .maybeSingle<Pick<DocumentRecord, "id" | "title" | "owner_id">>(),
    admin
      .from("profiles")
      .select("id, email, full_name")
      .eq("id", share.shared_with_user_id)
      .maybeSingle<Pick<Profile, "id" | "email" | "full_name">>(),
  ]);

  return { share, doc: doc ?? null, recipient: recipient ?? null, error: null };
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  const { id } = await params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid share identifier." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: { permission?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const permission = parseSharePermission(body.permission);
  if (!permission) {
    return NextResponse.json(
      { error: "Permission must be either View-only or View + Download." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { share, doc, recipient, error: loadError } = await loadShareContext(id);
  if (loadError) {
    return NextResponse.json(
      { error: "Unable to load share record." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!share) {
    return NextResponse.json(
      { error: "Share record not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { ipAddress, userAgent } = getRequestMetadata(request);

  if (share.owner_id !== user.userId) {
    await recordAuditLog({
      actorId: user.userId,
      actorEmail: user.email,
      action: "access_denied",
      documentId: share.document_id,
      documentTitle: doc?.title ?? null,
      documentOwnerId: share.owner_id,
      targetUserId: share.shared_with_user_id,
      targetUserEmail: recipient?.email ?? null,
      ipAddress,
      userAgent,
      details: {
        attempted_action: "permission_update",
        reason: "not_document_owner",
      },
    });

    return NextResponse.json(
      { error: "Only the document owner can update sharing permissions." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (share.revoked_at !== null) {
    return NextResponse.json(
      {
        error:
          "Cannot update permissions for a revoked share. Share the document again to restore access.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const flags = permissionToFlags(permission);
  if (
    share.can_view === flags.can_view &&
    share.can_download === flags.can_download
  ) {
    return NextResponse.json(
      { share, message: "Permissions are already up to date." },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const previousPermission = share.can_download ? "view_download" : "view";
  const admin = createSupabaseAdminClient();
  const { data: updatedShare, error: updateError } = await admin
    .from("document_shares")
    .update({
      can_view: flags.can_view,
      can_download: flags.can_download,
    })
    .eq("id", share.id)
    .eq("owner_id", user.userId)
    .select("*")
    .single<DocumentShare>();

  if (updateError || !updatedShare) {
    return NextResponse.json(
      { error: updateError?.message || "Failed to update permissions." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  await recordAuditLog({
    actorId: user.userId,
    actorEmail: user.email,
    action: "permission_update",
    documentId: share.document_id,
    documentTitle: doc?.title ?? null,
    documentOwnerId: share.owner_id,
    targetUserId: share.shared_with_user_id,
    targetUserEmail: recipient?.email ?? null,
    ipAddress,
    userAgent,
    details: {
      previous_permission: previousPermission,
      new_permission: permission,
      can_view: flags.can_view,
      can_download: flags.can_download,
    },
  });

  return NextResponse.json(
    { share: updatedShare, message: "Sharing permissions updated." },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  const { id } = await params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid share identifier." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { share, doc, recipient, error: loadError } = await loadShareContext(id);
  if (loadError) {
    return NextResponse.json(
      { error: "Unable to load share record." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!share) {
    return NextResponse.json(
      { error: "Share record not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { ipAddress, userAgent } = getRequestMetadata(request);

  if (share.owner_id !== user.userId) {
    await recordAuditLog({
      actorId: user.userId,
      actorEmail: user.email,
      action: "access_denied",
      documentId: share.document_id,
      documentTitle: doc?.title ?? null,
      documentOwnerId: share.owner_id,
      targetUserId: share.shared_with_user_id,
      targetUserEmail: recipient?.email ?? null,
      ipAddress,
      userAgent,
      details: {
        attempted_action: "access_revoke",
        reason: "not_document_owner",
      },
    });

    return NextResponse.json(
      { error: "Only the document owner can revoke access." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (share.revoked_at !== null) {
    return NextResponse.json(
      { error: "Access has already been revoked." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const revokedAt = new Date().toISOString();
  const admin = createSupabaseAdminClient();
  const { data: updatedShare, error: revokeError } = await admin
    .from("document_shares")
    .update({
      revoked_at: revokedAt,
      can_view: false,
      can_download: false,
    })
    .eq("id", share.id)
    .eq("owner_id", user.userId)
    .select("*")
    .single<DocumentShare>();

  if (revokeError || !updatedShare) {
    return NextResponse.json(
      { error: revokeError?.message || "Failed to revoke access." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  await recordAuditLog({
    actorId: user.userId,
    actorEmail: user.email,
    action: "access_revoke",
    documentId: share.document_id,
    documentTitle: doc?.title ?? null,
    documentOwnerId: share.owner_id,
    targetUserId: share.shared_with_user_id,
    targetUserEmail: recipient?.email ?? null,
    ipAddress,
    userAgent,
    details: {
      revoked_at: updatedShare.revoked_at,
    },
  });

  return NextResponse.json(
    { share: updatedShare, message: "Access revoked immediately." },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
