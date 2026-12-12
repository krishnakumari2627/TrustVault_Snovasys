"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  UserCog,
  Share2,
  ShieldCheck,
  ShieldOff,
  Search,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Mail,
  Upload,
} from "lucide-react";
import { formatBytes, getMimeTypeLabel } from "@/lib/documents";
import type {
  DocumentRecord,
  OwnedShareItem,
  SharePermission,
} from "@/types/database";

interface AccessManagementPanelProps {
  ownedDocuments: Pick<
    DocumentRecord,
    "id" | "title" | "original_filename"
  >[];
  initialShares: OwnedShareItem[];
  initialError?: string | null;
}

export function AccessManagementPanel({
  ownedDocuments,
  initialShares,
  initialError = null,
}: AccessManagementPanelProps) {
  const [shares, setShares] = useState<OwnedShareItem[]>(initialShares);
  const [selectedDocId, setSelectedDocId] = useState<string>(
    ownedDocuments[0]?.id ?? ""
  );
  const [recipientEmail, setRecipientEmail] = useState("");
  const [permission, setPermission] = useState<SharePermission>("view");
  const [submittingShare, setSubmittingShare] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "revoked">(
    "all"
  );
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const activeSharesCount = useMemo(
    () => shares.filter((s) => s.revoked_at === null).length,
    [shares]
  );
  const revokedSharesCount = shares.length - activeSharesCount;
  const downloadEnabledCount = useMemo(
    () =>
      shares.filter((s) => s.revoked_at === null && s.can_download).length,
    [shares]
  );

  const filteredShares = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shares.filter((item) => {
      if (statusFilter === "active" && item.revoked_at !== null) {
        return false;
      }
      if (statusFilter === "revoked" && item.revoked_at === null) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.document_title.toLowerCase().includes(q) ||
        item.document_filename.toLowerCase().includes(q) ||
        item.recipient_email.toLowerCase().includes(q) ||
        item.recipient_full_name.toLowerCase().includes(q)
      );
    });
  }, [shares, searchQuery, statusFilter]);

  async function refreshShares() {
    setRefreshing(true);
    try {
      const response = await fetch("/api/shares?scope=owned", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Unable to refresh share records.");
        return;
      }
      setShares(Array.isArray(data.shares) ? data.shares : []);
    } catch {
      setErrorMessage("Network error while refreshing access list.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleShareSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!selectedDocId) {
      setErrorMessage("Please select a document to share.");
      return;
    }

    setSubmittingShare(true);
    try {
      const response = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: selectedDocId,
          recipientEmail: recipientEmail.trim(),
          permission,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Failed to share document.");
        return;
      }

      setRecipientEmail("");
      setSuccessMessage(data.message || "Document shared successfully.");
      await refreshShares();
    } catch {
      setErrorMessage("Network error while sharing document.");
    } finally {
      setSubmittingShare(false);
    }
  }

  async function handlePermissionChange(
    share: OwnedShareItem,
    nextPermission: SharePermission
  ) {
    setUpdatingId(share.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const response = await fetch(`/api/shares/${share.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permission: nextPermission }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Failed to update permission.");
        return;
      }

      const updated = data.share;
      setShares((prev) =>
        prev.map((item) =>
          item.id === share.id
            ? {
                ...item,
                can_view: Boolean(updated.can_view),
                can_download: Boolean(updated.can_download),
                updated_at: updated.updated_at || item.updated_at,
              }
            : item
        )
      );
      setSuccessMessage(
        `Updated "${share.document_title}" access for ${share.recipient_email} to ${
          nextPermission === "view_download" ? "View + Download" : "View-only"
        }.`
      );
    } catch {
      setErrorMessage("Network error while updating permissions.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleRevoke(share: OwnedShareItem) {
    setRevokingId(share.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const response = await fetch(`/api/shares/${share.id}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Failed to revoke access.");
        return;
      }

      const updated = data.share;
      setShares((prev) =>
        prev.map((item) =>
          item.id === share.id
            ? {
                ...item,
                can_view: false,
                can_download: false,
                revoked_at: updated.revoked_at || new Date().toISOString(),
                updated_at: updated.updated_at || new Date().toISOString(),
              }
            : item
        )
      );
      setConfirmRevokeId(null);
      setSuccessMessage(
        `Access revoked immediately for ${share.recipient_email} on "${share.document_title}".`
      );
    } catch {
      setErrorMessage("Network error while revoking access.");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Stats Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <UserCog className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Active Shares
              </p>
              <p className="text-xl font-bold text-slate-900">
                {activeSharesCount}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                View + Download Grants
              </p>
              <p className="text-xl font-bold text-slate-900">
                {downloadEnabledCount}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <ShieldOff className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Revoked Shares
              </p>
              <p className="text-xl font-bold text-slate-900">
                {revokedSharesCount}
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

      {/* Share a Document Form */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Share2 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Share a Document
            </h2>
            <p className="text-xs text-slate-500">
              Grant another registered TrustVault user View-only or View +
              Download access by email.
            </p>
          </div>
        </div>

        {ownedDocuments.length === 0 ? (
          <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 sm:flex-row sm:items-center">
            <p className="text-sm text-slate-600">
              Upload a document first before sharing access with other users.
            </p>
            <Link
              href="/upload"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Document
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleShareSubmit}
            className="mt-5 grid gap-4 md:grid-cols-12 md:items-end"
          >
            <div className="md:col-span-4">
              <label
                htmlFor="share-document-select"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Document
              </label>
              <select
                id="share-document-select"
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
              >
                {ownedDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title} ({doc.original_filename})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="share-recipient-email"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Recipient Email
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="share-recipient-email"
                  type="email"
                  required
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="colleague@company.com"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="share-permission-select"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Permission
              </label>
              <select
                id="share-permission-select"
                value={permission}
                onChange={(e) =>
                  setPermission(e.target.value as SharePermission)
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="view">View-only</option>
                <option value="view_download">View + Download</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={submittingShare}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
              >
                <Share2 className="h-4 w-4" />
                <span>{submittingShare ? "Sharing..." : "Share"}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Filter & Refresh Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by document or recipient email..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "active" | "revoked")
            }
            aria-label="Filter shares by status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 sm:w-44"
          >
            <option value="all">All Shares</option>
            <option value="active">Active Only</option>
            <option value="revoked">Revoked Only</option>
          </select>
        </div>

        <button
          type="button"
          onClick={refreshShares}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Shares List */}
      {shares.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <UserCog className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            No documents shared yet
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Share a document above or from My Documents to manage recipient
            permissions here.
          </p>
        </div>
      ) : filteredShares.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No share entries match your current filter.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredShares.map((share) => {
            const isRevoked = share.revoked_at !== null;
            const currentPermission: SharePermission = share.can_download
              ? "view_download"
              : "view";
            const isUpdating = updatingId === share.id;
            const isConfirmingRevoke = confirmRevokeId === share.id;
            const isRevoking = revokingId === share.id;

            return (
              <div
                key={share.id}
                className={`rounded-xl border p-5 shadow-xs transition ${
                  isRevoked
                    ? "border-slate-200 bg-slate-50/70"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                        isRevoked
                          ? "bg-slate-200 text-slate-500"
                          : "bg-[#0B1220] text-blue-400"
                      }`}
                    >
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 break-words">
                          {share.document_title}
                        </h3>
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                          {getMimeTypeLabel(share.document_mime_type)}
                        </span>
                        {isRevoked ? (
                          <span className="rounded-md border border-slate-300 bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            Revoked
                          </span>
                        ) : share.can_download ? (
                          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Active &middot; View + Download
                          </span>
                        ) : (
                          <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Active &middot; View-Only
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-slate-700 break-all">
                        Recipient:{" "}
                        <span className="font-semibold">
                          {share.recipient_full_name}
                        </span>{" "}
                        <span className="text-slate-500">
                          ({share.recipient_email})
                        </span>
                      </p>

                      <p className="text-xs text-slate-500 break-all">
                        {share.document_filename} &middot;{" "}
                        {formatBytes(share.document_size_bytes)} &middot;{" "}
                        {isRevoked ? "Revoked" : "Updated"}{" "}
                        <span suppressHydrationWarning>
                          {new Date(
                            isRevoked && share.revoked_at
                              ? share.revoked_at
                              : share.updated_at
                          ).toLocaleString()}
                        </span>
                      </p>
                    </div>
                  </div>

                  {!isRevoked ? (
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <select
                        value={currentPermission}
                        disabled={isUpdating || isRevoking}
                        aria-label={`Permission for ${share.recipient_email}`}
                        onChange={(e) =>
                          handlePermissionChange(
                            share,
                            e.target.value as SharePermission
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 disabled:opacity-60"
                      >
                        <option value="view">View-only</option>
                        <option value="view_download">View + Download</option>
                      </select>

                      {isConfirmingRevoke ? (
                        <div className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1">
                          <span className="text-xs font-medium text-red-700">
                            Revoke?
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRevoke(share)}
                            disabled={isRevoking}
                            className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
                          >
                            {isRevoking ? "Revoking..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(null)}
                            disabled={isRevoking}
                            className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(share.id)}
                          disabled={isUpdating}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
                        >
                          <ShieldOff className="h-3.5 w-3.5" />
                          Revoke Access
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs font-medium text-slate-500">
                      Access removed (re-share above to restore)
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
