import { Share2 } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { fetchSharedWithMe } from "@/lib/shares";
import { SharedWithMeList } from "@/components/SharedWithMeList";

export default async function SharedWithMePage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return null;
  }

  const { items, error } = await fetchSharedWithMe(user.userId);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#0B1220] p-6 text-white shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
          <Share2 className="h-3.5 w-3.5" />
          Recipient Access &middot; Server-Enforced
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">
          Shared With Me
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          Documents shared with your account. Every view and download request is
          verified against active share permissions on the server.
        </p>
      </div>

      <SharedWithMeList initialItems={items} initialError={error} />
    </div>
  );
}
