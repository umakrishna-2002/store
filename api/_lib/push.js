let webpushPromise = null;

async function getWebPush() {
  if (!webpushPromise) {
    webpushPromise = import('web-push')
      .then((mod) => mod.default || mod)
      .catch((err) => {
        console.error('web-push import failed:', err?.message || err);
        return null;
      });
  }
  return webpushPromise;
}

function isPushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

async function sendPushToSubs(admin, subs, payloadObj) {
  if (!isPushConfigured() || !subs || subs.length === 0) return;
  const webpush = await getWebPush();
  if (!webpush) return;

  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:owner@srisailakshmiorganics.in',
    process.env.VAPID_PUBLIC_KEY.trim(),
    process.env.VAPID_PRIVATE_KEY.trim()
  );

  const payload = JSON.stringify(payloadObj);

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth }
          },
          payload
        );
      } catch (err) {
        console.error('Push send failed for sub', sub.id, err?.statusCode, err?.body || err?.message || err);
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          await admin.from('push_subscriptions').delete().eq('id', sub.id);
        }
      }
    })
  );
}

/**
 * Best-effort Web Push notification to all subscribed admin phones (user_id IS NULL, up to 3).
 * Never throws or blocks order placement if push is unconfigured or a device is offline.
 */
async function sendNewOrderNotification(admin, order) {
  if (!isPushConfigured()) return;
  try {
    const { data: subs, error } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .is('user_id', null);

    if (error || !subs || subs.length === 0) return;

    await sendPushToSubs(admin, subs, {
      title: `🛒 New Order ${order.order_code}`,
      body: `${order.customer_name} (${order.customer_phone}) • ₹${order.total} • ${order.area_name_snapshot || 'Delivery'}`,
      url: '/#admin'
    });
  } catch (err) {
    console.error('Push notification failed:', err?.message || err);
  }
}

const STATUS_MESSAGES = {
  confirmed: (order) => ({
    title: `📦 Order ${order.order_code} Packed!`,
    body: 'Your organic groceries are packed and getting ready for delivery.'
  }),
  out_for_delivery: (order) => ({
    title: `🚚 Order ${order.order_code} Out for Delivery`,
    body: `Your order is on the way! Pay ₹${order.total} on delivery.`
  }),
  delivered: (order) => ({
    title: `✅ Order ${order.order_code} Delivered`,
    body: 'Thank you for shopping with Sri Sai Lakshmi Organic Store!'
  }),
  cancelled: (order) => ({
    title: `❌ Order ${order.order_code} Cancelled`,
    body: 'Your order has been cancelled. Contact the store if you have questions.'
  })
};

/**
 * Best-effort Web Push notification to the customer when their order status changes.
 */
async function sendOrderStatusNotification(admin, order) {
  if (!isPushConfigured() || !order || !order.user_id) return;
  const builder = STATUS_MESSAGES[order.status];
  if (!builder) return;
  try {
    const { data: subs, error } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', order.user_id);

    if (error || !subs || subs.length === 0) return;

    const msg = builder(order);
    await sendPushToSubs(admin, subs, {
      title: msg.title,
      body: msg.body,
      url: '/#orders'
    });
  } catch (err) {
    console.error('Customer push notification failed:', err?.message || err);
  }
}

module.exports = {
  isPushConfigured,
  sendNewOrderNotification,
  sendOrderStatusNotification
};
