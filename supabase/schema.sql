-- ============================================================
-- Sri Sai Lakshmi Organic Store — Database Schema (Supabase PostgreSQL)
-- Source of Truth: Part 1 (Users & Wishlists) + Part 2 (Areas & Products)
--                  + Part 3 (Orders, Order Items & Revenue View)
--                  + Part 4 (Order integrity & security hardening)
--                  + Part 5 (Marketplace accounts — Phase 1)
--                  + Part 6 (Integrity & performance fixes from schema review)
-- New project: run the whole file once. Existing project: Parts 4, 5 and 6
-- are safe to re-run; run any of them that are not applied yet, in order.
-- ============================================================

-- ============================================================
-- PART 1: Users & Wishlists
-- ============================================================

-- 1. Users Profile Table (linked 1:1 with Supabase Auth)
CREATE TABLE public.users (
  id             uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name           text NOT NULL DEFAULT '',
  phone          text UNIQUE NOT NULL,
  email          text,
  role           text NOT NULL DEFAULT 'customer'
                   CHECK (role IN ('customer', 'admin', 'delivery')),
  area_id        bigint, -- FK to public.areas(id) attached in Part 2
  address        text DEFAULT '',
  preferred_lang text NOT NULL DEFAULT 'en'
                   CHECK (preferred_lang IN ('en', 'te')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- 2. Wishlists Table (no duplicate purchase history)
CREATE TABLE public.wishlists (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id bigint NOT NULL, -- FK to public.products(id) attached in Part 2
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, product_id)
);

CREATE INDEX idx_wishlists_user_id ON public.wishlists(user_id);

-- RLS: Users & Wishlists
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"
  ON public.users
  FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.users
  FOR INSERT
  WITH CHECK (auth.uid() = id AND role = 'customer');

CREATE POLICY "Users can update own profile"
  ON public.users
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid())
  );

CREATE POLICY "Users can view own wishlist"
  ON public.wishlists
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can add to own wishlist"
  ON public.wishlists
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can remove from own wishlist"
  ON public.wishlists
  FOR DELETE
  USING (auth.uid() = user_id);


-- ============================================================
-- PART 2: Areas, Products & Product Variants
-- ============================================================

