// Craftora — front-end app logic. Talks to the real backend via api.js (see /backend).

const state = {
  route: "signin",
  params: {},
  user: null,            // { id, name, role }
  token: null,
  cart: [],               // [{ productId, qty }]
  products: [],           // cache from GET /api/products
  productMap: {},
  orders: [],             // cache from GET /api/orders (role-filtered)
  sellerOrders: [],       // seller's full order history (used for New Orders + Sales this week)
  myOrdersTab: "active",
  searchQuery: "",
  address: DEFAULT_ADDRESS,
  signupRole: "buyer",
  fetchState: {},          // routeKey -> 'loading' | 'error' | 'default' (from real fetches)
  override: {}             // routeKey -> null | 'loading' | 'error' | 'empty' (manual demo toggle)
};

function navigate(route, params = {}) {
  state.route = route;
  state.params = params;
  render();
  window.scrollTo(0, 0);
  const loader = LOADERS[route];
  if (loader) loader();
}

function simState(key) {
  const ov = state.override[key];
  if (ov && ov !== "auto") return ov;
  return state.fetchState[key] || "default";
}
function setOverride(key, value) {
  state.override[key] = value;
  render();
}

function getProduct(id) {
  return state.productMap[id];
}
function cartTotal() {
  return state.cart.reduce((sum, c) => sum + (getProduct(c.productId)?.price || 0) * c.qty, 0);
}

function addToCart(productId, qty = 1) {
  const existing = state.cart.find(c => c.productId === productId);
  if (existing) existing.qty += qty;
  else state.cart.push({ productId, qty });
}
function removeFromCart(productId) {
  state.cart = state.cart.filter(c => c.productId !== productId);
  render();
  showToast("Item removed.");
}
function changeQty(productId, delta) {
  const c = state.cart.find(x => x.productId === productId);
  if (!c) return;
  c.qty = Math.max(1, c.qty + delta);
  render();
}

let toastTimeout;
function showToast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.style.display = "flex";
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { el.style.display = "none"; }, 3500);
}

// ---------------------------------------------------------------------------
// Data loaders — each sets fetchState to 'loading' then 'default'/'error'
// based on what the backend actually returns, so the Loading/Error states
// shown on screen reflect real backend behaviour (stop the server to demo
// the Error state for real, or use the dev dropdown to force it).
// ---------------------------------------------------------------------------

async function loadProducts(key, params = {}) {
  state.fetchState[key] = "loading";
  render();
  try {
    const products = await api.getProducts(params);
    state.products = products;
    products.forEach(p => { state.productMap[p.id] = p; });
    state.fetchState[key] = "default";
  } catch (e) {
    state.fetchState[key] = "error";
  }
  render();
}

async function loadOrders(key, params = {}) {
  if (!state.token) { state.fetchState[key] = "default"; state.orders = []; render(); return; }
  state.fetchState[key] = "loading";
  render();
  try {
    state.orders = await api.getOrders(state.token, params);
    state.fetchState[key] = "default";
  } catch (e) {
    state.fetchState[key] = "error";
  }
  render();
}

async function loadSellerOrders() {
  if (!state.token) return;
  state.fetchState["sellerhome"] = "loading";
  render();
  try {
    // Fetch ALL of this seller's orders (not just pending ones) so we can
    // compute both the "New Orders" list and the running sales total from
    // the same source of truth.
    state.sellerOrders = await api.getOrders(state.token, {});
    state.fetchState["sellerhome"] = "default";
  } catch (e) {
    state.fetchState["sellerhome"] = "error";
  }
  render();
}

function sellerNewOrders() {
  return state.sellerOrders.filter(o => o.status === "Order Placed");
}

function sellerSalesThisWeek() {
  const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  return state.sellerOrders
    .filter(o => o.status !== "Order Placed" && o.status !== "Rejected")
    .filter(o => new Date(o.date).getTime() >= weekAgoMs)
    .reduce((sum, o) => sum + o.total, 0);
}

const LOADERS = {
  home: () => loadProducts("home"),
  search: () => loadProducts("search", state.params.category ? { category: state.params.category } : {}),
  myorders: () => loadOrders("myorders"),
  trackorder: () => loadOrders("trackorder"),
  sellerhome: () => loadSellerOrders(),
  sellerproducts: () => loadProducts("sellerproducts", { sellerId: state.user?.id })
};

// ---------------------------------------------------------------------------
// Shared UI pieces
// ---------------------------------------------------------------------------

function devBar(routeKey, options) {
  const current = state.override[routeKey] || "auto";
  const opts = options.map(o => `<option value="${o}" ${current === o ? "selected" : ""}>${o === "auto" ? "Live (auto)" : "Force " + o}</option>`).join("");
  return `<div class="dev-bar">Demo state:
    <select onchange="setOverride('${routeKey}', this.value)">${opts}</select>
  </div>`;
}

