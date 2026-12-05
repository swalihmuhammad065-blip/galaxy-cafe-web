import { randomBytes, createHmac, timingSafeEqual, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { mkdir, readFile, rename, writeFile, chmod } from "node:fs/promises";
import path from "node:path";

const scrypt = promisify(scryptCallback);
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const COOKIE_NAME = "galaxy_admin_session";
const AUTH_FILE = path.resolve(process.env.GALAXY_ADMIN_AUTH_FILE || path.join(process.cwd(), ".galaxy-private", "admin-auth.json"));
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT = 5;

function safeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function makePasswordHash(password) {
  const salt = randomBytes(16).toString("base64url");
  const hash = await scrypt(password, Buffer.from(salt, "base64url"), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { salt, hash: Buffer.from(hash).toString("base64url") };
}

export async function readAdminCredentials() {
  return JSON.parse(await readFile(AUTH_FILE, "utf8"));
}

export async function initializeAdminCredentials(password) {
  const { salt, hash } = await makePasswordHash(password);
  const store = {
    version: 1,
    passwordSalt: salt,
    passwordHash: hash,
    sessionSecret: randomBytes(32).toString("base64url"),
    sessionVersion: 1,
    createdAt: new Date().toISOString(),
  };
  await mkdir(path.dirname(AUTH_FILE), { recursive: true, mode: 0o700 });
  await writeFile(AUTH_FILE, JSON.stringify(store, null, 2), { encoding: "utf8", flag: "wx", mode: 0o600 });
  try { await chmod(AUTH_FILE, 0o600); } catch { /* Windows uses the containing directory ACL. */ }
}

export async function verifyAdminPassword(password, store) {
  if (typeof password !== "string" || password.length > 1024) return false;
  const hash = await scrypt(password, Buffer.from(store.passwordSalt, "base64url"), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return safeEqual(Buffer.from(hash).toString("base64url"), store.passwordHash);
}

export function createAdminSession(store) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ sub: "owner", iat: now, exp: now + SESSION_TTL_SECONDS, ver: store.sessionVersion })).toString("base64url");
  const signature = createHmac("sha256", Buffer.from(store.sessionSecret, "base64url")).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export async function isValidAdminSession(token) {
  try {
    if (typeof token !== "string") return false;
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra) return false;
    const store = await readAdminCredentials();
    const expected = createHmac("sha256", Buffer.from(store.sessionSecret, "base64url")).update(payload).digest("base64url");
    if (!safeEqual(signature, expected)) return false;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    return session.sub === "owner" && session.ver === store.sessionVersion && Number.isInteger(session.exp) && session.exp > now && session.iat <= now;
  } catch {
    return false;
  }
}

export function sessionCookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: SESSION_TTL_SECONDS };
}

export async function rotateAdminPassword(currentPassword, newPassword) {
  const store = await readAdminCredentials();
  if (!(await verifyAdminPassword(currentPassword, store))) return false;
  const next = await makePasswordHash(newPassword);
  const updated = { ...store, passwordSalt: next.salt, passwordHash: next.hash, sessionVersion: store.sessionVersion + 1, updatedAt: new Date().toISOString() };
  const tempFile = `${AUTH_FILE}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tempFile, JSON.stringify(updated, null, 2), { encoding: "utf8", flag: "wx", mode: 0o600 });
  try {
    await chmod(tempFile, 0o600);
    await rename(tempFile, AUTH_FILE);
  } catch (error) {
    const { unlink } = await import("node:fs/promises");
    await unlink(tempFile).catch(() => {});
    throw error;
  }
  return true;
}

export async function authenticateRequest(request) {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  return isValidAdminSession(token);
}

export function getSessionCookieName() { return COOKIE_NAME; }
export function getAdminAuthFilePath() { return AUTH_FILE; }

const RATE_STATE = Symbol.for("galaxyCafe.adminLoginRateState");
function loginRateState() {
  if (!globalThis[RATE_STATE]) globalThis[RATE_STATE] = new Map();
  return globalThis[RATE_STATE];
}
export function getLoginRateLimit(key) {
  const now = Date.now();
  const state = loginRateState();
  const entry = state.get(key);
  if (!entry || now - entry.startedAt >= RATE_WINDOW_MS) { state.delete(key); return { allowed: true, retryAfter: 0 }; }
  if (entry.blockedUntil > now) return { allowed: false, retryAfter: Math.ceil((entry.blockedUntil - now) / 1000) };
  return { allowed: true, retryAfter: 0 };
}
export function recordFailedLogin(key) {
  const now = Date.now();
  const state = loginRateState();
  const prior = state.get(key);
  const entry = !prior || now - prior.startedAt >= RATE_WINDOW_MS ? { startedAt: now, failures: 0, blockedUntil: 0 } : prior;
  entry.failures += 1;
  if (entry.failures >= RATE_LIMIT) entry.blockedUntil = now + RATE_WINDOW_MS;
  state.set(key, entry);
  return getLoginRateLimit(key);
}
export function clearFailedLogins(key) { loginRateState().delete(key); }
export function getClientRateKey(request) {
  return request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export function hasSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}