-- 3. Delivery Areas Table
CREATE TABLE public.areas (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name_en    text NOT NULL,
  name_te    text NOT NULL DEFAULT '',
  pincode    text,
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Products Table
CREATE TABLE public.products (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name_en    text NOT NULL,
  name_te    text NOT NULL DEFAULT '',
  desc_en    text DEFAULT '',
  desc_te    text DEFAULT '',
  category   text NOT NULL, -- e.g. 'grains', 'pulses', 'millets', 'oils', 'spices', etc.
  tag_en     text,
  tag_te     text,
  image_url  text, -- Public URL from Supabase Storage (nullable)
  in_stock   boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Product Variants Table (weights, prices, optional stock per pack)
CREATE TABLE public.product_variants (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id  bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  weight      text NOT NULL, -- e.g. '250g', '500g', '1kg', '5kg'
  price       numeric(10, 2) NOT NULL CHECK (price >= 0),
  stock_count integer CHECK (stock_count IS NULL OR stock_count >= 0),
  UNIQUE (product_id, weight)
);

CREATE INDEX idx_products_category ON public.products(category);
CREATE INDEX idx_product_variants_product_id ON public.product_variants(product_id);

-- Attach Foreign Keys Deferred from Part 1
ALTER TABLE public.users
  ADD CONSTRAINT fk_users_area
  FOREIGN KEY (area_id) REFERENCES public.areas(id) ON DELETE SET NULL;

ALTER TABLE public.wishlists
  ADD CONSTRAINT fk_wishlists_product
  FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

-- RLS: Areas, Products & Variants
ALTER TABLE public.areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view active areas"
  ON public.areas
  FOR SELECT
  USING (is_active = true);

CREATE POLICY "Anyone can view products"
  ON public.products
  FOR SELECT
  USING (true);

CREATE POLICY "Anyone can view product variants"
  ON public.product_variants
  FOR SELECT
  USING (true);

CREATE POLICY "Admins can manage areas"
  ON public.areas
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

CREATE POLICY "Admins can manage products"
  ON public.products
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

CREATE POLICY "Admins can manage product variants"
  ON public.product_variants
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );


-- ============================================================
-- PART 3: Orders, Order Items & Revenue View
-- ============================================================

-- 6. Orders Table
CREATE TABLE public.orders (
  id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_code           text UNIQUE NOT NULL, -- e.g. 'ORG-1001'
  user_id              uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  area_id              bigint REFERENCES public.areas(id) ON DELETE SET NULL,
  area_name_snapshot   text NOT NULL DEFAULT '',
  address              text NOT NULL,
  customer_name        text NOT NULL,
  customer_phone       text NOT NULL,
  slot                 text NOT NULL CHECK (slot IN ('morning', 'evening')),
  payment_method       text NOT NULL CHECK (payment_method IN ('upi', 'cod')),
  payment_channel      text CHECK (payment_channel IN ('gpay', 'phonepe', 'cod')),
  payment_status       text NOT NULL DEFAULT 'pending'
                         CHECK (payment_status IN ('pending', 'paid', 'refund_needed')),
  razorpay_order_id    text,
  razorpay_payment_id  text,
  status               text NOT NULL DEFAULT 'placed'
                         CHECK (status IN ('placed', 'confirmed', 'out_for_delivery', 'delivered', 'cancelled')),
  subtotal             numeric(10, 2) NOT NULL CHECK (subtotal >= 0),
  delivery_fee         numeric(10, 2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  total                numeric(10, 2) NOT NULL CHECK (total >= 0),
  delivery_agent_id    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  delivery_agent_name  text,
  delivery_agent_phone text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- 7. Order Items Table (snapshots product & price at purchase time)
CREATE TABLE public.order_items (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id        bigint NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id      bigint REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id      bigint REFERENCES public.product_variants(id) ON DELETE SET NULL,
  product_name_en text NOT NULL,
  product_name_te text NOT NULL DEFAULT '',
  category        text NOT NULL,
  weight          text NOT NULL,
  unit_price      numeric(10, 2) NOT NULL CHECK (unit_price >= 0),
  qty             integer NOT NULL CHECK (qty > 0)
);

CREATE INDEX idx_orders_user_id ON public.orders(user_id);
CREATE INDEX idx_orders_status ON public.orders(status);
CREATE INDEX idx_orders_delivery_agent_id ON public.orders(delivery_agent_id);
CREATE INDEX idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX idx_order_items_product_id ON public.order_items(product_id);

-- 8. Product Revenue View (live business analytics, excludes cancelled orders)
CREATE OR REPLACE VIEW public.product_revenue_view AS
SELECT
  oi.product_id,
  oi.product_name_en,
  oi.product_name_te,
  oi.category,
  oi.weight,
  SUM(oi.qty)                  AS total_qty_sold,
  SUM(oi.unit_price * oi.qty)  AS total_revenue
FROM public.order_items oi
JOIN public.orders o ON o.id = oi.order_id
WHERE o.status <> 'cancelled'
GROUP BY
  oi.product_id,
  oi.product_name_en,
  oi.product_name_te,
  oi.category,
  oi.weight;

-- RLS: Orders & Order Items
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

-- Customers can only read their own orders and items.
-- All order mutations (creation, cancellation with refund_needed flip,
-- Razorpay verification, and Admin/Delivery status transitions) go through
-- Vercel /api/* endpoints using Supabase service_role.
CREATE POLICY "Customers can view own orders"
  ON public.orders
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Customers can view own order items"
  ON public.order_items
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND o.user_id = auth.uid()
    )
  );


-- ============================================================
-- Table Privileges (required alongside RLS in Supabase Postgres)
-- ============================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.areas, public.products, public.product_variants TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.users TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.wishlists TO authenticated;
GRANT SELECT ON public.orders, public.order_items TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;


-- ============================================================
-- PART 4: Order Integrity & Security Hardening
-- Safe to re-run. If Parts 1-3 are already applied to your Supabase
-- project, run ONLY this part in the SQL editor.
-- ============================================================

-- 4a. Revenue view must not be readable with the public anon key.
--     Views run with the owner's rights by default (bypassing RLS) and
--     Supabase auto-grants new objects in `public` to anon/authenticated.
ALTER VIEW public.product_revenue_view SET (security_invoker = true);
REVOKE ALL ON public.product_revenue_view FROM anon, authenticated;

-- 4b. Customers may only edit their own profile fields — never phone or role.
REVOKE UPDATE ON public.users FROM authenticated;
GRANT UPDATE (name, email, area_id, address, preferred_lang, updated_at)
  ON public.users TO authenticated;

-- 4c. Atomic order placement: stock check + deduction, order row and item
--     rows in ONE transaction. Prevents overselling when two customers
--     check out at the same time, and never leaves half-created orders.
CREATE OR REPLACE FUNCTION public.place_order(p_order jsonb, p_items jsonb)
RETURNS public.orders
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_item  jsonb;
  v_order public.orders;
BEGIN
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    UPDATE public.product_variants
       SET stock_count = stock_count - (v_item->>'qty')::int
     WHERE id = (v_item->>'variant_id')::bigint
       AND (stock_count IS NULL OR stock_count >= (v_item->>'qty')::int);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', v_item->>'variant_id';
    END IF;
  END LOOP;

  INSERT INTO public.orders (
    order_code, user_id, area_id, area_name_snapshot, address,
    customer_name, customer_phone, slot, payment_method, payment_channel,
    payment_status, razorpay_order_id, status, subtotal, delivery_fee, total
  ) VALUES (
    p_order->>'order_code',
    (p_order->>'user_id')::uuid,
    (p_order->>'area_id')::bigint,
    COALESCE(p_order->>'area_name_snapshot', ''),
    p_order->>'address',
    p_order->>'customer_name',
    p_order->>'customer_phone',
    p_order->>'slot',
    p_order->>'payment_method',
    p_order->>'payment_channel',
    'pending',
    p_order->>'razorpay_order_id',
    'placed',
    (p_order->>'subtotal')::numeric,
    (p_order->>'delivery_fee')::numeric,
    (p_order->>'total')::numeric
  )
  RETURNING * INTO v_order;

  INSERT INTO public.order_items (
    order_id, product_id, variant_id, product_name_en, product_name_te,
    category, weight, unit_price, qty
  )
  SELECT
    v_order.id,
    (i->>'product_id')::bigint,
    (i->>'variant_id')::bigint,
    i->>'product_name_en',
    COALESCE(i->>'product_name_te', ''),
    i->>'category',
    i->>'weight',
    (i->>'unit_price')::numeric,
    (i->>'qty')::int
  FROM jsonb_array_elements(p_items) AS i;

  RETURN v_order;
END;
$$;

-- 4d. Atomic cancellation that puts stock back on the shelf.
--     p_user_id set   => customer cancel (own order, only while 'placed').
--     p_user_id NULL  => admin cancel (any order not yet delivered).
CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id bigint, p_user_id uuid DEFAULT NULL)
RETURNS public.orders
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF NOT FOUND OR (p_user_id IS NOT NULL AND v_order.user_id <> p_user_id) THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND';
  END IF;

  IF v_order.status IN ('delivered', 'cancelled')
     OR (p_user_id IS NOT NULL AND v_order.status <> 'placed') THEN
    RAISE EXCEPTION 'INVALID_STATUS:%', v_order.status;
  END IF;

  UPDATE public.product_variants pv
     SET stock_count = pv.stock_count + s.qty
    FROM (
      SELECT variant_id, SUM(qty)::int AS qty
        FROM public.order_items
       WHERE order_id = p_order_id AND variant_id IS NOT NULL
       GROUP BY variant_id
    ) s
   WHERE pv.id = s.variant_id
     AND pv.stock_count IS NOT NULL;

  UPDATE public.orders
     SET status = 'cancelled',
         payment_status = CASE WHEN payment_status = 'paid' THEN 'refund_needed' ELSE payment_status END,
         updated_at = now()
   WHERE id = p_order_id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 4e. These functions trust their inputs, so ONLY the server (service_role)
--     may call them. Without this, anyone holding the anon key could call
--     /rest/v1/rpc/place_order with made-up prices.
REVOKE ALL ON FUNCTION public.place_order(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order(bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_order(bigint, uuid) TO service_role;


-- ============================================================
-- PART 5: Marketplace Accounts — Phase 1 (Sri Sai Lakshmi Organic Store)
-- Retailer / Shop Owner / Main Owner roles, account status,
-- shop-owner approvals, password-reset requests, rate limits & audit.
-- Safe to re-run. If Parts 1-4 are already applied to your Supabase
-- project, run ONLY this part in the SQL editor.
-- Passwords are NEVER stored here: Supabase Auth keeps only a bcrypt hash.
-- ============================================================

-- 5a. Users: new roles, account status, owner username, last login.
--     'customer' / 'admin' / 'delivery' are kept for existing accounts.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('customer', 'admin', 'delivery', 'retailer', 'shop_owner', 'owner'));

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_account_status_check;
ALTER TABLE public.users ADD CONSTRAINT users_account_status_check
  CHECK (account_status IN ('active', 'pending', 'approved', 'rejected'));

-- The Main Owner signs in with a username instead of a phone number.
ALTER TABLE public.users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_identifier_check;
ALTER TABLE public.users ADD CONSTRAINT users_identifier_check
  CHECK (phone IS NOT NULL OR username IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_key
  ON public.users (lower(username)) WHERE username IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_role_status ON public.users (role, account_status);

-- Profiles are created only by the server (POST /api/auth), never by the
-- browser, so a user can never pick their own role or account status.
DROP POLICY IF EXISTS "Users can insert own profile" ON public.users;
REVOKE INSERT ON public.users FROM authenticated;

-- 5b. Shop Owner applications (one per shop-owner account).
CREATE TABLE IF NOT EXISTS public.shop_owner_applications (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id          uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  status           text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_at     timestamptz NOT NULL DEFAULT now(),
  reviewed_by      uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at      timestamptz,
  rejection_reason text
);
CREATE INDEX IF NOT EXISTS idx_shop_owner_applications_status
  ON public.shop_owner_applications (status, submitted_at);

-- 5c. Password reset requests (owner-assisted, single-use short-lived code).
--     Only a SHA-256 hash of the reset code is stored — never a password.
CREATE TABLE IF NOT EXISTS public.password_reset_requests (
  id                     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id                uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status                 text NOT NULL DEFAULT 'open'
                           CHECK (status IN ('open', 'code_issued', 'completed', 'dismissed')),
  requested_at           timestamptz NOT NULL DEFAULT now(),
  handled_by             uuid REFERENCES public.users(id) ON DELETE SET NULL,
  handled_at             timestamptz,
  reset_token_hash       text,
  reset_token_expires_at timestamptz,
  completed_at           timestamptz
);
CREATE INDEX IF NOT EXISTS idx_password_reset_requests_status
  ON public.password_reset_requests (status, requested_at);
CREATE INDEX IF NOT EXISTS idx_password_reset_requests_user
  ON public.password_reset_requests (user_id);

-- 5d. Auth events for rate limiting login / signup / reset endpoints.
CREATE TABLE IF NOT EXISTS public.auth_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       text NOT NULL,
  key        text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auth_events_lookup
  ON public.auth_events (kind, key, created_at);

-- 5e. Audit trail for Main Owner actions (approvals, reset codes, ...).
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  action      text NOT NULL,
  target_type text NOT NULL,
  target_id   text,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created ON public.admin_audit_log (created_at);

-- RLS on with NO policies: only the server (service_role) can read/write.
ALTER TABLE public.shop_owner_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_owner_applications, public.password_reset_requests,
              public.auth_events, public.admin_audit_log
  FROM anon, authenticated;

-- 5f. Approve / reject a Shop Owner in ONE transaction: application row,
--     account status and audit record always change together.
--     The owner may also reverse a decision (approved <-> rejected).
CREATE OR REPLACE FUNCTION public.review_shop_owner_application(
  p_application_id bigint,
  p_decision       text,
  p_reviewer       uuid,
  p_reason         text DEFAULT NULL
)
RETURNS public.shop_owner_applications
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_app public.shop_owner_applications;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'INVALID_DECISION';
  END IF;

  -- Only the Main Owner may approve or reject (defence in depth: the API checks too).
  IF NOT EXISTS (
    SELECT 1 FROM public.users
     WHERE id = p_reviewer AND role = 'owner' AND account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED';
  END IF;

  SELECT * INTO v_app
    FROM public.shop_owner_applications
   WHERE id = p_application_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'APPLICATION_NOT_FOUND';
  END IF;

  IF v_app.status = p_decision THEN
    RAISE EXCEPTION 'INVALID_STATUS:%', v_app.status;
  END IF;

  UPDATE public.shop_owner_applications
     SET status = p_decision,
         reviewed_by = p_reviewer,
         reviewed_at = now(),
         rejection_reason = CASE
           WHEN p_decision = 'rejected' THEN NULLIF(btrim(COALESCE(p_reason, '')), '')
           ELSE NULL
         END
   WHERE id = p_application_id
  RETURNING * INTO v_app;

  UPDATE public.users
     SET account_status = p_decision,
         updated_at = now()
   WHERE id = v_app.user_id
     AND role = 'shop_owner';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'APPLICATION_NOT_FOUND';
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, action, target_type, target_id, details)
  VALUES (
    p_reviewer,
    'shop_owner_' || p_decision,
    'shop_owner_application',
    v_app.id::text,
    jsonb_build_object('user_id', v_app.user_id, 'reason', v_app.rejection_reason)
  );

  RETURN v_app;
END;
$$;

REVOKE ALL ON FUNCTION public.review_shop_owner_application(bigint, text, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_shop_owner_application(bigint, text, uuid, text)
  TO service_role;


-- ============================================================
-- PART 6: Integrity & Performance Fixes (schema review)
-- Safe to re-run. Run after Part 5.
-- ============================================================

-- 6a. At most ONE active password-reset request per user. The API checks
--     before inserting, but two quick "Forgot password" taps could both pass
--     that check; the database now guarantees it. Older duplicates (if any)
--     are closed first, keeping the newest one.
UPDATE public.password_reset_requests r
   SET status = 'dismissed',
       reset_token_hash = NULL,
       reset_token_expires_at = NULL
 WHERE r.status IN ('open', 'code_issued')
   AND EXISTS (
     SELECT 1 FROM public.password_reset_requests n
      WHERE n.user_id = r.user_id
        AND n.status IN ('open', 'code_issued')
        AND n.id > r.id
   );
CREATE UNIQUE INDEX IF NOT EXISTS password_reset_requests_one_active_key
  ON public.password_reset_requests (user_id)
  WHERE status IN ('open', 'code_issued');

-- 6b. There is exactly one Main Owner account.
CREATE UNIQUE INDEX IF NOT EXISTS users_single_owner_key
  ON public.users (role)
  WHERE role = 'owner';

-- 6c. Account status must make sense for the role:
--     Shop Owners move pending -> approved / rejected; everyone else is active.
--     NOT VALID = existing rows are not re-checked, new and changed rows are.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_status_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_status_check CHECK (
  (role = 'shop_owner' AND account_status IN ('pending', 'approved', 'rejected'))
  OR (role <> 'shop_owner' AND account_status = 'active')
) NOT VALID;

-- 6d. Phone numbers are stored as 10 digits only (no +91, spaces or dashes),
--     so "unique phone number" cannot be bypassed by a different spelling.
--     Owner usernames are stored lower-case.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_phone_format_check;
ALTER TABLE public.users ADD CONSTRAINT users_phone_format_check
  CHECK (phone IS NULL OR phone ~ '^[0-9]{10}$') NOT VALID;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_username_format_check;
ALTER TABLE public.users ADD CONSTRAINT users_username_format_check
  CHECK (username IS NULL OR username ~ '^[a-z0-9_.-]{3,40}$') NOT VALID;

-- 6e. Indexes for foreign keys that had none (faster joins, and deleting a
--     user / product / area no longer scans whole tables).
CREATE INDEX IF NOT EXISTS idx_users_area_id ON public.users (area_id);
CREATE INDEX IF NOT EXISTS idx_wishlists_product_id ON public.wishlists (product_id);
CREATE INDEX IF NOT EXISTS idx_orders_area_id ON public.orders (area_id);
CREATE INDEX IF NOT EXISTS idx_order_items_variant_id ON public.order_items (variant_id);
CREATE INDEX IF NOT EXISTS idx_shop_owner_applications_reviewed_by
  ON public.shop_owner_applications (reviewed_by);
CREATE INDEX IF NOT EXISTS idx_password_reset_requests_handled_by
  ON public.password_reset_requests (handled_by);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_actor_id ON public.admin_audit_log (actor_id);

-- 6f. Supabase auto-grants new sequences in 'public' to the public keys.
--     The Part 5 tables are server-only, so their id counters are too.
REVOKE ALL ON SEQUENCE public.shop_owner_applications_id_seq,
                       public.password_reset_requests_id_seq,
                       public.auth_events_id_seq,
                       public.admin_audit_log_id_seq
  FROM anon, authenticated;

-- 6g. Rate-limit events only matter for about an hour. The API deletes rows
--     older than 2 days now and then; this index keeps that delete cheap.
CREATE INDEX IF NOT EXISTS idx_auth_events_created ON public.auth_events (created_at);


-- ============================================================
-- PART 7: Web Push Notification Subscriptions (Admin + Customers)
--   user_id IS NULL  → Admin / Store alert device (max 3)
--   user_id NOT NULL → Customer device for order status updates
-- ============================================================

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid REFERENCES public.users(id) ON DELETE CASCADE,
  label      text NOT NULL DEFAULT 'Admin Phone',
  endpoint   text NOT NULL UNIQUE,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id
  ON public.push_subscriptions (user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.push_subscriptions_id_seq FROM anon, authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;
GRANT ALL ON SEQUENCE public.push_subscriptions_id_seq TO service_role;
