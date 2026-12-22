const { supabaseAdmin } = require('../config/supabase');
const { AppError, asyncHandler } = require('../utils/AppError');
const deliveries = require('../services/deliveryService');
const { recordAudit } = require('../services/auditService');
const { ROLE_RANK } = require('../middleware/roles');

// GET /api/v1/deliveries?scope=active|closed  (staff+)
const list = asyncHandler(async (req, res) => {
  const active = req.query.scope === 'active';
  const rows = await deliveries.fetchDeliveries((q) => q
    .in('status', active ? deliveries.OPEN : deliveries.CLOSED)
    .order('assigned_at', { ascending: false })
    .limit(active ? 200 : 50));
  res.json({ success: true, deliveries: rows.map(deliveries.forStaff) });
});

// POST /api/v1/orders/:id/delivery  (staff+) — "Send to rider"
const assign = asyncHandler(async (req, res) => {
  const { rider_id: riderId, replaces } = req.body;
  const row = await deliveries.assign({ orderId: req.params.id, riderId, replaces, actorId: req.user.id });
  await recordAudit({ userId: req.user.id, action: replaces ? 'delivery_reassigned' : 'delivery_assigned', resourceType: 'delivery', resourceId: row.id, metadata: { order_id: row.order_id, rider_id: riderId }, ip: req.ip });
  res.status(201).json({ success: true, delivery: deliveries.forStaff(row) });
});

// POST /api/v1/deliveries/:id/withdraw  (staff+)
const withdraw = asyncHandler(async (req, res) => {
  const row = await deliveries.withdraw({ deliveryId: req.params.id, actorId: req.user.id, reason: req.body.reason });
  await recordAudit({ userId: req.user.id, action: 'delivery_withdrawn', resourceType: 'delivery', resourceId: row.id, metadata: { reason: req.body.reason }, ip: req.ip });
  res.json({ success: true, delivery: deliveries.forStaff(row) });
});

// POST /api/v1/deliveries/:id/resend-email  (staff+)
const resendEmail = asyncHandler(async (req, res) => {
  const status = await deliveries.sendAssignmentEmail(req.params.id, { manual: true });
  if (status === 'not_configured') throw new AppError('Email is not set up on the server yet.', 503, 'EMAIL_NOT_CONFIGURED');
  if (status !== 'sent') throw new AppError('The email could not be sent. The rider can still see the delivery on their dashboard.', 502, 'EMAIL_FAILED');
  res.json({ success: true });
});

// GET /api/v1/orders/:id/tracking  (the customer who placed it, or staff+)
const track = asyncHandler(async (req, res) => {
  const { data: order } = await supabaseAdmin.from('orders').select('id, user_id, status').eq('id', req.params.id).maybeSingle();
  const allowed = order && (order.user_id === req.user.id || ROLE_RANK[req.user.profile.role] >= ROLE_RANK.staff);
  // Same answer for someone else's order as for one that doesn't exist.
  if (!allowed) throw new AppError('Order not found.', 404, 'NOT_FOUND');
  res.json({ success: true, order_status: order.status, ...(await deliveries.trackingFor(order)) });
});

module.exports = { list, assign, withdraw, resendEmail, track };
