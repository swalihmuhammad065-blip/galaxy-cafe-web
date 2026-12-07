const APPS_SCRIPT_URL = process.env.GALAXY_CAFE_APPS_SCRIPT_URL || "https://script.google.com/macros/s/AKfycbx-sx4wnrleUBSFJcWq0zUeDtOn1xhDwS4njP_EO116g_nno7UoewmpyKmY6PUUmlSt/exec";

const CACHE_TTL_MS = 45_000;
const cache = globalThis.__galaxyCafeCache || (globalThis.__galaxyCafeCache = new Map());

async function readResponse(response) {
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { throw new Error(raw || `Apps Script returned HTTP ${response.status}`); }
  if (!response.ok || data.success === false || data.error) throw new Error(data.message || data.error || `Apps Script returned HTTP ${response.status}`);
  return data;
}

export async function getCafeData(type) {
  const key = `type:${type}`;
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) return cached.value;
  if (cached?.pending) return cached.pending;

  const request = (async () => {
    const url = `${APPS_SCRIPT_URL}?type=${encodeURIComponent(type)}`;
    const response = await fetch(url, { method: "GET", cache: "no-store", redirect: "follow" });
    const value = await readResponse(response);
    cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS, pending: null });
    return value;
  })();

  cache.set(key, { value: cached?.value, expiresAt: cached?.expiresAt || 0, pending: request });
  try {
    return await request;
  } catch (error) {
    const current = cache.get(key);
    if (current?.pending === request) cache.set(key, { value: cached?.value, expiresAt: cached?.expiresAt || 0, pending: null });
    // Serve stale cache on transient upstream failure when available.
    if (cached?.value) return cached.value;
    throw error;
  }
}

export function invalidateCafeDataCache(type) {
  if (type) cache.delete(`type:${type}`);
  else cache.clear();
}

export async function postCafeAction(payload) {
  const response = await fetch(APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    cache: "no-store",
    redirect: "follow",
  });
  return readResponse(response);
}
