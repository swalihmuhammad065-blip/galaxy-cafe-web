"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function AdminLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("passwordChanged") === "1") setMessage("Password changed. Sign in with your new password.");
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Sign in failed.");
      setPassword("");
      router.replace("/admin");
      router.refresh();
    } catch (cause) {
      setError(cause.message || "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="shell topbar"><Link className="brand" href="/" aria-label="Galaxy Cafe home"><span className="brand-mark">&#10022;</span><span>galaxy cafe<small>fresh from our kitchen</small></span></Link><nav className="nav"><Link className="nav-link" href="/">Home</Link></nav></header>
    <main className="shell admin-login-wrap"><section className="admin-login-card"><span className="eyebrow">Galaxy Café · Owner access</span><h1>Admin Login</h1><p>Sign in to manage cafe orders and menu items.</p>
      <form onSubmit={submit}><label className="admin-password-label" htmlFor="admin-password">Password</label><div className="admin-password-row"><input id="admin-password" className="field" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={1024} /><button className="mini" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button></div><button className="btn" type="submit" disabled={busy || !password}>{busy ? "Signing in..." : "Log in"}</button></form>
      {message && <p className="admin-login-message" role="status">{message}</p>}{error && <p className="admin-login-error" role="alert">{error}</p>}
    </section></main>
    <footer className="shell footer"><div className="footer-bottom"><span>&copy; {new Date().getFullYear()} Galaxy Café</span><Link href="/">Return to menu</Link></div></footer>
  </>;
}
