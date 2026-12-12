# Prakriti Organics — Database Structure Reference

Primary Keys (PKs) and Foreign Key (FK) connections for `supabase/schema.sql`.

## 1. Primary Keys & Table Connections

| # | Table | Primary Key (PK) | Type | Role | Connected To (Child Tables via FK) |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 0 | `auth.users` *(Supabase)* | `id` | `uuid` | Auth Parent | `public.users.id` |
| 1 | `public.users` | `id` | `uuid` | Parent | `wishlists.user_id`, `orders.user_id`, `orders.delivery_agent_id` |
| 2 | `public.areas` | `id` | `bigint` | Parent | `users.area_id`, `orders.area_id` |
| 3 | `public.products` | `id` | `bigint` | Parent | `product_variants.product_id`, `wishlists.product_id`, `order_items.product_id` |
| 4 | `public.product_variants` | `id` | `bigint` | Parent / Child | `order_items.variant_id` |
| 5 | `public.orders` | `id` | `bigint` | Parent / Child | `order_items.order_id` |
| 6 | `public.wishlists` | `id` | `bigint` | Leaf (Child) | *(None)* |
| 7 | `public.order_items` | `id` | `bigint` | Leaf (Child) | *(None — read by `product_revenue_view`)* |

## 2. Foreign Key Relationships (Parent → Child)

| Parent Table (PK) | Child Table (FK) | Relationship | On Delete Rule | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `auth.users(id)` | `public.users(id)` | 1-to-1 | `CASCADE` | Links Supabase Auth login to user profile |
| `public.users(id)` | `public.wishlists(user_id)` | 1-to-Many | `CASCADE` | User's saved favorite products |
| `public.users(id)` | `public.orders(user_id)` | 1-to-Many | `RESTRICT` | Customer who placed the order |
| `public.users(id)` | `public.orders(delivery_agent_id)` | 1-to-Many | `SET NULL` | Delivery partner assigned to the order |
| `public.areas(id)` | `public.users(area_id)` | 1-to-Many | `SET NULL` | Customer's default delivery colony |
| `public.areas(id)` | `public.orders(area_id)` | 1-to-Many | `SET NULL` | Delivery colony for the order |
| `public.products(id)` | `public.product_variants(product_id)` | 1-to-Many | `CASCADE` | Pack sizes, prices & stock per product |
| `public.products(id)` | `public.wishlists(product_id)` | 1-to-Many | `CASCADE` | Product saved in a customer's wishlist |
| `public.products(id)` | `public.order_items(product_id)` | 1-to-Many | `SET NULL` | Product reference on an order line item |
| `public.product_variants(id)` | `public.order_items(variant_id)` | 1-to-Many | `SET NULL` | Exact pack size bought on an order line item |
| `public.orders(id)` | `public.order_items(order_id)` | 1-to-Many | `CASCADE` | Line items belonging to an order |

---

## 3. End-to-End Example: Ramesh's Order Lifecycle

Tracing one customer (**Ramesh Rao**) from signing up to ordering **2 × Foxtail Millet (1kg)** (`₹120` each) and **1 × Organic Toor Dal (1kg)** (`₹185`) via **GPay**, through delivery and live revenue calculation.

### Stage 1: Sign Up (`public.users`)
Ramesh signs up with **Full Name + Phone + Password** and selects **Gandhi Nagar Colony** (`areas.id = 2`).

| `id` | `name` | `phone` | `role` | `area_id` | `address` | `preferred_lang` |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: |
| `u-101` | Ramesh Rao | `9848012345` | `customer` | `2` | H.No 4-2-18 | `te` |

### Stage 2: Save Favorite (`public.wishlists`)
Ramesh taps ❤️ on **Foxtail Millet** (`products.id = 1`).

| `id` | `user_id` | `product_id` |
| :---: | :---: | :---: |
| `10` | `u-101` | `1` |

### Stage 3: Place Order (`POST /api/orders/create`)
The Vercel API verifies real DB prices (`₹120 × 2 + ₹185 × 1 = ₹425` subtotal + `₹40` delivery fee = `₹465` total), deducts variant stock, creates 1 row in `orders`, and creates 2 child rows in `order_items`.

**`public.product_variants` (stock deducted)**

| `id` | `product_id` | `weight` | `price` | `stock_count` |
| :---: | :---: | :---: | :---: | :---: |
| `2` | `1` | `1kg` | `120.00` | `20 → 18` |
| `8` | `3` | `1kg` | `185.00` | `25 → 24` |

