const { supabaseAdmin } = require('../config/supabase');
const { AppError } = require('../utils/AppError');
const { env } = require('../config/env');
const { notify } = require('./notificationService');
const { sendEmail } = require('./emailService');
const { announceOrderStatus } = require('./orderStatusNotices');
const templates = require('./emailTemplates');
const realtime = require('./realtime');
const { getRoute } = require('./routeService');

const OPEN = ['assigned', 'accepted', 'picked_up', 'out_for_delivery'];
const CLOSED = ['delivered', 'rejected', 'cancelled'];

const RIDER = 'riders(id, email, availability, profiles!riders_id_fkey(full_name, phone, is_active))';
const LOCATION = 'delivery_locations(latitude, longitude, accuracy, heading, speed, recorded_at)';
// No prices, payments or email address: riders don't need them.
const ORDER = 'orders(id, order_number, user_id, status, customer_name, customer_phone, delivery_address_text, delivery_lat, delivery_lng, special_instructions, addresses(street, city, state, landmark), order_items(meal_name, quantity, special_instructions))';
const DELIVERY = `*, ${ORDER}, ${RIDER}, ${LOCATION}`;

// Refusals raised by the functions in migration 003.
const REFUSALS = {
  ORDER_NOT_FOUND: [404, 'Order not found.'],
  DELIVERY_NOT_FOUND: [404, 'Delivery not found.'],
  RIDER_NOT_FOUND: [404, 'That rider no longer has an active account.'],
  NOT_A_DELIVERY_ORDER: [400, 'Only delivery orders can be sent to a rider.'],
  ORDER_NOT_READY: [409, 'Mark the order as ready before sending it to a rider.'],
  ALREADY_ASSIGNED: [409, 'This order is already with a rider.'],
  ASSIGNMENT_CHANGED: [409, 'This order was updated by someone else. Please check it again.'],
  ALREADY_DELIVERED: [409, 'This order has already been delivered.'],
  SAME_RIDER: [409, 'This order is already with that rider.'],
  RIDER_UNAVAILABLE: [409, 'That rider is not available right now.'],
  DELIVERY_CLOSED: [409, 'This delivery is already closed.'],
  INVALID_TRANSITION: [409, 'That step is not possible yet. Please refresh and try again.'],
};

