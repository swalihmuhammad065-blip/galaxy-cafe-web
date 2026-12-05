import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { mkdir, writeFile, chmod } from "node:fs/promises";
import path from "node:path";

const scrypt = promisify(scryptCallback);
const authFile = path.resolve(process.env.GALAXY_ADMIN_AUTH_FILE || path.join(process.cwd(), ".galaxy-private", "admin-auth.json"));

function readHidden(label) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") throw new Error("Run this setup command in an interactive terminal.");
  process.stdout.write(label);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const onData = (chunk) => {
      for (const char of chunk.toString("utf8")) {
        if (char === "\u0003") { process.stdin.off("data", onData); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write("\n"); reject(new Error("Setup cancelled.")); return; }
        if (char === "\r" || char === "\n") { process.stdin.off("data", onData); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write("\n"); resolve(value); return; }
        if (char === "\u007f" || char === "\b") { if (value.length) { value = value.slice(0, -1); process.stdout.write("\b \b"); } continue; }
        if (char >= " ") { value += char; process.stdout.write("*"); }
      }
    };
    process.stdin.on("data", onData);
  });
}

try {
  const password = await readHidden("Set the owner admin password (12+ characters; input hidden): ");
  const confirm = await readHidden("Confirm the owner admin password: ");
  if (password.length < 12) throw new Error("Use at least 12 characters.");
  if (password !== confirm) throw new Error("Passwords do not match.");
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const store = {
    version: 1,
    passwordSalt: salt.toString("base64url"),
    passwordHash: Buffer.from(hash).toString("base64url"),
    sessionSecret: randomBytes(32).toString("base64url"),
    sessionVersion: 1,
    createdAt: new Date().toISOString(),
  };
  await mkdir(path.dirname(authFile), { recursive: true, mode: 0o700 });
  await writeFile(authFile, JSON.stringify(store, null, 2), { encoding: "utf8", flag: "wx", mode: 0o600 });
  try { await chmod(authFile, 0o600); } catch { /* Windows uses the containing directory ACL. */ }
  process.stdout.write("Owner admin credentials initialized on this server. The setup command cannot overwrite an existing account.\n");
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
