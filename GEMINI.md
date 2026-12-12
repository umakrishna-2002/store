Organic store web-application

Phase 1 (Completed): Frontend only (in-memory mock data, no Express/SQLite/backend yet).
Phase 2 (Active): Authentication, Authorization, Payments & Backend (Vercel + Supabase PostgreSQL + Supabase Auth + Supabase Storage).

---

## Frontend Stack & Shell (Preserved from Phase 1)
- Minimal mobile-first HTML/CSS/JS (zero build step, `max-width: 480px` shell), PWA-ready layout, and a single collapsible sidebar switching between the 3 roles (Customer, Seller/Admin, Delivery View).
- Pages & UI Flows: Customer Storefront + Cart/Checkout + Order Tracker + Profile, Seller/Admin tabs (Orders, Products, Areas), Delivery View cards.
- Language Instructions: One-tap `EN | తెలుగు` toggle via a client-side i18n dictionary updating all UI text and product/area names (`name_en`, `name_te`) live without reloading.

---

## Phase 2: Database Source of Truth
- **Schema file:** `supabase/schema.sql` (PostgreSQL on Supabase).
- **Tables & Views:** `users`, `wishlists`, `areas`, `products`, `product_variants`, `orders`, `order_items`, and `product_revenue_view`.
- **Image Storage:** Product images are stored in **Supabase Storage**; only the public `image_url` is saved in `public.products`.
- **Order Functions (Part 4 of schema.sql):** `place_order(p_order, p_items)` deducts stock and inserts the order + items in one transaction; `cancel_order(p_order_id, p_user_id)` cancels and restores stock. Both are executable by `service_role` only. The revenue view is not readable with the anon key.
- **Order Status Flow:** `placed → confirmed (shown as "Packed") → out_for_delivery → delivered`; `cancelled` from any state before `delivered` (customers: only from `placed`). UPI orders cannot go out for delivery until paid.

---

## Phase 2: Business Logic & Auth / Security Boundaries
- **Server-Side Mutations Only:** All sensitive writes run in **Vercel Serverless Functions (`/api/*`)** using the Supabase `service_role` key (never exposed to the browser).
- **Customer Auth:** Supabase Auth with **Phone Number + Password** (Full Name + Phone + Password on Sign Up; Phone + Password on Log In; zero SMS/email required via internal identifier mapping, `public.users.id` → `auth.users.id`). RLS restricts customers to reading/updating their own profile and wishlist, and reading only their own orders/order items.
- **Order Cancellation & Refunds:** Customers cannot `UPDATE` `public.orders` directly via RLS. Cancellations must go through `POST /api/orders/cancel`, which verifies ownership + `status = 'placed'`, sets `status = 'cancelled'`, and flips `payment_status` from `'paid'` to `'refund_needed'` when applicable.
- **Delivery Fee Rule:** Free delivery on orders `>= ₹500`, flat `₹40` below `₹500` (always re-calculated server-side from DB prices — never trust client totals).
- **Payments (GPay / PhonePe / COD only):**
  - Online payments use **Razorpay UPI** restricted to **GPay** and **PhonePe** (no cards).
  - Payment confirmation requires **server-side HMAC SHA-256 signature verification** (`razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`) before marking `payment_status = 'paid'`.
  - COD orders start with `payment_status = 'pending'` and flip to `'paid'` when marked `'delivered'`.
- **Admin & Delivery Endpoints:** Protected by server-side **PIN verification** (or admin/delivery role check) in `/api/admin/*` and `/api/delivery/*`.

---

## Phase 2: Vercel API Endpoint Mapping

### Public / Storefront
- `GET /api/products` — List products with `product_variants` (supports category/search filtering).
- `GET /api/areas` — List active delivery areas.

### Customer (Supabase Auth JWT required)
- `GET /api/profile` / `PUT /api/profile` — Read/update own profile (`name`, `email`, `area_id`, `address`, `preferred_lang`).
- `GET /api/wishlist` / `POST /api/wishlist` / `DELETE /api/wishlist` — Manage saved products.
- `GET /api/orders` — List customer's own orders + `order_items` (also powers order tracking & previous purchases).
- `POST /api/orders/create` — Validate cart against DB prices, compute delivery fee, create order (`COD` or Razorpay UPI order ID for `GPay/PhonePe`), and deduct variant stock.
- `POST /api/payments/verify` — Verify Razorpay signature server-side and mark `payment_status = 'paid'`.
- `POST /api/orders/cancel` — Cancel own order if `status = 'placed'`; flip `payment_status = 'paid'` → `'refund_needed'`.

