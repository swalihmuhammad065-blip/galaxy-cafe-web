import { NextResponse } from "next/server";
import { hasSameOrigin } from "@/lib/request-security";
import {
  clearSessionCookieOptions,
  isAdminRequestAuthenticated,
  setAdminPassword,
} from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!(await isAdminRequestAuthenticated(request))) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const body = await request.json().catch(() => ({}));
    const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    const confirmPassword = typeof body?.confirmPassword === "string" ? body.confirmPassword : "";

    if (!currentPassword) {
      return NextResponse.json({ error: "Current password is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    if (!newPassword || !confirmPassword) {
      return NextResponse.json({ error: "New password and confirmation are required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: "New password and confirmation do not match." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }

    await setAdminPassword(newPassword, { currentPassword, allowInitial: false });

    const res = NextResponse.json(
      { ok: true, message: "Password updated. Please sign in again." },
      { headers: { "Cache-Control": "no-store" } }
    );
    // Server-side setAdminPassword already clears stored sessions; also clear this cookie.
    res.cookies.set(clearSessionCookieOptions());
    return res;
  } catch (error) {
    const message = typeof error?.message === "string" ? error.message : "Unable to change password.";
    if (error?.code === "ADMIN_ENV_CREDENTIALS_IMMUTABLE") {
      return NextResponse.json({ error: message }, { status: 409, headers: { "Cache-Control": "no-store" } });
    }
    const lower = message.toLowerCase();
    const status = lower.includes("incorrect") ? 401
      : lower.includes("required") || lower.includes("at least") || lower.includes("match") || lower.includes("too long") ? 400
      : 500;
    return NextResponse.json({ error: status === 500 ? "Unable to change password." : message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