function logoMark(size) {
  return `<img src="assets/logo.svg" alt="Craftora" style="width:${size}px;height:${size}px;display:block">`;
}

function topBar({ title, back, icons = true, logo = false }) {
  return `<div class="top-bar">
    ${back ? `<button class="back-btn" onclick="navigateBack()">&#8592;</button>`
      : (logo ? `<div style="display:flex;align-items:center;gap:8px">${logoMark(28)}<span class="logo-wordmark">Craftora</span></div>` : "<span></span>")}
    ${title ? `<h1>${title}</h1>` : ""}
    ${icons ? `<div class="icons"><span title="Notifications">&#128276;</span><span title="Messages">&#128172;</span></div>` : "<span></span>"}
  </div>`;
}

function navigateBack() {
  const map = {
    search: "home", product: "search", cart: "product", checkout: "cart",
    myorders: state.user?.role === "seller" ? "sellerhome" : "home",
    trackorder: "myorders", addproduct: "sellerproducts", publishsuccess: "sellerproducts"
  };
  navigate(map[state.route] || "home");
}

function bottomNavBuyer(active) {
  const items = [
    { key: "home", icon: "&#127968;", label: "Home" },
    { key: "search", icon: "&#128269;", label: "Search" },
    { key: "cart", icon: "&#128722;", label: "Cart" },
    { key: "myorders", icon: "&#128230;", label: "Orders" },
    { key: "account", icon: "&#128100;", label: "Account" }
  ];
  return `<div class="bottom-nav">${items.map(i => `
    <button class="nav-item ${active === i.key ? "active" : ""}" onclick="navigate('${i.key === "account" ? "signin" : i.key}')">
      <span class="nav-icon">${i.icon}</span><span class="nav-label">${i.label}</span>
    </button>`).join("")}</div>`;
}

function bottomNavSeller(active) {
  const items = [
    { key: "sellerhome", icon: "&#128230;", label: "Orders & Sales" },
    { key: "sellerproducts", icon: "&#128188;", label: "Products" },
    { key: "account", icon: "&#128100;", label: "Account" }
  ];
  return `<div class="bottom-nav">${items.map(i => `
    <button class="nav-item ${active === i.key ? "active" : ""}" onclick="navigate('${i.key === "account" ? "signin" : i.key}')">
      <span class="nav-icon">${i.icon}</span><span class="nav-label">${i.label}</span>
    </button>`).join("")}</div>`;
}

function errorBlock(heading, sub, retryKey, retryFn) {
  return `<div class="state-block">
    <div class="state-icon error">&#10006;</div>
    <p class="state-heading">${heading}</p>
    <p class="state-sub">${sub}</p>
    <button class="btn btn-primary" style="width:160px;margin:0 auto" onclick="${retryFn}">Try Again</button>
  </div>`;
}

function emptyBlock(icon, heading, sub, ctaLabel, ctaRoute) {
  return `<div class="state-block">
    <div class="state-icon empty">${icon}</div>
    <p class="state-heading">${heading}</p>
    <p class="state-sub">${sub}</p>
    ${ctaLabel ? `<button class="btn btn-primary" style="width:180px;margin:0 auto" onclick="navigate('${ctaRoute}')">${ctaLabel}</button>` : ""}
  </div>`;
}

function skeletonRows(n, withThumb = true) {
  let out = "";
  for (let i = 0; i < n; i++) {
    out += `<div class="list-row">
      ${withThumb ? `<div class="skeleton sk-thumb"></div>` : ""}
      <div style="flex:1">
        <div class="skeleton sk-line" style="width:70%"></div>
        <div class="skeleton sk-line" style="width:40%"></div>
      </div>
    </div>`;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Auth screens
// ---------------------------------------------------------------------------

function screenSignIn() {
  const err = state.authError ? `<p class="field-error-msg" style="text-align:center;margin-bottom:12px">${state.authError}</p>` : "";
  return `
  <div class="auth-wrap">
    ${logoMark(72)}
    <div class="logo-wordmark" style="font-size:28px;margin-top:8px">Craftora</div>
    <p style="color:var(--muted);margin-top:4px">Handmade, with heart</p>
    <h2 style="margin:24px 0 20px">Welcome back</h2>
  </div>
  <div class="p-16">
    ${err}
    <div class="field-group">
      <label class="field-label">Phone number or email</label>
      <input class="field-input" id="signin-id" placeholder="03001234567">
    </div>
    <div class="field-group">
      <label class="field-label">Password</label>
      <input class="field-input" type="password" id="signin-pass" placeholder="Enter your password">
    </div>
    <div style="text-align:right;margin:-8px 0 24px">
      <span class="link-text" style="font-size:13px">Forgot password?</span>
    </div>
    <button class="btn btn-primary" onclick="doSignIn()">Log in</button>
    <p style="text-align:center;margin-top:20px;font-size:14px;color:var(--muted)">
      Don't have an account? <span class="link-text" onclick="navigate('signup')">Sign up</span>
    </p>
    <p style="text-align:center;margin-top:12px;font-size:13px;color:var(--muted)">
      Demo shortcut: <span class="link-text" onclick="quickLogin('buyer')">Continue as buyer</span> ·
      <span class="link-text" onclick="quickLogin('seller')">Continue as seller</span>
    </p>
  </div>`;
}

async function doSignIn() {
  const contact = document.getElementById("signin-id").value.trim();
  const password = document.getElementById("signin-pass").value;
  if (!contact || !password) { state.authError = "Enter your phone/email and password."; render(); return; }
  try {
    const { token, user } = await api.login(contact, password);
    state.token = token; state.user = user; state.authError = null;
    navigate(user.role === "seller" ? "sellerhome" : "home");
  } catch (e) {
    state.authError = e.message;
    render();
  }
}

async function quickLogin(role) {
  try {
    const { token, user } = await api.demoLogin(role);
    state.token = token; state.user = user; state.authError = null;
    navigate(role === "seller" ? "sellerhome" : "home");
  } catch (e) {
    state.authError = e.message;
    render();
  }
}

function screenSignUp() {
  const err = state.authError ? `<p class="field-error-msg" style="text-align:center;margin-bottom:12px">${state.authError}</p>` : "";
  return `
  <div class="auth-wrap" style="padding-top:24px">
    ${logoMark(56)}
    <div class="logo-wordmark" style="font-size:22px;margin-top:8px">Craftora</div>
    <h2 style="margin:20px 0 20px">Create your account</h2>
  </div>
  <div class="p-16">
    ${err}
    <div class="field-group">
      <label class="field-label">Full name</label>
      <input class="field-input" id="su-name" placeholder="Your name">
    </div>
    <div class="field-group">
      <label class="field-label">Phone number or email</label>
      <input class="field-input" id="su-id" placeholder="03001234567">
    </div>
    <div class="field-group">
      <label class="field-label">Password</label>
      <input class="field-input" type="password" id="su-pass" placeholder="At least 6 characters">
    </div>
    <div class="field-group">
      <label class="field-label">I am a:</label>
      <div class="toggle-group">
        <button class="toggle-pill ${state.signupRole === "buyer" ? "selected" : ""}" onclick="setSignupRole('buyer')">Buyer</button>
        <button class="toggle-pill ${state.signupRole === "seller" ? "selected" : ""}" onclick="setSignupRole('seller')">Seller</button>
      </div>
    </div>
    <button class="btn btn-primary mt-16" onclick="doSignUp()">Sign up</button>
    <p style="text-align:center;margin-top:20px;font-size:14px;color:var(--muted)">
      Already have an account? <span class="link-text" onclick="navigate('signin')">Log in</span>
    </p>
  </div>`;
}
function setSignupRole(role) { state.signupRole = role; render(); }

async function doSignUp() {
  const name = document.getElementById("su-name").value.trim();
  const contact = document.getElementById("su-id").value.trim();
  const password = document.getElementById("su-pass").value;
  try {
    const { token, user } = await api.signup(name, contact, password, state.signupRole);
    state.token = token; state.user = user; state.authError = null;
    navigate(user.role === "seller" ? "sellerhome" : "home");
  } catch (e) {
    state.authError = e.message;
    render();
  }
}

// ---------------------------------------------------------------------------
// Buyer screens
// ---------------------------------------------------------------------------

function screenHome() {
  const key = "home";
  let body = "";
  if (simState(key) === "loading") {
    body = `<div class="hero-banner skeleton" style="background:none"></div>` + skeletonRows(4, true);
  } else if (simState(key) === "error") {
    body = errorBlock("Couldn't load your feed", "Check your connection and try again.", key, "loadProducts('home')");
  } else {
    body = `
    <div class="p-16">
      <div class="search-bar" onclick="navigate('search')">
        <span>&#128269;</span><input placeholder="Search handmade products..." readonly>
      </div>
    </div>
    <div class="hero-banner">Featured sellers this week</div>
    <div class="section-label" style="margin-top:0">Categories</div>
    <div class="p-16">
      ${CATEGORIES.map(c => `
        <div class="category-row" onclick="navigate('search', {category:'${c.id}'})">
          <div class="category-icon">${c.icon}</div>
          <span style="font-weight:500">${c.name}</span>
          <span class="chevron">&#8250;</span>
        </div>`).join("")}
    </div>`;
  }
  return topBar({ logo: true }) + devBar(key, ["auto", "loading", "error"]) + body + bottomNavBuyer("home");
}

function screenSearch() {
  const key = "search";
  let results = state.products;
  if (state.searchQuery) results = results.filter(p => p.name.toLowerCase().includes(state.searchQuery.toLowerCase()));

  let body = "";
  if (simState(key) === "loading") {
    body = `<div class="product-grid p-16">${Array(4).fill(0).map(() => `
      <div class="product-card"><div class="skeleton" style="aspect-ratio:1"></div>
      <div class="product-info"><div class="skeleton sk-line"></div><div class="skeleton sk-line" style="width:60%"></div></div></div>`).join("")}</div>`;
  } else if (simState(key) === "error") {
    body = errorBlock("Couldn't load products", "Something went wrong. Please try again.", key, `loadProducts('search', ${JSON.stringify(state.params.category ? { category: state.params.category } : {})})`);
  } else if (simState(key) === "empty" || results.length === 0) {
    body = emptyBlock("&#128269;", "No products found", "Check the spelling or clear your filters.", "Clear filters", "search");
  } else {
    body = `<div class="product-grid p-16">${results.map(p => `
      <div class="product-card" onclick="navigate('product',{id:'${p.id}'})">
        <div class="product-thumb">${p.icon}</div>
        <div class="product-info">
          <p class="product-name">${p.name}</p>
          <p class="product-price">Rs ${p.price}</p>
          <p class="product-rating">&#9733; ${p.rating || "New"} ${p.reviews ? "(" + p.reviews + ")" : ""}</p>
        </div>
      </div>`).join("")}</div>`;
  }

  return topBar({ back: true, title: "Search" }) +
    devBar(key, ["auto", "loading", "error", "empty"]) +
    `<div class="p-16" style="padding-top:16px">
      <div class="search-bar">
        <input id="search-input" placeholder="Search" value="${state.searchQuery}" oninput="state.searchQuery=this.value" onkeydown="if(event.key==='Enter'){render()}">
        <span>&#128269;</span>
      </div>
      <div style="display:flex;gap:8px;margin-top:12px">
        <span class="pill-filter">&#9776; Filter</span>
        <span class="pill-filter">&#8597; Sort</span>
      </div>
    </div>` + body + bottomNavBuyer("search");
}

function screenProduct() {
  const p = getProduct(state.params.id) || state.products[0];
  if (!p) return topBar({ back: true, title: "" }) + errorBlock("Couldn't load this product", "Something went wrong. Please try again.", "product", "navigate('search')") + bottomNavBuyer("search");
  const body = `
    <div style="height:280px;background:#F3E9DD;display:flex;align-items:center;justify-content:center;font-size:64px">${p.icon}</div>
    <div class="p-16" style="margin-top:16px">
      <h2 style="margin:0 0 4px">${p.name}</h2>
      <div style="display:flex;justify-content:space-between;align-items:center">
        <span style="color:var(--primary);font-weight:700;font-size:20px">Price Rs ${p.price}</span>
        <span style="color:var(--gold);font-size:14px">&#9733; ${p.rating || "New"} ${p.reviews ? "(" + p.reviews + " reviews)" : ""}</span>
      </div>
      <div class="card mt-16" style="background:var(--primary-tint)">
        <strong>${p.sellerName}</strong><br>
        <span class="link-text" style="font-size:13px">Visit shop</span>
      </div>
      <h3 class="mt-16" style="margin-bottom:6px">Description</h3>
      <p style="font-size:14px;line-height:1.5;color:var(--text)">${p.description}</p>
      ${p.stock === 0 ? `<p style="color:var(--error);font-weight:600">Out of stock</p>` : ""}
    </div>
    <div class="sticky-bottom-bar">
      <button class="btn btn-secondary" style="width:40%" onclick="showToast('Chat opened (demo).')">Message seller</button>
      <button class="btn btn-primary" style="width:60%" ${p.stock === 0 ? "disabled" : ""} onclick="addToCart('${p.id}');showToast('Added to cart.');">
        ${p.stock === 0 ? "Out of stock" : "Add to cart"}
      </button>
    </div>`;
  return topBar({ back: true, title: "" }) + body + bottomNavBuyer("search");
}

function screenCart() {
  let body = "";
  if (state.cart.length === 0) {
    body = emptyBlock("&#128722;", "Your cart is empty", "Looks like you haven't added anything yet.", "Start shopping", "home");
  } else {
    const subtotal = cartTotal();
    const delivery = 250;
    body = `<div class="p-16">
      ${state.cart.map(c => {
        const p = getProduct(c.productId);
        if (!p) return "";
        return `<div class="list-row">
          <div class="thumb-sm">${p.icon}</div>
          <div style="flex:1">
            <p style="margin:0;font-weight:500;font-size:14px">${p.name}</p>
            <p style="margin:2px 0;color:var(--primary);font-weight:700;font-size:14px">Price Rs ${p.price}</p>
            <div class="stepper" style="margin-top:4px">
              <button onclick="changeQty('${p.id}',-1)">-</button><span>${c.qty}</span><button onclick="changeQty('${p.id}',1)">+</button>
            </div>
          </div>
          <span class="link-text" style="font-size:13px" onclick="removeFromCart('${p.id}')">Remove</span>
        </div>`;
      }).join("")}
      <div class="card-lg mt-16">
        <div style="display:flex;justify-content:space-between;font-size:14px;color:var(--muted)"><span>Subtotal</span><span style="color:var(--text)">${subtotal}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:14px;color:var(--muted);margin:6px 0"><span>Delivery fee</span><span style="color:var(--text)">${delivery}</span></div>
        <hr style="border:none;border-top:1px solid var(--disabled)">
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:18px;margin-top:6px"><span>Total</span><span style="color:var(--primary)">Rs ${subtotal + delivery}</span></div>
      </div>
    </div>
    <div class="sticky-bottom-bar">
      <button class="btn btn-primary" onclick="navigate('checkout')">Checkout</button>
    </div>`;
  }
  return topBar({ title: "Cart" }) + body + bottomNavBuyer("cart");
}

function screenCheckout() {
  const subtotal = cartTotal();
  const delivery = 250;
  const invalid = state.cart.length === 0;
  const errorBanner = state.checkoutError ? `<div class="inline-banner">&#9888; ${state.checkoutError}</div>` : "";
  return topBar({ back: true, title: "Checkout" }) + `
    <div class="p-16">
      <h3 style="margin-bottom:8px">Delivery address</h3>
      <div class="card">
        <label class="field-label">Address</label>
        <textarea class="field-input" style="height:64px;padding-top:10px" id="address-input" oninput="state.address=this.value">${state.address}</textarea>
      </div>
      <h3 class="mt-16" style="margin-bottom:8px">Payment method</h3>
      <div class="card radio-row">
        <div class="radio-circle selected"></div>
        <div><strong>Cash on Delivery (COD)</strong><br><span style="font-size:13px;color:var(--muted)">Pay when your order is delivered.</span></div>
      </div>
      <h3 class="mt-16" style="margin-bottom:8px">Order summary</h3>
      <div class="card-lg">
        ${state.cart.map(c => { const p = getProduct(c.productId); return p ? `<div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:6px"><span>${p.name} x${c.qty}</span><span>Rs. ${p.price * c.qty}</span></div>` : ""; }).join("") || "<span style='color:var(--muted)'>No items</span>"}
        <div style="display:flex;justify-content:space-between;font-size:14px;color:var(--muted)"><span>Delivery fee</span><span>Rs. ${delivery}</span></div>
        <hr style="border:none;border-top:1px solid var(--disabled)">
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:18px"><span>Total</span><span style="color:var(--primary)">Rs. ${subtotal + delivery}</span></div>
      </div>
    </div>
    ${errorBanner}
    <div class="sticky-bottom-bar">
      <button class="btn btn-primary" ${invalid ? "disabled" : ""} onclick="placeOrder()">Place order</button>
    </div>` + bottomNavBuyer("cart");
}

async function placeOrder() {
  const items = state.cart.map(c => ({ productId: c.productId, qty: c.qty }));
  try {
    const order = await api.placeOrder(state.token, items, state.address);
    state.lastOrderId = order.id;
    state.cart = [];
    state.checkoutError = null;
    navigate("confirmation");
  } catch (e) {
    state.checkoutError = e.message;
    render();
  }
}

function screenConfirmation() {
  const order = state.orders.find(o => o.id === state.lastOrderId) || { id: state.lastOrderId, total: "—" };
  return topBar({ logo: true, icons: true }) + `
    <div class="state-block" style="padding-top:32px">
      <div class="state-icon" style="background:var(--success-tint);color:var(--success)">&#10003;</div>
      <h2 style="margin:16px 0 8px">Order placed successfully!</h2>
      <p class="state-sub">Thank you for your order! Your order has been received and is being processed.</p>
      <div class="card-lg" style="text-align:left;max-width:280px;margin:24px auto">
        <div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:6px"><span>Order ID</span><strong>#${order.id}</strong></div>
        <div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:6px"><span>Payment</span><span>Cash on Delivery</span></div>
      </div>
      <div style="max-width:280px;margin:0 auto;display:flex;flex-direction:column;gap:12px">
        <button class="btn btn-primary" onclick="navigate('myorders')">View your orders</button>
        <button class="btn btn-secondary" style="border-color:var(--secondary);color:var(--secondary)" onclick="navigate('home')">Continue shopping</button>
      </div>
    </div>` + bottomNavBuyer("cart");
}

function screenMyOrders() {
  const key = "myorders";
  const tab = state.myOrdersTab;
  const list = state.orders.filter(o => (tab === "active" ? !["Delivered", "Rejected"].includes(o.status) : ["Delivered", "Rejected"].includes(o.status)));
  let body = "";
  if (simState(key) === "loading") {
    body = `<div class="p-16">${skeletonRows(2)}</div>`;
  } else if (simState(key) === "error") {
    body = errorBlock("Unable to load orders", "Something went wrong. Please try again.", key, "loadOrders('myorders')");
  } else if (list.length === 0) {
    body = emptyBlock("&#128230;", `No ${tab} orders`, `You don't have any ${tab} orders yet.`, "Start shopping", "home");
  } else {
    body = `<div class="p-16">${list.map(o => `
      <div class="card-lg mt-16">
        ${o.items.map(it => `<div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:4px"><span>${it.icon} ${it.name}</span><span>Rs. ${it.price}</span></div>`).join("")}
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
          <span style="font-size:13px;color:var(--muted)">Order ID: #${o.id}</span>
          <span class="badge ${o.status === "Rejected" ? "" : "badge-current"}" ${o.status === "Rejected" ? "style='background:var(--error-tint);color:var(--error)'" : ""}>${o.status}</span>
        </div>
        ${o.status !== "Rejected" ? `<button class="btn btn-sm mt-16" style="width:100%;background:var(--secondary);color:#fff" onclick="navigate('trackorder',{id:'${o.id}'})">Track order</button>` : ""}
      </div>`).join("")}</div>`;
  }
  return topBar({ back: true, title: "My Orders" }) + devBar(key, ["auto", "loading", "error"]) + `
    <div class="tab-switcher">
      <button class="tab-item ${tab === "active" ? "active" : ""}" onclick="state.myOrdersTab='active';render()">Active orders</button>
      <button class="tab-item ${tab === "previous" ? "active" : ""}" onclick="state.myOrdersTab='previous';render()">Previous orders</button>
    </div>` + body + bottomNavBuyer("myorders");
}

