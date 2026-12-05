import { NextResponse } from "next/server";
import {
  clearFailedLogins, createAdminSession, getClientRateKey, getLoginRateLimit,
  getSessionCookieName, hasSameOrigin, readAdminCredentials, recordFailedLogin,
  sessionCookieOptions, verifyAdminPassword,
} from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed" }, { status: 403 });
  const rateKey = getClientRateKey(request);
  const limit = getLoginRateLimit(rateKey);
  if (!limit.allowed) return NextResponse.json({ error: "Too many incorrect attempts. Try again later." }, { status: 429, headers: { "Retry-After": String(limit.retryAfter), "Cache-Control": "no-store" } });
  try {
    const body = await request.json();
    const password = body?.password;
    if (typeof password !== "string" || !password || password.length > 1024) return NextResponse.json({ error: "Enter the admin password." }, { status: 400 });
    let store;
    try { store = await readAdminCredentials(); } catch (error) {
      if (error.code === "ENOENT") return NextResponse.json({ error: "Admin login is not configured on this server." }, { status: 503, headers: { "Cache-Control": "no-store" } });
      throw error;
    }
    if (!(await verifyAdminPassword(password, store))) {
      const failed = recordFailedLogin(rateKey);
      return NextResponse.json({ error: "Incorrect admin password." }, { status: failed.allowed ? 401 : 429, headers: { ...(failed.allowed ? {} : { "Retry-After": String(failed.retryAfter) }), "Cache-Control": "no-store" } });
    }
    clearFailedLogins(rateKey);
    const response = NextResponse.json({ success: true });
    response.cookies.set(getSessionCookieName(), createAdminSession(store), sessionCookieOptions());
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return NextResponse.json({ error: "Unable to sign in right now." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
