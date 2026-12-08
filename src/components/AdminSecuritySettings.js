"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AdminSecuritySettings() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  function onChange(e) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  }

  async function submit(e) {
    e.preventDefault();
    setMsg(null);
    if (form.newPassword.length < 12) { setMsg({ error: true, text: "New password must be at least 12 characters." }); return; }
    if (form.newPassword !== form.confirmPassword) { setMsg({ error: true, text: "New password and confirmation do not match." }); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ error: true, text: data.error || "Unable to change password." });
        return;
      }
      setMsg({ error: false, text: "Password updated. Signing you out..." });
      setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setTimeout(() => { router.replace("/admin/login"); router.refresh(); }, 900);
    } catch {
      setMsg({ error: true, text: "Unable to change password. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel security-panel">
      <div className="panel-head security-head">
        <div className="security-title-wrap">
          <span className="security-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 1 1 8 0v3"/></svg>
          </span>
          <div>
            <h2>Security settings</h2>
            <p className="stock" style={{ margin: "6px 0 0" }}>Manage your owner password and account access.</p>
          </div>
        </div>
        <button type="button" className="btn light security-toggle" onClick={() => { setOpen((v) => !v); setMsg(null); }}>
          {open ? "Close" : "Change password"}
        </button>
      </div>

      <div className="security-grid">
        <div className="security-card">
          <div className="security-card-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l7 3v5c0 5-3 7.5-7 9-4-1.5-7-4-7-9V5l7-3Z"/><path d="m9 12 2 2 4-5"/></svg>
          </div>
          <div>
            <strong>Password protection</strong>
            <p className="stock">Your password is checked against a salted scrypt hash. Sessions use signed, HttpOnly cookies.</p>
          </div>
        </div>
        <div className="security-card">
          <div className="security-card-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>
          </div>
          <div>
            <strong>Session control</strong>
            <p className="stock">After new credentials are deployed, all previous admin sessions are invalidated.</p>
          </div>
        </div>
        <div className="security-card">
          <div className="security-card-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 7h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-3"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/></svg>
          </div>
          <div>
            <strong>Owner recovery</strong>
            <p className="stock">For Vercel, password updates must be applied to Environment Variables and redeployed.</p>
          </div>
        </div>
      </div>

      <div className="security-logout-row">
        <div>
          <strong style={{ color: "#f4f0e6", fontSize: 14 }}>Sign out</strong>
          <p className="stock" style={{ margin: "4px 0 0" }}>End this admin session on this device.</p>
        </div>
        <button
          type="button"
          className="btn light security-logout-btn"
          onClick={async () => { try { await fetch("/api/admin/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" } }); } catch {} finally { router.replace("/admin/login"); router.refresh(); } }}
        >
          Log out
        </button>
      </div>

      {open && (
        <form className="security-form" onSubmit={submit}>
          <div className="security-form-head">
            <h3>Change password</h3>
            <p className="stock">Vercel credentials are deployment settings and cannot be changed by a running function. Generate new values with the owner recovery command and redeploy.</p>
          </div>
          <label className="security-label">
            <span>Current password</span>
            <input className="field" type="password" name="currentPassword" autoComplete="current-password" value={form.currentPassword} onChange={onChange} required disabled={busy} />
          </label>
          <label className="security-label">
            <span>New password</span>
            <input className="field" type="password" name="newPassword" autoComplete="new-password" minLength={12} value={form.newPassword} onChange={onChange} required disabled={busy} />
          </label>
          <label className="security-label">
            <span>Confirm new password</span>
            <input className="field" type="password" name="confirmPassword" autoComplete="new-password" minLength={12} value={form.confirmPassword} onChange={onChange} required disabled={busy} />
          </label>
          {msg && <div className={`notice ${msg.error ? "error" : ""}`} style={{ position: "static" }} role="status">{msg.text}</div>}
          <div className="security-actions">
            <button className="btn" type="submit" disabled={busy}>
              {busy ? "Updating..." : "Update password"}
            </button>
          </div>
          <p className="stock security-note">For your security, you will be signed out after the password is changed.</p>
        </form>
      )}
    </section>
  );
}
