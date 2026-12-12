/**
 * Translates errors raised by the place_order / cancel_order SQL functions
 * (supabase/schema.sql, Part 4) into HTTP responses.
 */
function mapOrderRpcError(error) {
  const msg = String((error && error.message) || '');

  if (msg.startsWith('INSUFFICIENT_STOCK')) {
    return { status: 409, body: { error: 'Some items just went out of stock. Please review your cart.' } };
  }
  if (msg.startsWith('ORDER_NOT_FOUND')) {
    return { status: 404, body: { error: 'Order not found.' } };
  }
  if (msg.startsWith('INVALID_STATUS')) {
    const current = msg.split(':')[1] || 'unknown';
    return {
      status: 409,
      body: { error: `Order cannot be cancelled because its status is already "${current}".` }
    };
  }
  if (/function .*(place_order|cancel_order).* does not exist/i.test(msg) || error?.code === 'PGRST202') {
    return {
      status: 500,
      body: { error: 'Database is missing order functions. Run Part 4 of supabase/schema.sql.' }
    };
  }
  console.error('order function failed:', msg);
  return { status: 500, body: { error: 'Order update failed. Please try again.' } };
}

module.exports = { mapOrderRpcError };
