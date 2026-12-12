import { ShieldCheck } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { UploadDocumentForm } from "@/components/UploadDocumentForm";

export default async function UploadPage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#0B1220] p-6 text-white shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Private Storage &amp; SHA-256 Integrity
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">
          Upload Document
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          Encrypting access behind server-side authorization: every uploaded file
          is stored in a private bucket, fingerprinted with SHA-256, and logged
          to the immutable audit trail.
        </p>
      </div>

      <UploadDocumentForm />
    </div>
  );
}
