export const STORAGE_BUCKET = "trustvault-documents";

export const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (matches DB constraint)
export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 2000;
export const MAX_FILENAME_LENGTH = 255;

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

const MIME_TYPE_LABELS: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "text/plain": "TXT",
  "text/csv": "CSV",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
};

export const ACCEPTED_FILE_EXTENSIONS = ".pdf,.png,.jpg,.jpeg,.txt,.csv,.docx,.xlsx";

/**
 * Normalizes browser-reported MIME types (e.g. Windows browsers reporting .csv
 * as application/vnd.ms-excel or empty type for .txt/.csv) without allowing
 * disallowed file formats.
 */
export function resolveAllowedMimeType(
  rawMimeType: string,
  filename: string
): AllowedMimeType | null {
  const normalized = rawMimeType.trim().toLowerCase();
  if ((ALLOWED_MIME_TYPES as readonly string[]).includes(normalized)) {
    return normalized as AllowedMimeType;
  }

  const lowerName = filename.trim().toLowerCase();
  if (
    lowerName.endsWith(".csv") &&
    (normalized === "" ||
      normalized === "application/vnd.ms-excel" ||
      normalized === "application/csv")
  ) {
    return "text/csv";
  }

  if (lowerName.endsWith(".txt") && normalized === "") {
    return "text/plain";
  }

  return null;
}

export function getMimeTypeLabel(mimeType: string): string {
  return MIME_TYPE_LABELS[mimeType] ?? "FILE";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, index);
  return `${index === 0 ? value : value.toFixed(2)} ${units[index]}`;
}

export function sanitizeFilename(filename: string): string {
  const base = filename.trim().split(/[/\\]/).pop() || "document";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return (cleaned || "document").slice(0, 120);
}

export function deriveTitleFromFilename(filename: string): string {
  const base = filename.trim().split(/[/\\]/).pop() || "";
  const withoutExt = base.replace(/\.[^/.]+$/, "");
  return withoutExt.replace(/[_-]+/g, " ").trim().slice(0, MAX_TITLE_LENGTH);
}

export function validateDocumentTitle(title: string): string | null {
  const trimmed = typeof title === "string" ? title.trim() : "";
  if (trimmed.length < 1) {
    return "Document title is required.";
  }
  if (trimmed.length > MAX_TITLE_LENGTH) {
    return `Document title must not exceed ${MAX_TITLE_LENGTH} characters.`;
  }
  return null;
}

export function validateDocumentDescription(description: string): string | null {
  if (typeof description !== "string") {
    return "Invalid description format.";
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return `Description must not exceed ${MAX_DESCRIPTION_LENGTH} characters.`;
  }
  return null;
}

export function validateOriginalFilename(filename: string): string | null {
  const trimmed = typeof filename === "string" ? filename.trim() : "";
  if (trimmed.length < 1 || trimmed.length > MAX_FILENAME_LENGTH) {
    return `Filename must be between 1 and ${MAX_FILENAME_LENGTH} characters.`;
  }
  return null;
}
