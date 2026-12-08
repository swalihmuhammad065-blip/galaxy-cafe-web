import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".galaxy-private");
const AUTH_FILE = path.join(DATA_DIR, "admin-auth.json");
const SESSION_COOKIE = "galaxy_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;
const PASSWORD_MIN_LENGTH = 12;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

function nowIso() { return new Date().toISOString(); }
function normalizePassword(password) { return typeof password === "string" ? password.normalize("NFKC") : ""; }

function safeEqual(a, b) {
  const left = Buffer.isBuffer(a) ? a : Buffer.from(String(a));
  const right = Buffer.isBuffer(b) ? b : Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function hashPassword(password, saltHex) {
  return crypto.scryptSync(normalizePassword(password), Buffer.from(saltHex, "hex"), KEY_LEN, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024,
  });
}

function envCredentials() {
  const passwordHash = process.env.ADMIN_PASSWORD_HASH || "";
  const salt = process.env.ADMIN_PASSWORD_SALT || "";
  const sessionSecret = process.env.ADMIN_SESSION_SECRET || "";
  if (!/^[a-f0-9]{128}$/i.test(passwordHash) || !/^[a-f0-9]{32}$/i.test(salt) || Buffer.byteLength(sessionSecret, "utf8") < 32) return null;
  return { mode: "env", passwordHash: passwordHash.toLowerCase(), salt: salt.toLowerCase(), sessionSecret };
}

async function ensurePrivateDir() {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  try { await fs.chmod(DATA_DIR, 0o700); } catch { /* best effort on Windows */ }
}

async function readAuthFile() {
  try {
    const data = JSON.parse(await fs.readFile(AUTH_FILE, "utf8"));
    return data && typeof data === "object" ? data : null;
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR" || error?.code === "EISDIR") return null;
    throw error;
  }
}

async function writeAuthFile(data) {
  await ensurePrivateDir();
  const temp = path.join(DATA_DIR, `admin-auth.${process.pid}.${Date.now()}.tmp`);
  await fs.writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    await fs.rename(temp, AUTH_FILE);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {});
    throw error;
  }
  try { await fs.chmod(AUTH_FILE, 0o600); } catch { /* best effort on Windows */ }
}

async function authConfig() {
  if (process.env.NODE_ENV === "production") return envCredentials();
  const record = await readAuthFile();
  if (record?.algo === "scrypt" && typeof record.salt === "string" && typeof record.passwordHash === "string") {
    return { mode: "file", record };
  }
  return envCredentials();
}

function verifyPassword(password, config) {
  const record = config.mode === "file" ? config.record : config;
  if (!record || record.algo && record.algo !== "scrypt") return false;
  if (typeof record.salt !== "string" || typeof record.passwordHash !== "string") return false;
  const expected = Buffer.from(record.passwordHash, "hex");
  const actual = hashPassword(password, record.salt);
  return safeEqual(actual, expected);
}

function cleanSessions(record) {
  const sessions = Array.isArray(record?.sessions) ? record.sessions : [];
  return sessions.filter((session) => session && typeof session.tokenHash === "string" && Date.parse(session.expiresAt) > Date.now());
}

function hashSessionToken(token) { return crypto.createHash("sha256").update(String(token)).digest("hex"); }
function credentialVersion(credentials) {
  return crypto.createHash("sha256").update(`${credentials.passwordHash}:${credentials.salt}`).digest("hex");
}
function sign(value, secret) { return crypto.createHmac("sha256", secret).update(value).digest("base64url"); }

function verifySignedSession(token, credentials) {
  if (typeof token !== "string" || token.length > 1024) return false;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || !safeEqual(signature, sign(payload, credentials.sessionSecret))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return Number.isFinite(data.exp) && data.exp > Date.now() && data.v === credentialVersion(credentials) && typeof data.n === "string";
  } catch { return false; }
}

export function getSessionCookieName() { return SESSION_COOKIE; }

