const APPS_SCRIPT_URL = process.env.GALAXY_CAFE_APPS_SCRIPT_URL || "https://script.google.com/macros/s/AKfycbx-sx4wnrleUBSFJcWq0zUeDtOn1xhDwS4njP_EO116g_nno7UoewmpyKmY6PUUmlSt/exec";

async function readResponse(response) {
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { throw new Error(raw || `Apps Script returned HTTP ${response.status}`); }
  if (!response.ok || data.success === false || data.error) throw new Error(data.message || data.error || `Apps Script returned HTTP ${response.status}`);
  return data;
}

export async function getCafeData(type) {
  const url = `${APPS_SCRIPT_URL}?type=${encodeURIComponent(type)}`;
  const response = await fetch(url, { method: "GET", cache: "no-store", redirect: "follow" });
  return readResponse(response);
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
