-- ============================================================
-- Prakriti Organics — Phase 2 Database Schema (Supabase PostgreSQL)
-- Source of Truth: Part 1 (Users & Wishlists) + Part 2 (Areas & Products)
--                  + Part 3 (Orders, Order Items & Revenue View)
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