function screenTrackOrder() {
  const key = "trackorder";
  const order = state.orders.find(o => o.id === state.params.id);
  let body = "";
  if (simState(key) === "loading") {
    body = `<div class="p-16">${skeletonRows(1,false)}<div class="card-lg mt-16">${skeletonRows(6,false)}</div></div>`;
  } else if (simState(key) === "error" || !order) {
    body = errorBlock("Couldn't load tracking info", "Something went wrong. Please try again.", key, "loadOrders('trackorder')");
  } else if (order.status === "Rejected") {
    body = `<div class="p-16"><div class="card-lg">
      <div class="state-icon error" style="margin:0 auto 12px">&#10006;</div>
      <h3 style="text-align:center">This order was rejected</h3>
      <p style="text-align:center;color:var(--muted)">The seller was unable to fulfil order #${order.id}. Please contact support or place a new order.</p>
    </div></div>`;
  } else {
    body = `<div class="p-16">
      <div class="card-lg">
        <strong>Order ID: #${order.id}</strong><br>
        <span>Total: <strong style="color:var(--primary)">Rs. ${order.total}</strong></span>
      </div>
      <div class="card-lg mt-16">
        ${STATUS_STEPS.map((step, i) => {
          const st = i < order.statusIndex ? "done" : (i === order.statusIndex ? "current" : "upcoming");
          return `<div class="timeline-step">
            <div class="timeline-line"></div>
            <div class="timeline-dot ${st}">${st === "done" ? "&#10003;" : ""}</div>
            <span style="font-weight:${st === "current" ? 700 : 400}">${step}</span>
            ${st !== "done" ? `<span class="badge ${st === "current" ? "badge-current" : "badge-upcoming"}" style="margin-left:auto">${st === "current" ? "Current" : "Upcoming"}</span>` : ""}
          </div>`;
        }).join("")}
      </div>
    </div>`;
  }
  return topBar({ back: true, title: "Track Order" }) + devBar(key, ["auto", "loading", "error"]) + body + bottomNavBuyer("myorders");
}

