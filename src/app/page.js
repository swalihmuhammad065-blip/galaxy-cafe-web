"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import CinematicIntro from "@/components/CinematicIntro";
import {
  getData, postData, rupees, itemKey, itemName, itemPrice, itemStock,
  imageForItem
} from "@/lib/api";

const MenuCard = memo(function MenuCard({ item, onAdd }) {
  const id = itemKey(item);
  const stock = itemStock(item);
  const name = itemName(item);
  return (
    <article className="card">
      <div className="food-art">
        {/* Keep the Google Sheets image URL intact and let the browser load it only near view. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageForItem(item)} alt={name} width="900" height="832" loading="lazy" decoding="async" fetchPriority="low" onError={(e) => { e.currentTarget.style.display = "none"; e.currentTarget.nextSibling.style.display = "grid"; }} />
        <div className="fallback" style={{ display: "none" }}>Image unavailable</div>
      </div>
      <div className="card-body">
        <div className="card-title"><h3 data-reveal="menu-item-title">{name}</h3><span className="price">{rupees(itemPrice(item))}</span></div>
        <p>{item.description || "Freshly prepared in our kitchen, just the way you like it."}</p>
        <div className="card-foot"><span className="stock">{stock > 0 ? `${stock} available` : "Sold out"}</span><button className="add" disabled={stock <= 0} onClick={() => onAdd(id)}>Add +</button></div>
      </div>
    </article>
  );
});

export default function Home() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [cart, setCart] = useState({});
  const cartRef = useRef({});
  const [cartOpen, setCartOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [orderConfirmation, setOrderConfirmation] = useState("");
  const [notices, setNotices] = useState([]);
  const [heroAnimationReady, setHeroAnimationReady] = useState(false);

  const notify = useCallback((message, error = false) => {
    const id = Date.now() + Math.random();
    setNotices((n) => [...n, { id, message, error }]);
    setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), 3600);
  }, []);

  async function loadMenu({ force = false } = {}) {
    if (!items.length) setLoading(true);
    setLoadError("");
    try {
      const data = await getData("items", { force });
      setItems(Array.isArray(data) ? data : []);
    } catch (e) {
      setLoadError(e.message || "Could not load menu.");
    } finally {
      if (!items.length) setLoading(false);
    }
  }

  useEffect(() => { loadMenu(); }, []);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || window.sessionStorage.getItem("galaxy-cafe-intro-seen")) {
      setHeroAnimationReady(true);
      return;
    }

    const startHeroAnimation = () => setHeroAnimationReady(true);
    window.addEventListener("galaxy-cafe:intro-finished", startHeroAnimation, { once: true });
    return () => window.removeEventListener("galaxy-cafe:intro-finished", startHeroAnimation);
  }, []);

  useEffect(() => {
    const targets = document.querySelectorAll(".homepage-stage [data-reveal]");
    document.documentElement.classList.add("text-motion-ready");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      targets.forEach((target) => target.classList.add("is-revealed"));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-revealed");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.14, rootMargin: "0px 0px -32px 0px" });

    targets.forEach((target) => {
      if (!target.classList.contains("is-revealed")) observer.observe(target);
    });
    return () => observer.disconnect();
  }, [items]);

  const itemsByKey = useMemo(() => new Map(items.map((item) => [itemKey(item), item])), [items]);

  const cartLines = useMemo(() => {
    return Object.entries(cart).map(([id, q]) => {
      const it = itemsByKey.get(id);
      if (!it || q <= 0) return null;
      return { id, q, it, lineTotal: itemPrice(it) * q };
    }).filter(Boolean);
  }, [cart, itemsByKey]);

  const count = cartLines.reduce((s, l) => s + l.q, 0);
  const total = cartLines.reduce((s, l) => s + l.lineTotal, 0);

  const addToCart = useCallback((id) => {
    const it = itemsByKey.get(id);
    if (!it) return;
    const stock = itemStock(it);
    const current = cartRef.current[id] || 0;
    if (current >= stock) { notify(`Only ${stock} available for ${itemName(it)}.`, true); return; }
    const next = { ...cartRef.current, [id]: current + 1 };
    cartRef.current = next;
    setCart(next);
    setCartOpen(true);
    notify(`${itemName(it)} added to your bag`);
  }, [itemsByKey, notify]);
  function changeQty(id, step) {
    const it = itemsByKey.get(id);
    const quantity = (cartRef.current[id] || 0) + step;
    if (quantity <= 0) { const next = { ...cartRef.current }; delete next[id]; cartRef.current = next; setCart(next); return; }
    if (it && quantity > itemStock(it)) { notify(`Only ${itemStock(it)} available for ${itemName(it)}.`, true); return; }
    const next = { ...cartRef.current, [id]: quantity };
    cartRef.current = next;
    setCart(next);
  }

  async function placeOrder() {
    if (!cartLines.length || placing) return;
    setPlacing(true);
    try {
      const fresh = await getData("items", { force: true });
      setItems(Array.isArray(fresh) ? fresh : []);
      const nextCart = { ...cartRef.current };
      let changed = false;
      for (const [id, q] of Object.entries(nextCart)) {
        const it = fresh.find((x) => itemKey(x) === id);
        const available = it ? itemStock(it) : 0;
        if (!it || q > available) {
          changed = true;
          if (it && available > 0) nextCart[id] = available;
          else delete nextCart[id];
        }
      }
      if (changed) {
        cartRef.current = nextCart;
        setCart(nextCart);
        notify("Stock changed. Please review your updated bag.", true);
        return;
      }
      const lines = Object.entries(nextCart).map(([id, quantity]) => {
        const it = fresh.find((x) => itemKey(x) === id);
        const productId = it?.id ?? it?.item_id ?? it?.product_id ?? id;
        return { item_id: productId, qty: quantity };
      });
      const result = await postData({ action: "createOrder", items: lines });
      if (result.success !== true) throw new Error(result.message || "The server did not confirm that the order was saved.");
      const confirmedId = result.order_id ?? result.orderId ?? result.id;
      if (confirmedId == null || confirmedId === "") throw new Error("The server saved no order ID in its response. Please check the Admin Dashboard before retrying.");
      cartRef.current = {};
      setCart({});
      setCartOpen(false);
      setOrderConfirmation(String(confirmedId));
      loadMenu({ force: true }).catch(() => {});
    } catch (e) {
      notify("Could not place order: " + (e.message || "Unknown error"), true);
    } finally {
      setPlacing(false);
    }
  }

  return (
    <>
      <CinematicIntro />
      <div className={`homepage-stage${heroAnimationReady ? " hero-entrance-ready" : ""}`}>
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="brand" href="/" aria-label="Galaxy Cafe home">
            <span className="brand-mark">&#10022;</span>
            <span>galaxy cafe<small>FRESH FROM OUR KITCHEN</small></span>
          </Link>
          <nav className="nav" aria-label="Main navigation">
            <button className="cart-pill" onClick={() => setCartOpen(true)} aria-label={`Shopping cart, ${count} items`}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h8.5a2 2 0 0 0 2-1.6L21 8H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></svg>
              <span>{count}</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="shell">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow hero-subtitle">Galaxy Café</span>
            <h1 aria-label="Good food. Good mood.">
              <span className="hero-heading-line" aria-hidden="true">
                <span className="hero-heading-word" style={{ "--line-delay": "220ms", "--word-delay": "0ms" }}>Good</span>{" "}
                <span className="hero-heading-word" style={{ "--line-delay": "220ms", "--word-delay": "180ms" }}>food.</span>
              </span>
              <span className="hero-heading-line hero-title-accent" aria-hidden="true">
                <span className="hero-heading-word" style={{ "--line-delay": "940ms", "--word-delay": "0ms" }}>Good</span>{" "}
                <span className="hero-heading-word" style={{ "--line-delay": "940ms", "--word-delay": "180ms" }}>mood.</span>
              </span>
            </h1>
            <p className="hero-description">Thoughtfully made favorites, fresh from our kitchen. Find something delicious and make today a little better.</p>
            <button className="cta hero-cta" onClick={() => document.getElementById("menu-section")?.scrollIntoView({ behavior: "smooth" })}>Explore the menu &nbsp;&darr;</button>
          </div>
          <div className="hero-visual" role="img" aria-label="Juicy burger and crispy French fries served together on a dark plate">
            {/* eslint-disable-next-line @next/next/no-img-element -- static responsive WebP avoids adding image client JavaScript. */}
            <img className="hero-photo" src="/images/hero-burger-fries-1200.webp" srcSet="/images/hero-burger-fries-828.webp 828w, /images/hero-burger-fries-1200.webp 1200w" sizes="(max-width: 700px) 100vw, (max-width: 900px) 50vw, 620px" width="1400" height="2100" alt="" fetchPriority="high" decoding="async" />
          </div>
        </section>

        <section id="menu-section" className="menu-section">
          <div className="section-head">
            <div>
              <h2 data-reveal="section-heading">Our Menu</h2>
              <p data-reveal="section-description">Fresh picks from our kitchen, made just for you.</p>
            </div>
          </div>
          <div className="grid">
            {loading && <div className="loading" role="status">Loading today&apos;s menu...</div>}
            {!loading && loadError && <div className="empty">We couldn&apos;t load the menu. {loadError}<br /><br />Check that the Apps Script deployment allows access.</div>}
            {!loading && !loadError && items.length === 0 && <div className="empty">No menu items available yet.</div>}
            {!loading && !loadError && items.map((item) => <MenuCard key={itemKey(item)} item={item} onAdd={addToCart} />)}
          </div>
        </section>
      </main>

      <footer className="shell footer">
        <nav className="footer-links" aria-label="Footer navigation">
          <Link className="footer-admin-link" href="/admin/login">LOGIN AS ADMIN</Link>
        </nav>
        <div className="footer-meta">
          <span className="footer-tagline">Made fresh. Made with care. &#10022;</span>
          <span className="footer-copyright">&copy; {new Date().getFullYear()} Galaxy Cafe</span>
        </div>
      </footer>

      {cartOpen && (
        <div className="cart-overlay" onClick={(e) => { if (e.target === e.currentTarget) setCartOpen(false); }}>
          <aside className="cart" aria-label="Your bag" role="dialog" aria-modal="true">
            <div className="cart-head">
              <div><span className="eyebrow">Galaxy Cafe</span><h2>Your bag</h2></div>
              <button className="close" onClick={() => setCartOpen(false)} aria-label="Close bag">&times;</button>
            </div>
            <div>
              {cartLines.length === 0 && <div className="empty">Your bag is waiting for something delicious.</div>}
              {cartLines.map(({ id, q, it }) => {
                const stock = itemStock(it);
                return (
                  <div className="cart-row" key={id}>
                    <div>
                      <strong>{itemName(it)}</strong>
                      <small>{rupees(itemPrice(it))} each</small>
                    </div>
                    <div className="qty">
                      <button aria-label={`Remove one ${itemName(it)}`} onClick={() => changeQty(id, -1)}>&minus;</button>
                      <span>{q}</span>
                      <button aria-label={`Add one ${itemName(it)}`} disabled={q >= stock} onClick={() => changeQty(id, 1)}>+</button>
                    </div>
                  </div>
                );
              })}
            </div>
            {cartLines.length > 0 && (
              <div className="checkout">
                <div className="total"><span>Subtotal</span><span>{rupees(total)}</span></div>
                <button className="btn" onClick={placeOrder} disabled={placing}>{placing ? "Placing order..." : "Place order"}</button>
              </div>
            )}
          </aside>
        </div>
      )}

      {orderConfirmation && (
        <div className="cart-overlay" role="presentation">
          <section className="cart" role="dialog" aria-modal="true" aria-labelledby="order-confirmation-title">
            <div className="cart-head">
              <div><span className="eyebrow">Galaxy Café</span><h2 id="order-confirmation-title">Order placed!</h2></div>
              <button className="close" onClick={() => setOrderConfirmation("")} aria-label="Close confirmation">&times;</button>
            </div>
            <p>Your order has been sent to the café.</p>
            <div className="total"><span>Order ID</span><strong>{orderConfirmation}</strong></div>
            <button className="btn" onClick={() => setOrderConfirmation("")}>Done</button>
          </section>
        </div>
      )}

      <div className="notice-wrap" aria-live="polite">
        {notices.map((n) => <div key={n.id} className={"notice" + (n.error ? " error" : "")}>{n.message}</div>)}
      </div>
      </div>
    </>
  );
}
