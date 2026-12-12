"use client";

import { useMemo, useState } from "react";
import {
  History,
  Lock,
  Search,
  RefreshCw,
  AlertTriangle,
  ShieldAlert,
  FileText,
  User,
  Clock,
  Filter,
} from "lucide-react";
import type { AuditAction, AuditLog } from "@/types/database";

interface AuditHistoryListProps {
  initialLogs: AuditLog[];
  currentUserId: string;
  initialError?: string | null;
}

interface ActionMeta {
  label: string;
  badgeClass: string;
}

const ACTION_META: Record<AuditAction, ActionMeta> = {
  auth_register: {
    label: "Account Registered",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  auth_login: {
    label: "Signed In",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  auth_logout: {
    label: "Signed Out",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  document_upload: {
    label: "Document Uploaded",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  document_view: {
    label: "Document Viewed",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  document_download: {
    label: "Document Downloaded",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  document_delete: {
    label: "Document Deleted",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  document_share: {
    label: "Document Shared",
    badgeClass: "bg-cyan-50 text-cyan-800 border-cyan-200",
  },
  permission_update: {
    label: "Permission Updated",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
  },
  access_revoke: {
    label: "Access Revoked",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
  },
  access_denied: {
    label: "Access Denied",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
  },
};

const ALL_ACTIONS = Object.keys(ACTION_META) as AuditAction[];

function getActionMeta(action: AuditAction): ActionMeta {
  return (
    ACTION_META[action] ?? {
      label: action,
      badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    }
  );
}

function getAuditContextText(log: AuditLog): string | null {
  const parts: string[] = [];

  if (log.target_user_email) {
    parts.push(`Target: ${log.target_user_email}`);
  }

  const details = log.details ?? {};
  if (typeof details.permission === "string") {
    parts.push(`Permission: ${details.permission}`);
  }
  if (typeof details.attempted_action === "string") {
    parts.push(`Attempted: ${details.attempted_action}`);
  }
  if (typeof details.reason === "string") {
    parts.push(`Reason: ${details.reason}`);
  }

  return parts.length > 0 ? parts.join(" · ") : null;
}

export function AuditHistoryList({
  initialLogs,
  currentUserId,
  initialError = null,
}: AuditHistoryListProps) {
  const [logs, setLogs] = useState<AuditLog[]>(initialLogs);
  const [searchQuery, setSearchQuery] = useState("");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);

  const deniedCount = useMemo(
    () => logs.filter((log) => log.action === "access_denied").length,
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== "all" && log.action !== actionFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      const meta = getActionMeta(log.action);
      return (
        log.action.toLowerCase().includes(q) ||
        meta.label.toLowerCase().includes(q) ||
        (log.document_title ?? "").toLowerCase().includes(q) ||
        log.actor_email.toLowerCase().includes(q) ||
        (log.target_user_email ?? "").toLowerCase().includes(q)
      );
    });
  }, [logs, searchQuery, actionFilter]);

  async function handleRefresh() {
    setRefreshing(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/audit", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || "Unable to refresh audit history.");
        return;
      }
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch {
      setErrorMessage("Network error while refreshing audit history.");
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Stats Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <History className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Recorded Events
              </p>
              <p className="text-xl font-bold text-slate-900">{logs.length}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                deniedCount > 0
                  ? "bg-red-50 text-red-600"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Blocked / Denied Events
              </p>
              <p className="text-xl font-bold text-slate-900">{deniedCount}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Log Integrity
              </p>
              <p className="text-sm font-semibold text-slate-900">
                Read-Only &middot; Immutable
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

      {/* Search, Filter & Refresh Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by document, actor, or action..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="relative sm:w-56">
            <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              aria-label="Filter by audit action"
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="all">All Actions</option>
              {ALL_ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {ACTION_META[action].label}
                </option>
              ))}
            </select>
          </div>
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

      {/* Audit Entries Table (Strictly Read-Only) */}
      {logs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <History className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            No audit events recorded yet
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Your authentication, document, and sharing activity will appear here
            in chronological order.
          </p>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No audit entries match the current filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setActionFilter("all");
            }}
            className="mt-3 text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3.5">
                    Action
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Document
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Actor
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Time
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredLogs.map((log) => {
                  const meta = getActionMeta(log.action);
                  const contextText = getAuditContextText(log);
                  const isSelf = log.actor_id === currentUserId;
                  const originalFilename =
                    typeof log.details?.original_filename === "string"
                      ? log.details.original_filename
                      : null;

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4 align-top">
                        <span
                          className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <div className="mt-1 font-mono text-[11px] text-slate-400">
                          {log.action}
                        </div>
                        {contextText && (
                          <div className="mt-1 text-xs text-slate-600">
                            {contextText}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-4 align-top">
                        {log.document_title ? (
                          <div className="flex items-start gap-2">
                            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 break-words">
                                {log.document_title}
                              </p>
                              {originalFilename && (
                                <p className="text-xs text-slate-500 break-all">
                                  {originalFilename}
                                </p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            &mdash;
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4 align-top">
                        <div className="flex items-start gap-2">
                          <User className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-slate-800 break-all">
                                {log.actor_email}
                              </span>
                              {isSelf && (
                                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                                  You
                                </span>
                              )}
                            </div>
                            {log.ip_address && (
                              <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                                IP: {log.ip_address}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4 align-top whitespace-nowrap text-xs text-slate-600">
                        <div className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          <span suppressHydrationWarning>
                            {new Date(log.created_at).toLocaleString()}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