// ---------------------------------------------------------------------------
// Seller screens
// ---------------------------------------------------------------------------

function screenSellerHome() {
  const key = "sellerhome";
  const salesCard = (content) => `<div class="card-lg"><span style="color:var(--muted)">Sales this week</span>${content}</div>`;
  let body = "";
  if (simState(key) === "loading") {
    body = `<div class="p-16">${salesCard(`<div class="skeleton sk-line mt-16" style="width:50%"></div>`)}
      <div class="card-lg mt-16">${skeletonRows(2,false)}</div></div>`;
  } else if (simState(key) === "error") {
    body = `<div class="p-16">${salesCard(`<p style="color:var(--muted)">Couldn't load sales</p>`)}
      <div class="card-lg mt-16">${errorBlock("Unable to load orders", "Something went wrong. Please try again.", key, "loadSellerOrders()")}</div></div>`;
  } else {
    const newOrders = sellerNewOrders();
    const sales = sellerSalesThisWeek();
    const salesHtml = salesCard(`<h2 style="margin:4px 0;color:${sales > 0 ? "var(--primary)" : "var(--muted)"}">Rs ${sales}</h2>`);
    if (simState(key) === "empty" || newOrders.length === 0) {
      body = `<div class="p-16">${salesHtml}
        <div class="card-lg mt-16">${emptyBlock("&#128722;","No new orders","You don't have any new orders yet.","","")}</div></div>`;
    } else {
      body = `<div class="p-16">
        ${salesHtml}
        <div class="card-lg mt-16">
          <h3 style="margin-top:0">New orders</h3>
          ${newOrders.map(o => `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--disabled)">
            <div><strong>Order #${o.id}</strong><br><span style="font-size:13px;color:var(--muted)">${o.items.map(it=>it.name).join(", ")}</span></div>
            <div style="display:flex;gap:8px">
              <button class="btn btn-sm btn-accept" onclick="doAccept('${o.id}')">Accept</button>
              <button class="btn btn-sm btn-reject" onclick="confirmReject('${o.id}')">Reject</button>
            </div>
          </div>`).join("")}
        </div>
      </div>`;
    }
  }
  return topBar({ title: "Orders & Sales", icons: false }) + devBar(key, ["auto", "loading", "error", "empty"]) + body + rejectDialog() + bottomNavSeller("sellerhome");
}

async function doAccept(orderId) {
  try {
    await api.acceptOrder(state.token, orderId);
    showToast(`Order #${orderId} confirmed. Added to this week's sales.`);
    loadSellerOrders();
  } catch (e) {
    showToast(e.message);
  }
}

