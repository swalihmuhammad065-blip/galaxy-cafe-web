import Link from "next/link";

export const dynamic = "force-dynamic";

export default function AdminRecoverPage() {
  return (
    <>
      <header className="shell topbar">
        <Link className="brand" href="/" aria-label="Galaxy Cafe home">
          <span className="brand-mark">&#10022;</span>
          <span>galaxy cafe<small>owner access</small></span>
        </Link>
        <nav className="nav" aria-label="Navigation"><Link className="nav-link" href="/admin/login">Back to sign in</Link></nav>
      </header>
      <main className="shell admin-wrap">
        <section className="panel recovery-panel">
          <div className="panel-head" style={{ marginBottom: 8 }}>
            <div>
              <span className="eyebrow">Galaxy Cafe Owner</span>
              <h1 className="recovery-title">Recover Admin Access</h1>
              <p className="stock recovery-lead">Securely reset your Galaxy Cafe administrator password.</p>
            </div>
          </div>
          <div className="recovery-body">
            <div className="security-card recovery-card">
              <div className="security-card-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l7 3v5c0 5-3 7.5-7 9-4-1.5-7-4-7-9V5l7-3Z"/><path d="M12 9v4"/><path d="M12 16h.01"/></svg>
              </div>
              <div>
                <strong>Owner verification required</strong>
                <p className="stock">For security, this website does not reset admin passwords by link or email. Run the setup command from a trusted terminal. For Vercel, add the generated credentials in Project Settings and redeploy.</p>
              </div>
            </div>

            <div className="recovery-steps">
              <h2>Reset using the secure terminal command</h2>
              <ol>
                <li>Open a terminal on the computer/server where this Galaxy Cafe project is installed.</li>
                <li>Go to the project folder.</li>
                <li>Run the owner recovery command. Use <code>--print-env</code> for Vercel:</li>
              </ol>
              <div className="recovery-command" aria-label="Recovery command">
                <code>npm.cmd run admin:setup -- --recover --print-env</code>
              </div>
              <ol start={4}>
                <li>When prompted, type <strong>RECOVER</strong> and enter a new password in the hidden terminal prompt (minimum 12 characters).</li>
                <li>Copy the generated environment variable values into Vercel Project Settings. They contain a password hash, salt, and session secret, never the password.</li>
                <li>Redeploy, then sign in with the new password.</li>
              </ol>
            </div>

            <div className="security-card recovery-card subtle">
              <div className="security-card-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 1 1 8 0v3"/></svg>
              </div>
              <div>
                <strong>What happens after recovery</strong>
                <p className="stock">After the updated environment variables are deployed, the old password stops working and existing sessions are invalidated.</p>
              </div>
            </div>

            <div className="recovery-actions">
              <Link className="btn recovery-btn" href="/admin/login">Back to sign in</Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
