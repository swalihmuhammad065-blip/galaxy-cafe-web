"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function AdminLoginForm({ configured }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event) {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Unable to sign in.");
        return;
      }
      setPassword("");
      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Unable to sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="shell topbar">
        <Link className="brand" href="/" aria-label="Galaxy Cafe home">
          <span className="brand-mark">&#10022;</span>
          <span>galaxy cafe<small>owner access</small></span>
        </Link>
        <nav className="nav" aria-label="Navigation"><Link className="nav-link" href="/">Home</Link></nav>
      </header>
      <main className="shell admin-wrap">
        <section className="panel" style={{ maxWidth: 520, margin: "40px auto" }}>
          <div className="panel-head" style={{ marginBottom: 12 }}>
            <div>
              <span className="eyebrow">Galaxy Cafe Owner</span>
              <h1 style={{ margin: "6px 0 6px" }}>Admin sign in</h1>
              <p className="stock" style={{ margin: 0 }}>Enter the owner password to access the dashboard.</p>
            </div>
          </div>
          {!configured && (
            <div className="notice error" style={{ position: "static", marginBottom: 14 }}>
              Admin authentication is not configured. Run <code>npm.cmd run admin:setup -- --print-env</code> in a trusted terminal, then add the generated values to Vercel Environment Variables and redeploy.
            </div>
          )}
          <form onSubmit={onSubmit} className="item-form" style={{ gridTemplateColumns: "1fr" }}>
            <label style={{ display: "grid", gap: 6 }}>
              <span className="stock">Password</span>
              <input
                className="field"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                minLength={12}
                required
                disabled={!configured || busy}
              />
            </label>
            {error && <div className="notice error" style={{ position: "static" }} role="alert">{error}</div>}
            <button className="btn" type="submit" disabled={!configured || busy || password.length < 12}>
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <div className="login-help">
            <Link className="forgot-link" href="/admin/recover">Forgot password?</Link>
            <p className="stock" style={{ marginTop: 10 }}>
              Owner access only. Recovery requires the secure terminal setup command.
            </p>
          </div>
        </section>
      </main>
    </>
  );
}