let rejectTarget = null;
function confirmReject(orderId) { rejectTarget = orderId; render(); document.getElementById("reject-dialog").style.display = "flex"; }
function closeRejectDialog() { document.getElementById("reject-dialog").style.display = "none"; }
async function doReject() {
  closeRejectDialog();
  try {
    await api.rejectOrder(state.token, rejectTarget);
    showToast(`Order #${rejectTarget} rejected.`);
    loadSellerOrders();
  } catch (e) {
    showToast(e.message);
  }
}
function rejectDialog() {
  return `<div class="dialog-overlay" id="reject-dialog" style="display:none">
    <div class="dialog-card">
      <p class="dialog-heading">Reject order #${rejectTarget || ""}?</p>
      <p class="dialog-sub">The buyer will be notified that this order was rejected. This can't be undone.</p>
      <div class="dialog-btn-row">
        <button class="btn btn-secondary" style="width:48%" onclick="closeRejectDialog()">Cancel</button>
        <button class="btn btn-error-fill" onclick="doReject()">Reject</button>
      </div>
    </div>
  </div>`;
}

function screenSellerProducts() {
  const key = "sellerproducts";
  let body = "";
  if (simState(key) === "loading") {
    body = `<div class="p-16">${skeletonRows(3)}</div>`;
  } else if (simState(key) === "error") {
    body = errorBlock("Couldn't load products", "Something went wrong. Please try again.", key, `loadProducts('sellerproducts', {sellerId:'${state.user?.id}'})`);
  } else if (state.products.length === 0) {
    body = emptyBlock("&#128230;", "No products yet", "Add your first product to start selling.", "", "");
  } else {
    body = `<div class="p-16">${state.products.map(p => `
      <div class="list-row">
        <div class="thumb-sm">${p.icon}</div>
        <div style="flex:1">
          <strong>${p.name}</strong><br><span style="font-size:13px;color:var(--muted)">${p.description}</span><br>
          <span style="color:var(--primary);font-weight:700">RS ${p.price}</span>
          <span style="float:right;color:${p.stock < 5 ? "var(--error)" : "var(--text)"}">Stock ${p.stock}${p.stock < 5 ? " &#9888;" : ""}</span>
        </div>
      </div>`).join("")}</div>`;
  }
  return topBar({ title: "Products", icons: false }) + devBar(key, ["auto", "loading", "error", "empty"]) + `
    <div class="p-16" style="padding-top:16px">
      <div style="border:1.5px dashed var(--primary);background:var(--primary-tint);border-radius:12px;height:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer" onclick="navigate('addproduct')">
        <span style="color:var(--primary);font-weight:700">+ Add products</span>
      </div>
    </div>` + body + bottomNavSeller("sellerproducts");
}

