
const MENU_CACHE_TTL = 30_000;
const menuCache = { value: null, expiresAt: 0, pending: null };

export const CATEGORIES = ["All", "Meals", "Drinks", "Snacks", "Desserts"];

export function rupees(n) {
  return "Rs " + (Number(n) || 0).toLocaleString("en-IN");
}

export function productId(item) {
  return item?.id ?? item?.item_id ?? item?.product_id ?? "";
}
export function itemId(item) { return productId(item); }
export function itemKey(item) {
  return String(productId(item) || itemName(item));
}
export function itemName(i) {
  return i?.name ?? i?.item_name ?? i?.item ?? "Menu item";
}
export function itemPrice(i) {
  return Number(i?.price ?? i?.amount ?? 0);
}
export function itemStock(i) {
  const v = i?.stock ?? i?.quantity ?? i?.available_stock;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}
export function categoryKey(value) {
  const c = String(value ?? "").trim().toLowerCase();
  if (/drink|beverage|juice|coffee|tea|espresso|americano|cappuccino|latte|mojito|shake/.test(c)) return "Drinks";
  if (/snack|side|starter|fries|chips|nugget/.test(c)) return "Snacks";
  if (/dessert|sweet|cake|ice.?cream|pastry|brownie/.test(c)) return "Desserts";
  return "Meals";
}
export function orderId(o) { return o?.order_id ?? o?.id ?? o?.orderId ?? "-"; }
export function orderStatus(o) { return o?.status ?? o?.order_status ?? "Pending"; }
export function payStatus(o) { return o?.payment_status ?? o?.paymentStatus ?? "Pending"; }

export function foodPhoto(name, category) {
  const text = (String(name || "") + " " + String(category || "")).toLowerCase();
  const photos = [
    [/coffee|latte|tea|juice|drink|beverage|smoothie|mojito|shake/, "photo-1509042239860-f550ce710b93"],
    [/pizza/, "photo-1571407970349-bc81e7e96d47"],
    [/burger|sandwich|wrap|shawarma|sub/, "photo-1568901346375-23c9450c58cd"],
    [/cake|dessert|sweet|ice.?cream|pastry|brownie/, "photo-1578985545062-69928b1d9587"],
    [/salad|veggie/, "photo-1512621776951-a57141f2eefd"],
    [/fries|snack|chips|nugget/, "photo-1573080496219-bb080dd4f877"],
    [/mandi|rice|biryani|biriyani/, "photo-1589302168068-964664d93dc0"],
  ];
  const id = photos.find(([p]) => p.test(text))?.[1] || "photo-1547592180-85f173990554";
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=80`;
}

function prepareImageUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return { raw: "", src: "", valid: false };
  try {
    const u = new URL(raw);
    if (!["http:", "https:"].includes(u.protocol)) return { raw, src: "", valid: false };
    if (u.hostname.toLowerCase() === "drive.google.com" || u.hostname.toLowerCase().endsWith(".drive.google.com")) {
      const m = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = m?.[1] || u.searchParams.get("id") || "";
      if (id) return { raw, src: `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1200`, valid: true };
    }
    return { raw, src: raw, valid: true };
  } catch {
    return { raw, src: "", valid: false };
  }
}

export function imageForItem(item) {
  const raw = item?.imgURL ?? item?.image ?? item?.img ?? "";
  const rec = prepareImageUrl(raw);
  if (rec.valid) return rec.src;
  return foodPhoto(itemName(item), item?.category);
}

export async function getData(type, { force = false } = {}) {
  const isMenu = type === "items";
  if (isMenu && !force) {
    if (menuCache.value && menuCache.expiresAt > Date.now()) return menuCache.value;
    if (menuCache.pending) return menuCache.pending;
  }
  const request = (async () => {
    const endpoint = isMenu ? "/api/public/data" : "/api/admin/proxy";
    const res = await fetch(`${endpoint}?type=${encodeURIComponent(type)}`, { method: "GET", cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || `Request failed (${res.status})`);
    return Array.isArray(data) ? data : (data.items || data.orders || data.data || []);
  })();
  if (!isMenu) return request;
  menuCache.pending = request;
  try {
    const value = await request;
    menuCache.value = value;
    menuCache.expiresAt = Date.now() + MENU_CACHE_TTL;
    return value;
  } catch (error) {
    menuCache.value = null;
    menuCache.expiresAt = 0;
    throw error;
  } finally {
    if (menuCache.pending === request) menuCache.pending = null;
  }
}

export async function getAdminData(type) {
  const res = await fetch(`/api/admin/proxy?type=${encodeURIComponent(type)}`, { method: "GET", cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.message || `Request failed (${res.status})`);
    err.status = res.status;
    if (res.status === 401) err.code = "AUTH_REQUIRED";
    throw err;
  }
  return Array.isArray(data) ? data : (data.items || data.orders || data.data || []);
}

export async function postData(body) {
  const endpoint = body?.action === "createOrder" ? "/api/public/orders" : "/api/admin/proxy";
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { /* Keep the raw response for useful error reporting. */ }
  if (!res.ok || data.success === false || data.error) {
    console.error("Galaxy Cafe API error response", { status: res.status, body: data && Object.keys(data).length ? data : raw });
    const err = new Error(data.message || data.error || raw || `Request failed (${res.status})`);
    err.status = res.status;
    if (res.status === 401) err.code = "AUTH_REQUIRED";
    throw err;
  }
  return data;
}
