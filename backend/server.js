// Craftora backend — Express + a JSON file used as the database.
// This is intentionally simple (no external DB service) so it can be run
// anywhere Node is installed, for the CS3014 Phase 4 bonus section.

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DB_PATH = path.join(__dirname, "db.json");
const PORT = 4000;

const STATUS_STEPS = ["Order Placed", "Confirmed", "Preparing", "Ready", "On the Way", "Delivered"];

function readDB() {
  return JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
}
function writeDB(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}
function genId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}
function verifyPassword(password, salt, hash) {
  if (!salt || !hash) return false;
  const check = crypto.scryptSync(password, salt, 64).toString("hex");
  return check === hash;
}

// In-memory session store: token -> { id, name, role }. Resets if the server restarts —
// documented as a known simplification (a production app would use JWTs or a session DB).
const sessions = {};

function authenticate(req, res, next) {
  const header = req.headers["authorization"] || "";
  const token = header.replace("Bearer ", "");
  const user = sessions[token];
  if (!user) return res.status(401).json({ error: "Not authenticated. Please log in again." });
  req.user = user;
  next();
}

const app = express();
app.use(cors());
app.use(express.json());

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

app.post("/api/auth/signup", (req, res) => {
  const { name, contact, password, role } = req.body;

  // Server-side validation — never trust the front end alone.
  if (!name || !name.trim()) return res.status(400).json({ error: "Full name is required." });
  if (!contact || !contact.trim()) return res.status(400).json({ error: "Phone number or email is required." });
  if (!password || password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters." });
  if (!["buyer", "seller"].includes(role)) return res.status(400).json({ error: "Role must be buyer or seller." });

  const db = readDB();
  if (db.users.find(u => u.contact === contact)) {
    return res.status(409).json({ error: "An account with this phone number or email already exists." });
  }

  const { salt, hash } = hashPassword(password);
  const user = { id: genId("user"), name: name.trim(), contact: contact.trim(), role, salt, hash };
  db.users.push(user);
  writeDB(db);

  const token = genId("tok");
  sessions[token] = { id: user.id, name: user.name, role: user.role };
  res.json({ token, user: sessions[token] });
});

app.post("/api/auth/login", (req, res) => {
  const { contact, password } = req.body;
  if (!contact || !password) return res.status(400).json({ error: "Phone number/email and password are required." });

  const db = readDB();
  const user = db.users.find(u => u.contact === contact);
  if (!user || !verifyPassword(password, user.salt, user.hash)) {
    return res.status(401).json({ error: "Incorrect phone number/email or password." });
  }

  const token = genId("tok");
  sessions[token] = { id: user.id, name: user.name, role: user.role };
  res.json({ token, user: sessions[token] });
});

// Convenience login for grading/demo — logs in as the seeded demo buyer or seller
// without needing a password. Clearly separate from the real signup/login above.
app.post("/api/auth/demo-login", (req, res) => {
  const role = req.body.role === "seller" ? "seller" : "buyer";
  const id = role === "seller" ? "demo-seller" : "demo-buyer";
  const db = readDB();
  const user = db.users.find(u => u.id === id);
  const token = genId("tok");
  sessions[token] = { id: user.id, name: user.name, role: user.role };
  res.json({ token, user: sessions[token] });
});

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

app.get("/api/products", (req, res) => {
  const db = readDB();
  let products = db.products;
  if (req.query.category) products = products.filter(p => p.category === req.query.category);
  if (req.query.sellerId) products = products.filter(p => p.sellerId === req.query.sellerId);
  if (req.query.q) {
    const q = req.query.q.toLowerCase();
    products = products.filter(p => p.name.toLowerCase().includes(q));
  }
  res.json(products);
});

app.post("/api/products", authenticate, (req, res) => {
  if (req.user.role !== "seller") return res.status(403).json({ error: "Only sellers can publish products." });

  const { name, category, price, stock, description, icon } = req.body;
  const errors = {};
  if (!name || !name.trim()) errors.name = "Product name is required.";
  if (!category) errors.category = "Please select a category.";
  if (price === undefined || price === "" || isNaN(price) || Number(price) <= 0) {
    errors.price = "Price must be a number greater than 0.";
  }
  if (stock === undefined || stock === "" || isNaN(stock) || Number(stock) < 0) {
    errors.stock = "Stock must be 0 or a positive number.";
  }
  if (Object.keys(errors).length > 0) return res.status(400).json({ errors });

  const db = readDB();
  const product = {
    id: genId("p"),
    name: name.trim(),
    category,
    price: Number(price),
    stock: Number(stock),
    description: description || "",
    icon: icon || "🧵",
    rating: 0,
    reviews: 0,
    sellerId: req.user.id,
    sellerName: req.user.name
  };
  db.products.push(product);
  writeDB(db);
  res.json(product);
});

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

app.get("/api/orders", authenticate, (req, res) => {
  const db = readDB();
  let orders = db.orders;
  if (req.user.role === "buyer") {
    orders = orders.filter(o => o.buyerId === req.user.id);
  } else {
    orders = orders.filter(o => o.items.some(it => it.sellerId === req.user.id));
  }
  if (req.query.status) orders = orders.filter(o => o.status === req.query.status);
  orders = [...orders].sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json(orders);
});

app.post("/api/orders", authenticate, (req, res) => {
  if (req.user.role !== "buyer") return res.status(403).json({ error: "Only buyers can place orders." });

  const { items, address } = req.body;
  if (!items || !items.length) return res.status(400).json({ error: "Your cart is empty." });
  if (!address || !address.trim()) return res.status(400).json({ error: "A delivery address is required." });

  const db = readDB();
  let resolvedItems;
  try {
    resolvedItems = items.map(it => {
      const product = db.products.find(p => p.id === it.productId);
      if (!product) throw new Error("Product not found: " + it.productId);
      if (product.stock < it.qty) throw new Error(`Not enough stock for ${product.name}.`);
      return { productId: product.id, name: product.name, price: product.price, icon: product.icon, qty: it.qty, sellerId: product.sellerId };
    });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const subtotal = resolvedItems.reduce((sum, it) => sum + it.price * it.qty, 0);
  const deliveryFee = 250;
  const order = {
    id: genId("CR").toUpperCase(),
    buyerId: req.user.id,
    buyerName: req.user.name,
    items: resolvedItems,
    address: address.trim(),
    paymentMethod: "Cash on Delivery (COD)",
    deliveryFee,
    total: subtotal + deliveryFee,
    status: "Order Placed",
    statusIndex: 0,
    date: new Date().toISOString()
  };
  db.orders.push(order);
  writeDB(db);
  res.json(order);
});

function updateOrderStatus(req, res, newStatus, newIndex) {
  const db = readDB();
  const order = db.orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "Order not found." });

  const ownsItem = order.items.some(it => it.sellerId === req.user.id);
  if (!ownsItem) return res.status(403).json({ error: "You do not have permission to update this order." });
  if (order.status !== "Order Placed") {
    return res.status(409).json({ error: `This order has already been ${order.status.toLowerCase()}.` });
  }

  order.status = newStatus;
  order.statusIndex = newIndex;
  writeDB(db);
  res.json(order);
}

app.patch("/api/orders/:id/accept", authenticate, (req, res) => updateOrderStatus(req, res, "Confirmed", 1));
app.patch("/api/orders/:id/reject", authenticate, (req, res) => updateOrderStatus(req, res, "Rejected", -1));

app.listen(PORT, () => {
  console.log(`Craftora backend running at http://localhost:${PORT}`);
});
