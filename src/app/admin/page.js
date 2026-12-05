"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  getData, postData, rupees, itemName, itemPrice, itemStock,
  orderId, orderStatus, payStatus
} from "@/lib/api";

const PASS_KEY = "galaxyCafeAdminPasswordHash";

async function hashPassword(password) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export default function AdminPage() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);
  const [hasPass, setHasPass] = useState(false);
  const [pw, setPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwError, setPwError] = useState("");
  const [showPasswordSettings, setShowPasswordSettings] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmNewPw, setConfirmNewPw] = useState("");
  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [notices, setNotices] = useState([]);
  const [busy, setBusy] = useState({}); // action-id => true

  function notify(message, error = false) {
    const id = Date.now() + Math.random();
    setNotices((n) => [...n, { id, message, error }]);
    setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), 3600);
  }

  useEffect(() => {
    const stored = localStorage.getItem(PASS_KEY);
    setHasPass(!!stored);
    const ok = sessionStorage.getItem("galaxyAdminAuth") === "yes" && !!stored;
    setAuthed(ok);
    setReady(true);
    if (ok) loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadAll() {
    setLoading(true);
    setLoadError("");
    try {
      const [o, i] = await Promise.all([getData("orders"), getData("items")]);
      setOrders(Array.isArray(o) ? o : []);
      setItems(Array.isArray(i) ? i : []);
    } catch (e) {
      setLoadError(e.message || "Could not load dashboard.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    setPwError("");
    if (!hasPass && pw.length < 8) { setPwError("Use at least 8 characters."); return; }
    if (!hasPass && pw !== confirmPw) { setPwError("Passwords do not match."); return; }
    const hash = await hashPassword(pw);
    if (!hasPass) {
      localStorage.setItem(PASS_KEY, hash);
      sessionStorage.setItem("galaxyAdminAuth", "yes");
      setHasPass(true);
      setAuthed(true);
      setPw("");
      setConfirmPw("");
      loadAll();
      return;
    }
    if (hash === localStorage.getItem(PASS_KEY)) {
      sessionStorage.setItem("galaxyAdminAuth", "yes");
      setAuthed(true);
      setPw("");
      loadAll();
    } else {
      setPwError("That password does not match.");
      setPw("");
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    setPwError("");
    if (newPw.length < 8) { setPwError("Use at least 8 characters for your new password."); return; }
    if (newPw !== confirmNewPw) { setPwError("New passwords do not match."); return; }
    const currentHash = await hashPassword(currentPw);
    if (currentHash !== localStorage.getItem(PASS_KEY)) {
      setPwError("Your current password does not match.");
      return;
    }
    localStorage.setItem(PASS_KEY, await hashPassword(newPw));
    setCurrentPw("");
    setNewPw("");
    setConfirmNewPw("");
    setShowPasswordSettings(false);
    notify("Admin password updated");
  }

  function logout() {
    sessionStorage.removeItem("galaxyAdminAuth");
    setAuthed(false);
    setPw("");
    setPwError("");
  }

  async function updateOrder(action, id) {
    const key = action + "-" + id;
    setBusy((b) => ({ ...b, [key]: true }));
    try {
      const payment = action === "pay";
      await postData(payment
        ? { action: "updatePaymentStatus", order_id: id, payment_status: "Paid" }
        : { action: "updateStatus", order_id: id, status: "Approved" });
      notify(payment ? "Payment marked as paid" : "Order approved");
      await loadAll();
    } catch (e) {
      notify("Could not update order: " + (e.message || "Unknown error"), true);
    } finally {
      setBusy((b) => { const c = { ...b }; delete c[key]; return c; });
    }
  }

  async function addItem(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") || "").trim();
    const price = Number(fd.get("price"));
    const stock = Number(fd.get("stock"));
    const imgURL = String(fd.get("imgURL") || "").trim();
    if (!name) { notify("Item name is required.", true); return; }
    setBusy((b) => ({ ...b, add: true }));
    try {
      const payload = { action: "addItem", name, price, stock };
      if (imgURL) payload.imgURL = imgURL;
      await postData(payload);
      notify("Menu item added");
      e.currentTarget.reset();
      await loadAll();
    } catch (err) {
      notify("Could not add item: " + (err.message || "Unknown error"), true);
    } finally {
      setBusy((b) => { const c = { ...b }; delete c.add; return c; });
    }
  }

  const pending = orders.filter((o) => String(orderStatus(o)).toLowerCase() === "pending").length;
  const paid = orders.filter((o) => String(payStatus(o)).toLowerCase() === "paid").length;

  return (
    <>
      <header className="shell topbar">
        <Link className="brand" href="/" aria-label="Galaxy Cafe home">
          <span className="brand-mark">&#10022;</span>
          <span>galaxy cafe<small>fresh from our kitchen</small></span>
        </Link>
        <nav className="nav" aria-label="Main navigation">
          <Link className="nav-link" href="/">Menu</Link>
          <Link className="nav-link active" href="/admin">Admin</Link>
        </nav>
      </header>

      <main className="shell">
        {!ready ? (
          <div className="loading">Loading...</div>
        ) : !authed ? (
          <section className="admin-wrap">
            <div className="admin-top">
              <div>
                <span className="eyebrow">Galaxy Cafe &middot; Staff</span>
                <h1>{hasPass ? "Admin sign in" : "Create admin password"}</h1>
                <p>{hasPass ? "Enter your password to open the dashboard." : "Set a password for this browser's admin dashboard."}</p>
              </div>
            </div>
            <form className="panel login-panel" onSubmit={handleLogin}>
              <input className="field" type="password" value={pw} onChange={(e) => setPw(e.target.value)}
                autoComplete={hasPass ? "current-password" : "new-password"}
                placeholder={hasPass ? "Admin password" : "Create password (8+ characters)"} minLength={8} required />
              {!hasPass && <input className="field" type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)}
                autoComplete="new-password" placeholder="Confirm password" minLength={8} required />}
              <button className="btn" type="submit">{hasPass ? "Sign in" : "Create password"}</button>
              <p className="form-error" aria-live="polite">{pwError}</p>
            </form>
          </section>
        ) : (
          <section className="admin-wrap">
            <div className="admin-top">
              <div>
                <span className="eyebrow">Galaxy Cafe &middot; Staff</span>
                <h1>Dashboard</h1>
                <p>Your cafe, at a glance.</p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn light" onClick={loadAll} disabled={loading}>{loading ? "Refreshing..." : "Refresh"}</button>
                <button className="btn light" onClick={() => { setShowPasswordSettings((v) => !v); setPwError(""); }} type="button">{showPasswordSettings ? "Close password settings" : "Change password"}</button>
                <button className="btn light" onClick={logout}>Sign out</button>
              </div>
            </div>

            {showPasswordSettings && <form className="panel login-panel" onSubmit={changePassword}>
              <h2>Change admin password</h2>
              <p>Choose a new password with at least 8 characters.</p>
              <input className="field" type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} autoComplete="current-password" placeholder="Current password" required />
              <input className="field" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" placeholder="New password (8+ characters)" minLength={8} required />
              <input className="field" type="password" value={confirmNewPw} onChange={(e) => setConfirmNewPw(e.target.value)} autoComplete="new-password" placeholder="Confirm new password" minLength={8} required />
              <button className="btn" type="submit">Update password</button>
              <p className="form-error" aria-live="polite">{pwError}</p>
            </form>}

            {loadError && <div className="panel"><div className="empty">{loadError}<br /><br />Check that the Apps Script is deployed and returns JSON.</div></div>}

            <div className="stats">
              <div className="stat"><span>Total orders</span><strong>{orders.length}</strong></div>
              <div className="stat"><span>Awaiting approval</span><strong>{pending}</strong></div>
              <div className="stat"><span>Payments received</span><strong>{paid}</strong></div>
            </div>

            <section className="panel">
              <div className="panel-head">
                <h2>Recent orders</h2>
                <span className="stock">{orders.length} total</span>
              </div>
              {orders.length === 0 ? (
                <div className="empty">No orders yet. New customer orders will show here.</div>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Order status</th><th>Payment</th><th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o, idx) => {
                        const id = orderId(o);
                        const st = String(orderStatus(o));
                        const ps = String(payStatus(o));
                        const isApproved = st.toLowerCase() === "approved";
                        const isPaid = ps.toLowerCase() === "paid";
                        const itemsVal = o.items ?? o.order_items ?? "-";
                        const itemsText = typeof itemsVal === "string" ? itemsVal : JSON.stringify(itemsVal);
                        return (
                          <tr key={String(id) + "-" + idx}>
                            <td>#{String(id)}</td>
                            <td>{o.customer_name ?? o.name ?? "Customer"}<br /><span className="stock">{o.phone ?? o.customer_phone ?? ""}</span></td>
                            <td style={{ maxWidth: 260 }}>{itemsText}</td>
                            <td>{rupees(o.total ?? o.total_amount ?? o.amount)}</td>
                            <td><span className={"badge " + (st.toLowerCase() === "pending" ? "pending" : "")}>{st}</span></td>
                            <td><span className={"badge " + (isPaid ? "paid" : "pending")}>{ps}</span></td>
                            <td>
                              <div className="row-actions">
                                {!isApproved && <button className="mini approve" disabled={!!busy["status-" + id]} onClick={() => updateOrder("status", id)}>{busy["status-" + id] ? "..." : "Approve"}</button>}
                                {!isPaid && <button className="mini" disabled={!!busy["pay-" + id]} onClick={() => updateOrder("pay", id)}>{busy["pay-" + id] ? "..." : "Mark paid"}</button>}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Menu items</h2>
                <span className="stock">{items.length} items</span>
              </div>
              <form className="item-form" onSubmit={addItem}>
                <input className="field name" name="name" placeholder="Item name" required />
                <input className="field name" name="imgURL" type="url" placeholder="Image URL (optional)" />
                <input className="field" name="price" type="number" min="0" step="1" placeholder="Price (Rs)" required />
                <input className="field" name="stock" type="number" min="0" step="1" placeholder="Stock" required />
                <button className="btn" type="submit" disabled={!!busy.add}>{busy.add ? "Adding..." : "+ Add item"}</button>
              </form>
              <div className="admin-items">
                {items.length === 0 ? (
                  <div className="empty">Add your first menu item above.</div>
                ) : items.map((i, idx) => (
                  <div className="item-line" key={String(i.id ?? i.item_id ?? idx)}>
                    <span>{itemName(i)} <small className="stock">&middot; {itemStock(i)} in stock</small></span>
                    <strong>{rupees(itemPrice(i))}</strong>
                  </div>
                ))}
              </div>
            </section>
          </section>
        )}
      </main>

      <footer className="shell footer">
        <span>&copy; {new Date().getFullYear()} Galaxy Cafe</span>
        <span>Made fresh. Made with care. &#10022;</span>
      </footer>

      <div className="notice-wrap" aria-live="polite">
        {notices.map((n) => <div key={n.id} className={"notice" + (n.error ? " error" : "")}>{n.message}</div>)}
      </div>
    </>
  );
}
