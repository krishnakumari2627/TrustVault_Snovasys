import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#0B1220] text-slate-300">
          Loading TrustVault...
        </div>
      }
    >
      <AuthForm mode="register" />
    </Suspense>
  );
}