function screenAddProduct() {
  const errors = state.addProductErrors || {};
  return topBar({ back: true, title: "Add Products", icons: false }) + `
    <div class="p-16">
      <div id="photo-box" style="border:1.5px dashed ${errors.photo ? "var(--error)" : "var(--primary)"};background:var(--primary-tint);border-radius:12px;height:120px;display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;margin-bottom:8px" onclick="state.addProductPhoto=true;render()">
        <span style="color:var(--primary);font-size:24px">${state.addProductPhoto ? "&#128247;&#10003;" : "+"}</span>
        <span style="color:var(--primary);font-weight:500">${state.addProductPhoto ? "Photo added" : "Add photo"}</span>
      </div>
      ${errors.photo ? `<p class="field-error-msg mt-16">At least one photo is required.</p>` : ""}
      <div class="field-group mt-16">
        <label class="field-label">Product name</label>
        <input class="field-input ${errors.name ? "error" : ""}" id="ap-name" placeholder="e.g. Classic Ring Set">
        ${errors.name ? `<p class="field-error-msg">${errors.name}</p>` : ""}
      </div>
      <div class="field-group">
        <label class="field-label">Category</label>
        <select class="field-input ${errors.category ? "error" : ""}" id="ap-category">
          <option value="">Select a category</option>
          ${CATEGORIES.map(c => `<option value="${c.id}">${c.name}</option>`).join("")}
        </select>
        ${errors.category ? `<p class="field-error-msg">${errors.category}</p>` : ""}
      </div>
      <div class="field-group">
        <label class="field-label">Price</label>
        <input class="field-input ${errors.price ? "error" : ""}" id="ap-price" type="number" placeholder="e.g. 850">
        ${errors.price ? `<p class="field-error-msg">${errors.price}</p>` : ""}
      </div>
      <div class="field-group">
        <label class="field-label">Stock</label>
        <input class="field-input ${errors.stock ? "error" : ""}" id="ap-stock" type="number" placeholder="e.g. 25">
        ${errors.stock ? `<p class="field-error-msg">${errors.stock}</p>` : ""}
      </div>
      ${state.addProductServerError ? `<p class="field-error-msg">${state.addProductServerError}</p>` : ""}
      <button class="btn btn-primary" onclick="doPublish()">Publish</button>
    </div>` + bottomNavSeller("sellerproducts");
}

