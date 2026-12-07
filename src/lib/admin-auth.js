import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".galaxy-private");
const AUTH_FILE = path.join(DATA_DIR, "admin-auth.json");
const SESSION_COOKIE = "galaxy_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const PASSWORD_MIN_LENGTH = 12;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

function nowIso() {
  return new Date().toISOString();
}

function safeEqual(a, b) {
  const ba = Buffer.isBuffer(a) ? a : Buffer.from(String(a));
  const bb = Buffer.isBuffer(b) ? b : Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function normalizePassword(password) {
  return typeof password === "string" ? password.normalize("NFKC") : "";
}

export function getSessionCookieName() {
  return SESSION_COOKIE;
}

export function validateAdminPassword(password) {
  const normalized = normalizePassword(password);
  if (normalized.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (normalized.length > 256) {
    return { ok: false, error: "Password is too long." };
  }
  return { ok: true, value: normalized };
}

async function ensurePrivateDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch (err) {
    if (err && err.code === "EEXIST") {
      const stat = await fs.stat(DATA_DIR).catch(() => null);
      if (stat && stat.isDirectory()) return;
    }
    throw err;
  }
  // Best-effort restrictive permissions on POSIX; harmless on Windows.
  try { await fs.chmod(DATA_DIR, 0o700); } catch { /* ignore */ }
}

async function readAuthFile() {
  try {
    const raw = await fs.readFile(AUTH_FILE, "utf8");
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    return data;
  } catch (error) {
    if (!error) return null;
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    // If the auth file path is a directory (the reported EEXIST/EISDIR case), treat as unconfigured.
    if (error.code === "EISDIR") return null;
    // Corrupt/unreadable file: fail closed (do not overwrite).
    throw error;
  }
}

async function writeAuthFile(data) {
  await ensurePrivateDir();
  // If AUTH_FILE exists as a directory (reported EEXIST case), move it aside safely.
  const stat = await fs.lstat(AUTH_FILE).catch(() => null);
  if (stat && stat.isDirectory()) {
    const backup = path.join(DATA_DIR, `admin-auth.json.dir-backup-${Date.now()}`);
    await fs.rename(AUTH_FILE, backup);
  } else if (stat && stat.isFile()) {
    // normal case: will be replaced by rename below
  }
  const tmp = path.join(DATA_DIR, `admin-auth.${process.pid}.${Date.now()}.tmp`);
  const payload = JSON.stringify(data, null, 2) + "\n";
  await fs.writeFile(tmp, payload, { encoding: "utf8", mode: 0o600 });
  try {
    await fs.rename(tmp, AUTH_FILE);
  } catch (err) {
    if (err && (err.code === "EEXIST" || err.code === "EPERM")) {
      await fs.rm(AUTH_FILE, { force: true });
      await fs.rename(tmp, AUTH_FILE);
    } else {
      await fs.rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  }
  try { await fs.chmod(AUTH_FILE, 0o600); } catch { /* ignore */ }
}

function hashPassword(password, saltHex) {
  const salt = Buffer.from(saltHex, "hex");
  const derived = crypto.scryptSync(normalizePassword(password), salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  return derived.toString("hex");
}

function makePasswordRecord(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = hashPassword(password, salt);
  return {
    algo: "scrypt",
    params: { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, keyLen: KEY_LEN },
    salt,
    passwordHash,
  };
}

function verifyPassword(password, record) {
  if (!record || record.algo !== "scrypt" || typeof record.salt !== "string" || typeof record.passwordHash !== "string") {
    return false;
  }
  const expected = Buffer.from(record.passwordHash, "hex");
  const actual = Buffer.from(hashPassword(password, record.salt), "hex");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function cleanSessions(record) {
  const now = Date.now();
  const sessions = Array.isArray(record.sessions) ? record.sessions : [];
  return sessions.filter((s) => s && typeof s.tokenHash === "string" && typeof s.expiresAt === "string" && Date.parse(s.expiresAt) > now);
}

function hashSessionToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

export async function getAdminAuthStatus() {
  const record = await readAuthFile();
  return {
    configured: Boolean(record && record.passwordHash && record.salt),
    updatedAt: record?.updatedAt || null,
  };
}

export async function setAdminPassword(newPassword, { currentPassword = null, allowInitial = true } = {}) {
  const check = validateAdminPassword(newPassword);
  if (!check.ok) throw new Error(check.error);
  const existing = await readAuthFile();
  if (existing && existing.passwordHash) {
    if (currentPassword == null || currentPassword === "") {
      throw new Error("Current password is required to change the admin password.");
    }
    if (!verifyPassword(currentPassword, existing)) {
      throw new Error("Current password is incorrect.");
    }
  } else if (!allowInitial) {
    throw new Error("Admin password is not configured.");
  }

  const next = {
    version: 1,
    ...makePasswordRecord(check.value),
    sessions: [], // invalidate existing sessions on password set/change
    createdAt: existing?.createdAt || nowIso(),
    updatedAt: nowIso(),
  };
  await writeAuthFile(next);
  return { ok: true, updatedAt: next.updatedAt };
}

export async function verifyAdminPassword(password) {
  const record = await readAuthFile();
  if (!record || !record.passwordHash) {
    return { ok: false, reason: "not_configured" };
  }
  const normalized = normalizePassword(password);
  if (!normalized) return { ok: false, reason: "invalid" };
  const ok = verifyPassword(normalized, record);
  return ok ? { ok: true } : { ok: false, reason: "invalid" };
}

export async function createAdminSession() {
  const record = await readAuthFile();
  if (!record || !record.passwordHash) throw new Error("Admin password is not configured.");
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const sessions = cleanSessions(record);
  sessions.push({ tokenHash, expiresAt, createdAt: nowIso() });
  // Keep only most recent 10 sessions.
  const trimmed = sessions.slice(-10);
  await writeAuthFile({ ...record, sessions: trimmed, updatedAt: record.updatedAt || nowIso() });
  return {
    token,
    cookie: {
      name: SESSION_COOKIE,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    },
    expiresAt,
  };
}

export async function verifyAdminSessionToken(token) {
  if (!token || typeof token !== "string") return false;
  const record = await readAuthFile();
  if (!record || !record.passwordHash) return false;
  const sessions = cleanSessions(record);
  const tokenHash = hashSessionToken(token);
  const match = sessions.find((s) => s.tokenHash === tokenHash);
  if (!match) {
    // Persist cleanup if stale sessions were removed.
    if (sessions.length !== (Array.isArray(record.sessions) ? record.sessions.length : 0)) {
      await writeAuthFile({ ...record, sessions });
    }
    return false;
  }
  return true;
}

export async function revokeAdminSessionToken(token) {
  const record = await readAuthFile();
  if (!record) return;
  const sessions = cleanSessions(record);
  if (!token || typeof token !== "string") {
    if (sessions.length !== (Array.isArray(record.sessions) ? record.sessions.length : 0)) {
      await writeAuthFile({ ...record, sessions });
    }
    return;
  }
  const tokenHash = hashSessionToken(token);
  const next = sessions.filter((s) => s.tokenHash !== tokenHash);
  await writeAuthFile({ ...record, sessions: next, updatedAt: record.updatedAt || nowIso() });
}

export async function revokeAllAdminSessions() {
  const record = await readAuthFile();
  if (!record) return;
  await writeAuthFile({ ...record, sessions: [], updatedAt: record.updatedAt || nowIso() });
}

export function getSessionTokenFromRequest(request) {
  const cookie = request.cookies?.get?.(SESSION_COOKIE);
  if (cookie?.value) return cookie.value;
  // Fallback for plain Request objects.
  const header = request.headers?.get?.("cookie") || "";
  const parts = header.split(/;\s*/);
  for (const part of parts) {
    if (!part) continue;
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name !== SESSION_COOKIE) continue;
    return decodeURIComponent(part.slice(idx + 1));
  }
  return null;
}

export async function isAdminRequestAuthenticated(request) {
  const token = getSessionTokenFromRequest(request);
  return verifyAdminSessionToken(token);
}

export function clearSessionCookieOptions() {
  return {
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  };
}

export async function requireAdminPasswordConfigured() {
  const status = await getAdminAuthStatus();
  if (!status.configured) {
    const err = new Error("Admin password is not configured. Run: npm run admin:setup");
    err.code = "ADMIN_PASSWORD_NOT_CONFIGURED";
    throw err;
  }
}
