import { NextResponse } from "next/server";
import { getCafeData } from "@/lib/remote-cafe-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const type = new URL(request.url).searchParams.get("type");
  if (type !== "items") return NextResponse.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const data = await getCafeData(type);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Menu service unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