async function call(fn, params) {
  const { data, error } = await supabaseAdmin.rpc(fn, params);
  if (!error) return data;
  const refusal = REFUSALS[error.message];
  if (refusal) throw new AppError(refusal[1], refusal[0], error.message);
  // eslint-disable-next-line no-console
  console.error(`[delivery] ${fn} failed:`, error);
  throw new AppError('Could not update the delivery. Please try again.', 500, 'DELIVERY_UPDATE_FAILED');
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------
const addressOf = (order) => {
  if (order.delivery_address_text) return order.delivery_address_text;
  const saved = order.addresses;
  if (!saved) return '';
  return `${[saved.street, saved.city, saved.state].filter(Boolean).join(', ')}${saved.landmark ? ` (${saved.landmark})` : ''}`;
};

const destinationOf = (order) => (order.delivery_lat == null ? null : { latitude: order.delivery_lat, longitude: order.delivery_lng });

const query = (row) => {
  const pin = destinationOf(row);
  return pin ? `${pin.latitude},${pin.longitude}` : `${addressOf(row)}, Nigeria`;
};
const mapUrlOf = (order) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query(order))}`;

const TIMES = ['assigned_at', 'accepted_at', 'picked_up_at', 'started_at', 'delivered_at'];
const timesOf = (row) => Object.fromEntries(TIMES.map((key) => [key, row[key]]));

async function fetchDeliveries(build) {
  const { data, error } = await build(supabaseAdmin.from('deliveries').select(DELIVERY));
  if (error) {
    // eslint-disable-next-line no-console
    console.error('[delivery] could not load deliveries:', error);
    throw new AppError('Could not load deliveries.', 500, 'FETCH_FAILED');
  }
  return data;
}

async function getDelivery(id) {
  const [row] = await fetchDeliveries((q) => q.eq('id', id));
  if (!row) throw new AppError('Delivery not found.', 404, 'DELIVERY_NOT_FOUND');
  return row;
}

// What the rider sees. Once a delivery is closed they no longer need the
// customer's contact details, so those are left out.
function forRider(row) {
  const { orders: order } = row;
  const open = OPEN.includes(row.status);
  return {
    id: row.id,
    status: row.status,
    closed_reason: row.closed_reason,
    ...timesOf(row),
    order_number: order.order_number,
    items: order.order_items.map(({ meal_name, quantity, special_instructions }) => ({ meal_name, quantity, special_instructions })),
    customer: open
      ? { name: order.customer_name, phone: order.customer_phone, address: addressOf(order), instructions: order.special_instructions, map_url: mapUrlOf(order), has_pin: Boolean(destinationOf(order)) }
      : null,
  };
}

function forStaff(row) {
  const { orders: order, riders: rider } = row;
  return {
    id: row.id,
    order_id: row.order_id,
    status: row.status,
    closed_reason: row.closed_reason,
    ...timesOf(row),
    order_number: order.order_number,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    address: addressOf(order),
    destination: destinationOf(order),
    rider: { id: rider.id, name: rider.profiles.full_name, phone: rider.profiles.phone, is_active: rider.profiles.is_active },
    location: row.delivery_locations,
    email: { status: row.email_status, attempts: row.email_attempts, error: row.email_error },
  };
}

// Live tracking for one order, for its owner and for staff. The rider's name
// and number appear once they accept, their position only while on the road.
async function trackingFor(order) {
  const [row] = await fetchDeliveries((q) => q
    .eq('order_id', order.id)
    .not('status', 'in', '(rejected,cancelled)')
    .limit(1));
  if (!row) return { delivery: null };

  const onTheRoad = row.status === 'out_for_delivery';
  const withRider = ['accepted', 'picked_up', 'out_for_delivery'].includes(row.status);
  const destination = destinationOf(row.orders);
  const location = onTheRoad ? row.delivery_locations : null;
  return {
    delivery: {
      id: row.id,
      status: row.status,
      ...timesOf(row),
      address: addressOf(row.orders),
      rider: withRider ? { name: row.riders.profiles.full_name, phone: row.riders.profiles.phone } : null,
      destination,
      location,
      route: await getRoute(row.id, location, destination),
      routing_enabled: env.routing.enabled,
    },
  };
}

// ---------------------------------------------------------------------------
// Assignment email. The assignment itself is already saved, so a failed email
// can never undo it: the outcome is recorded on the delivery, shown to staff,
// and retried.
// ---------------------------------------------------------------------------
const MAX_EMAIL_ATTEMPTS = 5;

async function sendAssignmentEmail(deliveryId, { manual = false } = {}) {
  const row = await getDelivery(deliveryId);
  if (!OPEN.includes(row.status)) return row.email_status;

  // Claim this attempt, so two processes can't both send it.
  const attempt = row.email_attempts + 1;
  const { data: claimed } = await supabaseAdmin.from('deliveries')
    .update({ email_attempts: attempt, email_attempted_at: new Date().toISOString() })
    .eq('id', deliveryId).eq('email_attempts', row.email_attempts)
    .select('id');
  if (!claimed?.length) return row.email_status;

  const { orders: order, riders: rider } = row;
  const result = await sendEmail({
    to: rider.email,
    subject: `New delivery — #${order.order_number}`,
    html: templates.riderAssignment({
      riderName: rider.profiles.full_name,
      order,
      address: addressOf(order),
      mapUrl: mapUrlOf(order),
      assignedAt: row.assigned_at,
      deliveryId,
    }),
    // Automatic retries reuse one key, so if an earlier try did get through the
    // rider isn't emailed twice. Pressing "Resend" is meant to send another.
    idempotencyKey: `delivery-${deliveryId}${manual ? `-${attempt}` : ''}`,
  });

  const status = result.sent ? 'sent' : result.reason === 'EMAIL_NOT_CONFIGURED' ? 'not_configured' : 'failed';
  await supabaseAdmin.from('deliveries')
    .update({ email_status: status, email_error: result.sent ? null : result.error?.message || result.reason })
    .eq('id', deliveryId);
  // eslint-disable-next-line no-console
  console.log(`[delivery] assignment email for ${deliveryId}: ${status} (attempt ${attempt})`);
  realtime.publish('delivery', { order_id: row.order_id, delivery_id: deliveryId, status: row.status, email: status });
  return status;
}

async function retryAssignmentEmails() {
  const { data, error } = await supabaseAdmin.from('deliveries').select('id')
    .in('status', ['assigned', 'accepted'])
    .in('email_status', ['pending', 'failed'])
    .lt('email_attempts', MAX_EMAIL_ATTEMPTS)
    .lt('updated_at', new Date(Date.now() - 60 * 1000).toISOString())
    .limit(20);
  if (error) return; // e.g. migration 003 not run yet
  for (const { id } of data) await sendAssignmentEmail(id); // eslint-disable-line no-await-in-loop
}

