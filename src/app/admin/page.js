import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminApp from "@/components/AdminApp";
import { getSessionCookieName, verifyAdminSessionToken } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function AdminPage() {
  const token = cookies().get(getSessionCookieName())?.value;
  const ok = await verifyAdminSessionToken(token);
  if (!ok) redirect("/admin/login");
  return <AdminApp />;
}
