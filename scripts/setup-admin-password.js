#!/usr/bin/env node
// Local setup keeps the existing private JSON workflow. Production setup prints
// environment configuration only; it never writes into a deployment filesystem.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

const DATA_DIR = path.join(process.cwd(), ".galaxy-private");
const AUTH_FILE = path.join(DATA_DIR, "admin-auth.json");
const MIN_LENGTH = 12;
const N = 16384;
const R = 8;
const P = 1;
const KEY_LEN = 64;
const ENV_NAMES = ["ADMIN_PASSWORD_HASH", "ADMIN_PASSWORD_SALT", "ADMIN_SESSION_SECRET"];

function hiddenPrompt(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error("Run this command in an interactive terminal; piped passwords are not accepted."));
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const stdin = process.stdin;
    let value = "";
    const finish = (error) => {
      stdin.removeListener("data", onData);
      try { stdin.setRawMode(false); } catch {}
      stdin.pause();
      rl.close();
      process.stdout.write("\n");
      error ? reject(error) : resolve(value);
    };
    const onData = (chunk) => {
      for (const char of String(chunk)) {
        if (char === "\u0003") return finish(new Error("Cancelled."));
        if (char === "\r" || char === "\n" || char === "\u0004") return finish();
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else if (char.charCodeAt(0) >= 32) value += char;
      }
    };
    process.stdout.write(question);
    rl.on("close", () => { try { stdin.setRawMode(false); } catch {} });
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

function visiblePrompt(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error("Run this command directly in a terminal."));
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => { rl.close(); resolve(String(answer || "").trim()); });
  });
}

function validate(password) {
  const normalized = password.normalize("NFKC");
  if (normalized.length < MIN_LENGTH) throw new Error(`Password must be at least ${MIN_LENGTH} characters.`);
  if (normalized.length > 256) throw new Error("Password is too long.");
  return normalized;
}

function hashPassword(password, saltHex) {
  return crypto.scryptSync(password.normalize("NFKC"), Buffer.from(saltHex, "hex"), KEY_LEN, {
    N, r: R, p: P, maxmem: 64 * 1024 * 1024,
  });
}

function makeRecord(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return {
    algo: "scrypt",
    params: { N, r: R, p: P, keyLen: KEY_LEN },
    salt,
    passwordHash: hashPassword(password, salt).toString("hex"),
  };
}

async function readExistingLocal() {
  try {
    const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "EISDIR") return null;
    throw new Error(`Could not read ${AUTH_FILE}; fix or move it before running setup.`);
  }
}

function writeLocal(record) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(DATA_DIR, 0o700); } catch {}
  const temp = path.join(DATA_DIR, `admin-auth.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temp, AUTH_FILE);
  try { fs.chmodSync(AUTH_FILE, 0o600); } catch {}
}

async function promptNewPassword() {
  const password = validate(await hiddenPrompt("New admin password (input hidden): "));
  const confirmation = validate(await hiddenPrompt("Confirm new admin password (input hidden): "));
  if (password !== confirmation) throw new Error("Passwords do not match. No changes were made.");
  return password;
}

async function printProductionCredentials(recovery) {
  if (recovery && await visiblePrompt("Type RECOVER to confirm production credential rotation: ") !== "RECOVER") {
    throw new Error("Cancelled. No credentials were generated.");
  }
  const password = await promptNewPassword();
  const record = makeRecord(password);
  const values = {
    ADMIN_PASSWORD_HASH: record.passwordHash,
    ADMIN_PASSWORD_SALT: record.salt,
    ADMIN_SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
  };
  console.log("Add the following values in Vercel Project Settings → Environment Variables, then redeploy:");
  for (const name of ENV_NAMES) console.log(`${name}=${values[name]}`);
  console.log("These are credential values. Keep them private. The password itself was not printed or saved.");
}

async function setupLocal(recovery) {
  const existing = await readExistingLocal();
  if (recovery && existing?.passwordHash) {
    if (await visiblePrompt("Type RECOVER to confirm local password recovery: ") !== "RECOVER") throw new Error("Cancelled. No changes were made.");
  } else if (existing?.passwordHash) {
    const current = await hiddenPrompt("Current admin password (input hidden): ");
    const expected = Buffer.from(existing.passwordHash, "hex");
    if (existing.algo !== "scrypt" || !safeEqual(hashPassword(current, existing.salt), expected)) throw new Error("Current password is incorrect. No changes were made.");
  }
  const password = await promptNewPassword();
  const record = {
    version: 1,
    ...makeRecord(password),
    sessions: [],
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  writeLocal(record);
  console.log(existing?.passwordHash ? "Admin password updated. Existing sessions were signed out." : "Admin password configured successfully.");
}

function safeEqual(a, b) { return a.length === b.length && crypto.timingSafeEqual(a, b); }

async function main() {
  const args = process.argv.slice(2);
  const production = args.includes("--print-env");
  const recovery = args.includes("--recover");
  if (production) await printProductionCredentials(recovery);
  else await setupLocal(recovery);
}

main().catch((error) => { console.error(`Admin setup failed: ${error.message}`); process.exitCode = 1; });
