import { NextResponse, type NextRequest } from "next/server";
import { recordAuditLog } from "@/lib/audit";
import { getRequestMetadata, requireApiUser } from "@/lib/auth";
import { STORAGE_BUCKET, sanitizeFilename } from "@/lib/documents";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/validation";
import type { DocumentRecord, DocumentShare } from "@/types/database";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  const { id } = await params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid document identifier." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const dispositionParam = request.nextUrl.searchParams.get("disposition");
  const isInlineView = dispositionParam === "inline";

  const admin = createSupabaseAdminClient();
  const { data: doc, error: docError } = await admin
    .from("documents")
    .select("*")
    .eq("id", id)
    .maybeSingle<DocumentRecord>();

  if (docError) {
    return NextResponse.json(
      { error: "Unable to load document." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!doc) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { ipAddress, userAgent } = getRequestMetadata(request);
  const isOwner = doc.owner_id === user.userId;

  if (!isOwner) {
    const { data: share } = await admin
      .from("document_shares")
      .select("*")
      .eq("document_id", doc.id)
      .eq("shared_with_user_id", user.userId)
      .maybeSingle<DocumentShare>();

    const isActiveShare = Boolean(share && share.revoked_at === null);
    const hasPermission = isActiveShare
      ? isInlineView
        ? Boolean(share!.can_view || share!.can_download)
        : Boolean(share!.can_download)
      : false;

    if (!hasPermission) {
      const reason = !share
        ? "no_active_share"
        : share.revoked_at !== null
          ? "share_revoked"
          : "insufficient_share_permission";

      await recordAuditLog({
        actorId: user.userId,
        actorEmail: user.email,
        action: "access_denied",
        documentId: doc.id,
        documentTitle: doc.title,
        documentOwnerId: doc.owner_id,
        ipAddress,
        userAgent,
        details: {
          attempted_action: isInlineView ? "document_view" : "document_download",
          reason,
        },
      });

      return NextResponse.json(
        { error: "You do not have permission to access this document." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const { data: fileBlob, error: downloadError } = await admin.storage
    .from(STORAGE_BUCKET)
    .download(doc.storage_path);

  if (downloadError || !fileBlob) {
    return NextResponse.json(
      { error: "Unable to retrieve file from private storage." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  await recordAuditLog({
    actorId: user.userId,
    actorEmail: user.email,
    action: isInlineView ? "document_view" : "document_download",
    documentId: doc.id,
    documentTitle: doc.title,
    documentOwnerId: doc.owner_id,
    ipAddress,
    userAgent,
    details: {
      original_filename: doc.original_filename,
      mime_type: doc.mime_type,
      size_bytes: doc.size_bytes,
      as_owner: isOwner,
    },
  });

  const arrayBuffer = await fileBlob.arrayBuffer();
  const safeAsciiName = sanitizeFilename(doc.original_filename);
  const encodedFilename = encodeURIComponent(doc.original_filename);
  const disposition = isInlineView ? "inline" : "attachment";

  return new NextResponse(arrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": doc.mime_type || "application/octet-stream",
      "Content-Length": String(arrayBuffer.byteLength),
      "Content-Disposition": `${disposition}; filename="${safeAsciiName}"; filename*=UTF-8''${encodedFilename}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
