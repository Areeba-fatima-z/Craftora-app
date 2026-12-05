// Craftora — API client. Talks to the Express backend in /backend.
// Change API_BASE if you deploy the backend somewhere other than your own machine.
const API_BASE = "http://localhost:4000/api";

async function apiCall(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = "Bearer " + token;
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (networkErr) {
    // Backend not running / unreachable
    const err = new Error("Couldn't reach the server. Make sure the backend is running.");
    err.isNetwork = true;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Something went wrong. Please try again.");
    err.fieldErrors = data.errors || null;
    err.status = res.status;
    throw err;
  }
  return data;
}

const api = {
  signup: (name, contact, password, role) =>
    apiCall("/auth/signup", { method: "POST", body: { name, contact, password, role } }),
  login: (contact, password) =>
    apiCall("/auth/login", { method: "POST", body: { contact, password } }),
  demoLogin: (role) =>
    apiCall("/auth/demo-login", { method: "POST", body: { role } }),

  getProducts: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiCall("/products" + (qs ? "?" + qs : ""));
  },
  addProduct: (token, product) =>
    apiCall("/products", { method: "POST", token, body: product }),

  getOrders: (token, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiCall("/orders" + (qs ? "?" + qs : ""), { token });
  },
  placeOrder: (token, items, address) =>
    apiCall("/orders", { method: "POST", token, body: { items, address } }),
  acceptOrder: (token, id) =>
    apiCall(`/orders/${id}/accept`, { method: "PATCH", token }),
  rejectOrder: (token, id) =>
    apiCall(`/orders/${id}/reject`, { method: "PATCH", token })
};
