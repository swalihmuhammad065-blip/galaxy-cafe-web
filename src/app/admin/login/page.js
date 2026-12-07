import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminLoginForm from "@/components/AdminLoginForm";
import { getAdminAuthStatus, getSessionCookieName, verifyAdminSessionToken } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function AdminLoginPage() {
  const status = await getAdminAuthStatus();
  const token = cookies().get(getSessionCookieName())?.value;
  const ok = await verifyAdminSessionToken(token);
  if (ok) redirect("/admin");
  return <AdminLoginForm configured={status.configured} />;
}
