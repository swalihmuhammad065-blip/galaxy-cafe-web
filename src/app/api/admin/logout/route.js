import { NextResponse } from "next/server";
import { authenticateRequest, getSessionCookieName, hasSameOrigin, sessionCookieOptions } from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function POST(request) {
  if (!(await authenticateRequest(request))) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed" }, { status: 403 });
  const response = NextResponse.json({ success: true });
  response.cookies.set(getSessionCookieName(), "", { ...sessionCookieOptions(), maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
