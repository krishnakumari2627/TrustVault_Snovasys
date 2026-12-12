import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/audit";
import { getRequestMetadata, requireApiUser } from "@/lib/auth";
import { STORAGE_BUCKET } from "@/lib/documents";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/validation";
import type { DocumentRecord } from "@/types/database";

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
      { error: "Invalid document identifier." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: existingDoc, error: fetchError } = await admin
    .from("documents")
    .select("*")
    .eq("id", id)
    .maybeSingle<DocumentRecord>();

  if (fetchError) {
    return NextResponse.json(
      { error: "Unable to verify document ownership." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!existingDoc) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { ipAddress, userAgent } = getRequestMetadata(request);

  if (existingDoc.owner_id !== user.userId) {
    await recordAuditLog({
      actorId: user.userId,
      actorEmail: user.email,
      action: "access_denied",
      documentId: existingDoc.id,
      documentTitle: existingDoc.title,
      documentOwnerId: existingDoc.owner_id,
      ipAddress,
      userAgent,
      details: {
        attempted_action: "document_delete",
        reason: "not_document_owner",
      },
    });

    return NextResponse.json(
      { error: "Only the document owner can delete this document." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data: deletedDoc, error: deleteError } = await admin
    .from("documents")
    .delete()
    .eq("id", existingDoc.id)
    .eq("owner_id", user.userId)
    .select("id")
    .maybeSingle<{ id: string }>();

  if (deleteError || !deletedDoc) {
    if (deleteError) {
      console.error(
        "[TrustVault Documents] Failed to delete document record:",
        deleteError.message
      );
    }
    return NextResponse.json(
      { error: "Failed to delete document record." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { error: storageError } = await admin.storage
    .from(STORAGE_BUCKET)
    .remove([existingDoc.storage_path]);

  if (storageError) {
    console.error(
      "[TrustVault Documents] Storage cleanup failed after DB delete:",
      storageError.message
    );
  }

  await recordAuditLog({
    actorId: user.userId,
    actorEmail: user.email,
    action: "document_delete",
    documentId: existingDoc.id,
    documentTitle: existingDoc.title,
    documentOwnerId: user.userId,
    ipAddress,
    userAgent,
    details: {
      deleted_document_id: existingDoc.id,
      original_filename: existingDoc.original_filename,
      sha256_hash: existingDoc.sha256_hash,
    },
  });

  return NextResponse.json(
    { message: "Document deleted permanently." },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
