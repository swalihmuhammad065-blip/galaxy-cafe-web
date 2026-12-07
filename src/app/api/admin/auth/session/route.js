import { NextResponse } from "next/server";
import { getAdminAuthStatus, isAdminRequestAuthenticated } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const [status, authenticated] = await Promise.all([
    getAdminAuthStatus(),
    isAdminRequestAuthenticated(request),
  ]);
  return NextResponse.json(
    { configured: status.configured, authenticated },
    { headers: { "Cache-Control": "no-store" } }
  );
}
