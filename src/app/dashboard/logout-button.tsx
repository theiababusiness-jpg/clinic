"use client";

import { useRouter } from "next/navigation";

export default function LogoutButton() {
  const router = useRouter();

  async function onClick() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.push("/login");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg bg-white px-4 py-2 font-medium text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50"
    >
      تسجيل الخروج
    </button>
  );
}
