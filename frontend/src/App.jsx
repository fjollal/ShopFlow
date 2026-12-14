import React, { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest, API_ORIGIN } from "./api.js";

const CART_KEY = "shopflow-cart";
const TOKEN_KEY = "shopflow-token";
const productPhotos = [
  "photo-1542291026-7eec264c27ff",
  "photo-1523275335684-37898b6baf30",
  "photo-1505740420928-5e560c06d30e",
  "photo-1546868871-7041f2a55e12",
  "photo-1526170375885-4d8ecf77b99f",
  "photo-1496181133206-80ce9b88a853",
  "photo-1529139574466-a303027c1d8b",
  "photo-1526170375885-4d8ecf77b99f",
];

function readStoredCart() {
  try {
    const stored = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function imageFor(product) {
  const image = productPhotos[Math.abs((Number(product.id) || 1) - 1) % productPhotos.length];
  return `https://images.unsplash.com/${image}?auto=format&fit=crop&w=900&q=85`;
}

function money(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value) || 0);
}

function Icon({ name, size = 20 }) {
  const paths = {
    search: <><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></>,
    bag: <><path d="M5 8h14l1 13H4L5 8Z" /><path d="M9 8a3 3 0 0 1 6 0" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    arrow: <><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></>,
    plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
    minus: <path d="M5 12h14" />,
    close: <><path d="m18 6-12 12" /><path d="m6 6 12 12" /></>,
    check: <path d="m5 12 4 4L19 6" />,
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

function App() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("featured");
  const [page, setPage] = useState("shop");
  const [cart, setCart] = useState(readStoredCart);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [notice, setNotice] = useState("");
  const [authMode, setAuthMode] = useState("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [user, setUser] = useState(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    return token ? localStorage.getItem("shopflow-email") : null;
  });

  const loadCatalog = useCallback(async (signal) => {
    setLoading(true);
    setCatalogError("");
    const params = new URLSearchParams();
    if (search.trim()) params.set("name", search.trim());
    if (category) params.set("category_id", category);
    if (minPrice !== "") params.set("min_price", minPrice);
    if (maxPrice !== "") params.set("max_price", maxPrice);
    try {
      const [productList, categoryList] = await Promise.all([
        apiRequest(`/products${params.size ? `?${params}` : ""}`, { signal }),
        apiRequest("/categories", { signal }),
      ]);
      setProducts(productList);
      setCategories(categoryList);
    } catch (error) {
      if (error.name !== "AbortError") setCatalogError(error.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [search, category, minPrice, maxPrice]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => loadCatalog(controller.signal), 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadCatalog]);

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  const sortedProducts = useMemo(() => {
    const items = [...products];
    if (sort === "price-low") items.sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === "price-high") items.sort((a, b) => Number(b.price) - Number(a.price));
    if (sort === "name") items.sort((a, b) => a.name.localeCompare(b.name));
    return items;
  }, [products, sort]);

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const subtotal = cart.reduce((total, item) => total + Number(item.product.price) * item.quantity, 0);

  function addToCart(product, quantity = 1) {
    if (product.stock_quantity < 1) return;
    setCart((current) => {
      const existing = current.find((item) => item.product.id === product.id);
      if (existing) {
        return current.map((item) => item.product.id === product.id
          ? { ...item, quantity: Math.min(item.quantity + quantity, product.stock_quantity) }
          : item);
      }
      return [...current, { product, quantity: Math.min(quantity, product.stock_quantity) }];
    });
    setNotice(`${product.name} added to your bag`);
    window.setTimeout(() => setNotice(""), 2600);
  }

  function updateQuantity(productId, quantity) {
    setCart((current) => current.map((item) => item.product.id === productId
      ? { ...item, quantity: Math.min(Math.max(1, quantity), item.product.stock_quantity) }
      : item));
  }

  function removeFromCart(productId) {
    setCart((current) => current.filter((item) => item.product.id !== productId));
  }

  async function openProduct(product) {
    setSelectedProduct(product);
    setDetailLoading(true);
    setDetailError("");
    setPage("detail");
    try {
      const fullProduct = await apiRequest(`/products/${product.id}`);
      setSelectedProduct(fullProduct);
    } catch (error) {
      setDetailError(error.message);
    } finally {
      setDetailLoading(false);
    }
  }

  async function submitAuth(event) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      if (authMode === "register") {
        await apiRequest("/auth/register", {
          method: "POST",
          body: { email: authEmail, password: authPassword },
        });
        setAuthMode("login");
        setNotice("Account created. Sign in to continue.");
        window.setTimeout(() => setNotice(""), 3000);
      } else {
        const body = new URLSearchParams({ username: authEmail, password: authPassword });
        const tokenData = await apiRequest("/auth/login", {
          method: "POST",
          body,
          form: true,
        });
        localStorage.setItem(TOKEN_KEY, tokenData.access_token);
        localStorage.setItem("shopflow-email", authEmail);
        setUser(authEmail);
        setPage("shop");
      }
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  function signOut() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem("shopflow-email");
    setUser(null);
    setPage("shop");
  }

  const selectedCategory = categories.find((item) => String(item.id) === category)?.name;

  return (
    <div className="app-shell">
      <div className="announcement">
        <span>Thoughtful finds for everyday living</span>
        <span className="announcement-right">Free shipping on orders over $75 <span aria-hidden="true">→</span></span>
      </div>
      <header className="site-header">
        <button className="wordmark" onClick={() => { setPage("shop"); setSelectedProduct(null); }} aria-label="ShopFlow home">
          shop<span>flow</span><i>.</i>
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          <button className={page === "shop" ? "nav-link active" : "nav-link"} onClick={() => { setPage("shop"); setSelectedProduct(null); }}>Shop</button>
          <button className="nav-link" onClick={() => { setPage("shop"); document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" }); }}>New arrivals</button>
          <button className="nav-link" onClick={() => { setPage("shop"); document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" }); }}>Our story</button>
        </nav>
        <div className="header-actions">
          <button className="icon-button account-button" onClick={() => { setPage("auth"); setAuthError(""); }} aria-label={user ? `Signed in as ${user}` : "Sign in"}>
            <Icon name="user" /><span className="account-label">{user ? user.split("@")[0] : "Account"}</span>
          </button>
          {user && <button className="signout-button" onClick={signOut}>Sign out</button>}
          <button className="icon-button bag-button" onClick={() => setPage("cart")} aria-label={`Shopping bag, ${cartCount} items`}>
            <Icon name="bag" /><span className="bag-label">Bag</span><span className="bag-count">{cartCount}</span>
          </button>
        </div>
      </header>

      {page === "shop" && (
        <main>
          <section className="hero">
            <div className="hero-copy">
              <p className="eyebrow"><span className="eyebrow-line" /> A LITTLE MORE YOU</p>
              <h1>Find your kind<br />of <em>everyday.</em></h1>
              <p className="hero-description">Considered pieces, made for the moments that make a life. Discover something lovely.</p>
              <button className="dark-button" onClick={() => document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" })}>
                Explore the collection <span aria-hidden="true">↘</span>
              </button>
              <div className="hero-footnote"><span className="tiny-spark">✳</span> Curated with care, always.</div>
            </div>
            <div className="hero-image">
              <img src="https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=1500&q=90" alt="Soft sunlight on a calm, thoughtfully styled living space" />
              <div className="hero-image-note"><span>THE SLOW LIVING EDIT</span><b>Make room for good things.</b></div>
              <span className="hero-seal">GOOD<br />THINGS<br /><i>inside</i></span>
            </div>
            <div className="hero-index">01 <span /> 03</div>
          </section>

          <section className="trust-row" aria-label="ShopFlow values">
            <span>✳ &nbsp;Thoughtfully selected</span><span>◌ &nbsp;Made to be kept</span><span>↗ &nbsp;A little joy, delivered</span>
          </section>

          <section className="collection-section" id="collection">
            <div className="section-heading">
              <div><p className="eyebrow">THE GOOD STUFF</p><h2>Shop the collection<span>.</span></h2></div>
              <p className="section-caption">A collection of useful things<br />and little reasons to smile.</p>
            </div>
            <div className="catalog-tools">
              <label className="search-field">
                <Icon name="search" size={18} />
                <input aria-label="Search products" placeholder="Search for something..." value={search} onChange={(event) => setSearch(event.target.value)} />
                {search && <button className="clear-search" onClick={() => setSearch("")} aria-label="Clear search"><Icon name="close" size={15} /></button>}
              </label>
              <div className="filter-fields">
                <label className="select-wrap">
                  <span className="sr-only">Filter by category</span>
                  <select value={category} onChange={(event) => setCategory(event.target.value)}>
                    <option value="">All categories</option>
                    {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className="price-input"><span>$</span><input aria-label="Minimum price" type="number" min="0" placeholder="Min" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} /></label>
                <span className="price-dash">—</span>
                <label className="price-input"><span>$</span><input aria-label="Maximum price" type="number" min="0" placeholder="Max" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} /></label>
                <label className="select-wrap sort-select">
                  <span className="sr-only">Sort products</span>
                  <select value={sort} onChange={(event) => setSort(event.target.value)}>
                    <option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name: A to Z</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="results-line">
              <span>{selectedCategory ? selectedCategory : "All the good things"}{search ? ` matching “${search}”` : ""}</span>
              {!loading && <span>{products.length} {products.length === 1 ? "piece" : "pieces"}</span>}
            </div>
            {catalogError ? (
              <div className="state-card error-state"><span className="state-symbol">!</span><h3>We couldn’t load the collection.</h3><p>{catalogError}</p><button className="outline-button" onClick={() => loadCatalog()}>Try again</button><small>API: {API_ORIGIN}</small></div>
            ) : loading ? (
              <div className="loading-grid" aria-label="Loading products">{[0, 1, 2, 3].map((item) => <div className="skeleton-card" key={item}><div /><span /><span /></div>)}</div>
            ) : products.length ? (
              <div className="product-grid">
                {sortedProducts.map((product, index) => {
                  const categoryName = categories.find((item) => item.id === product.category_id)?.name || "Everyday finds";
                  return (
                    <article className="product-card" key={product.id}>
                      <button className="product-image-button" onClick={() => openProduct(product)} aria-label={`View ${product.name}`}>
                        <img src={imageFor(product)} alt={product.name} loading={index > 3 ? "lazy" : "eager"} />
                        {product.stock_quantity === 0 && <span className="sold-out-tag">Sold out</span>}
                        <span className="quick-view">Quick view <span aria-hidden="true">↗</span></span>
                      </button>
                      <div className="product-info">
                        <div><p className="product-category">{categoryName}</p><button className="product-name" onClick={() => openProduct(product)}>{product.name}</button></div>
                        <strong>{money(product.price)}</strong>
                      </div>
                      <button className="quick-add" onClick={() => addToCart(product)} disabled={product.stock_quantity === 0}>
                        {product.stock_quantity === 0 ? "Currently unavailable" : "Add to bag"} <Icon name="plus" size={16} />
                      </button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="state-card empty-state"><span className="empty-flower">✳</span><h3>Nothing on this shelf just yet.</h3><p>Try adjusting your search or filters to find your next favorite.</p><button className="outline-button" onClick={() => { setSearch(""); setCategory(""); setMinPrice(""); setMaxPrice(""); }}>Clear all filters</button></div>
            )}
          </section>
          <section className="newsletter">
            <span className="newsletter-mark">✳</span><div><p className="eyebrow">A NOTE FROM US</p><h2>A little good goes a long way.</h2><p>Create an account and find your next everyday favorite.</p></div><button onClick={() => { setPage("auth"); setAuthMode("register"); }}>Create an account <span aria-hidden="true">↗</span></button>
          </section>
        </main>
      )}

      {page === "detail" && selectedProduct && (
        <main className="detail-page">
          <button className="back-link" onClick={() => setPage("shop")}><Icon name="arrow" size={17} /> Back to the collection</button>
          {detailError && <p className="inline-error">{detailError}</p>}
          <div className="detail-layout">
            <div className="detail-image"><img src={imageFor(selectedProduct)} alt={selectedProduct.name} /></div>
            <div className="detail-copy">
              <p className="eyebrow">{categories.find((item) => item.id === selectedProduct.category_id)?.name || "A SHOPFLOW FIND"}</p>
              <h1>{selectedProduct.name}</h1>
              <p className="detail-price">{money(selectedProduct.price)}</p>
              <div className="detail-rule" />
              <h2>A good thing to have.</h2>
              <p className="detail-description">{selectedProduct.description || "A thoughtfully chosen everyday essential. Simple, useful, and made to bring a little more joy to your day."}</p>
              <p className={selectedProduct.stock_quantity > 0 ? "stock-status" : "stock-status out-of-stock"}>
                <span /> {detailLoading ? "Checking availability..." : selectedProduct.stock_quantity > 0 ? `${selectedProduct.stock_quantity} in stock and ready to ship` : "Currently out of stock"}
              </p>
              <button className="dark-button detail-add" onClick={() => addToCart(selectedProduct)} disabled={detailLoading || selectedProduct.stock_quantity < 1}>Add to bag <span>{money(selectedProduct.price)}</span></button>
              <div className="detail-promise"><span>✳</span> Thoughtfully selected. Made to be kept.</div>
            </div>
          </div>
        </main>
      )}

      {page === "cart" && (
        <main className="cart-page">
          <button className="back-link" onClick={() => setPage("shop")}><Icon name="arrow" size={17} /> Keep exploring</button>
          <div className="cart-heading"><div><p className="eyebrow">YOUR GOOD THINGS</p><h1>Your bag<span>.</span></h1></div><span>{cartCount} {cartCount === 1 ? "item" : "items"}</span></div>
          {cart.length === 0 ? (
            <div className="state-card empty-cart"><span className="empty-flower">✳</span><h3>Your bag is taking a little breather.</h3><p>There are plenty of good things waiting to come home with you.</p><button className="dark-button" onClick={() => setPage("shop")}>Find something lovely <span>↗</span></button></div>
          ) : (
            <div className="cart-layout">
              <div className="cart-items">
                <div className="cart-table-head"><span>ITEM</span><span>QUANTITY</span><span>SUBTOTAL</span></div>
                {cart.map(({ product, quantity }) => (
                  <article className="cart-item" key={product.id}>
                    <button className="cart-product-image" onClick={() => openProduct(product)}><img src={imageFor(product)} alt="" /></button>
                    <div className="cart-product-detail"><p className="product-category">{categories.find((item) => item.id === product.category_id)?.name || "Everyday finds"}</p><button className="product-name" onClick={() => openProduct(product)}>{product.name}</button><span>{money(product.price)} each</span><button className="remove-link" onClick={() => removeFromCart(product.id)}>Remove</button></div>
                    <div className="quantity-control">
                      <button onClick={() => quantity === 1 ? removeFromCart(product.id) : updateQuantity(product.id, quantity - 1)} aria-label={`Decrease ${product.name} quantity`}><Icon name="minus" size={14} /></button>
                      <span>{quantity}</span>
                      <button onClick={() => updateQuantity(product.id, quantity + 1)} disabled={quantity >= product.stock_quantity} aria-label={`Increase ${product.name} quantity`}><Icon name="plus" size={14} /></button>
                    </div>
                    <strong className="cart-line-total">{money(Number(product.price) * quantity)}</strong>
                  </article>
                ))}
              </div>
              <aside className="order-summary">
                <p className="eyebrow">A LITTLE RECAP</p><h2>Order summary</h2>
                <div className="summary-row"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
                <div className="summary-row"><span>Shipping</span><span>{subtotal >= 75 ? "On us" : "Calculated at checkout"}</span></div>
                {subtotal < 75 && <p className="shipping-note">You’re {money(75 - subtotal)} away from free shipping.</p>}
                <div className="summary-total"><span>Total</span><strong>{money(subtotal)}</strong></div>
                <button className="dark-button checkout-button" disabled>Checkout <span>Coming soon</span></button>
                <p className="checkout-note">Secure checkout is coming soon. Your bag is saved on this device.</p>
              </aside>
            </div>
          )}
        </main>
      )}

      {page === "auth" && (
        <main className="auth-page">
          <div className="auth-image">
            <img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=85" alt="A warmly lit independent shop" />
            <div><span>THE SHOPFLOW WAY</span><p>Good things<br />find their way<br /><em>to you.</em></p></div>
          </div>
          <div className="auth-panel">
            <button className="back-link" onClick={() => setPage("shop")}><Icon name="arrow" size={17} /> Back to the shop</button>
            <div className="auth-form-wrap">
              <p className="eyebrow">{authMode === "login" ? "WELCOME BACK" : "COME ON IN"}</p>
              <h1>{authMode === "login" ? "Hello again." : "Make yourself at home."}</h1>
              <p className="auth-intro">{authMode === "login" ? "Sign in to pick up right where you left off." : "Create an account for a little more ShopFlow in your life."}</p>
              <form className="auth-form" onSubmit={submitAuth}>
                <label>Email address<input type="email" autoComplete="email" required value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" /></label>
                <label>Password<input type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} required minLength={authMode === "register" ? 12 : 1} maxLength="72" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder={authMode === "register" ? "At least 12 characters" : "Your password"} /></label>
                {authError && <p className="form-error" role="alert">{authError}</p>}
                <button className="dark-button auth-submit" disabled={authBusy}>{authBusy ? "One moment..." : authMode === "login" ? "Sign in" : "Create account"} <span>↗</span></button>
              </form>
              <p className="auth-switch">{authMode === "login" ? "New around here?" : "Already have an account?"} <button onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setAuthError(""); }}>{authMode === "login" ? "Create an account" : "Sign in"}</button></p>
            </div>
          </div>
        </main>
      )}

      <footer className="site-footer"><button className="wordmark footer-mark" onClick={() => setPage("shop")}>shop<span>flow</span><i>.</i></button><span>Good things, flowing. © {new Date().getFullYear()} ShopFlow</span><span>Made for the everyday.</span></footer>
      {notice && <div className="toast" role="status"><span className="toast-check"><Icon name="check" size={15} /></span>{notice}<button onClick={() => setPage("cart")}>View bag</button></div>}
    </div>
  );
}

export default App;
