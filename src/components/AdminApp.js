"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getAdminData, postData, itemName, itemId, itemPrice, itemStock, orderId, orderStatus, payStatus, rupees } from "@/lib/api";
import AdminSecuritySettings from "@/components/AdminSecuritySettings";

function itemsText(order) {
  let value = order?.items ?? order?.order_items;
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { return value; } }
  if (!Array.isArray(value)) return value ? String(value) : "-";
  return value.map((item) => `${item.quantity ?? item.qty ?? 1} A- ${item.product_name ?? item.name ?? item.item_name ?? "Item"}`).join("\n");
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

  function toast(message, error = false) {
    setNotice({ message, error });
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => setNotice(null), 4000);
  }

  function handleAuthError(error) {
    if (error && (error.status === 401 || error.code === "AUTH_REQUIRED")) {
      router.replace("/admin/login");
      router.refresh();
      return true;
    }
    return false;
  }

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [orderData, itemData] = await Promise.all([getAdminData("orders"), getAdminData("items")]);
      setOrders(orderData);
      setItems(itemData);
    } catch (error) {
      if (handleAuthError(error)) return;
      toast(`Could not load dashboard: ${error.message}`, true);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function updateStatus(id, status) {
    setBusy(`order-${id}`);
    try { await postData({ action: "updateStatus", order_id: id, status }); toast(`Order status updated to ${status}`); await loadAll(); }
    catch (error) { if (handleAuthError(error)) return; toast(`Could not update order: ${error.message}`, true); }
    finally { setBusy(""); }
  }

  async function markPaid(id) {
    setBusy(`payment-${id}`);
    try { await postData({ action: "updatePaymentStatus", order_id: id, payment_status: "Paid" }); toast("Payment marked as paid"); await loadAll(); }
    catch (error) { if (handleAuthError(error)) return; toast(`Could not update payment: ${error.message}`, true); }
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
    } catch (error) { if (handleAuthError(error)) return; toast(`Could not add item: ${error.message}`, true); }
    finally { setBusy(""); }
  }

  async function logout() {
    setBusy("logout");
    try {
      await fetch("/api/admin/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" } });
    } catch { /* ignore */ }
    finally {
      setBusy("");
      router.replace("/admin/login");
      router.refresh();
    }
  }

  const pending = orders.filter((order) => String(orderStatus(order)).toLowerCase() === "pending").length;
  const paid = orders.filter((order) => String(payStatus(order)).toLowerCase() === "paid").length;
  const revenue = orders.filter((order) => String(payStatus(order)).toLowerCase() === "paid").reduce((sum, order) => sum + Number(order.total ?? order.total_amount ?? order.amount ?? 0), 0);

  return <>
    <header className="shell topbar">
      <Link className="brand" href="/" aria-label="Galaxy Cafe home"><span className="brand-mark">&#10022;</span><span>galaxy cafe<small>owner dashboard</small></span></Link>
      <nav className="nav" aria-label="Admin navigation">
        <Link className="nav-link" href="/">Home</Link>
        <button className="nav-link" onClick={logout} disabled={busy === "logout"} style={{ background: "none", border: "none", cursor: "pointer" }}>
          {busy === "logout" ? "Logging out..." : "Log out"}
        </button>
      </nav>
    </header>
    <main className="shell admin-wrap">
      <div className="admin-top"><div><span className="eyebrow">Galaxy CafAc A� Owner</span><h1>Dashboard</h1><p>Manage orders and today&apos;s menu.</p></div><button className="btn light" style={{ width: "auto" }} onClick={loadAll} disabled={loading}>{loading ? "Refreshing..." : "Refresh"}</button></div>
      <div className="stats"><div className="stat"><span>Total orders</span><strong>{orders.length}</strong></div><div className="stat"><span>Awaiting approval</span><strong>{pending}</strong></div><div className="stat"><span>Payments received</span><strong>{paid}</strong></div><div className="stat"><span>Paid revenue</span><strong>{rupees(revenue)}</strong></div></div>
      <AdminSecuritySettings />
      <section className="panel"><div className="panel-head"><h2>Orders</h2><span className="stock">{orders.length} total</span></div>
        {loading && !orders.length ? <div className="loading" role="status">Loading orders...</div> : orders.length ? <div className="table-scroll"><table><thead><tr><th>Order</th><th>Items</th><th>Total</th><th>Status</th><th>Payment</th><th>Date</th><th>Actions</th></tr></thead><tbody>
          {orders.map((order, index) => { const id = orderId(order); const status = String(orderStatus(order)); const payment = String(payStatus(order)); return <tr key={`${id}-${index}`}><td>#{String(id)}</td><td style={{ maxWidth: 300, whiteSpace: "pre-line" }}>{itemsText(order)}</td><td>{rupees(order.total ?? order.total_amount ?? order.amount)}</td><td><span className={`badge ${status.toLowerCase() === "pending" ? "pending" : ""}`}>{status}</span></td><td><span className={`badge ${payment.toLowerCase() === "paid" ? "paid" : "pending"}`}>{payment}</span></td><td className="stock">{formattedDate(order.date)}</td><td><div className="row-actions"><select className="field" aria-label={`Update status for order ${id}`} value={status} disabled={busy === `order-${id}`} onChange={(event) => updateStatus(id, event.target.value)}>{["Pending", "Approved", "Preparing", "Ready", "Completed", "Cancelled"].map((value) => <option key={value}>{value}</option>)}</select>{payment.toLowerCase() !== "paid" && <button className="mini" disabled={busy === `payment-${id}`} onClick={() => markPaid(id)}>{busy === `payment-${id}` ? "..." : "Mark paid"}</button>}</div></td></tr>; })}
        </tbody></table></div> : <div className="empty">No orders yet.</div>}
      </section>
      <section className="panel"><div className="panel-head"><h2>Menu items</h2><span className="stock">{items.length} items</span></div><form className="item-form" onSubmit={addItem}><input className="field name" placeholder="Item name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /><input className="field name" placeholder="Image URL (optional)" value={form.imgURL} onChange={(event) => setForm({ ...form, imgURL: event.target.value })} /><input className="field" type="number" min="0" step="1" placeholder="Price (Rs)" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /><input className="field" type="number" min="0" step="1" placeholder="Stock" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} required /><button className="btn" type="submit" disabled={busy === "add-item"}>{busy === "add-item" ? "Adding..." : "+ Add item"}</button></form><div className="admin-items">{items.length ? items.map((item, index) => <div className="item-line" key={String(itemId(item) || itemName(item) || index)}><span>{itemName(item)} <small className="stock">&middot; {itemStock(item)} in stock</small></span><strong>{rupees(itemPrice(item))}</strong></div>) : <div className="empty">No menu items yet.</div>}</div></section>
    </main>
    <footer className="shell footer"><div className="footer-bottom"><span>&copy; {new Date().getFullYear()} Galaxy CafAc</span><span>Owner Dashboard</span></div></footer>
    {notice && <div className="notice-wrap"><div className={`notice${notice.error ? " error" : ""}`} role="status">{notice.message}</div></div>}
  </>;
}
