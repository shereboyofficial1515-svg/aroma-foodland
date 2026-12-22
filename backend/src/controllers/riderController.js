const { supabaseAdmin } = require('../config/supabase');
const { AppError, asyncHandler } = require('../utils/AppError');
const deliveries = require('../services/deliveryService');
const { recordAudit } = require('../services/auditService');

// Everything here acts on the signed-in rider's own deliveries only: the rider
// id always comes from the session, never from the request.

// GET /api/v1/rider/overview
const overview = asyncHandler(async (req, res) => {
  const riderId = req.user.id;
  const count = async (statuses) => {
    let q = supabaseAdmin.from('deliveries').select('id', { count: 'exact', head: true }).eq('rider_id', riderId);
    if (statuses) q = q.in('status', statuses);
    const { count: n, error } = await q;
    if (error) throw new AppError('Could not load your deliveries.', 500, 'FETCH_FAILED');
    return n;
  };
  const [{ data: rider }, total, pending, active, completed, open] = await Promise.all([
    supabaseAdmin.from('riders').select('availability').eq('id', riderId).maybeSingle(),
    count(), count(['assigned']), count(['accepted', 'picked_up', 'out_for_delivery']), count(['delivered']),
    deliveries.fetchDeliveries((q) => q.eq('rider_id', riderId).in('status', deliveries.OPEN).order('assigned_at', { ascending: true })),
  ]);
  if (!rider) throw new AppError('Your rider account is not set up. Please contact the restaurant.', 403, 'RIDER_MISSING');
  res.json({ success: true, availability: rider.availability, stats: { total, pending, active, completed }, deliveries: open.map(deliveries.forRider) });
});

// GET /api/v1/rider/history
const history = asyncHandler(async (req, res) => {
  const rows = await deliveries.fetchDeliveries((q) => q
    .eq('rider_id', req.user.id).in('status', deliveries.CLOSED).order('updated_at', { ascending: false }).limit(30));
  res.json({ success: true, deliveries: rows.map(deliveries.forRider) });
});

// PATCH /api/v1/rider/availability
const setAvailability = asyncHandler(async (req, res) => {
  const { data, error } = await supabaseAdmin.from('riders').update({ availability: req.body.availability }).eq('id', req.user.id).select('availability').single();
  if (error) throw new AppError('Could not update your availability.', 500, 'UPDATE_FAILED');
  res.json({ success: true, availability: data.availability });
});

// POST /api/v1/rider/deliveries/:id/status
const updateStatus = asyncHandler(async (req, res) => {
  const { status, reason } = req.body;
  const { row, changed } = await deliveries.riderUpdate({ deliveryId: req.params.id, riderId: req.user.id, status, reason });
  if (changed) await recordAudit({ userId: req.user.id, action: `delivery_${status}`, resourceType: 'delivery', resourceId: row.id, metadata: reason ? { reason } : null, ip: req.ip });
  res.json({ success: true, delivery: deliveries.forRider(row) });
});

// POST /api/v1/rider/location
const updateLocation = asyncHandler(async (req, res) => {
  const tracking = await deliveries.recordLocation(req.user.id, req.body);
  // 0 tells the page to stop sharing: nothing is out for delivery any more.
  res.json({ success: true, tracking });
});

module.exports = { overview, history, setAvailability, updateStatus, updateLocation };
