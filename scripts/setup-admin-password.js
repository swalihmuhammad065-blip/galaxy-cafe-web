#!/usr/bin/env node
/**
 * Galaxy Cafe admin password setup/reset/recovery.
 * - Prompts for password via hidden terminal input only.
 * - Creates/updates .galaxy-private/admin-auth.json with salted scrypt hash.
 * - Never prints or logs the password.
 *
 * Recovery (owner-only, local terminal access required):
 *   npm.cmd run admin:setup -- --recover
 */
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const readline = require("node:readline");

const DATA_DIR = path.join(process.cwd(), ".galaxy-private");
const AUTH_FILE = path.join(DATA_DIR, "admin-auth.json");
const PASSWORD_MIN_LENGTH = 12;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

function nowIso() { return new Date().toISOString(); }

function normalizePassword(password) {
  return typeof password === "string" ? password.normalize("NFKC") : "";
}

function validateAdminPassword(password) {
  const normalized = normalizePassword(password);
  if (normalized.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (normalized.length > 256) return { ok: false, error: "Password is too long." };
  return { ok: true, value: normalized };
}

function hashPassword(password, saltHex) {
  const salt = Buffer.from(saltHex, "hex");
  const derived = crypto.scryptSync(normalizePassword(password), salt, KEY_LEN, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024,
  });
  return derived.toString("hex");
}

function makePasswordRecord(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return {
    algo: "scrypt",
    params: { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, keyLen: KEY_LEN },
    salt,
    passwordHash: hashPassword(password, salt),
  };
}

function verifyPassword(password, record) {
  if (!record || record.algo !== "scrypt" || typeof record.salt !== "string" || typeof record.passwordHash !== "string") return false;
  const expected = Buffer.from(record.passwordHash, "hex");
  const actual = Buffer.from(hashPassword(password, record.salt), "hex");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

async function ensurePrivateDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch (err) {
    // Handle EEXIST when path exists as a file or odd state
    if (err && err.code === "EEXIST") {
      const stat = await fs.stat(DATA_DIR).catch(() => null);
      if (stat && stat.isDirectory()) return;
    }
    throw err;
  }
  try { await fs.chmod(DATA_DIR, 0o700); } catch { /* ignore on Windows */ }
}

async function readAuthFile() {
  try {
    const raw = await fs.readFile(AUTH_FILE, "utf8");
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    return data;
  } catch (err) {
    if (!err) return null;
    if (err.code === "ENOENT" || err.code === "ENOTDIR") return null;
    if (err.code === "EISDIR") {
      // The reported EEXIST/EISDIR case: admin-auth.json exists as a directory.
      // Do NOT delete it. Move it aside safely so setup can proceed.
      const backup = path.join(DATA_DIR, `admin-auth.json.dir-backup-${Date.now()}`);
      await fs.rename(AUTH_FILE, backup);
      console.error(`[info] Found a directory at ${AUTH_FILE} (causes EEXIST/EISDIR). Moved it to: ${backup}`);
      console.error("[info] Existing auth data was not deleted.");
      return null;
    }
    // Corrupt JSON: do not overwrite silently.
    throw new Error(`Could not read existing ${AUTH_FILE}: ${err.message}. Fix or move the file manually, then re-run setup.`);
  }
}

