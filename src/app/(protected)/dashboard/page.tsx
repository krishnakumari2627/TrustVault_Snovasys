import Link from "next/link";
import { Upload, FolderLock, Share2, UserCog, History, ShieldCheck } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";

const quickActions = [
  {
    href: "/upload",
    title: "Upload Document",
    description: "Store a confidential file privately with SHA-256 verification.",
    icon: Upload,
  },
  {
    href: "/documents",
    title: "My Documents",
    description: "View, share, or delete documents you own.",
    icon: FolderLock,
  },
  {
    href: "/shared",
    title: "Shared With Me",
    description: "Access files shared by other users under granted permissions.",
    icon: Share2,
  },
  {
    href: "/access",
    title: "Access Management",
    description: "Update View/Download permissions or revoke access immediately.",
    icon: UserCog,
  },
  {
    href: "/audit",
    title: "Audit History",
    description: "Inspect the immutable log of security and document events.",
    icon: History,
  },
];

export default async function DashboardPage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return null;
  }

  return (
    <div className="space-y-8">
      <div className="rounded-2xl bg-[#0B1220] p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Authenticated Vault Session
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              Welcome back, {user.fullName}
            </h1>
            <p className="mt-1.5 text-sm text-slate-300">
              All documents remain private by default and access permissions are
              enforced on every server request.
            </p>
          </div>
          <Link
            href="/upload"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-500"
          >
            <Upload className="h-4 w-4" />
            Upload Document
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href}
              href={action.href}
              className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300 hover:shadow-md"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition group-hover:bg-blue-600 group-hover:text-white">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-slate-900">
                {action.title}
              </h2>
              <p className="mt-1 text-sm text-slate-600">{action.description}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
