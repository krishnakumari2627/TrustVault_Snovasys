import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  FileCheck2,
  History,
  UserCheck,
  ArrowRight,
} from "lucide-react";

const securityPillars = [
  {
    icon: Lock,
    title: "Private Vault Storage",
    description:
      "Documents are stored in a private bucket with zero public URLs. Every byte is streamed only after server-side verification.",
  },
  {
    icon: UserCheck,
    title: "Granular View & Download Control",
    description:
      "Grant View-Only or View & Download permissions per user, enforced strictly on every API request.",
  },
  {
    icon: FileCheck2,
    title: "Instant Access Revocation",
    description:
      "No reusable signed URLs. Revoking access blocks subsequent view or download requests immediately.",
  },
  {
    icon: History,
    title: "Immutable Audit Trail",
    description:
      "Every login, upload, share, permission change, view, download, and revocation is recorded and protected from tampering.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#0B1220] text-white">
      <header className="border-b border-slate-800/80 bg-[#0B1220]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm shadow-blue-500/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span className="text-lg font-semibold tracking-tight text-white">
              TrustVault
            </span>
          </Link>

          <nav className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-500"
            >
              Create Account
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3.5 py-1 text-xs font-medium text-blue-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Server-Enforced Zero-Trust Document Sharing
            </div>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-5xl">
              Share confidential documents with{" "}
              <span className="text-blue-400">immediate revocation</span> and
              full auditability.
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-300">
              TrustVault keeps sensitive files private by default, enforces
              separate View and Download permissions on the server, and records
              every security event in an immutable audit log.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-500"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-5 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
              >
                Sign In to Vault
              </Link>
            </div>
          </div>

          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {securityPillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="rounded-xl border border-slate-800 bg-[#111C33] p-6 shadow-sm"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600/15 text-blue-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-white">
                    {pillar.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    {pillar.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-400">
        TrustVault &mdash; Secure Document Sharing Platform
      </footer>
    </div>
  );
}
