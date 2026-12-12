"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";

export function LogoutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className={`inline-flex items-center gap-2 rounded-lg bg-[#0B1220] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60 ${className}`}
    >
      <LogOut className="h-4 w-4" />
      <span>{loading ? "Signing out..." : "Sign Out"}</span>
    </button>
  );
}
