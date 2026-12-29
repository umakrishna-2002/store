const crypto = require('crypto');
const { getAdminSupabase, sendJson, describeServerError } = require('../_lib/supabase');
const { parseBody, requireAccount } = require('../_lib/auth');
const { requirePin } = require('../_lib/pin');
const { mapOrderRpcError } = require('../_lib/orders');
const { isPushConfigured, sendOrderStatusNotification } = require('../_lib/push');

const MAX_PUSH_DEVICES = 3;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i;

function getImageBucket() {
  return String(process.env.SUPABASE_STORAGE_BUCKET || 'product-image').trim() || 'product-image';
}

/**
 * Uploads a base64 product image to Supabase Storage first and returns its public URL.
 * - Real Supabase: uploads binary JPEG/PNG/WebP to `product-image` bucket and returns public URL.
 * - Local fake/demo DB (no admin.storage): keeps the data URL so local preview works.
 * - Regular http(s):// or /images/... URLs pass through unchanged.
 */
async function resolveProductImage(admin, rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return { url: null, uploadedPath: null };

  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    return { url: trimmed, uploadedPath: null };
  }

  const match = DATA_IMAGE_RE.exec(trimmed);
  if (!match) {
    return { error: 'Only JPEG, PNG, or WebP images are allowed.' };
  }

  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const contentType = rawExt === 'jpg' ? 'image/jpeg' : `image/${rawExt}`;
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    return { error: 'Product image must be under 2 MB.' };
  }

  // Local demo/test fake client has no storage adapter — preserve data URL locally.
  if (!admin.storage || typeof admin.storage.from !== 'function') {
    return { url: trimmed, uploadedPath: null };
  }

  const bucket = getImageBucket();
  const filePath = `products/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const { error: uploadErr } = await admin.storage
    .from(bucket)
    .upload(filePath, buffer, { contentType, cacheControl: '31536000', upsert: false });

  if (uploadErr) {
    console.error('Failed to upload product image to storage:', uploadErr.message);
    return { error: 'Failed to upload product image to storage.' };
  }

  const { data } = admin.storage.from(bucket).getPublicUrl(filePath);
  if (!data || !data.publicUrl) {
    await removeStoredPaths(admin, [filePath]);
    return { error: 'Failed to generate public URL for product image.' };
  }
  return { url: data.publicUrl, uploadedPath: filePath };
}

function extractBucketPath(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  const bucket = getImageBucket();
  const marker = `/storage/v1/object/public/${bucket}/`;
  const idx = imageUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(imageUrl.slice(idx + marker.length).split('?')[0]) || null;
}

async function removeStoredPaths(admin, paths) {
  const clean = (paths || []).filter(Boolean);
  if (!clean.length || !admin.storage || typeof admin.storage.from !== 'function') return;
  try {
    await admin.storage.from(getImageBucket()).remove(clean);
  } catch (err) {
    console.error('Best-effort storage cleanup failed:', err && err.message);
  }
}

// Target status -> statuses it may be reached from (admin side).
const ORDER_TRANSITIONS = {
  confirmed: ['placed'],
  out_for_delivery: ['placed', 'confirmed'],
  delivered: ['placed', 'confirmed', 'out_for_delivery'],
  cancelled: ['placed', 'confirmed', 'out_for_delivery']
};

/** Returns a clean variant row, or a string describing what is wrong. */
function validateVariant(v) {
  const weight = String((v && v.weight) || '').trim();
  const price = Number(v && v.price);
  const rawStock = v ? v.stock_count : undefined;
  const stock = rawStock === null || rawStock === undefined || rawStock === '' ? null : Number(rawStock);

  if (!weight) return 'Every variant needs a weight (e.g. 500g, 1kg).';
  if (!Number.isFinite(price) || price <= 0) return `Price for ${weight} must be greater than 0.`;
  if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
    return `Stock for ${weight} must be a whole number of 0 or more.`;
  }
  return { weight, price, stock_count: stock };
}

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
  const hasBearer = /^Bearer\s+.+/i.test(req.headers.authorization || req.headers.Authorization || '');
  if (hasBearer) {
    const ownerAuth = await requireAccount(req, res, { roles: ['owner'], statuses: ['active'] });
    if (!ownerAuth) return;
  } else if (!requirePin(req, res, { headerName: 'x-admin-pin', envName: 'ADMIN_PIN', label: 'Admin' })) {
    return;
  }

  const parts = getSlugParts(req);
  const resource = parts[0] || '';
  const idParam = parts[1] ? Number(parts[1]) : null;

  try {
    // Inside try: a missing database setting becomes a clean JSON error, not a crash.
    const admin = getAdminSupabase();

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

      const [{ data: ordersData, error: ordErr }, { data: variantsData }, { count: usersCount }] = await Promise.all([
        query,
        admin.from('product_variants').select('stock_count'),
        admin.from('users').select('id', { count: 'exact' }).in('role', ['customer', 'retailer']).limit(0)
      ]);

      if (ordErr) {
        console.error('Failed to load orders', ordErr.message);
        return sendJson(res, 500, { error: 'Failed to load orders' });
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
          low_stock_variants: lowStockCount,
          total_users: usersCount || 0
        }
      });
    }

    // 2. PATCH /api/admin/orders/[id]
    if (resource === 'orders' && idParam && req.method === 'PATCH') {
      const body = parseBody(req);
      const updates = { updated_at: new Date().toISOString() };

      const { data: existing, error: fetchErr } = await admin
        .from('orders')
        .select('id, status, payment_method, payment_status')
        .eq('id', idParam)
        .single();
      if (fetchErr || !existing) {
        return sendJson(res, 404, { error: 'Order not found.' });
      }

      if (body.status !== undefined && body.status !== existing.status) {
        const allowedFrom = ORDER_TRANSITIONS[body.status];
        if (!allowedFrom) {
          return sendJson(res, 400, {
            error: `Status must be one of: ${Object.keys(ORDER_TRANSITIONS).join(', ')}`
          });
        }
        if (!allowedFrom.includes(existing.status)) {
          return sendJson(res, 409, {
            error: `Cannot change order from "${existing.status}" to "${body.status}".`
          });
        }
        if (
          body.status === 'out_for_delivery' &&
          existing.payment_method === 'upi' &&
          existing.payment_status !== 'paid'
        ) {
          return sendJson(res, 409, { error: 'UPI payment for this order has not been received yet.' });
        }

        // Cancellation restores stock and flags refunds in one transaction
        if (body.status === 'cancelled') {
          const { data: cancelled, error: cancelErr } = await admin.rpc('cancel_order', {
            p_order_id: idParam,
            p_user_id: null
          });
          if (cancelErr || !cancelled) {
            const mapped = mapOrderRpcError(cancelErr);
            return sendJson(res, mapped.status, mapped.body);
          }
          await sendOrderStatusNotification(admin, cancelled);
          return sendJson(res, 200, { order: cancelled });
        }

        updates.status = body.status;
        if (body.status === 'delivered' && existing.payment_method === 'cod') {
          updates.payment_status = 'paid';
        }
      } else if (['delivered', 'cancelled'].includes(existing.status)) {
        return sendJson(res, 409, { error: `Order is already ${existing.status}.` });
      }

      if (body.delivery_agent_id !== undefined) updates.delivery_agent_id = body.delivery_agent_id || null;
      if (typeof body.delivery_agent_name === 'string') updates.delivery_agent_name = body.delivery_agent_name.trim() || null;
      if (typeof body.delivery_agent_phone === 'string') updates.delivery_agent_phone = body.delivery_agent_phone.trim() || null;

      // Guard against a concurrent status change between our read and write
      const { data, error } = await admin
        .from('orders')
        .update(updates)
        .eq('id', idParam)
        .eq('status', existing.status)
        .select('*')
        .maybeSingle();

      if (error) {
        console.error('Failed to update order', error.message);
        return sendJson(res, 400, { error: 'Failed to update order' });
      }
      if (!data) {
        return sendJson(res, 409, { error: 'Order was changed by someone else. Please refresh.' });
      }
      if (updates.status) {
        await sendOrderStatusNotification(admin, data);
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

      const cleanVariants = [];
      for (const v of variants) {
        const result = validateVariant(v);
        if (typeof result === 'string') return sendJson(res, 400, { error: result });
        cleanVariants.push(result);
      }

      const resolvedImg = await resolveProductImage(admin, body.image_url);
      if (resolvedImg.error) {
        return sendJson(res, 400, { error: resolvedImg.error });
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
          image_url: resolvedImg.url,
          in_stock: body.in_stock !== false
        })
        .select('*')
        .single();

      if (prodErr || !product) {
        await removeStoredPaths(admin, [resolvedImg.uploadedPath]);
        console.error('Failed to create product', prodErr?.message);
        return sendJson(res, 400, { error: 'Failed to create product' });
      }

      const variantRows = cleanVariants.map((v) => ({ product_id: product.id, ...v }));

      const { data: createdVars, error: varErr } = await admin
        .from('product_variants')
        .insert(variantRows)
        .select('*');

      if (varErr) {
        await admin.from('products').delete().eq('id', product.id);
        await removeStoredPaths(admin, [resolvedImg.uploadedPath]);
        console.error('Failed to save product variants', varErr.message);
        return sendJson(res, 400, { error: 'Failed to save product variants' });
      }

      return sendJson(res, 201, { product: { ...product, variants: createdVars || [] } });
    }

    // 4. PATCH /api/admin/products/[id]
    if (resource === 'products' && idParam && req.method === 'PATCH') {
      const body = parseBody(req);
      const prodUpdates = { updated_at: new Date().toISOString() };

      // Validate EVERYTHING first, so a bad price never leaves a half-saved edit.
      if (typeof body.name_en === 'string') {
        prodUpdates.name_en = body.name_en.trim();
        if (!prodUpdates.name_en) return sendJson(res, 400, { error: 'Product name (English) cannot be empty.' });
      }
      if (typeof body.name_te === 'string') prodUpdates.name_te = body.name_te.trim();
      if (typeof body.category === 'string') {
        prodUpdates.category = body.category.trim().toLowerCase();
        if (!prodUpdates.category) return sendJson(res, 400, { error: 'Category cannot be empty.' });
      }
      const hasImageUpdate = typeof body.image_url === 'string';
      if (typeof body.in_stock === 'boolean') prodUpdates.in_stock = body.in_stock;

      let variantId = null;
      const vUpdates = {};
      if (body.variant && body.variant.id) {
        variantId = Number(body.variant.id);
        if (!Number.isInteger(variantId) || variantId <= 0) {
          return sendJson(res, 400, { error: 'Invalid variant id.' });
        }
        if (body.variant.price !== undefined) {
          const price = Number(body.variant.price);
          if (!Number.isFinite(price) || price <= 0) {
            return sendJson(res, 400, { error: 'Price must be greater than 0.' });
          }
          vUpdates.price = price;
        }
        if (body.variant.stock_count !== undefined) {
          const stock = body.variant.stock_count === null ? null : Number(body.variant.stock_count);
          if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
            return sendJson(res, 400, { error: 'Stock must be a whole number of 0 or more.' });
          }
          vUpdates.stock_count = stock;
        }
      }

      // Check the product (and the pack size, if one is being edited) exist before writing anything.
      const { data: found, error: findErr } = await admin
        .from('products')
        .select('id, image_url')
        .eq('id', idParam)
        .maybeSingle();
      if (findErr) throw new Error(findErr.message);
      if (!found) return sendJson(res, 404, { error: 'Product not found.' });
      const previousImageUrl = found.image_url;
      if (variantId) {
        const { data: pack, error: packErr } = await admin
          .from('product_variants')
          .select('id')
          .eq('id', variantId)
          .eq('product_id', idParam)
          .maybeSingle();
        if (packErr) throw new Error(packErr.message);
        if (!pack) return sendJson(res, 404, { error: 'This pack size does not belong to the product.' });
      }

      // Upload new image to Storage BEFORE updating the database row.
      let uploadedPath = null;
      if (hasImageUpdate) {
        const resolvedImg = await resolveProductImage(admin, body.image_url);
        if (resolvedImg.error) {
          return sendJson(res, 400, { error: resolvedImg.error });
        }
        prodUpdates.image_url = resolvedImg.url;
        uploadedPath = resolvedImg.uploadedPath;
      }

      const { data: product, error: prodErr } = await admin
        .from('products')
        .update(prodUpdates)
        .eq('id', idParam)
        .select('*')
        .maybeSingle();

      if (prodErr) {
        await removeStoredPaths(admin, [uploadedPath]);
        console.error('Failed to update product', prodErr.message);
        return sendJson(res, 400, { error: 'Failed to update product' });
      }
      if (!product) {
        await removeStoredPaths(admin, [uploadedPath]);
        return sendJson(res, 404, { error: 'Product not found.' });
      }

      // Clean up previous stored image if it was replaced or cleared.
      if (hasImageUpdate && previousImageUrl && previousImageUrl !== prodUpdates.image_url) {
        await removeStoredPaths(admin, [extractBucketPath(previousImageUrl)]);
      }

      if (variantId && Object.keys(vUpdates).length > 0) {
        const { data: changed, error: varErr } = await admin
          .from('product_variants')
          .update(vUpdates)
          .eq('id', variantId)
          .eq('product_id', idParam)
          .select('id');

        if (varErr) {
          console.error('Failed to update variant', varErr.message);
          return sendJson(res, 400, { error: 'Failed to update variant' });
        }
        if (!changed || changed.length === 0) {
          return sendJson(res, 404, { error: 'This pack size does not belong to the product.' });
        }
      }

      return sendJson(res, 200, { product });
    }

    // 5. DELETE /api/admin/products/[id]
    if (resource === 'products' && idParam && req.method === 'DELETE') {
      const { data: existing } = await admin
        .from('products')
        .select('image_url')
        .eq('id', idParam)
        .maybeSingle();
      const { error } = await admin.from('products').delete().eq('id', idParam);
      if (error) {
        console.error('Failed to delete product', error.message);
        return sendJson(res, 400, { error: 'Failed to delete product' });
      }
      if (existing && existing.image_url) {
        await removeStoredPaths(admin, [extractBucketPath(existing.image_url)]);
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
        console.error('Failed to add area', error.message);
        return sendJson(res, 400, { error: 'Failed to add area' });
      }
      return sendJson(res, 201, { area: data });
    }

    // 7. DELETE /api/admin/areas/[id]
    if (resource === 'areas' && idParam && req.method === 'DELETE') {
      const { error } = await admin.from('areas').delete().eq('id', idParam);
      if (error) {
        console.error('Failed to delete area', error.message);
        return sendJson(res, 400, { error: 'Failed to delete area' });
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
        console.error('Failed to load revenue report', error.message);
        return sendJson(res, 500, { error: 'Failed to load revenue report' });
      }
      return sendJson(res, 200, { revenue: data || [] });
    }

    // 9. GET /api/admin/push — list up to 3 subscribed admin devices + VAPID public key
    if (resource === 'push' && !idParam && req.method === 'GET') {
      const { data, error } = await admin
        .from('push_subscriptions')
        .select('id, label, created_at')
        .is('user_id', null)
        .order('created_at', { ascending: true });
      if (error) {
        console.error('Failed to load push subscriptions', error.message);
        return sendJson(res, 500, { error: 'Failed to load alert devices' });
      }
      return sendJson(res, 200, {
        configured: isPushConfigured(),
        vapid_public_key: process.env.VAPID_PUBLIC_KEY || null,
        max_devices: MAX_PUSH_DEVICES,
        subscriptions: data || []
      });
    }

    // 10. POST /api/admin/push — register this phone/browser (max 3 devices)
    if (resource === 'push' && !idParam && req.method === 'POST') {
      const body = parseBody(req);
      const label = String(body.label || 'Admin Phone').trim().slice(0, 60) || 'Admin Phone';
      const sub = body.subscription || {};
      const endpoint = String(sub.endpoint || '').trim();
      const p256dh = String(sub.keys?.p256dh || '').trim();
      const auth = String(sub.keys?.auth || '').trim();
      if (!endpoint || !p256dh || !auth) {
        return sendJson(res, 400, { error: 'Valid browser push subscription is required.' });
      }

      const { data: existingList } = await admin
        .from('push_subscriptions')
        .select('id, endpoint')
        .is('user_id', null);
      const alreadyExists = (existingList || []).some((row) => row.endpoint === endpoint);
      if (!alreadyExists && (existingList || []).length >= MAX_PUSH_DEVICES) {
        return sendJson(res, 409, {
          error: `Maximum ${MAX_PUSH_DEVICES} alert devices reached. Remove one first to add a new device.`
        });
      }

      const { data, error } = await admin
        .from('push_subscriptions')
        .upsert({ user_id: null, label, endpoint, p256dh, auth }, { onConflict: 'endpoint' })
        .select('id, label, created_at')
        .single();
      if (error) {
        console.error('Failed to save push subscription', error.message);
        return sendJson(res, 400, { error: 'Failed to save alert device' });
      }
      return sendJson(res, 201, { subscription: data });
    }

    // 11. DELETE /api/admin/push/[id] — remove an alert device
    if (resource === 'push' && idParam && req.method === 'DELETE') {
      const { error } = await admin
        .from('push_subscriptions')
        .delete()
        .eq('id', idParam)
        .is('user_id', null);
      if (error) {
        console.error('Failed to delete push subscription', error.message);
        return sendJson(res, 400, { error: 'Failed to remove alert device' });
      }
      return sendJson(res, 200, { deleted: true, id: idParam });
    }

    return sendJson(res, 404, { error: 'Admin endpoint not found' });
  } catch (err) {
    console.error('/api/admin failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};
