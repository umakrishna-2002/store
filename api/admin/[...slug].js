const { getAdminSupabase, sendJson } = require('../_lib/supabase');
const { parseBody } = require('../_lib/auth');
const { requirePin } = require('../_lib/pin');

function getSlugParts(req) {
  const raw = req.query && req.query.slug;
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw) return raw.split('/').filter(Boolean);
  const path = String(req.url || '').split('?')[0].replace(/^\/api\/admin\/?/, '');
  return path ? path.split('/').filter(Boolean) : [];
}

/**
 * Unified PIN-protected Seller / Admin Router (/api/admin/*)
 *  - GET    /api/admin/orders
 *  - PATCH  /api/admin/orders/[id]
 *  - POST   /api/admin/products
 *  - PATCH  /api/admin/products/[id]
 *  - DELETE /api/admin/products/[id]
 *  - POST   /api/admin/areas
 *  - DELETE /api/admin/areas/[id]
 *  - GET    /api/admin/revenue
 */
module.exports = async function handler(req, res) {
  if (!requirePin(req, res, { headerName: 'x-admin-pin', envName: 'ADMIN_PIN', label: 'Admin' })) {
    return;
  }

  const parts = getSlugParts(req);
  const resource = parts[0] || '';
  const idParam = parts[1] ? Number(parts[1]) : null;
  const admin = getAdminSupabase();

  try {
    // 1. GET /api/admin/orders
    if (resource === 'orders' && !idParam && req.method === 'GET') {
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      let query = admin
        .from('orders')
        .select('*, order_items(*)')
        .order('created_at', { ascending: false });

      if (statusFilter && statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }

      const [{ data: ordersData, error: ordErr }, { data: variantsData }] = await Promise.all([
        query,
        admin.from('product_variants').select('stock_count')
      ]);

      if (ordErr) {
        return sendJson(res, 500, { error: 'Failed to load orders', details: ordErr.message });
      }

      const orders = (ordersData || []).map((o) => {
        const items = o.order_items || [];
        const copy = { ...o, items };
        delete copy.order_items;
        return copy;
      });

      const pendingCount = orders.filter((o) => o.status === 'placed' || o.status === 'confirmed').length;
      const totalRevenue = orders
        .filter((o) => o.status !== 'cancelled')
        .reduce((sum, o) => sum + Number(o.total || 0), 0);
      const lowStockCount = (variantsData || []).filter(
        (v) => v.stock_count !== null && Number(v.stock_count) <= 5
      ).length;

      return sendJson(res, 200, {
        orders,
        kpis: {
          pending_orders: pendingCount,
          total_revenue: Number(totalRevenue.toFixed(2)),
          low_stock_variants: lowStockCount
        }
      });
    }

    // 2. PATCH /api/admin/orders/[id]
    if (resource === 'orders' && idParam && req.method === 'PATCH') {
      const body = parseBody(req);
      const allowedStatuses = ['confirmed', 'out_for_delivery', 'cancelled'];
      const updates = { updated_at: new Date().toISOString() };

      if (body.status) {
        if (!allowedStatuses.includes(body.status)) {
          return sendJson(res, 400, { error: `Status must be one of: ${allowedStatuses.join(', ')}` });
        }
        updates.status = body.status;
      }
      if (body.delivery_agent_id !== undefined) updates.delivery_agent_id = body.delivery_agent_id || null;
      if (typeof body.delivery_agent_name === 'string') updates.delivery_agent_name = body.delivery_agent_name.trim() || null;
      if (typeof body.delivery_agent_phone === 'string') updates.delivery_agent_phone = body.delivery_agent_phone.trim() || null;

      if (updates.status === 'cancelled') {
        const { data: existing } = await admin
          .from('orders')
          .select('payment_status')
          .eq('id', idParam)
          .single();
        if (existing && existing.payment_status === 'paid') {
          updates.payment_status = 'refund_needed';
        }
      }

      const { data, error } = await admin
        .from('orders')
        .update(updates)
        .eq('id', idParam)
        .select('*')
        .single();

      if (error) {
        return sendJson(res, 400, { error: 'Failed to update order', details: error.message });
      }
      return sendJson(res, 200, { order: data });
    }

    // 3. POST /api/admin/products
    if (resource === 'products' && !idParam && req.method === 'POST') {
      const body = parseBody(req);
      const nameEn = String(body.name_en || '').trim();
      const category = String(body.category || '').trim().toLowerCase();
      const variants = Array.isArray(body.variants) ? body.variants : [];

      if (!nameEn || !category || variants.length === 0) {
        return sendJson(res, 400, { error: 'name_en, category, and at least one variant are required.' });
      }

      const { data: product, error: prodErr } = await admin
        .from('products')
        .insert({
          name_en: nameEn,
          name_te: String(body.name_te || '').trim(),
          desc_en: String(body.desc_en || '').trim(),
          desc_te: String(body.desc_te || '').trim(),
          category,
          tag_en: body.tag_en ? String(body.tag_en).trim() : null,
          tag_te: body.tag_te ? String(body.tag_te).trim() : null,
          image_url: body.image_url ? String(body.image_url).trim() : null,
          in_stock: body.in_stock !== false
        })
        .select('*')
        .single();

      if (prodErr || !product) {
        return sendJson(res, 400, { error: 'Failed to create product', details: prodErr?.message });
      }

      const variantRows = variants.map((v) => ({
        product_id: product.id,
        weight: String(v.weight || '').trim(),
        price: Number(v.price),
        stock_count: v.stock_count === null || v.stock_count === undefined ? null : Number(v.stock_count)
      }));

      const { data: createdVars, error: varErr } = await admin
        .from('product_variants')
        .insert(variantRows)
        .select('*');

      if (varErr) {
        await admin.from('products').delete().eq('id', product.id);
        return sendJson(res, 400, { error: 'Failed to save product variants', details: varErr.message });
      }

      return sendJson(res, 201, { product: { ...product, variants: createdVars || [] } });
    }

    // 4. PATCH /api/admin/products/[id]
    if (resource === 'products' && idParam && req.method === 'PATCH') {
      const body = parseBody(req);
      const prodUpdates = { updated_at: new Date().toISOString() };

      if (typeof body.name_en === 'string') prodUpdates.name_en = body.name_en.trim();
      if (typeof body.name_te === 'string') prodUpdates.name_te = body.name_te.trim();
      if (typeof body.category === 'string') prodUpdates.category = body.category.trim().toLowerCase();
      if (typeof body.image_url === 'string') prodUpdates.image_url = body.image_url.trim() || null;
      if (typeof body.in_stock === 'boolean') prodUpdates.in_stock = body.in_stock;

      const { data: product, error: prodErr } = await admin
        .from('products')
        .update(prodUpdates)
        .eq('id', idParam)
        .select('*')
        .single();

      if (prodErr) {
        return sendJson(res, 400, { error: 'Failed to update product', details: prodErr.message });
      }

      if (body.variant && body.variant.id) {
        const vUpdates = {};
        if (body.variant.price !== undefined) vUpdates.price = Number(body.variant.price);
        if (body.variant.stock_count !== undefined) {
          vUpdates.stock_count = body.variant.stock_count === null ? null : Number(body.variant.stock_count);
        }
        const { error: varErr } = await admin
          .from('product_variants')
          .update(vUpdates)
          .eq('id', Number(body.variant.id))
          .eq('product_id', idParam);

        if (varErr) {
          return sendJson(res, 400, { error: 'Failed to update variant', details: varErr.message });
        }
      }

      return sendJson(res, 200, { product });
    }

    // 5. DELETE /api/admin/products/[id]
    if (resource === 'products' && idParam && req.method === 'DELETE') {
      const { error } = await admin.from('products').delete().eq('id', idParam);
      if (error) {
        return sendJson(res, 400, { error: 'Failed to delete product', details: error.message });
      }
      return sendJson(res, 200, { deleted: true, id: idParam });
    }

    // 6. POST /api/admin/areas
    if (resource === 'areas' && !idParam && req.method === 'POST') {
      const body = parseBody(req);
      const nameEn = String(body.name_en || '').trim();
      if (!nameEn) {
        return sendJson(res, 400, { error: 'name_en is required.' });
      }

      const { data, error } = await admin
        .from('areas')
        .insert({
          name_en: nameEn,
          name_te: String(body.name_te || '').trim(),
          pincode: body.pincode ? String(body.pincode).trim() : null,
          is_active: true
        })
        .select('*')
        .single();

      if (error) {
        return sendJson(res, 400, { error: 'Failed to add area', details: error.message });
      }
      return sendJson(res, 201, { area: data });
    }

    // 7. DELETE /api/admin/areas/[id]
    if (resource === 'areas' && idParam && req.method === 'DELETE') {
      const { error } = await admin.from('areas').delete().eq('id', idParam);
      if (error) {
        return sendJson(res, 400, { error: 'Failed to delete area', details: error.message });
      }
      return sendJson(res, 200, { deleted: true, id: idParam });
    }

    // 8. GET /api/admin/revenue
    if (resource === 'revenue' && req.method === 'GET') {
      const { data, error } = await admin
        .from('product_revenue_view')
        .select('*')
        .order('total_revenue', { ascending: false });

      if (error) {
        return sendJson(res, 500, { error: 'Failed to load revenue report', details: error.message });
      }
      return sendJson(res, 200, { revenue: data || [] });
    }

    return sendJson(res, 404, { error: 'Admin endpoint not found' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};
