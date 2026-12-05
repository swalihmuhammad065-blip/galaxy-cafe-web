import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminApp from "@/components/AdminApp";
import { getSessionCookieName, isValidAdminSession } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function AdminPage() {
  const token = cookies().get(getSessionCookieName())?.value;
  if (!(await isValidAdminSession(token))) redirect("/admin/login");
  return <AdminApp />;
}