export function validateAdminPassword(password) {
  const normalized = normalizePassword(password);
  if (normalized.length < PASSWORD_MIN_LENGTH) return { ok: false, error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  if (normalized.length > 256) return { ok: false, error: "Password is too long." };
  return { ok: true, value: normalized };
}

export async function getAdminAuthStatus() {
  const config = await authConfig();
  const record = config?.mode === "file" ? config.record : config;
  return { configured: Boolean(record?.passwordHash && record?.salt), updatedAt: config?.mode === "file" ? config.record.updatedAt || null : null };
}

export async function setAdminPassword(newPassword, { currentPassword = null, allowInitial = true } = {}) {
  const check = validateAdminPassword(newPassword);
  if (!check.ok) throw new Error(check.error);
  const existing = await authConfig();
  if (existing) {
    if (!currentPassword) throw new Error("Current password is required to change the admin password.");
    if (!verifyPassword(currentPassword, existing)) throw new Error("Current password is incorrect.");
  } else if (!allowInitial) {
    throw new Error("Admin password is not configured.");
  }
  if (process.env.NODE_ENV === "production") {
    const err = new Error("Production credentials are managed in Vercel Environment Variables. Run npm run admin:setup -- --recover --print-env, update all three ADMIN_* variables, and redeploy.");
    err.code = "ADMIN_ENV_CREDENTIALS_IMMUTABLE";
    throw err;
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const next = {
    version: 1,
    algo: "scrypt",
    params: { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, keyLen: KEY_LEN },
    salt,
    passwordHash: hashPassword(check.value, salt).toString("hex"),
    sessions: [],
    createdAt: existing?.record?.createdAt || nowIso(),
    updatedAt: nowIso(),
  };
  await writeAuthFile(next);
  return { ok: true, updatedAt: next.updatedAt };
}

export async function verifyAdminPassword(password) {
  const config = await authConfig();
  if (!config) return { ok: false, reason: "not_configured" };
  if (!normalizePassword(password)) return { ok: false, reason: "invalid" };
  return verifyPassword(password, config) ? { ok: true } : { ok: false, reason: "invalid" };
}

export async function createAdminSession() {
  const config = await authConfig();
  if (!config) throw new Error("Admin password is not configured.");
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  let token;
  if (config.mode === "file") {
    token = crypto.randomBytes(32).toString("base64url");
    const sessions = cleanSessions(config.record);
    sessions.push({ tokenHash: hashSessionToken(token), expiresAt: new Date(expiresAtMs).toISOString(), createdAt: nowIso() });
    await writeAuthFile({ ...config.record, sessions: sessions.slice(-10), updatedAt: config.record.updatedAt || nowIso() });
  } else {
    const payload = Buffer.from(JSON.stringify({ exp: expiresAtMs, n: crypto.randomBytes(16).toString("base64url"), v: credentialVersion(config) })).toString("base64url");
    token = `${payload}.${sign(payload, config.sessionSecret)}`;
  }
  return {
    token,
    cookie: { name: SESSION_COOKIE, value: token, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_TTL_SECONDS },
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

export async function verifyAdminSessionToken(token) {
  if (!token || typeof token !== "string") return false;
  const config = await authConfig();
  if (!config) return false;
  if (config.mode !== "file") return verifySignedSession(token, config);
  const sessions = cleanSessions(config.record);
  const tokenHash = hashSessionToken(token);
  return sessions.some((session) => safeEqual(session.tokenHash, tokenHash));
}

export async function revokeAdminSessionToken(token) {
  if (process.env.NODE_ENV === "production" || !token) return;
  const config = await authConfig();
  if (config?.mode !== "file") return;
  const tokenHash = hashSessionToken(token);
  await writeAuthFile({ ...config.record, sessions: cleanSessions(config.record).filter((session) => !safeEqual(session.tokenHash, tokenHash)), updatedAt: config.record.updatedAt || nowIso() });
}

export async function revokeAllAdminSessions() {
  if (process.env.NODE_ENV === "production") return;
  const config = await authConfig();
  if (config?.mode === "file") await writeAuthFile({ ...config.record, sessions: [], updatedAt: config.record.updatedAt || nowIso() });
}

export function getSessionTokenFromRequest(request) {
  const cookie = request.cookies?.get?.(SESSION_COOKIE);
  if (cookie?.value) return cookie.value;
  const header = request.headers?.get?.("cookie") || "";
  for (const part of header.split(/;\s*/)) {
    const idx = part.indexOf("=");
    if (idx === -1 || part.slice(0, idx).trim() !== SESSION_COOKIE) continue;
    try { return decodeURIComponent(part.slice(idx + 1)); } catch { return null; }
  }
  return null;
}

export async function isAdminRequestAuthenticated(request) {
  return verifyAdminSessionToken(getSessionTokenFromRequest(request));
}

export function clearSessionCookieOptions() {
  return { name: SESSION_COOKIE, value: "", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 };
}

export async function requireAdminPasswordConfigured() {
  if (!(await getAdminAuthStatus()).configured) {
    const isProduction = process.env.NODE_ENV === "production";
    const message = isProduction
      ? "Admin authentication is not configured. Generate values with npm run admin:setup -- --print-env, add ADMIN_PASSWORD_HASH, ADMIN_PASSWORD_SALT, and ADMIN_SESSION_SECRET to Vercel Environment Variables, then redeploy."
      : "Admin password is not configured. Run: npm run admin:setup";
    const err = new Error(message);
    err.code = "ADMIN_PASSWORD_NOT_CONFIGURED";
    throw err;
  }
}