async function writeAuthFile(data) {
  await ensurePrivateDir();
  // If AUTH_FILE exists as a directory (EEXIST scenario), move it aside safely.
  const stat = await fs.lstat(AUTH_FILE).catch(() => null);
  if (stat && stat.isDirectory()) {
    const backup = path.join(DATA_DIR, `admin-auth.json.dir-backup-${Date.now()}`);
    await fs.rename(AUTH_FILE, backup);
    console.error(`[info] Found a directory at ${AUTH_FILE}. Moved it to: ${backup}`);
    console.error("[info] Existing data was not deleted.");
  }
  const tmp = path.join(DATA_DIR, `admin-auth.${process.pid}.${Date.now()}.tmp`);
  const payload = JSON.stringify(data, null, 2) + "\n";
  await fs.writeFile(tmp, payload, { encoding: "utf8", mode: 0o600 });
  try {
    await fs.rename(tmp, AUTH_FILE);
  } catch (err) {
    // Fallback for Windows rename-over-existing edge cases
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

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      // Non-interactive: refuse to read passwords from piped input to avoid leaks.
      reject(new Error("Hidden password prompt requires an interactive terminal. Run this command directly in a terminal."));
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const stdin = process.stdin;
    const onData = (char) => {
      char = String(char);
      switch (char) {
        case "\n":
        case "\r":
        case "\u0004":
          stdin.removeListener("data", onData);
          stdoutWrite("\n");
          rl.close();
          resolve(value);
          break;
        case "\u0003":
          stdin.removeListener("data", onData);
          rl.close();
          reject(new Error("Cancelled."));
          break;
        case "\u0008": // backspace
        case "\u007f":
          if (value.length > 0) {
            value = value.slice(0, -1);
            stdoutWrite("\b \b");
          }
          break;
        default: {
          // Filter control chars
          const code = char.charCodeAt(0);
          if (code < 32) break;
          value += char;
          stdoutWrite("*");
        }
      }
    };
    function stdoutWrite(s) { process.stdout.write(s); }
    let value = "";
    rl.question(question, () => { /* handled by raw mode */ });
    // Switch to raw mode to hide input
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
    rl.on("close", () => {
      if (stdin.isTTY) {
        try { stdin.setRawMode(false); } catch { /* ignore */ }
      }
      stdin.pause();
    });
  });
}

function promptVisible(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error("This command requires an interactive terminal."));
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => { rl.close(); resolve(String(answer || "").trim()); });
    rl.on("close", () => {});
  });
}

async function promptNewPassword() {
  const next = await promptHidden("New admin password: ");
  const confirm = await promptHidden("Confirm new password: ");
  if (next !== confirm) {
    throw new Error("Passwords do not match. No changes were made.");
  }
  const check = validateAdminPassword(next);
  if (!check.ok) {
    throw new Error(check.error);
  }
  return check.value;
}

async function main() {
  const args = process.argv.slice(2);
  const recoverMode = args.includes("--recover") || args.includes("recover");

  console.log("Galaxy Cafe Admin Password Setup");
  console.log("--------------------------------");
  console.log(`Password rules: at least ${PASSWORD_MIN_LENGTH} characters. Stored as a salted hash (never plain text).`);
  console.log("");

  const existing = await readAuthFile();

  if (recoverMode) {
    if (!existing || !existing.passwordHash) {
      console.log("No admin password is configured. Use normal setup (without --recover).\n");
    } else {
      console.log("OWNER RECOVERY MODE (local terminal access required)");
      console.log("This will reset the admin password and sign out all active admin sessions.");
      console.log("It will NOT show the current password.\n");
      const confirm = await promptVisible('Type RECOVER to continue (or anything else to cancel): ');
      if (confirm !== "RECOVER") {
        console.error("Cancelled. No changes were made.");
        process.exit(1);
      }
      console.log("");
      const newPassword = await promptNewPassword();
      const record = {
        version: 1,
        ...makePasswordRecord(newPassword),
        sessions: [], // revoke all existing sessions
        createdAt: existing.createdAt || nowIso(),
        updatedAt: nowIso(),
      };
      await writeAuthFile(record);
      console.log("Admin password reset complete. Existing sessions were signed out.");
      console.log("You can now sign in at /admin/login with the new password.");
      return;
    }
  }

  if (existing && existing.passwordHash) {
    console.log("An admin password is already configured.");
    console.log("To change it, enter the current password first.");
    console.log("If you forgot the current password, run: npm.cmd run admin:setup -- --recover\n");
    const current = await promptHidden("Current password: ");
    if (!verifyPassword(current, existing)) {
      console.error("Error: Current password is incorrect. No changes were made.");
      process.exit(1);
    }
    const newPassword = await promptNewPassword();
    const record = {
      version: 1,
      ...makePasswordRecord(newPassword),
      sessions: [], // invalidate existing sessions
      createdAt: existing.createdAt || nowIso(),
      updatedAt: nowIso(),
    };
    await writeAuthFile(record);
    console.log("Admin password updated. Existing sessions were signed out.");
    return;
  }

  // Initial setup
  console.log("No admin password is configured yet.\n");
  const newPassword = await promptNewPassword();
  const record = {
    version: 1,
    ...makePasswordRecord(newPassword),
    sessions: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await writeAuthFile(record);
  console.log("Admin password configured successfully.");
  console.log("You can now sign in at /admin/login.");
}

main().catch((err) => {
  console.error(`Error: ${err.message || err}`);
  process.exit(1);
});
