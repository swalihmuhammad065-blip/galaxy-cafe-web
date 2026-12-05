"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getData, postData, itemName, itemKey, itemId, itemPrice, itemStock, categoryKey, rupees } from "@/lib/api";
const CATEGORIES = ["All", "Meals", "Drinks", "Snacks", "Desserts"];
function photo(name, category) {
  const text = `${name || ""} ${category || ""}`.toLowerCase();
  const picks = [
    [/coffee|latte|tea|juice|drink|beverage|smoothie|mojito|shake|soda|cold/, "photo-1513558161293-cdaf765ed2fd"],
    [/pizza/, "photo-1565299624946-b28f40a0ae38"],
    [/burger/, "photo-1568901346375-23c9450c58cd"],
    [/sandwich|wrap|shawarma|sub/, "photo-1528735602780-2552fd46c7af"],
    [/cake|dessert|sweet|ice.?cream|pastry|brownie/, "photo-1578985545062-69928b1d9587"],
    [/salad|veggie/, "photo-1512621776951-a57141f2eefd"],
    [/fries|snack|chips|nugget/, "photo-1573080496219-bb080dd4f877"],
    [/chicken|grill|bbq/, "photo-1598515214211-89d3c73ae83b"],
  ];
  const id = (picks.find(([p]) => p.test(text)) || [])[1] || "photo-1547592180-85f173990554";
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1000&q=80`;
}
function normalizeImage(item) {
  const raw = String(item?.imgURL ?? item?.image ?? "").trim();
  if (!raw) return photo(itemName(item), item?.category);
  try { const u = new URL(raw); if (!["http:", "https:"].includes(u.protocol)) return photo(itemName(item), item?.category);
    if (u.hostname.includes("drive.google.com")) { const id = (u.pathname.match(/\/file\/d\/([^/]+)/) || [])[1] || u.searchParams.get("id"); if (id) return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1200`; }
    return raw;
  } catch { return photo(itemName(item), item?.category); }
}
export default function MenuApp() {
  const [items, setItems] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [category, setCategory] = useState("All"); const [cart, setCart] = useState({}); const [cartOpen, setCartOpen] = useState(false);
  const [placing, setPlacing] = useState(false); const [notice, setNotice] = useState(null);
  const [orderConfirmation, setOrderConfirmation] = useState("");
  const [query, setQuery] = useState(""); const [searchOpen, setSearchOpen] = useState(false);
  function toast(message, type = "ok") { setNotice({ message, type }); window.clearTimeout(toast._t); toast._t = window.setTimeout(() => setNotice(null), 3200); }
  async function loadMenu() { setLoading(true); setError(""); try { const data = await getData("items"); setItems(Array.isArray(data) ? data : []); } catch (e) { setError(e.message || "Could not load menu."); } finally { setLoading(false); } }
  useEffect(() => { loadMenu(); }, []);
  const shown = useMemo(() => items.filter((i) => { const matchCat = category === "All" || categoryKey(i.category || i.name) === category; const q = query.trim().toLowerCase(); const matchQ = !q || itemName(i).toLowerCase().includes(q) || String(i.description || "").toLowerCase().includes(q); return matchCat && matchQ; }), [items, category, query]);
  const cartLines = useMemo(() => Object.entries(cart).map(([key, quantity]) => { const item = items.find((i) => itemKey(i) === key); if (!item) return null; return { key, item, quantity, lineTotal: itemPrice(item) * quantity }; }).filter(Boolean), [cart, items]);
  const count = cartLines.reduce((s, l) => s + l.quantity, 0); const total = cartLines.reduce((s, l) => s + l.lineTotal, 0);
  function add(item) { const key = itemKey(item); const stock = itemStock(item); const current = cart[key] || 0; if (current >= stock) { toast(`Only ${stock} available for ${itemName(item)}.`, "error"); return; } setCart((c) => ({ ...c, [key]: current + 1 })); toast(`${itemName(item)} added to your bag`); }
  function changeQty(key, delta) { setCart((c) => { const item = items.find((i) => itemKey(i) === key); const next = (c[key] || 0) + delta; if (next <= 0) { const n = { ...c }; delete n[key]; return n; } if (item && next > itemStock(item)) { toast(`Only ${itemStock(item)} available.`, "error"); return c; } return { ...c, [key]: next }; }); }
  async function placeOrder() {
    if (!cartLines.length || placing) return;
    setPlacing(true);
    try {
      const fresh = await getData("items"); const freshItems = Array.isArray(fresh) ? fresh : []; setItems(freshItems);
      const nextCart = { ...cart }; let changed = false;
      for (const [key, qty] of Object.entries(nextCart)) { const it = freshItems.find((i) => itemKey(i) === key); const available = it ? itemStock(it) : 0; if (!it || qty > available) { changed = true; if (it && available > 0) nextCart[key] = available; else delete nextCart[key]; } }
      if (changed) { setCart(nextCart); toast("Stock changed. Please review your bag.", "error"); return; }
      const lines = Object.entries(nextCart).map(([key, quantity]) => { const it = freshItems.find((i) => itemKey(i) === key); return { item_id: itemId(it) || key, product_id: itemId(it) || key, name: itemName(it), product_name: itemName(it), price: itemPrice(it), quantity }; });
      const orderTotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
      const generatedId = `GC-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const result = await postData({ action: "addOrder", order_id: generatedId, items: lines, total: orderTotal, total_amount: orderTotal });
      const confirmedId = result.order_id ?? result.orderId ?? result.id ?? generatedId;
      setCart({}); setCartOpen(false); setOrderConfirmation(String(confirmedId)); loadMenu().catch(() => {});
    } catch (e) { toast(`Could not place order: ${e.message}`, "error"); } finally { setPlacing(false); }
  }
  function scrollTo(id) { document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  return (<>
    <header className="shell topbar">
      <Link className="brand" href="/"><span className="brand-mark">&#10022;</span><span><span className="brand-name">Galaxy Café</span><small>fresh &amp; flavorful</small></span></Link>
      <nav className="nav" aria-label="Main navigation">
        <a className="nav-link active" href="#home" onClick={(e)=>{e.preventDefault();scrollTo('home');}}>Home</a>
        <a className="nav-link" href="#menu-section" onClick={(e)=>{e.preventDefault();scrollTo('menu-section');}}>Menu</a>
        <a className="nav-link" href="#about" onClick={(e)=>{e.preventDefault();scrollTo('about');}}>About</a>
        <a className="nav-link" href="#offers" onClick={(e)=>{e.preventDefault();scrollTo('offers');}}>Offers</a>
        <a className="nav-link" href="#contact" onClick={(e)=>{e.preventDefault();scrollTo('contact');}}>Contact</a>
        <div className="nav-actions">
          <button className="icon-btn" aria-label="Search menu" onClick={()=>{ setSearchOpen(v=>!v); setTimeout(()=>document.getElementById('menu-search')?.focus(),60); }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>
          <button className="icon-btn" aria-label={`Open cart, ${count} items`} onClick={() => setCartOpen(true)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 8V6a6 6 0 1 1 12 0v2"/><path d="M3 8h18l-1 13H4L3 8Z"/></svg></button>
          <button className="cart-pill" onClick={() => scrollTo('menu-section')}><span>Order Now</span>{count > 0 && <span className="cart-count">{count}</span>}</button>
        </div>
      </nav>
    </header>

    <main className="shell" id="home">
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Welcome to Galaxy Café</span>
          <h1>Galaxy <span className="accent">Café</span></h1>
          <p>Where every bite feels like a little escape. Freshly crafted burgers, crispy sides, and signature drinks made with passion and served with warmth.</p>
          <div className="hero-inline-food">
            <img src="/images/hero-dish.jpg" alt="Fresh signature cafe dish" />
            <div><strong>Chef&apos;s fresh pick</strong><span>Colorful, wholesome, and made to order</span></div>
          </div>
          <div className="hero-actions">
            <button className="cta" onClick={() => scrollTo('menu-section')}>Explore Menu</button>
            <button className="cta secondary" onClick={() => scrollTo('about')}><span className="play-icon">&#9654;</span>Watch Our Story</button>
          </div>
          <div className="hero-note"><span>&#10022;</span> Made fresh, served with care</div>
          <div className="hero-stats">
            <div className="stat-mini"><strong>100%</strong><span>Fresh Taste</span></div>
            <div className="stat-mini"><strong>Fast</strong><span>Made to Order</span></div>
            <div className="stat-mini"><strong>Love</strong><span>In Every Bite</span></div>
          </div>
        </div>
        <div className="hero-visual">
          <div className="glow"></div>
          <div className="ring"></div>
          <div className="ring r2"></div>
          <div className="hero-photo-wrap">
            <img className="hero-photo" src="/images/hero-burger-fries.jpg" alt="Juicy chicken burger with golden crispy fries on a premium serving plate" />
          </div>
          <div className="floating-card fresh">
            <strong>Fresh &amp; Crispy</strong>
            <span>Crafted with quality ingredients</span>
          </div>
        </div>
      </section>

      <section className="feature-band" id="offers">
        <div className="feature-panel">
          <span className="tag">Special Offer</span>
          <h3>Fresh flavors, made for your mood.</h3>
          <p>From juicy burgers to chilled drinks, explore our favorites crafted to make every visit feel special.</p>
        </div>
        <div className="feature-panel">
          <span className="tag">Galaxy Café</span>
          <h3>A cozy place for good food.</h3>
          <p>Relax, unwind, and enjoy delicious moments with food that looks as good as it tastes.</p>
        </div>
      </section>

      <section id="menu-section" className="section">
        <div className="section-head">
          <div>
            <span className="section-kicker">Our Menu</span>
            <h2>Discover our favorites</h2>
            <p>Fresh picks from our kitchen, made just for you. Choose a category and add your favorites to the bag.</p>
          </div>
        </div>
        {searchOpen && <div style={{marginBottom:16}}><input id="menu-search" className="field" style={{width:'100%',maxWidth:420}} placeholder="Search menu..." value={query} onChange={(e)=>setQuery(e.target.value)} /></div>}
        <div className="filters">{CATEGORIES.map((c) => <button key={c} className={`filter ${category === c ? "active" : ""}`} onClick={() => setCategory(c)}>{c}</button>)}</div>
        {loading && <div className="loading">Loading today&apos;s menu...</div>}
        {!loading && error && <div className="empty">Could not load the menu. {error}<br /><br /><button className="btn light" onClick={loadMenu}>Try again</button></div>}
        {!loading && !error && <div className="grid">{shown.length ? shown.map((item) => { const key = itemKey(item); const stock = itemStock(item); const tag = categoryKey(item.category || item.name); const src = normalizeImage(item); return (
          <article className="card" key={key}>
            <div className="food-art"><img src={src} alt={itemName(item)} loading="lazy" onError={(e) => { e.currentTarget.src = photo(itemName(item), item?.category); }} /><span className="food-tag">{tag}</span></div>
            <div className="card-body">
              <div className="card-title"><h3>{itemName(item)}</h3><span className="price">{rupees(itemPrice(item))}</span></div>
              <p>{item.description || "Freshly prepared in our kitchen, just the way you like it."}</p>
              <div className="card-foot"><span className="stock">{stock > 0 ? `${stock} available` : "Sold out"}</span><button className="add" disabled={stock <= 0} onClick={() => add(item)}>Add +</button></div>
            </div>
          </article>); }) : <div className="empty">No menu items found.</div>}</div>}
      </section>

      <section className="feature-band" id="about">
        <div className="feature-panel">
          <span className="tag">Our Story</span>
          <h3>Good food, good mood, great moments.</h3>
          <p>Galaxy Café is built around simple joys: fresh ingredients, comforting flavors, and a welcoming space where every order is made with care.</p>
        </div>
        <div className="feature-panel">
          <span className="tag">Why Choose Us</span>
          <h3>Quality you can taste.</h3>
          <p>We focus on fresh preparation, beautiful presentation, and the kind of flavors that keep you coming back.</p>
        </div>
      </section>
    </main>
    <footer className="shell footer" id="contact">
      <div className="footer-grid">
        <div className="footer-brand">
          <div className="brand" style={{marginBottom:6}}><span className="brand-mark">&#10022;</span><span><span className="brand-name" style={{fontSize:28}}>Galaxy Café</span></span></div>
          <p>Fresh flavors, cozy vibes, and delicious moments made with care every day.</p>
        </div>
        <div><h4>Quick Links</h4><p><a href="#home" onClick={(e)=>{e.preventDefault();scrollTo('home');}}>Home</a></p><p><a href="#menu-section" onClick={(e)=>{e.preventDefault();scrollTo('menu-section');}}>Menu</a></p><p><a href="#about" onClick={(e)=>{e.preventDefault();scrollTo('about');}}>About</a></p><p><a href="#offers" onClick={(e)=>{e.preventDefault();scrollTo('offers');}}>Offers</a></p></div>
        <div><h4>Visit Us</h4><p>Galaxy Café<br/>Open daily<br/>Fresh food &amp; drinks</p></div>
        <div><h4>Contact</h4><p>Phone: +91 00000 00000<br/>Email: hello@galaxycafe.com</p><p style={{marginTop:10}}><Link href="/admin" style={{color:'#c8e86a'}}>Admin</Link></p></div>
      </div>
      <div className="footer-bottom"><span>&copy; {new Date().getFullYear()} Galaxy Café. All rights reserved.</span><span>Made fresh. Made with care.</span></div>
    </footer>

    {cartOpen && <div className="cart-overlay" onClick={(e) => { if (e.target === e.currentTarget) setCartOpen(false); }}>
      <aside className="cart" aria-label="Your bag" role="dialog" aria-modal="true">
        <div className="cart-head"><div><span className="eyebrow">Galaxy Café</span><h2>Your bag</h2></div><button className="close" onClick={() => setCartOpen(false)} aria-label="Close bag">&times;</button></div>
        <div>{cartLines.length ? cartLines.map(({ key, item, quantity }) => (<div className="cart-row" key={key}><div><strong>{itemName(item)}</strong><small>{rupees(itemPrice(item))} each</small></div><div className="qty"><button aria-label={`Remove one ${itemName(item)}`} onClick={() => changeQty(key, -1)}>&minus;</button><span>{quantity}</span><button aria-label={`Add one ${itemName(item)}`} onClick={() => changeQty(key, 1)} disabled={quantity >= itemStock(item)}>+</button></div></div>)) : <div className="empty">Your bag is waiting for something delicious.</div>}</div>
        {cartLines.length > 0 && <div className="checkout"><div className="total"><span>Subtotal</span><span>{rupees(total)}</span></div><button className="btn" onClick={placeOrder} disabled={placing}>{placing ? "Placing order..." : "Place order"}</button></div>}
      </aside>
    </div>}
    {orderConfirmation && <div className="cart-overlay" role="presentation"><section className="cart" role="dialog" aria-modal="true" aria-labelledby="order-confirmation-title"><div className="cart-head"><div><span className="eyebrow">Galaxy Café</span><h2 id="order-confirmation-title">Order placed!</h2></div><button className="close" onClick={() => setOrderConfirmation("")} aria-label="Close confirmation">&times;</button></div><p>Your order has been sent to the café.</p><div className="total"><span>Order ID</span><strong>{orderConfirmation}</strong></div><button className="btn" onClick={() => setOrderConfirmation("")}>Done</button></section></div>}
    {notice && <div className="notice-wrap"><div className={`notice ${notice.type === "error" ? "error" : ""}`}>{notice.message}</div></div>}
  </>);
}



