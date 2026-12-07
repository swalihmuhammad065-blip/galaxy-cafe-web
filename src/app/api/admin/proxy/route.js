import { NextResponse } from "next/server";
import { hasSameOrigin } from "@/lib/request-security";
import { isAdminRequestAuthenticated } from "@/lib/admin-auth";
import { getCafeData, invalidateCafeDataCache, postCafeAction } from "@/lib/remote-cafe-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json({ error: "Authentication required" }, { status: 401, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request) {
  if (!(await isAdminRequestAuthenticated(request))) return unauthorized();
  const type = new URL(request.url).searchParams.get("type");
  if (type !== "orders" && type !== "items") {
    return NextResponse.json({ error: "Invalid data type" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const data = await getCafeData(type);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Cafe service unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request) {
  if (!(await isAdminRequestAuthenticated(request))) return unauthorized();
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const body = await request.json();
    let payload;
    if (body?.action === "addItem") {
      const name = String(body.name || "").trim();
      const price = Number(body.price);
      const stock = Number(body.stock);
      if (!name || name.length > 120 || !Number.isFinite(price) || price < 0 || !Number.isSafeInteger(stock) || stock < 0) {
        return NextResponse.json({ error: "Invalid product details" }, { status: 400, headers: { "Cache-Control": "no-store" } });
      }
      payload = { action: "addItem", name, price, stock };
      if (typeof body.imgURL === "string" && body.imgURL.trim()) payload.imgURL = body.imgURL.trim();
    } else if (body?.action === "updateStatus") {
      const orderId = String(body.order_id ?? "").trim();
      const status = String(body.status ?? "").trim();
      if (!orderId || orderId.length > 120 || !["Pending", "Approved", "Preparing", "Ready", "Completed", "Cancelled"].includes(status)) {
        return NextResponse.json({ error: "Invalid order status request" }, { status: 400, headers: { "Cache-Control": "no-store" } });
      }
      payload = { action: "updateStatus", order_id: orderId, status };
    } else if (body?.action === "updatePaymentStatus") {
      const orderId = String(body.order_id ?? "").trim();
      if (!orderId || orderId.length > 120 || body.payment_status !== "Paid") {
        return NextResponse.json({ error: "Invalid payment status request" }, { status: 400, headers: { "Cache-Control": "no-store" } });
      }
      payload = { action: "updatePaymentStatus", order_id: orderId, payment_status: "Paid" };
    } else {
      return NextResponse.json({ error: "Admin action is not allowed" }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    const result = await postCafeAction(payload);
    if (payload.action === "addItem") invalidateCafeDataCache("items");
    if (payload.action === "updateStatus" || payload.action === "updatePaymentStatus") invalidateCafeDataCache("orders");
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Cafe service unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
