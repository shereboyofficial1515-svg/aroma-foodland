const { supabaseAdmin } = require('../config/supabase');
const { AppError, asyncHandler } = require('../utils/AppError');
const { OPEN } = require('../services/deliveryService');
const { recordAudit } = require('../services/auditService');

const RIDER = 'id, email, availability, created_at, profiles!riders_id_fkey(full_name, phone, is_active)';

const present = ({ profiles, ...rider }, activeDeliveries = 0) => ({ ...rider, ...profiles, active_deliveries: activeDeliveries });

const emailTaken = (error) => error.code === 'email_exists' || /already.*registered|already exists/i.test(error.message);

async function activeCounts() {
  const { data } = await supabaseAdmin.from('deliveries').select('rider_id').in('status', OPEN);
  return (data || []).reduce((counts, { rider_id: id }) => ({ ...counts, [id]: (counts[id] || 0) + 1 }), {});
}

// GET /api/v1/riders  (staff+)
const list = asyncHandler(async (req, res) => {
  const [{ data, error }, counts] = await Promise.all([
    supabaseAdmin.from('riders').select(RIDER).order('created_at', { ascending: false }),
    activeCounts(),
  ]);
  if (error) {
    console.error('[ridersController] database error:', error);
    throw new AppError('Could not load riders.', 500, 'FETCH_FAILED');
  }
  res.json({ success: true, riders: data.map((r) => present(r, counts[r.id])) });
});

// POST /api/v1/riders  (admin+) — a new sign-in that is a rider from the start.
// There is no way to register as one, and an existing account can't be turned
// into one, so rider accounts stay separate from customers'.
const create = asyncHandler(async (req, res) => {
  const { full_name, email, phone, password } = req.body;

  const { data: created, error } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name, phone } });
  if (error) {
    if (emailTaken(error)) throw new AppError('That email already has an account. Please use a different one for the rider.', 409, 'EMAIL_TAKEN');
    console.error('[ridersController] could not create sign-in:', error);
    throw new AppError('Could not create the rider account.', 500, 'CREATE_FAILED');
  }

  const { id } = created.user;
  let { error: saveError } = await supabaseAdmin.from('profiles').insert({ id, full_name, phone, role: 'rider', email_verified: true });
  if (!saveError) ({ error: saveError } = await supabaseAdmin.from('riders').insert({ id, email }));
  if (saveError) {
    console.error('[ridersController] could not save rider:', saveError);
    await supabaseAdmin.auth.admin.deleteUser(id).catch(() => {}); // removes the half-made profile with it
    throw new AppError('Could not create the rider account.', 500, 'CREATE_FAILED');
  }

  await recordAudit({ userId: req.user.id, action: 'rider_created', resourceType: 'rider', resourceId: id, ip: req.ip });
  const { data: rider } = await supabaseAdmin.from('riders').select(RIDER).eq('id', id).single();
  res.status(201).json({ success: true, rider: present(rider) });
});

// PATCH /api/v1/riders/:id  (admin+)
const update = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { full_name, phone, is_active, email, password, availability } = req.body;

  // Also makes sure this route can never edit a customer's or admin's sign-in.
  const { data: existing } = await supabaseAdmin.from('riders').select('id').eq('id', id).maybeSingle();
  if (!existing) throw new AppError('Rider not found.', 404, 'NOT_FOUND');

  const steps = [];
  if (email || password) {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { ...(email && { email, email_confirm: true }), ...(password && { password }) });
    if (error) {
      if (emailTaken(error)) throw new AppError('That email already has an account.', 409, 'EMAIL_TAKEN');
      console.error('[ridersController] could not update sign-in:', error);
      throw new AppError('Could not update the rider.', 500, 'UPDATE_FAILED');
    }
  }
  const defined = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  const profile = defined({ full_name, phone, is_active });
  const rider = defined({ email, availability });
  if (Object.keys(profile).length) steps.push(supabaseAdmin.from('profiles').update(profile).eq('id', id));
  if (Object.keys(rider).length) steps.push(supabaseAdmin.from('riders').update(rider).eq('id', id));
  const failed = (await Promise.all(steps)).find((r) => r.error);
  if (failed) {
    console.error('[ridersController] could not update rider:', failed.error);
    throw new AppError('Could not update the rider.', 500, 'UPDATE_FAILED');
  }

  await recordAudit({ userId: req.user.id, action: 'rider_updated', resourceType: 'rider', resourceId: id, metadata: { fields: Object.keys(req.body) }, ip: req.ip });
  const [{ data }, counts] = await Promise.all([supabaseAdmin.from('riders').select(RIDER).eq('id', id).single(), activeCounts()]);
  res.json({ success: true, rider: present(data, counts[id]) });
});

module.exports = { list, create, update };
