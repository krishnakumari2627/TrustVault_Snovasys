import { ShieldCheck, Mail, User, KeyRound, Calendar } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { LogoutButton } from "@/components/LogoutButton";

export default async function ProfilePage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile &amp; Session Security
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your TrustVault identity and active session.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-6">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#0B1220] text-blue-400">
              <ShieldCheck className="h-7 w-7" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {user.fullName}
              </h2>
              <p className="text-sm text-slate-500">{user.email}</p>
            </div>
          </div>
          <LogoutButton />
        </div>

        <dl className="mt-6 grid gap-5 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              <User className="h-3.5 w-3.5 text-blue-600" />
              Full Name
            </dt>
            <dd className="mt-1.5 text-sm font-semibold text-slate-900">
              {user.fullName}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              <Mail className="h-3.5 w-3.5 text-blue-600" />
              Verified Email
            </dt>
            <dd className="mt-1.5 text-sm font-semibold text-slate-900">
              {user.email}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              <KeyRound className="h-3.5 w-3.5 text-blue-600" />
              Account ID
            </dt>
            <dd className="mt-1.5 font-mono text-xs text-slate-700 break-all">
              {user.userId}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
            <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              <Calendar className="h-3.5 w-3.5 text-blue-600" />
              Member Since
            </dt>
            <dd className="mt-1.5 text-sm font-semibold text-slate-900">
              {new Date(user.createdAt).toLocaleString()}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
