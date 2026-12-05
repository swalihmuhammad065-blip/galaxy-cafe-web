"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getData, postData, itemName, itemId, itemPrice, itemStock, rupees } from "@/lib/api";
const PASS_KEY = "galaxyCafeAdminPasswordHash";
async function hashPassword(password) { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password)); return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(""); }
function orderId(o) { return o?.order_id ?? o?.id ?? o?.orderId ?? "-"; }
function orderStatus(o) { return String(o?.status ?? o?.order_status ?? "Pending"); }
function payStatus(o) { return String(o?.payment_status ?? o?.paymentStatus ?? "Pending"); }
function orderItemsText(o) {
  let value = o?.items ?? o?.order_items;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { return value; } }
  if (!Array.isArray(value)) return value ? String(value) : "-";
  return value.map((item) => `${item.quantity ?? 1} × ${item.product_name ?? item.name ?? item.item_name ?? "Item"} (${item.product_id ?? item.item_id ?? "no ID"})`).join("\n");
}
function fmtDate(v) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString("en-IN"); }

export default function AdminApp() {
  const [authed, setAuthed] = useState(false); const [setupMode, setSetupMode] = useState(false); const [password, setPassword] = useState(""); const [loginError, setLoginError] = useState("");
  const [items, setItems] = useState([]); const [orders, setOrders] = useState([]); const [loading, setLoading] = useState(false); const [notice, setNotice] = useState(null); const [busy, setBusy] = useState("");
  const [form, setForm] = useState({ name: "", price: "", stock: "", imgURL: "" });
  function toast(message, type = "ok") { setNotice({ message, type }); window.clearTimeout(toast._t); toast._t = window.setTimeout(() => setNotice(null), 3200); }
  useEffect(() => { const hasPass = !!localStorage.getItem(PASS_KEY); setSetupMode(!hasPass); setAuthed(sessionStorage.getItem("galaxyAdminAuth") === "yes" && hasPass); }, []);
  async function loadAll() { setLoading(true); try { const [o, i] = await Promise.all([getData("orders"), getData("items")]); setOrders(Array.isArray(o) ? o : []); setItems(Array.isArray(i) ? i : []); } catch (e) { toast(`Could not load dashboard: ${e.message}`, "error"); } finally { setLoading(false); } }
  useEffect(() => { if (authed) loadAll(); }, [authed]);
  async function onLogin(e) { e.preventDefault(); setLoginError(""); if (setupMode && password.length < 8) { setLoginError("Use at least 8 characters."); return; } const hash = await hashPassword(password); const saved = localStorage.getItem(PASS_KEY); if (setupMode) { localStorage.setItem(PASS_KEY, hash); sessionStorage.setItem("galaxyAdminAuth", "yes"); setAuthed(true); setPassword(""); return; } if (hash === saved) { sessionStorage.setItem("galaxyAdminAuth", "yes"); setAuthed(true); setPassword(""); } else { setLoginError("That password does not match."); } }
  function logout() { sessionStorage.removeItem("galaxyAdminAuth"); setAuthed(false); setPassword(""); }
  async function updateOrderStatus(id, status) { setBusy(`order-${id}`); try { await postData({ action: "updateStatus", order_id: id, status }); toast(`Order status updated to ${status}`); await loadAll(); } catch (e) { toast(`Could not update order: ${e.message}`, "error"); } finally { setBusy(""); } }
  async function markPaid(id) { setBusy(`pay-${id}`); try { await postData({ action: "updatePaymentStatus", order_id: id, payment_status: "Paid" }); toast("Payment marked as paid"); await loadAll(); } catch (e) { toast(`Could not update payment: ${e.message}`, "error"); } finally { setBusy(""); } }
  async function addItem(e) { e.preventDefault(); const name = form.name.trim(); const price = Number(form.price); const stock = Number(form.stock); const imgURL = form.imgURL.trim(); if (!name || !Number.isFinite(price) || !Number.isFinite(stock)) { toast("Please fill item name, price, and stock.", "error"); return; } setBusy("add-item"); try { const payload = { action: "addItem", name, price, stock }; if (imgURL) payload.imgURL = imgURL; await postData(payload); setForm({ name: "", price: "", stock: "", imgURL: "" }); toast("Menu item added"); await loadAll(); } catch (e) { toast(`Could not add item: ${e.message}`, "error"); } finally { setBusy(""); } }
  const stats = useMemo(() => { const pending = orders.filter((o) => orderStatus(o).toLowerCase() === "pending").length; const paid = orders.filter((o) => payStatus(o).toLowerCase() === "paid").length; const revenue = orders.filter((o) => payStatus(o).toLowerCase() === "paid").reduce((s, o) => s + Number(o.total ?? o.total_amount ?? o.amount ?? 0), 0); return { total: orders.length, pending, paid, revenue }; }, [orders]);
  return (<>
    <header className="shell topbar">
      <Link className="brand" href="/"><span className="brand-mark">&#10022;</span><span><span className="brand-name">Galaxy Café</span><small>admin dashboard</small></span></Link>
      <nav className="nav"><Link className="nav-link" href="/">Home</Link><Link className="nav-link active" href="/admin">Admin</Link>{authed && <button className="btn light" style={{width:"auto",padding:"10px 16px"}} onClick={logout}>Sign out</button>}</nav>
    </header>
    <main className="shell">
      {!authed ? (
        <div className="login-card">
          <span className="eyebrow">Galaxy Cafe &middot; Staff</span>
          <h1>{setupMode ? "Create admin password" : "Admin sign in"}</h1>
          <p>{setupMode ? "Set a password for this browser's admin dashboard." : "Enter your password to manage orders and menu items."}</p>
          <form onSubmit={onLogin}>
            <input className="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={setupMode ? "Create password (8+ characters)" : "Admin password"} autoComplete={setupMode ? "new-password" : "current-password"} required />
            <button className="btn" type="submit">{setupMode ? "Create password" : "Sign in"}</button>
            {loginError && <div className="form-error">{loginError}</div>}
          </form>
        </div>
      ) : (
        <section className="admin-wrap">
          <div className="admin-top"><div><span className="eyebrow">Galaxy Cafe &middot; Staff</span><h1>Dashboard</h1><p>Manage orders and today&apos;s menu.</p></div><button className="btn light" onClick={loadAll} disabled={loading}>{loading ? "Refreshing..." : "Refresh"}</button></div>
          <div className="stats">
            <div className="stat"><span>Total orders</span><strong>{stats.total}</strong></div>
            <div className="stat"><span>Awaiting approval</span><strong>{stats.pending}</strong></div>
            <div className="stat"><span>Payments received</span><strong>{stats.paid}</strong></div>
            <div className="stat"><span>Paid revenue</span><strong>{rupees(stats.revenue)}</strong></div>
          </div>
          <section className="panel">
            <div className="panel-head"><h2>Orders</h2><span className="stock">{orders.length} total</span></div>
            {orders.length ? <div className="table-scroll"><table><thead><tr><th>Order</th><th>Items</th><th>Total</th><th>Status</th><th>Payment</th><th>Date</th><th>Actions</th></tr></thead><tbody>
              {orders.map((o) => { const id = orderId(o); const s = orderStatus(o); const p = payStatus(o); const sLow = s.toLowerCase(); const pLow = p.toLowerCase(); return (
                <tr key={String(id) + "-" + String(o.date || Math.random())}>
                  <td>#{String(id)}</td>
                  <td style={{ maxWidth: 300, whiteSpace: "pre-line" }}>{orderItemsText(o)}</td>
                  <td>{rupees(o.total ?? o.total_amount ?? o.amount)}</td>
                  <td><span className={`badge ${sLow === "pending" ? "pending" : ""}`}>{s}</span></td>
                  <td><span className={`badge ${pLow === "paid" ? "paid" : "pending"}`}>{p}</span></td>
                  <td className="stock">{fmtDate(o.date)}</td>
                  <td><div className="row-actions"><select className="field" aria-label={`Update status for order ${id}`} value={s} disabled={busy === `order-${id}`} onChange={(e) => updateOrderStatus(id, e.target.value)}>{["Pending", "Approved", "Preparing", "Ready", "Completed", "Cancelled"].map((status) => <option key={status}>{status}</option>)}</select>{pLow !== "paid" && <button className="mini" disabled={busy === `pay-${id}`} onClick={() => markPaid(id)}>{busy === `pay-${id}` ? "..." : "Mark paid"}</button>}</div></td>
                </tr>); })}
            </tbody></table></div> : <div className="empty">No orders yet.</div>}
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Menu items</h2><span className="stock">{items.length} items</span></div>
            <form className="item-form" onSubmit={addItem}>
              <input className="field name" placeholder="Item name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <input className="field name" placeholder="Image URL (optional)" value={form.imgURL} onChange={(e) => setForm({ ...form, imgURL: e.target.value })} />
              <input className="field" type="number" min="0" step="1" placeholder="Price (Rs)" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
              <input className="field" type="number" min="0" step="1" placeholder="Stock" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} required />
              <button className="btn" type="submit" disabled={busy === "add-item"}>{busy === "add-item" ? "Adding..." : "Add item"}</button>
            </form>
            <div className="admin-items">{items.length ? items.map((i) => (<div className="item-line" key={String(itemId(i) || itemName(i))}><span>{itemName(i)} <small className="stock">&middot; {itemStock(i)} in stock</small></span><strong>{rupees(itemPrice(i))}</strong></div>)) : <div className="empty">No menu items yet. Add your first item above.</div>}</div>
          </section>
        </section>
      )}
    </main>
    <footer className="shell footer"><div className="footer-bottom" style={{marginTop:0,paddingTop:0,borderTop:0}}><span>&copy; {new Date().getFullYear()} Galaxy Café</span><span>Admin Dashboard</span></div></footer>
    {notice && <div className="notice-wrap"><div className={`notice ${notice.type === "error" ? "error" : ""}`}>{notice.message}</div></div>}
  </>);
}