function startEmailRetries() {
  setInterval(() => retryAssignmentEmails().catch((err) => console.error('[delivery] email retry failed:', err.message)), 60 * 1000).unref(); // eslint-disable-line no-console
}

// ---------------------------------------------------------------------------
// Changing
// ---------------------------------------------------------------------------
const inBackground = (promise) => promise.catch((err) => console.error('[delivery] follow-up failed:', err.message)); // eslint-disable-line no-console

function publishDelivery(row) {
  realtime.publish('delivery', { order_id: row.order_id, delivery_id: row.id, status: row.status }, [row.rider_id, row.orders.user_id]);
}

const tellRider = (row, title, message) => notify({
  userId: row.rider_id, type: 'delivery_assigned', title, message, metadata: { delivery_id: row.id }, required: true,
});

async function assign({ orderId, riderId, replaces, actorId }) {
  const id = await call('assign_delivery', { p_order: orderId, p_rider: riderId, p_actor: actorId, p_replaces: replaces || null });
  const row = await getDelivery(id);
  await tellRider(row, 'New delivery', `Order #${row.orders.order_number} has been assigned to you.`);
  publishDelivery(row);
  if (replaces) {
    const previous = await getDelivery(replaces);
    await tellRider(previous, 'Delivery reassigned', `Order #${row.orders.order_number} was given to another rider.`);
    publishDelivery(previous);
  }
  inBackground(sendAssignmentEmail(id));
  return row;
}

async function withdraw({ deliveryId, actorId, reason }) {
  const changed = await call('withdraw_delivery', { p_delivery: deliveryId, p_actor: actorId, p_reason: reason });
  const row = await getDelivery(deliveryId);
  if (changed) {
    await tellRider(row, 'Delivery withdrawn', `Order #${row.orders.order_number} was withdrawn: ${reason}`);
    publishDelivery(row);
  }
  return row;
}

async function riderUpdate({ deliveryId, riderId, status, reason }) {
  const changed = await call('rider_update_delivery', { p_delivery: deliveryId, p_rider: riderId, p_to: status, p_reason: status === 'rejected' ? reason : null });
  const row = await getDelivery(deliveryId);
  if (!changed) return { row, changed };

  publishDelivery(row);
  if (status === 'rejected') {
    await notify({
      userId: row.assigned_by,
      type: 'delivery_update',
      title: 'Delivery rejected',
      message: `${row.riders.profiles.full_name} can't deliver order #${row.orders.order_number}: ${reason}`,
      metadata: { order_id: row.order_id, delivery_id: row.id },
      required: true,
    });
  }
  if (status === 'out_for_delivery' || status === 'delivered') {
    const { data: order } = await supabaseAdmin.from('orders').select('*').eq('id', row.order_id).single();
    inBackground(announceOrderStatus(order));
  }
  return { row, changed };
}

async function recordLocation(riderId, { latitude, longitude, accuracy, heading, speed, age_ms: ageMs }) {
  const position = { latitude, longitude, accuracy: accuracy ?? null, heading: heading ?? null, speed: speed ?? null, recorded_at: new Date(Date.now() - ageMs).toISOString() };
  const rows = await call('record_rider_location', {
    p_rider: riderId, p_lat: latitude, p_lng: longitude, p_accuracy: position.accuracy, p_heading: position.heading, p_speed: position.speed, p_recorded_at: position.recorded_at,
  });
  rows.filter((r) => r.saved).forEach((r) => {
    realtime.publish('location', { order_id: r.order_id, delivery_id: r.delivery_id, ...position }, [r.customer_id]);
  });
  return rows.length;
}

// Latest assignment per order, for the admin orders table. The orders page must
// keep working even if migration 003 hasn't been run, so errors mean "none".
async function latestByOrder(orderIds) {
  if (!orderIds.length) return {};
  const { data, error } = await supabaseAdmin.from('deliveries')
    .select('id, order_id, status, closed_reason, email_status, riders(id, profiles!riders_id_fkey(full_name))')
    .in('order_id', orderIds).order('assigned_at', { ascending: true });
  if (error) {
    // eslint-disable-next-line no-console
    console.error('[delivery] could not load assignments (has migration 003 been run?):', error.message);
    return {};
  }
  return Object.fromEntries(data.map(({ order_id: orderId, riders, ...d }) => [orderId, { ...d, rider_id: riders.id, rider_name: riders.profiles.full_name }]));
}

module.exports = {
  OPEN, CLOSED, fetchDeliveries, getDelivery, forRider, forStaff, trackingFor, latestByOrder,
  assign, withdraw, riderUpdate, recordLocation, sendAssignmentEmail, startEmailRetries, retryAssignmentEmails,
};
