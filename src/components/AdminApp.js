"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getAdminData, postData, itemName, itemId, itemPrice, itemStock, orderId, orderStatus, payStatus, rupees } from "@/lib/api";

function itemsText(order) {
  let value = order?.items ?? order?.order_items;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { return value; } }
  if (!Array.isArray(value)) return value ? String(value) : "-";
  return value.map((item) => `${item.quantity ?? item.qty ?? 1} × ${item.product_name ?? item.name ?? item.item_name ?? "Item"}`).join("\n");
}

function formattedDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("en-IN");
}

export default function AdminApp() {
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(null);
  const [form, setForm] = useState({ name: "", price: "", stock: "", imgURL: "" });
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });

  function toast(message, error = false) {
    setNotice({ message, error });
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => setNotice(null), 4000);
  }

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [orderData, itemData] = await Promise.all([getAdminData("orders"), getAdminData("items")]);
      setOrders(orderData);
      setItems(itemData);
    } catch (error) {
      if (/authentication|required|unauthorized/i.test(error.message)) { router.replace("/admin/login"); return; }
      toast(`Could not load dashboard: ${error.message}`, true);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function updateStatus(id, status) {
    setBusy(`order-${id}`);
    try { await postData({ action: "updateStatus", order_id: id, status }); toast(`Order status updated to ${status}`); await loadAll(); }
    catch (error) { toast(`Could not update order: ${error.message}`, true); }
    finally { setBusy(""); }
  }

  async function markPaid(id) {
    setBusy(`payment-${id}`);
    try { await postData({ action: "updatePaymentStatus", order_id: id, payment_status: "Paid" }); toast("Payment marked as paid"); await loadAll(); }
    catch (error) { toast(`Could not update payment: ${error.message}`, true); }
    finally { setBusy(""); }
  }

  async function addItem(event) {
    event.preventDefault();
    const name = form.name.trim();
    const price = Number(form.price);
    const stock = Number(form.stock);
    if (!name || !Number.isFinite(price) || !Number.isSafeInteger(stock) || price < 0 || stock < 0) { toast("Enter a valid item name, price, and stock quantity.", true); return; }
    setBusy("add-item");
    try {
      const payload = { action: "addItem", name, price, stock };
      if (form.imgURL.trim()) payload.imgURL = form.imgURL.trim();
      await postData(payload);
      setForm({ name: "", price: "", stock: "", imgURL: "" });
      toast("Menu item added");
      await loadAll();
    } catch (error) { toast(`Could not add item: ${error.message}`, true); }
    finally { setBusy(""); }
  }

  async function logout() {
    try {
      const response = await fetch("/api/admin/logout", { method: "POST" });
      if (!response.ok) throw new Error("Could not end the admin session.");
      router.replace("/admin/login");
      router.refresh();
    } catch (error) { toast(error.message, true); }
  }

  async function changePassword(event) {
    event.preventDefault();
    setBusy("change-password");
    try {
      const response = await fetch("/api/admin/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(passwordForm),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not change password.");
      router.replace("/admin/login?passwordChanged=1");
      router.refresh();
    } catch (error) { toast(error.message, true); }
    finally { setBusy(""); }
  }

  const pending = orders.filter((order) => String(orderStatus(order)).toLowerCase() === "pending").length;
  const paid = orders.filter((order) => String(payStatus(order)).toLowerCase() === "paid").length;
  const revenue = orders.filter((order) => String(payStatus(order)).toLowerCase() === "paid").reduce((sum, order) => sum + Number(order.total ?? order.total_amount ?? order.amount ?? 0), 0);

  return <>
    <header className="shell topbar">
      <Link className="brand" href="/" aria-label="Galaxy Cafe home"><span className="brand-mark">&#10022;</span><span>galaxy cafe<small>owner dashboard</small></span></Link>
      <nav className="nav" aria-label="Admin navigation"><Link className="nav-link" href="/">Home</Link><button className="btn light" style={{ width: "auto", padding: "10px 16px" }} onClick={() => setChangePasswordOpen((open) => !open)}>{changePasswordOpen ? "Close password form" : "Change password"}</button><button className="btn light" style={{ width: "auto", padding: "10px 16px" }} onClick={logout}>Sign out</button></nav>
    </header>
    <main className="shell admin-wrap">
      <div className="admin-top"><div><span className="eyebrow">Galaxy Café · Owner</span><h1>Dashboard</h1><p>Manage orders and today&apos;s menu.</p></div><button className="btn light" style={{ width: "auto" }} onClick={loadAll} disabled={loading}>{loading ? "Refreshing..." : "Refresh"}</button></div>
      {changePasswordOpen && <section className="panel login-panel"><h2>Change admin password</h2><p>Changing your password signs out all active sessions.</p><form onSubmit={changePassword}><input className="field" type="password" autoComplete="current-password" placeholder="Current password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} required /><input className="field" type="password" autoComplete="new-password" placeholder="New password (12+ characters)" minLength={12} value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} required /><input className="field" type="password" autoComplete="new-password" placeholder="Confirm new password" minLength={12} value={passwordForm.confirmPassword} onChange={(event) => setPasswordForm({ ...passwordForm, confirmPassword: event.target.value })} required /><button className="btn" type="submit" disabled={busy === "change-password"}>{busy === "change-password" ? "Updating..." : "Update password"}</button></form></section>}
      <div className="stats"><div className="stat"><span>Total orders</span><strong>{orders.length}</strong></div><div className="stat"><span>Awaiting approval</span><strong>{pending}</strong></div><div className="stat"><span>Payments received</span><strong>{paid}</strong></div><div className="stat"><span>Paid revenue</span><strong>{rupees(revenue)}</strong></div></div>
      <section className="panel"><div className="panel-head"><h2>Orders</h2><span className="stock">{orders.length} total</span></div>
        {loading && !orders.length ? <div className="loading" role="status">Loading orders...</div> : orders.length ? <div className="table-scroll"><table><thead><tr><th>Order</th><th>Items</th><th>Total</th><th>Status</th><th>Payment</th><th>Date</th><th>Actions</th></tr></thead><tbody>
          {orders.map((order, index) => { const id = orderId(order); const status = String(orderStatus(order)); const payment = String(payStatus(order)); return <tr key={`${id}-${index}`}><td>#{String(id)}</td><td style={{ maxWidth: 300, whiteSpace: "pre-line" }}>{itemsText(order)}</td><td>{rupees(order.total ?? order.total_amount ?? order.amount)}</td><td><span className={`badge ${status.toLowerCase() === "pending" ? "pending" : ""}`}>{status}</span></td><td><span className={`badge ${payment.toLowerCase() === "paid" ? "paid" : "pending"}`}>{payment}</span></td><td className="stock">{formattedDate(order.date)}</td><td><div className="row-actions"><select className="field" aria-label={`Update status for order ${id}`} value={status} disabled={busy === `order-${id}`} onChange={(event) => updateStatus(id, event.target.value)}>{["Pending", "Approved", "Preparing", "Ready", "Completed", "Cancelled"].map((value) => <option key={value}>{value}</option>)}</select>{payment.toLowerCase() !== "paid" && <button className="mini" disabled={busy === `payment-${id}`} onClick={() => markPaid(id)}>{busy === `payment-${id}` ? "..." : "Mark paid"}</button>}</div></td></tr>; })}
        </tbody></table></div> : <div className="empty">No orders yet.</div>}
      </section>
      <section className="panel"><div className="panel-head"><h2>Menu items</h2><span className="stock">{items.length} items</span></div><form className="item-form" onSubmit={addItem}><input className="field name" placeholder="Item name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /><input className="field name" placeholder="Image URL (optional)" value={form.imgURL} onChange={(event) => setForm({ ...form, imgURL: event.target.value })} /><input className="field" type="number" min="0" step="1" placeholder="Price (Rs)" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /><input className="field" type="number" min="0" step="1" placeholder="Stock" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} required /><button className="btn" type="submit" disabled={busy === "add-item"}>{busy === "add-item" ? "Adding..." : "+ Add item"}</button></form><div className="admin-items">{items.length ? items.map((item, index) => <div className="item-line" key={String(itemId(item) || itemName(item) || index)}><span>{itemName(item)} <small className="stock">&middot; {itemStock(item)} in stock</small></span><strong>{rupees(itemPrice(item))}</strong></div>) : <div className="empty">No menu items yet.</div>}</div></section>
    </main>
    <footer className="shell footer"><div className="footer-bottom"><span>&copy; {new Date().getFullYear()} Galaxy Café</span><span>Owner Dashboard</span></div></footer>
    {notice && <div className="notice-wrap"><div className={`notice${notice.error ? " error" : ""}`} role="status">{notice.message}</div></div>}
  </>;
}