### Seller / Admin (PIN + `service_role` protected)
- `GET /api/admin/orders` — List all orders with filters & KPIs.
- `PATCH /api/admin/orders/[id]` — Update order status (`confirmed`, `out_for_delivery`, `cancelled`) and assign delivery agent.
- `POST /api/admin/products` / `PATCH /api/admin/products/[id]` / `DELETE /api/admin/products/[id]` — Manage products, variants, stock, and Supabase Storage image URLs.
- `POST /api/admin/areas` / `DELETE /api/admin/areas/[id]` — Manage delivery areas.
- `GET /api/admin/revenue` — Query `public.product_revenue_view`.

### Delivery Partner (PIN + `service_role` protected)
- `GET /api/delivery/orders` — List `out_for_delivery` and `delivered` orders with COD collection totals.
- `PATCH /api/delivery/orders/[id]/deliver` — Mark order `'delivered'` (and flip COD `payment_status` to `'paid'`).

---

## Marketplace Phase 1 (Sri Sai Lakshmi Organic Store): Welcome, Accounts & Approvals — Implemented
Source: `Organic_Food_Marketplace_Phase_1_Project_Specification.pdf`. Phases 3 (retailer shopping) and 4 (admin operations) were approved on 2026-12-12 and are connected to /api (see below). Phases 2 (inventory) and 5 (hardening) are NOT started and need the owner's explicit approval.

