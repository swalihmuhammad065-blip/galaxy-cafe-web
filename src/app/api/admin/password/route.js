import { NextResponse } from "next/server";
import {
  authenticateRequest, getSessionCookieName, hasSameOrigin,
  rotateAdminPassword, sessionCookieOptions,
} from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function POST(request) {
  if (!(await authenticateRequest(request))) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed" }, { status: 403 });
  try {
    const body = await request.json();
    const { currentPassword, newPassword, confirmPassword } = body || {};
    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || typeof confirmPassword !== "string") {
      return NextResponse.json({ error: "Complete all password fields." }, { status: 400 });
    }
    if (newPassword.length < 12 || newPassword.length > 1024) return NextResponse.json({ error: "Choose a new password with at least 12 characters." }, { status: 400 });
    if (newPassword !== confirmPassword) return NextResponse.json({ error: "The new passwords do not match." }, { status: 400 });
    if (currentPassword === newPassword) return NextResponse.json({ error: "Choose a different new password." }, { status: 400 });
    if (!(await rotateAdminPassword(currentPassword, newPassword))) return NextResponse.json({ error: "Current password is incorrect." }, { status: 401 });
    const response = NextResponse.json({ success: true, message: "Password changed. Please sign in again." });
    response.cookies.set(getSessionCookieName(), "", { ...sessionCookieOptions(), maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return NextResponse.json({ error: error.message || "Could not update password." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
