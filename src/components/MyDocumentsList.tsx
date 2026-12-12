"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Upload,
  FolderLock,
  FileText,
  Download,
  Eye,
  Trash2,
  Search,
  Hash,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  HardDrive,
  Lock,
  Share2,
  Mail,
} from "lucide-react";
import { formatBytes, getMimeTypeLabel } from "@/lib/documents";
import type { DocumentRecord, SharePermission } from "@/types/database";

interface MyDocumentsListProps {
  initialDocuments: DocumentRecord[];
  initialError?: string | null;
}

export function MyDocumentsList({
  initialDocuments,
  initialError = null,
}: MyDocumentsListProps) {
  const [documents, setDocuments] = useState<DocumentRecord[]>(initialDocuments);
  const [searchQuery, setSearchQuery] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [sharingDocId, setSharingDocId] = useState<string | null>(null);
  const [shareEmail, setShareEmail] = useState("");
  const [sharePermission, setSharePermission] =
    useState<SharePermission>("view");
  const [sharingSubmitting, setSharingSubmitting] = useState(false);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return documents;
    }
    return documents.filter(
      (doc) =>
        doc.title.toLowerCase().includes(q) ||
        doc.original_filename.toLowerCase().includes(q) ||
        doc.description.toLowerCase().includes(q) ||
        doc.sha256_hash.toLowerCase().includes(q)
    );
  }, [documents, searchQuery]);

  const totalBytes = useMemo(
    () => documents.reduce((acc, doc) => acc + (Number(doc.size_bytes) || 0), 0),
    [documents]
  );

  async function handleRefresh() {
    setRefreshing(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const response = await fetch("/api/documents", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Unable to refresh documents.");
        return;
      }
      setDocuments(Array.isArray(data.documents) ? data.documents : []);
    } catch {
      setErrorMessage("Network error while refreshing documents.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleCopyHash(docId: string, hash: string) {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedId(docId);
      setTimeout(() => setCopiedId((prev) => (prev === docId ? null : prev)), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleDelete(doc: DocumentRecord) {
    setDeletingId(doc.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const response = await fetch(`/api/documents/${doc.id}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Failed to delete document.");
        return;
      }
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
      setConfirmDeleteId(null);
      setSuccessMessage(
        `"${doc.title}" was permanently deleted and logged to audit history.`
      );
    } catch {
      setErrorMessage("Network error while deleting document.");
    } finally {
      setDeletingId(null);
    }
  }

  function openSharePanel(docId: string) {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (sharingDocId === docId) {
      setSharingDocId(null);
      return;
    }
    setSharingDocId(docId);
    setShareEmail("");
    setSharePermission("view");
  }

  async function handleShareSubmit(
    event: React.FormEvent<HTMLFormElement>,
    doc: DocumentRecord
  ) {
    event.preventDefault();
    setSharingSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const response = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: doc.id,
          recipientEmail: shareEmail.trim(),
          permission: sharePermission,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Failed to share document.");
        return;
      }
      setSharingDocId(null);
      setShareEmail("");
      setSuccessMessage(
        data.message ||
          `Shared "${doc.title}" successfully. Manage permissions in Access Management.`
      );
    } catch {
      setErrorMessage("Network error while sharing document.");
    } finally {
      setSharingSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Stats Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <FolderLock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Owned Documents</p>
              <p className="text-xl font-bold text-slate-900">{documents.length}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Vault Storage Used</p>
              <p className="text-xl font-bold text-slate-900">
                {formatBytes(totalBytes)}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Access Posture</p>
              <p className="text-sm font-semibold text-slate-900">
                Private Bucket &middot; SHA-256 Verified
              </p>
            </div>
          </div>
        </div>
      </div>

      {successMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Search & Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, filename, or SHA-256..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <Link
            href="/upload"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            <Upload className="h-4 w-4" />
            <span>Upload Document</span>
          </Link>
        </div>
      </div>

      {/* Document List */}
      {documents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <FolderLock className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            No documents in your vault yet
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Upload your first confidential document to store it privately with
            SHA-256 integrity hashing.
          </p>
          <Link
            href="/upload"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            <Upload className="h-4 w-4" />
            Upload Document
          </Link>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No documents match &ldquo;{searchQuery}&rdquo;
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="mt-3 text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDocuments.map((doc) => {
            const typeLabel = getMimeTypeLabel(doc.mime_type);
            const isConfirmingDelete = confirmDeleteId === doc.id;
            const isDeleting = deletingId === doc.id;

            return (
              <div
                key={doc.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg bg-[#0B1220] text-blue-400">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 break-words">
                          {doc.title}
                        </h3>
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                          {typeLabel}
                        </span>
                      </div>

                      <p className="text-xs text-slate-500 break-all">
                        {doc.original_filename} &middot;{" "}
                        {formatBytes(doc.size_bytes)} &middot; Uploaded{" "}
                        <span suppressHydrationWarning>
                          {new Date(doc.created_at).toLocaleString()}
                        </span>
                      </p>

                      {doc.description && (
                        <p className="pt-1 text-sm text-slate-600 break-words">
                          {doc.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <span
                          title={doc.sha256_hash}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600"
                        >
                          <Hash className="h-3 w-3 text-slate-400" />
                          <span>
                            SHA-256: {doc.sha256_hash.slice(0, 12)}...
                            {doc.sha256_hash.slice(-8)}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyHash(doc.id, doc.sha256_hash)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                        >
                          {copiedId === doc.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy SHA-256
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={`/api/documents/${doc.id}/download?disposition=inline`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </a>

                    <a
                      href={`/api/documents/${doc.id}/download`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1220] px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>

                    <button
                      type="button"
                      onClick={() => openSharePanel(doc.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        sharingDocId === doc.id
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-blue-200 bg-white text-blue-700 hover:bg-blue-50"
                      }`}
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1">
                        <span className="text-xs font-medium text-red-700">
                          Delete?
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          disabled={isDeleting}
                          className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
                        >
                          {isDeleting ? "Deleting..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={isDeleting}
                          className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(doc.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {sharingDocId === doc.id && (
                  <form
                    onSubmit={(e) => handleShareSubmit(e, doc)}
                    className="mt-4 flex flex-col gap-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4 sm:flex-row sm:items-end"
                  >
                    <div className="flex-1">
                      <label
                        htmlFor={`share-email-${doc.id}`}
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Share &ldquo;{doc.title}&rdquo; with registered user
                      </label>
                      <div className="relative mt-1">
                        <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          id={`share-email-${doc.id}`}
                          type="email"
                          required
                          value={shareEmail}
                          onChange={(e) => setShareEmail(e.target.value)}
                          placeholder="recipient@example.com"
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>
                    </div>

                    <div className="sm:w-44">
                      <label
                        htmlFor={`share-perm-${doc.id}`}
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Permission
                      </label>
                      <select
                        id={`share-perm-${doc.id}`}
                        value={sharePermission}
                        onChange={(e) =>
                          setSharePermission(e.target.value as SharePermission)
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                      >
                        <option value="view">View-only</option>
                        <option value="view_download">View + Download</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={sharingSubmitting}
                        className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
                      >
                        {sharingSubmitting ? "Sharing..." : "Grant Access"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSharingDocId(null)}
                        disabled={sharingSubmitting}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
