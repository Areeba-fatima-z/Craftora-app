# Craftora

A marketplace app for buying and selling homemade products — CS3014 Project Phase 4.
Now includes a real working backend (Express + file-based storage).

## Project structure

```
craftora-app/
  index.html, styles.css, data.js, api.js, app.js   <- front end
  assets/logo.svg                                    <- app icon
  backend/                                            <- Node/Express backend
    server.js, db.json, package.json
```

## How to run (front end + backend together)

You need **two terminals** running at the same time.

### Terminal 1 — start the backend

```bash
cd backend
npm install
npm start
```

You should see: `Craftora backend running at http://localhost:4000`

### Terminal 2 — serve the front end

Open the `craftora-app` folder in VS Code, right-click `index.html`, and
**"Open with Live Server"** (install the Live Server extension first if you don't have it).

Or, without the extension:
```bash
python -m http.server 8000
```
then open `http://localhost:8000` in your browser.

**Both must be running at the same time** — the front end calls the backend at
`http://localhost:4000/api` (see `API_BASE` in `api.js`).

## Test login

No backend account needed to try the app — use the demo shortcuts on the Sign In screen:
- **Continue as buyer** — logs in as Hira Khan (seeded buyer account)
- **Continue as seller** — logs in as Hamda Fatima (seeded seller account)

You can also create a real account with Sign Up (name, phone/email, password, buyer/seller),
which is validated and stored by the backend (`backend/db.json`).

## What's real now (backend-backed)

- **Products are really saved.** When a seller publishes a product on Add Products, it's
  written to `backend/db.json` and immediately shows up for buyers on Home/Search.
- **Orders are really tracked.** When a buyer places an order, the seller who owns those
  products sees it in their "New Orders" list.
- **Accept/Reject actually changes order state.** Accepting sets the order to "Confirmed"
  (the buyer sees this on My Orders / Track Order). Rejecting sets it to "Rejected" (the
  buyer sees a rejected message instead of the tracking timeline). Either way, the order
  disappears from the seller's "New Orders" list once acted on — it only ever shows orders
  still awaiting a decision.
- **Server-side validation.** The backend re-checks every required field (name, category,
  price > 0, stock ≥ 0, password length, duplicate accounts) — it does not just trust the
  front end's validation.

## Demoing states (Loading / Error / Empty)

Screens with multiple designed states show a small dark **"Demo state"** dropdown at the top.
"Live (auto)" reflects what's actually happening with the backend — for example, you can stop
the backend server mid-demo to show a real Error state. The dropdown also lets you force
Loading/Error/Empty manually for a clean demo-video shot.

## Known limitations (documented for Section 7.3)

- Sessions are stored in memory on the backend — restarting the backend logs everyone out.
- Order status only moves to "Confirmed" or "Rejected" for now; the later stages
  (Preparing/Ready/On the Way/Delivered) are part of the data model and UI but are not yet
  advanced automatically — a natural Phase 5 improvement.
- "Message Seller" and a couple of other buttons show a toast instead of a real chat (documented
  in the Feature Status table in the Phase 4 report).

## Tech stack

- **Front end:** Plain HTML5, CSS3, vanilla JavaScript (no framework, no build tools)
- **Backend:** Node.js, Express, file-based JSON storage (`backend/db.json`)
- **Auth:** Server-side password hashing with Node's built-in `crypto.scrypt`; session tokens
  kept in memory (documented simplification — see Known limitations)

## Built by

- [Add team member names and roll numbers here]
