import { NextResponse } from "next/server";
import { hasSameOrigin } from "@/lib/request-security";
import {
  createAdminSession,
  getAdminAuthStatus,
  requireAdminPasswordConfigured,
  verifyAdminPassword,
} from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed" }, { status: 403 });
  }
  try {
    await requireAdminPasswordConfigured();
    const body = await request.json().catch(() => ({}));
    const password = typeof body?.password === "string" ? body.password : "";
    const result = await verifyAdminPassword(password);
    if (!result.ok) {
      const configured = (await getAdminAuthStatus()).configured;
      if (!configured) {
        const error = process.env.NODE_ENV === "production"
          ? "Admin authentication is not configured. Add ADMIN_PASSWORD_HASH, ADMIN_PASSWORD_SALT, and ADMIN_SESSION_SECRET in Vercel Environment Variables, then redeploy."
          : "Admin password is not configured. Run: npm run admin:setup";
        return NextResponse.json({ error }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
    }
    const session = await createAdminSession();
    const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(session.cookie);
    return res;
  } catch (error) {
    if (error?.code === "ADMIN_PASSWORD_NOT_CONFIGURED") {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    return NextResponse.json({ error: "Unable to sign in" }, { status: 500 });
  }
}