**`public.orders` (1 parent row)** 
| `id` | `order_code` | `user_id` | `area_id` | `area_name_snapshot` | `payment_method` | `payment_channel` | `payment_status` | `status` | `subtotal` | `delivery_fee` | `total` | `delivery_agent_name` |
| :---: | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `50` | `ORG-1001` | `u-101` | `2` | Gandhi Nagar Colony | `upi` | `gpay` | `pending` | `placed` | `425.00` | `40.00` | `465.00` | `NULL` |

**`public.order_items` (2 child rows linked to `order_id = 50`)**

| `id` | `order_id` | `product_id` | `variant_id` | `product_name_en` | `product_name_te` | `category` | `weight` | `unit_price` | `qty` |
| :---: | :---: | :---: | :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| `101` | `50` | `1` | `2` | Foxtail Millet | కొర్రలు | `millets` | `1kg` | `120.00` | `2` |
| `102` | `50` | `3` | `8` | Organic Toor Dal | కందిపప్పు | `pulses` | `1kg` | `185.00` | `1` |

### Stage 4: GPay Payment Verified (`POST /api/payments/verify`)
Vercel verifies Razorpay's HMAC SHA-256 signature and updates `public.orders` (`id = 50`).

| `id` | `payment_status` | `razorpay_payment_id` | `status` |
| :---: | :---: | :---: | :---: |
| `50` | `pending → paid` | `pay_Rzp98765` | `placed` |

### Stage 5: Admin Assigns Delivery Partner (`PATCH /api/admin/orders/50`)
Admin assigns **Suresh** (`u-del-1`) and marks the order out for delivery in `public.orders` (`id = 50`).

| `id` | `status` | `delivery_agent_id` | `delivery_agent_name` | `delivery_agent_phone` |
| :---: | :---: | :---: | :--- | :--- |
| `50` | `placed → out_for_delivery` | `u-del-1` | Suresh | `9848055555` |

### Stage 6: Delivery Completed (`PATCH /api/delivery/orders/50/deliver`)
Suresh delivers the order and marks it delivered in `public.orders` (`id = 50`).

| `id` | `status` | `payment_status` |
| :---: | :---: | :---: |
| `50` | `out_for_delivery → delivered` | `paid` *(if COD, flips `pending → paid`)* |

### Stage 7: Live Revenue Report (`public.product_revenue_view`)
Automatically computed by PostgreSQL from `order_items` joined with `orders` (`WHERE status <> 'cancelled'`).

| `product_id` | `product_name_en` | `category` | `weight` | `total_qty_sold` | `total_revenue` |
| :---: | :--- | :---: | :---: | :---: | :---: |
| `1` | Foxtail Millet | `millets` | `1kg` | `2` | `240.00` |
| `3` | Organic Toor Dal | `pulses` | `1kg` | `1` | `185.00` |


## 4. Marketplace Phase 1 additions (schema.sql Part 5)

| Table | PK | Connected To (FK) | Purpose |
| :--- | :--- | :--- | :--- |
| `public.users` (new columns) | `id` | — | `username` (Main Owner login), `account_status` (active / pending / approved / rejected), `must_change_password`, `last_login_at`; roles add `retailer`, `shop_owner`, `owner` |
| `public.shop_owner_applications` | `id` | `user_id → users` (CASCADE, unique), `reviewed_by → users` (SET NULL) | One approval record per Shop Owner |
| `public.password_reset_requests` | `id` | `user_id → users` (CASCADE), `handled_by → users` (SET NULL) | Owner-assisted reset; stores only a SHA-256 hash of the one-time code |
| `public.auth_events` | `id` | — | Rate-limit counters for login / sign up / reset |
| `public.admin_audit_log` | `id` | `actor_id → users` (SET NULL) | Who approved / rejected / issued reset codes, and when |

All four new tables have RLS on with no policies (server / service_role only).

## 5. Integrity rules (schema.sql Part 6 — schema review)

| Rule | Enforced by |
| :--- | :--- |
| One active (open / code issued) password-reset request per user | `password_reset_requests_one_active_key` (partial unique index) |
| Exactly one Main Owner | `users_single_owner_key` (partial unique index) |
| Shop Owners are pending / approved / rejected; every other role is active | `users_role_status_check` |
| Phone stored as 10 digits; owner username lower-case `a-z 0-9 _ . -` | `users_phone_format_check`, `users_username_format_check` |
| Only the Main Owner can approve / reject | `review_shop_owner_application()` raises `NOT_AUTHORIZED` |
| Every foreign key is indexed; server-only id sequences are hidden from the public keys | Part 6e / 6f |
| `auth_events` older than 2 days are deleted now and then by the API | `purgeOldEvents()` in `api/_lib/security.js` |

The new CHECK constraints are `NOT VALID`: rows saved before Part 6 are not re-checked, but every new or changed row must pass.
