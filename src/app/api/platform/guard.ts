import { getCurrentSession } from "@/lib/auth/session";

export async function requireEngineer() {
  const session = await getCurrentSession();
  if (!session) return null;
  if (session.role !== "PLATFORM_ENGINEER") return null;
  return session;
}
