# Project Astra: Progress

Sri Sai Lakshmi Organic Store · status on 12 Dec 2026 · branch `feature/marketplace-phase1` (**not committed, not pushed**)

The screens now save to and read from the database through `/api`. The database itself (Supabase) is not connected yet, so until it is, `npm run dev` runs on a temporary in-memory database (demo mode).

---

## 1. Changes made

### Earlier in this session (before Phases 3/4)
| Area | Change |
|---|---|
| Startup | Fixed `ERR_CONNECTION_REFUSED`: an old server was still holding port 3000. |
| Branding | The shop name "Sri Sai Lakshmi Organic Store" is shown centred everywhere. A new About page (`about.html`) shows the farmers-with-cow photo. |
| Sign up / log in | Retailer is selected by default. Errors are explained in plain words, for example "The store is not connected to its database yet…". |
| Demo mode | `npm run dev` without Supabase keys uses an in-memory database. `/demo` has one-click links to every page. |
| Database schema | Reviewed it and added Part 6 of `supabase/schema.sql` (integrity rules and indexes). |
| API fixes | Admin and Delivery no longer crash when the database settings are missing. Error replies no longer include database internals. Editing a product checks everything before saving, so an edit is never half-saved. |
| Mobile | Text boxes no longer make iPhones zoom in. Buttons are bigger to tap. The quantity buttons and the search box fit 320 px screens. |
| Tests | New `tests/api-endpoints.spec.js` (12 tests covering every endpoint). |

### Phases 3/4: screens connected to the API (approved 12 Dec 2026)
| Area | Change |
|---|---|
| Store data | `mock-data.js` became `store.js`. Products, areas and orders now come from `/api`, with no sample data left in the browser. The cart is kept in the browser until the order is placed and is cleared on log out. |
| Store | Shows "Loading", "Couldn't load products" with a Try again button, and "No products yet". |
| Checkout | Places a real order: the server sets prices, stock and the delivery fee. GPay / PhonePe opens Razorpay and the server verifies the payment. If stock runs out meanwhile, the screen says so and trims the cart. |
| My Orders | Shows real orders. Customers can cancel (stock goes back), track by order code, and reorder. |
| Wishlist / Profile | Saved on the customer's account. Checkout is pre-filled from the profile. |
| Seller / Admin | PIN screen and Lock button. Real orders and figures (pending, revenue, low stock), order status changes, products (add, price, stock, In Stock, photo, delete) and areas (add, remove). |
| Delivery | PIN screen, cash to collect, Mark Delivered (a cash order then counts as paid). |
| Retailer home | "Coming soon" replaced with **Shop now** and **My Orders** buttons. |
| API | Product and area lists: browsers always fetch them fresh. Only the CDN caches them, for 30 s (products) and 60 s (areas), using the `CDN-Cache-Control` header. Before this, customers could see old products and prices. |
| Mobile | Bigger price and stock boxes and buttons for the seller. The customer cart bar is hidden on staff screens. |
| Demo / tests | Demo mode and the tests add the sample catalogue and orders through the real API (`scripts/sample-catalog.js`, `tests/support/store-seed.js`). New `tests/store-connected.spec.js` has 10 end-to-end tests. **Total: 56 tests, all passing.** |
| Docs | `GEMINI.md` and `tests/TESTS.md` updated. |

---

## 2. Connections between the screens, the API and the database

| Screen | Action | Browser call (`public/js/api.js`) | Endpoint | Tables / functions |
|---|---|---|---|---|
| Store | Load products and areas | `loadCatalog` | `GET /api/products`, `GET /api/areas` | products, product_variants, areas |
| Store / Profile | Save or remove a product (heart) | `addWishlist` / `removeWishlist` / `loadFavorites` | `POST / DELETE / GET /api/wishlist` | wishlists |
| Checkout | Place order | `createOrder` | `POST /api/orders/create` | areas, product_variants, `place_order()` → orders, order_items |
| Checkout | Confirm GPay / PhonePe payment | `verifyPayment` | `POST /api/payments/verify` | orders |
| My Orders | List | `loadMyOrders` | `GET /api/orders` | orders, order_items |
| My Orders | Cancel | `cancelOrder` | `POST /api/orders/cancel` | `cancel_order()` → orders, product_variants |
| Profile | Read / save | `getProfile` / `updateProfile` | `GET / PUT /api/profile` | users |
| Seller / Admin | Orders and figures | `adminGetOrders` | `GET /api/admin/orders` | orders, order_items, product_variants |
| Seller / Admin | Packed / Out for delivery / Cancel | `adminUpdateOrder` | `PATCH /api/admin/orders/:id` | orders, `cancel_order()` |
| Seller / Admin | Add / edit / delete product | `adminCreateProduct` / `adminUpdateProduct` / `adminDeleteProduct` | `POST / PATCH / DELETE /api/admin/products` | products, product_variants |
| Seller / Admin | Add / remove area | `adminCreateArea` / `adminDeleteArea` | `POST / DELETE /api/admin/areas` | areas |
| Delivery | List and cash to collect | `deliveryGetOrders` | `GET /api/delivery/orders` | orders, order_items |
| Delivery | Mark delivered | `deliveryMarkDelivered` | `PATCH /api/delivery/orders/:id/deliver` | orders |
| Sign up / log in / owner (Phase 1, already connected) | Accounts, approvals, resets | `signup`, `login`, `ownerLogin`, `getMe`, `owner*` … | `/api/auth`, `/api/account/*` | users, shop_owner_applications, password_reset_requests, auth_events, admin_audit_log |

