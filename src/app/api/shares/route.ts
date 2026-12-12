import { NextResponse, type NextRequest } from "next/server";
import { recordAuditLog } from "@/lib/audit";
import { getRequestMetadata, requireApiUser } from "@/lib/auth";
import {
  fetchOwnedShares,
  fetchSharedWithMe,
  parseSharePermission,
  permissionToFlags,
} from "@/lib/shares";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidEmail, isValidUuid, normalizeEmail } from "@/lib/validation";
import type { DocumentRecord, DocumentShare, Profile } from "@/types/database";

export async function GET(request: NextRequest) {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  const scope = request.nextUrl.searchParams.get("scope");

  if (scope === "received") {
    const { items, error } = await fetchSharedWithMe(user.userId);
    if (error) {
      return NextResponse.json(
        { error },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { items },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { shares, error } = await fetchOwnedShares(user.userId);
  if (error) {
    return NextResponse.json(
      { error },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { shares },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  let body: {
    documentId?: string;
    recipientEmail?: string;
    permission?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const documentId = typeof body.documentId === "string" ? body.documentId.trim() : "";
  const recipientEmail = normalizeEmail(
    typeof body.recipientEmail === "string" ? body.recipientEmail : ""
  );
  const permission = parseSharePermission(body.permission);

  if (!isValidUuid(documentId)) {
    return NextResponse.json(
      { error: "Please select a valid document." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!isValidEmail(recipientEmail)) {
    return NextResponse.json(
      { error: "Please enter a valid recipient email address." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!permission) {
    return NextResponse.json(
      { error: "Permission must be either View-only or View + Download." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: doc, error: docError } = await admin
    .from("documents")
    .select("*")
    .eq("id", documentId)
    .maybeSingle<DocumentRecord>();

  if (docError) {
    return NextResponse.json(
      { error: "Unable to verify document ownership." },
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

  if (doc.owner_id !== user.userId) {
    await recordAuditLog({
      actorId: user.userId,
      actorEmail: user.email,
      action: "access_denied",
      documentId: doc.id,
      documentTitle: doc.title,
      documentOwnerId: doc.owner_id,
      targetUserEmail: recipientEmail,
      ipAddress,
      userAgent,
      details: {
        attempted_action: "document_share",
        reason: "not_document_owner",
      },
    });

    return NextResponse.json(
      { error: "Only the document owner can share this document." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data: recipient, error: recipientError } = await admin
    .from("profiles")
    .select("id, email, full_name")
    .eq("email", recipientEmail)
    .maybeSingle<Pick<Profile, "id" | "email" | "full_name">>();

  if (recipientError) {
    return NextResponse.json(
      { error: "Unable to look up recipient user." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!recipient) {
    return NextResponse.json(
      { error: "No registered TrustVault user found with that email address." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (recipient.id === user.userId) {
    return NextResponse.json(
      { error: "You cannot share a document with yourself." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data: existingShare, error: existingError } = await admin
    .from("document_shares")
    .select("*")
    .eq("document_id", doc.id)
    .eq("shared_with_user_id", recipient.id)
    .maybeSingle<DocumentShare>();

  if (existingError) {
    return NextResponse.json(
      { error: "Unable to check existing share permissions." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (existingShare && existingShare.revoked_at === null) {
    return NextResponse.json(
      {
        error:
          "This document is already shared with that user. Use Access Management to update or revoke their permissions.",
      },
      { status: 409, headers: { "Cache-Control": "no-store" } }
    );
  }

  const flags = permissionToFlags(permission);

  let savedShare: DocumentShare | null = null;
  let saveErrorMessage: string | null = null;

  if (existingShare) {
    const { data, error } = await admin
      .from("document_shares")
      .update({
        can_view: flags.can_view,
        can_download: flags.can_download,
        revoked_at: null,
      })
      .eq("id", existingShare.id)
      .eq("owner_id", user.userId)
      .select("*")
      .single<DocumentShare>();

    savedShare = data;
    saveErrorMessage = error?.message ?? null;
  } else {
    const { data, error } = await admin
      .from("document_shares")
      .insert({
        document_id: doc.id,
        owner_id: user.userId,
        shared_with_user_id: recipient.id,
        can_view: flags.can_view,
        can_download: flags.can_download,
        revoked_at: null,
      })
      .select("*")
      .single<DocumentShare>();

    savedShare = data;
    saveErrorMessage = error?.message ?? null;
  }

  if (saveErrorMessage || !savedShare) {
    return NextResponse.json(
      { error: saveErrorMessage || "Failed to share document." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  await recordAuditLog({
    actorId: user.userId,
    actorEmail: user.email,
    action: "document_share",
    documentId: doc.id,
    documentTitle: doc.title,
    documentOwnerId: user.userId,
    targetUserId: recipient.id,
    targetUserEmail: recipient.email,
    ipAddress,
    userAgent,
    details: {
      permission,
      can_view: flags.can_view,
      can_download: flags.can_download,
      reactivated: Boolean(existingShare),
    },
  });

  return NextResponse.json(
    {
      share: savedShare,
      message: `Shared "${doc.title}" with ${recipient.email}.`,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
