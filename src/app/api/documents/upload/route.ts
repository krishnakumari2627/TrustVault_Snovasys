import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/audit";
import { ensureUserProfile, getRequestMetadata, requireApiUser } from "@/lib/auth";
import {
  MAX_FILE_SIZE_BYTES,
  STORAGE_BUCKET,
  resolveAllowedMimeType,
  sanitizeFilename,
  validateDocumentDescription,
  validateDocumentTitle,
  validateOriginalFilename,
} from "@/lib/documents";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DocumentRecord } from "@/types/database";

export async function POST(request: Request) {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse || !user) {
    return errorResponse!;
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid multipart form data." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: "Please select a file to upload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawTitle = formData.get("title");
  const rawDescription = formData.get("description");
  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  const description = typeof rawDescription === "string" ? rawDescription.trim() : "";
  const originalFilename = fileEntry.name.trim();

  const titleError = validateDocumentTitle(title);
  if (titleError) {
    return NextResponse.json(
      { error: titleError },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const descriptionError = validateDocumentDescription(description);
  if (descriptionError) {
    return NextResponse.json(
      { error: descriptionError },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const filenameError = validateOriginalFilename(originalFilename);
  if (filenameError) {
    return NextResponse.json(
      { error: filenameError },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (fileEntry.size <= 0) {
    return NextResponse.json(
      { error: "Empty files cannot be uploaded." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (fileEntry.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: "File exceeds the maximum allowed size of 4 MB." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const mimeType = resolveAllowedMimeType(fileEntry.type, originalFilename);
  if (!mimeType) {
    return NextResponse.json(
      {
        error:
          "Unsupported file type. Allowed formats: PDF, PNG, JPEG, TXT, CSV, DOCX, and XLSX.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  await ensureUserProfile({
    userId: user.userId,
    email: user.email,
    fullName: user.fullName,
  });

  const fileBuffer = Buffer.from(await fileEntry.arrayBuffer());
  const sha256Hash = createHash("sha256").update(fileBuffer).digest("hex");

  const documentId = randomUUID();
  const safeFilename = sanitizeFilename(originalFilename);
  const storagePath = `${user.userId}/${documentId}-${safeFilename}`;

  const admin = createSupabaseAdminClient();
  const { error: uploadError } = await admin.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) {
    const lowerMessage = uploadError.message.toLowerCase();
    const isMissingBucket =
      lowerMessage.includes("bucket") && lowerMessage.includes("not found");

    return NextResponse.json(
      {
        error: isMissingBucket
          ? `Private storage bucket "${STORAGE_BUCKET}" was not found. Create the bucket in Supabase before uploading.`
          : `Failed to store file in private vault: ${uploadError.message}`,
      },
      {
        status: isMissingBucket ? 503 : 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const { data: insertedDoc, error: insertError } = await admin
    .from("documents")
    .insert({
      id: documentId,
      owner_id: user.userId,
      title,
      description,
      original_filename: originalFilename,
      storage_path: storagePath,
      mime_type: mimeType,
      size_bytes: fileEntry.size,
      sha256_hash: sha256Hash,
    })
    .select("*")
    .single<DocumentRecord>();

  if (insertError || !insertedDoc) {
    await admin.storage.from(STORAGE_BUCKET).remove([storagePath]);
    return NextResponse.json(
      {
        error:
          insertError?.message ||
          "Failed to save document metadata after file upload.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { ipAddress, userAgent } = getRequestMetadata(request);
  await recordAuditLog({
    actorId: user.userId,
    actorEmail: user.email,
    action: "document_upload",
    documentId: insertedDoc.id,
    documentTitle: insertedDoc.title,
    documentOwnerId: user.userId,
    ipAddress,
    userAgent,
    details: {
      original_filename: insertedDoc.original_filename,
      mime_type: insertedDoc.mime_type,
      size_bytes: insertedDoc.size_bytes,
      sha256_hash: insertedDoc.sha256_hash,
      storage_path: insertedDoc.storage_path,
    },
  });

  return NextResponse.json(
    { document: insertedDoc },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