---

## 3. Database queries in the endpoints

Each count is one place in the code where a query is written. Some queries only run in certain cases, for example the refund update.

### Shopping, admin and delivery endpoints (Phases 3/4)
| Endpoint | Read | Insert | Update | Delete | DB function |
|---|---|---|---|---|---|
| `GET /api/products` | 1 | – | – | – | – |
| `GET /api/areas` | 1 | – | – | – | – |
| `/api/wishlist` | 1 | 1 (upsert) | – | 1 | – |
| `/api/profile` | 1 | – | 1 | – | – |
| `GET /api/orders` | 1 | – | – | – | – |
| `POST /api/orders/create` | 3 | – | – | – | 1 `place_order` (retried once if the order code clashes) |
| `POST /api/orders/cancel` | – | – | – | – | 1 `cancel_order` |
| `POST /api/payments/verify` | 2 | – | 2 | – | – |
| `/api/admin/*` | 6 | 3 | 3 | 3 (one is the undo when saving pack sizes fails) | 1 `cancel_order` |
| `/api/delivery/*` | 2 | – | 1 | – | – |
| **Total** | **18** | **4** | **7** | **4** | **3** |

**36 database queries in total.**
- `place_order` saves the order and its items and lowers the stock in one transaction.
- `cancel_order` sets the status to cancelled, puts the stock back and flags any refund in one transaction.

### Account endpoints (Phase 1, unchanged by Phases 3/4)
| File | Read | Insert | Update | Delete | DB function |
|---|---|---|---|---|---|
| `api/auth.js` | 8 | 5 | 3 | – | – |
| `api/account/[...slug].js` | 6 | 1 | 3 | – | 1 `review_shop_owner_application` |
| `api/_lib/auth.js` | 1 | – | – | – | – |
| `api/_lib/security.js` (rate limits) | 1 | 1 | – | 1 | – |
| **Total** | **16** | **7** | **6** | **1** | **1** |

**31 database queries in total.** On top of these, the account endpoints call Supabase Auth directly to create and delete users, log in, refresh tokens, check tokens and change passwords.

**Grand total: 67 database queries across all endpoints.**

---

## 4. Not done yet

| Item | Why / what is needed |
|---|---|
| Connect the real Supabase database | Needs your keys in `.env` (Supabase URL, anon key, service-role key, `OWNER_BOOTSTRAP_PASSWORD`, long admin and delivery PINs). Claude has no access to them. |
| Run Parts 4, 5 and 6 of `supabase/schema.sql` | Must be run in the Supabase SQL Editor. So far it has only been tested in a local Postgres (PGlite). |
| GPay / PhonePe end to end | Needs Razorpay test keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`). The code is written, but the real Razorpay payment has never been run. |
| Pay again for an unpaid UPI order | If the customer closes the payment window, they can only cancel the order and order again. |
| Login token (JWT) expiry | **Not checked.** The app retries once with a refreshed token, but expiry and refresh have not been tested. Pages also don't react yet when the session ends. |
| Revenue report screen | The API (`GET /api/admin/revenue`) exists, but there is no screen for it. |
| Assign a delivery agent | The API accepts an agent name and phone, but there is no screen for it. |
| Seller / Delivery profile pages | Still saved only in this browser (there is no endpoint for them). |
| Product photos | Saved inside the database as small images. Supabase Storage uploads are not built (the 12-function Vercel limit is already reached). |
| About page photo | Confirm you are allowed to use `farmers-with-cow.png`; it may be a paid stock photo. |
| Phases 2 (inventory) and 5 (hardening / launch) | Not started. They need your approval. |
| Commit / push | Nothing has been committed or pushed, and commit `86ed2ed` from earlier is still unpushed. |
