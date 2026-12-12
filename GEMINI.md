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
