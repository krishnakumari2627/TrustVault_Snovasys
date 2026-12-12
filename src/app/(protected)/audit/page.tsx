import { History } from "lucide-react";
import { fetchUserAuditLogs } from "@/lib/audit";
import { getAuthenticatedUser } from "@/lib/auth";
import { AuditHistoryList } from "@/components/AuditHistoryList";

export default async function AuditHistoryPage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return null;
  }

  const { logs, error } = await fetchUserAuditLogs(user.userId);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#0B1220] p-6 text-white shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
          <History className="h-3.5 w-3.5" />
          Immutable Security Trail &middot; Read-Only
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">
          Audit History
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          Chronological record of your actions and all events on documents you
          own. Audit entries are append-only and cannot be edited or deleted.
        </p>
      </div>

      <AuditHistoryList
        initialLogs={logs}
        currentUserId={user.userId}
        initialError={error}
      />
    </div>
  );
}
