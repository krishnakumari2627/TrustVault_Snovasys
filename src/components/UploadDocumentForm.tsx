"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  Upload,
  FileText,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  Copy,
  Check,
  FolderLock,
  Hash,
} from "lucide-react";
import {
  ACCEPTED_FILE_EXTENSIONS,
  MAX_DESCRIPTION_LENGTH,
  MAX_FILE_SIZE_BYTES,
  MAX_TITLE_LENGTH,
  deriveTitleFromFilename,
  formatBytes,
  getMimeTypeLabel,
  resolveAllowedMimeType,
} from "@/lib/documents";
import type { DocumentRecord } from "@/types/database";

async function computeClientSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function UploadDocumentForm() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientHash, setClientHash] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadedDoc, setUploadedDoc] = useState<DocumentRecord | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  async function handleFileSelection(file: File | null) {
    setErrorMessage(null);
    setUploadedDoc(null);
    setClientHash(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (file.size <= 0) {
      setSelectedFile(null);
      setErrorMessage("Empty files cannot be uploaded.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setSelectedFile(null);
      setErrorMessage(
        `File "${file.name}" is ${formatBytes(file.size)}, which exceeds the 4 MB limit.`
      );
      return;
    }

    const allowedMime = resolveAllowedMimeType(file.type, file.name);
    if (!allowedMime) {
      setSelectedFile(null);
      setErrorMessage(
        `Unsupported file format for "${file.name}". Allowed: PDF, PNG, JPEG, TXT, CSV, DOCX, XLSX.`
      );
      return;
    }

    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(deriveTitleFromFilename(file.name));
    }

    try {
      if (typeof window !== "undefined" && window.crypto?.subtle) {
        const hash = await computeClientSha256(file);
        setClientHash(hash);
      }
    } catch {
      // Server still computes and persists the authoritative SHA-256 hash.
    }
  }

  function clearFile() {
    setSelectedFile(null);
    setClientHash(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function resetForm() {
    clearFile();
    setTitle("");
    setDescription("");
    setErrorMessage(null);
    setUploadedDoc(null);
    setCopiedHash(false);
  }

  async function handleCopyHash(hash: string) {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!selectedFile) {
      setErrorMessage("Please choose a file to upload.");
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage("Please provide a document title.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("title", trimmedTitle);
      formData.append("description", description.trim());

      const response = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Upload failed. Please try again.");
        return;
      }

      setUploadedDoc(data.document as DocumentRecord);
      clearFile();
      setTitle("");
      setDescription("");
    } catch {
      setErrorMessage("Network error while uploading document.");
    } finally {
      setSubmitting(false);
    }
  }

  const detectedMime = selectedFile
    ? resolveAllowedMimeType(selectedFile.type, selectedFile.name)
    : null;

  return (
    <div className="space-y-6">
      {uploadedDoc && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="space-y-1.5">
                <h2 className="text-sm font-semibold text-emerald-950">
                  Document stored privately &amp; audited
                </h2>
                <p className="text-sm text-emerald-800">
                  <span className="font-medium">{uploadedDoc.title}</span> (
                  {uploadedDoc.original_filename},{" "}
                  {formatBytes(uploadedDoc.size_bytes)}) has been uploaded to the
                  private vault.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-mono text-xs text-slate-700 border border-emerald-200 break-all">
                    <Hash className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    SHA-256: {uploadedDoc.sha256_hash}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyHash(uploadedDoc.sha256_hash)}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
                  >
                    {copiedHash ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Hash
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                href="/documents"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
              >
                <FolderLock className="h-3.5 w-3.5" />
                My Documents
              </Link>
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-6"
      >
        <div>
          <label className="block text-sm font-medium text-slate-700">
            Document File <span className="text-red-600">*</span>
          </label>
          <p className="mt-0.5 text-xs text-slate-500">
            Accepted formats: PDF, PNG, JPEG, TXT, CSV, DOCX, XLSX (max 4 MB).
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_FILE_EXTENSIONS}
            onChange={(e) => handleFileSelection(e.target.files?.[0] ?? null)}
            className="sr-only"
            id="document-file-input"
          />

          {!selectedFile ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const droppedFile = e.dataTransfer.files?.[0] ?? null;
                void handleFileSelection(droppedFile);
              }}
              className={`mt-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
                isDragging
                  ? "border-blue-500 bg-blue-50/70"
                  : "border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-slate-50"
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
                <Upload className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Click to select a file or drag and drop
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Files are hashed with SHA-256 and stored in a private vault bucket
              </p>
            </div>
          ) : (
            <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {selectedFile.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {detectedMime ? getMimeTypeLabel(detectedMime) : "FILE"}{" "}
                      &middot; {formatBytes(selectedFile.size)}
                    </p>
                    {clientHash && (
                      <p className="mt-1.5 font-mono text-[11px] text-slate-500 break-all">
                        SHA-256 preview: {clientHash}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearFile}
                  disabled={submitting}
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50"
                  aria-label="Remove selected file"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="document-title"
            className="block text-sm font-medium text-slate-700"
          >
            Document Title <span className="text-red-600">*</span>
          </label>
          <input
            id="document-title"
            name="title"
            type="text"
            required
            maxLength={MAX_TITLE_LENGTH}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Q4 Security Audit Report"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="document-description"
              className="block text-sm font-medium text-slate-700"
            >
              Description <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <span className="text-xs text-slate-400">
              {description.length}/{MAX_DESCRIPTION_LENGTH}
            </span>
          </div>
          <textarea
            id="document-description"
            name="description"
            rows={3}
            maxLength={MAX_DESCRIPTION_LENGTH}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add context about this document, classification, or sharing notes..."
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0" />
            <span>
              Private by default. Only you can access this file unless you share it.
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/documents"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting || !selectedFile}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-4 w-4" />
              <span>{submitting ? "Uploading & Hashing..." : "Upload to Vault"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