async function doPublish() {
  const name = document.getElementById("ap-name").value.trim();
  const category = document.getElementById("ap-category").value;
  const price = document.getElementById("ap-price").value;
  const stock = document.getElementById("ap-stock").value;
  const icon = CATEGORIES.find(c => c.id === category)?.icon || "🧵";

  if (!state.addProductPhoto) {
    state.addProductErrors = { photo: true };
    render();
    return;
  }

  try {
    await api.addProduct(state.token, { name, category, price, stock, icon, description: name });
    state.addProductPhoto = false;
    state.addProductErrors = {};
    state.addProductServerError = null;
    navigate("publishsuccess");
  } catch (e) {
    state.addProductErrors = e.fieldErrors || {};
    state.addProductServerError = e.fieldErrors ? null : e.message;
    render();
  }
}

function screenPublishSuccess() {
  return topBar({ title: "Products", icons: false }) + `
    <div class="state-block" style="padding-top:32px">
      <div class="state-icon" style="background:var(--success-tint);color:var(--success)">&#10003;</div>
      <h2 style="margin:16px 0 8px">Product published!</h2>
      <p class="state-sub">Your product is live now — buyers can find it in Home and Search right away.</p>
      <div style="max-width:260px;margin:24px auto;display:flex;flex-direction:column;gap:12px">
        <button class="btn btn-primary" onclick="navigate('sellerproducts')">View products</button>
        <button class="btn btn-secondary" onclick="navigate('addproduct')">Add another product</button>
      </div>
    </div>` + bottomNavSeller("sellerproducts");
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

const SCREENS = {
  signin: screenSignIn,
  signup: screenSignUp,
  home: screenHome,
  search: screenSearch,
  product: screenProduct,
  cart: screenCart,
  checkout: screenCheckout,
  confirmation: screenConfirmation,
  myorders: screenMyOrders,
  trackorder: screenTrackOrder,
  sellerhome: screenSellerHome,
  sellerproducts: screenSellerProducts,
  addproduct: screenAddProduct,
  publishsuccess: screenPublishSuccess
};

function render() {
  const fn = SCREENS[state.route] || screenSignIn;
  document.getElementById("app").innerHTML = fn();
}

window.addEventListener("DOMContentLoaded", render);
