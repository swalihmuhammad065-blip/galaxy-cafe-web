import { NextResponse } from "next/server";
import { hasSameOrigin } from "@/lib/request-security";
import { clearSessionCookieOptions, getSessionTokenFromRequest, revokeAdminSessionToken } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed" }, { status: 403 });
  }
  const token = getSessionTokenFromRequest(request);
  await revokeAdminSessionToken(token);
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set(clearSessionCookieOptions());
  return res;
}