- **Roles:** `retailer` (buyer, active on sign up), `shop_owner` (seller, `pending` until the Main Owner approves), `owner` (Main Owner, username login). Existing `customer` / `admin` / `delivery` rows keep working; `customer` is treated like a retailer.
- **Brand & slogans:** `public/js/config.js` (`shopName`, 12 monthly slogans chosen from the visitor's month at runtime). The shop name is **Sri Sai Lakshmi Organic Store** everywhere (welcome, header, sidebar, sign-in sheet, About page, page title; Telugu: శ్రీ సాయి లక్ష్మి ఆర్గానిక్ స్టోర్ via `store_name`).
- **Screens:** full-screen welcome world (`#welcome-screen`, `js/welcome.js`, reduced-motion aware) → "Explore about the company" link to `about.html` (`js/about.js`: shop name + farmers-with-cow illustration `images/farmers-with-cow.png` supplied by the owner; placeholder for the company story) · auth sheet (Log In, Sign Up with email/confirm/role — Retailer preselected, Main Owner username sign-in, Forgot Password, Reset with code) → role screens in `js/accounts.js`: Retailer home, Shop Owner home, Pending/Rejected status, Main Owner dashboard (Applications, Users, Reset Requests, Account).
- **Routing:** the server returns `route` (`retailer` | `seller` | `pending` | `rejected` | `owner`) from role + status; the browser only follows it.
- **Database:** Part 5 of `supabase/schema.sql` — new `users` columns (`username`, `account_status`, `must_change_password`, `last_login_at`; `phone` nullable for the owner), `shop_owner_applications`, `password_reset_requests`, `auth_events` (rate limits), `admin_audit_log`, and `review_shop_owner_application()` (approve/reject atomically + audit). New tables are service_role-only. Part 6 (schema review) adds integrity rules — one active reset request per user, a single Main Owner, role/status and phone/username format checks, owner-only reviews, indexes on all foreign keys — see `supabase/structure.md` §5.
- **Passwords:** only Supabase Auth's bcrypt hash exists. Sign-up needs 8–72 chars with a letter and a number. Nobody can view a password; resets use a one-time 8-character code the owner issues (SHA-256 hash stored, 30-minute expiry, single use).
- **Owner bootstrap:** `OWNER_USERNAME` + `OWNER_BOOTSTRAP_PASSWORD` (server env only) create the owner on first sign-in when none exists; the account is flagged `must_change_password` and production (`VERCEL_ENV=production`) blocks owner APIs until it is changed.
- **Rate limits (auth_events):** login 5 fails / phone / 15 min and 30 / IP; owner login same per username; sign up 10 / IP / hour; forgot password 3 / phone / hour and 10 / IP; reset-code attempts 5 / phone / 15 min.
- **Local demo mode:** `npm run dev` with no Supabase keys in `.env` runs the real `/api` handlers on the in-memory fake (`scripts/demo-mode.js` + `tests/support/fake-supabase.js`), seeds a retailer, approved / pending / rejected shop owners and the Main Owner, and serves `http://localhost:3000/demo` with one-click sign-ins to every screen (password `Demo2026`, owner `Owner2026`). Data resets on restart; adding the keys switches it off. Guests can deep-link `/#shop`, `/#admin`, `/#delivery`.
- **Error wording:** `describeServerError()` in `api/_lib/supabase.js` maps setup failures to plain messages (503): missing `.env` keys → "The store is not connected to its database yet…", unreachable Supabase, missing tables/functions; anything else stays generic.
- **Shopping APIs** (`/api/profile`, `/api/wishlist`, `/api/orders*`, `/api/payments/verify`) now require an active retailer/customer account.

### Marketplace Phase 1 API
- `POST /api/auth` — `signup` | `login` | `owner_login` | `forgot_password` | `reset_password` | `refresh`
- `GET /api/account/me` — current user + `route` (+ application for shop owners)
- `GET /api/account/retailer` — active retailers only · `GET /api/account/seller` — approved shop owners only
- `POST /api/account/change-password`
- Main Owner only: `GET /api/account/owner/summary`, `GET /api/account/owner/applications?status=`, `PATCH /api/account/owner/applications/[id]` (`{decision, reason}`), `GET /api/account/owner/users?role=`, `GET /api/account/owner/reset-requests?status=`, `POST /api/account/owner/reset-requests/[id]/code`, `PATCH /api/account/owner/reset-requests/[id]` (`{status:'dismissed'}`)

## Marketplace Phases 3 & 4: Retailer shopping + admin operations — Connected to /api
Approved by the owner on 2026-12-12. No new endpoints: the screens now use the existing ones.

- **Store data:** `public/js/store.js` (was `mock-data.js`) holds products, areas and the signed-in retailer's orders loaded from `/api`; no sample data in the browser. The cart (`organic_cart`) is kept in this browser until the order is placed and is cleared on log out. Loaders live in `public/js/api.js` (`loadCatalog`, `loadMyOrders`, `loadFavorites`).
- **Customer:** catalogue from `GET /api/products` + `/api/areas` (loading / error + retry / empty states). Checkout → `POST /api/orders/create` (server prices, stock, delivery fee); GPay / PhonePe opens Razorpay Checkout (UPI only) and confirms with `POST /api/payments/verify`. My Orders → `GET /api/orders`; Cancel → `POST /api/orders/cancel`; Reorder refills the cart. Hearts → `/api/wishlist` when signed in (this browser for guests). Profile → `GET/PUT /api/profile`.
- **Seller / Admin & Delivery:** PIN screen first (kept in sessionStorage for the tab, Lock button forgets it; a wrong PIN re-locks). Admin uses `/api/admin/orders` (+ KPIs), status changes, product create / edit price & stock / In Stock / image (resized to 480px JPEG data URL) / delete, areas add / remove. `delivered` is set only from the Delivery screen.
- **Caching:** catalogue responses send `Cache-Control: no-cache` to browsers and `CDN-Cache-Control` to Vercel, so customers never see a stale catalogue from their own browser.
- **Demo mode** seeds the sample catalogue (`scripts/sample-catalog.js`) and two orders through the real endpoints. Admin PIN 1234, Delivery PIN 5678.
- **Not done:** Razorpay end-to-end needs test keys (`RAZORPAY_KEY_ID`/`SECRET`); retrying payment for an unpaid UPI order; revenue report screen (`/api/admin/revenue` exists); assigning a delivery agent from the UI.

### Local development & tests
- `npm run dev` → `scripts/dev-server.js` serves `public/` and runs `/api/*` like Vercel, reading `.env`.
- `npm test` → Playwright (one worker: the UI suites share the test server's in-memory database). `tests/store-connected.spec.js` covers the connected store. Marketplace tests (`tests/marketplace-phase1.spec.js`) run against `tests/support/test-server.js` (real handlers + in-memory fake Supabase); the owner bootstrap password is random per run.
- Vercel Hobby allows 12 serverless functions; `/api` now has exactly 12. Add new routes to an existing catch-all router.
