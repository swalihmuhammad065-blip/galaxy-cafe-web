import { NextResponse } from "next/server";
import { postCafeAction, invalidateCafeDataCache } from "@/lib/remote-cafe-api";
import { hasSameOrigin } from "@/lib/request-security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed" }, { status: 403 });
  try {
    const body = await request.json();
    if (body?.action !== "createOrder" || !Array.isArray(body.items) || body.items.length === 0 || body.items.length > 100) {
      return NextResponse.json({ error: "Invalid order request" }, { status: 400 });
    }
    const items = body.items.map(({ item_id, qty }) => {
      const id = Number(item_id);
      const quantity = Number(qty);
      if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(quantity) || quantity <= 0) throw new Error("Invalid item or quantity");
      return { item_id: id, qty: quantity };
    });
    const result = await postCafeAction({ action: "createOrder", items });
    invalidateCafeDataCache("items");
    invalidateCafeDataCache("orders");
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error.message === "Invalid item or quantity" ? 400 : 502;
    return NextResponse.json({ error: error.message || "Order service unavailable" }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
