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

/**
 * Best-effort Web Push notification to all subscribed admin phones (up to 3).
 * Never throws or blocks order placement if push is unconfigured or a device is offline.
 */
async function sendNewOrderNotification(admin, order) {
  if (!isPushConfigured()) return;
  try {
    const webpush = await getWebPush();
    if (!webpush) return;

    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'mailto:owner@srisailakshmiorganics.in',
      process.env.VAPID_PUBLIC_KEY.trim(),
      process.env.VAPID_PRIVATE_KEY.trim()
    );

    const { data: subs, error } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth');

    if (error || !subs || subs.length === 0) return;

    const payload = JSON.stringify({
      title: `🛒 New Order ${order.order_code}`,
      body: `${order.customer_name} (${order.customer_phone}) • ₹${order.total} • ${order.area_name_snapshot || 'Delivery'}`,
      url: '/#admin'
    });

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
  } catch (err) {
    console.error('Push notification failed:', err?.message || err);
  }
}

module.exports = {
  isPushConfigured,
  sendNewOrderNotification
};
