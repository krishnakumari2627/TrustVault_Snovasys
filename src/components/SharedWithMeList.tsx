"use client";

import { useMemo, useState } from "react";
import {
  Share2,
  FileText,
  Eye,
  Download,
  Lock,
  Search,
  RefreshCw,
  AlertTriangle,
  Hash,
  Copy,
  Check,
  User,
} from "lucide-react";
import { formatBytes, getMimeTypeLabel } from "@/lib/documents";
import type { SharedWithMeItem } from "@/types/database";

interface SharedWithMeListProps {
  initialItems: SharedWithMeItem[];
  initialError?: string | null;
}

export function SharedWithMeList({
  initialItems,
  initialError = null,
}: SharedWithMeListProps) {
  const [items, setItems] = useState<SharedWithMeItem[]>(initialItems);
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const downloadCount = useMemo(
    () => items.filter((item) => item.can_download).length,
    [items]
  );
  const viewOnlyCount = items.length - downloadCount;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return items;
    }
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.original_filename.toLowerCase().includes(q) ||
        item.owner_email.toLowerCase().includes(q) ||
        item.owner_full_name.toLowerCase().includes(q) ||
        item.sha256_hash.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  async function handleRefresh() {
    setRefreshing(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/shares?scope=received", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Unable to refresh shared documents.");
        return;
      }
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setErrorMessage("Network error while refreshing shared documents.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleCopyHash(docId: string, hash: string) {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedId(docId);
      setTimeout(
        () => setCopiedId((prev) => (prev === docId ? null : prev)),
        2000
      );
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="space-y-6">
      {/* Stats Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Share2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Shared With Me
              </p>
              <p className="text-xl font-bold text-slate-900">{items.length}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                View + Download
              </p>
              <p className="text-xl font-bold text-slate-900">
                {downloadCount}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Eye className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">View-Only</p>
              <p className="text-xl font-bold text-slate-900">
                {viewOnlyCount}
              </p>
            </div>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Search & Refresh */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, filename, or owner..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Document List */}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Share2 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            No documents shared with you yet
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            When another TrustVault user shares a document with your email, it
            will appear here with the permissions they granted.
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No shared documents match &ldquo;{searchQuery}&rdquo;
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
          {filteredItems.map((item) => {
            const typeLabel = getMimeTypeLabel(item.mime_type);

            return (
              <div
                key={item.share_id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0B1220] text-blue-400">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 break-words">
                          {item.title}
                        </h3>
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                          {typeLabel}
                        </span>
                        {item.can_download ? (
                          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            View + Download
                          </span>
                        ) : (
                          <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            View-Only
                          </span>
                        )}
                      </div>

                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        <span>
                          Shared by{" "}
                          <span className="font-medium text-slate-800">
                            {item.owner_full_name}
                          </span>{" "}
                          ({item.owner_email})
                        </span>
                      </p>

                      <p className="text-xs text-slate-500 break-all">
                        {item.original_filename} &middot;{" "}
                        {formatBytes(item.size_bytes)} &middot; Shared{" "}
                        <span suppressHydrationWarning>
                          {new Date(item.shared_at).toLocaleString()}
                        </span>
                      </p>

                      {item.description && (
                        <p className="pt-1 text-sm text-slate-600 break-words">
                          {item.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <span
                          title={item.sha256_hash}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600"
                        >
                          <Hash className="h-3 w-3 text-slate-400" />
                          <span>
                            SHA-256: {item.sha256_hash.slice(0, 12)}...
                            {item.sha256_hash.slice(-8)}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyHash(item.document_id, item.sha256_hash)
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                        >
                          {copiedId === item.document_id ? (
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
                    {(item.can_view || item.can_download) && (
                      <a
                        href={`/api/documents/${item.document_id}/download?disposition=inline`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </a>
                    )}

                    {item.can_download ? (
                      <a
                        href={`/api/documents/${item.document_id}/download`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1220] px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    ) : (
                      <span
                        title="Owner granted View-only access"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-400"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Download Restricted
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
