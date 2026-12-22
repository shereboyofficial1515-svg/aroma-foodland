const { z } = require('zod');
const { registerSchema } = require('./authSchemas');

// Same name, email, phone and password rules as customer registration.
const account = registerSchema.innerType().shape;

const riderCreateSchema = z.object({
  full_name: account.full_name,
  email: account.email,
  phone: account.phone,
  password: account.password,
});

const availability = z.enum(['available', 'unavailable']);

const riderUpdateSchema = z.object({
  full_name: account.full_name.optional(),
  email: account.email.optional(),
  phone: account.phone.optional(),
  password: account.password.optional(),
  is_active: z.boolean().optional(),
  availability: availability.optional(),
}).refine((data) => Object.keys(data).length, { message: 'Nothing to update.' });

const availabilitySchema = z.object({ availability });

const assignSchema = z.object({
  rider_id: z.string().uuid('Choose a rider.'),
  replaces: z.string().uuid().optional().nullable(),
});

const reason = z.string().trim().min(3, 'Please give a reason.').max(300);

const withdrawSchema = z.object({ reason });

const riderStatusSchema = z.object({
  status: z.enum(['accepted', 'rejected', 'picked_up', 'out_for_delivery', 'delivered']),
  reason: reason.optional().nullable(),
}).refine((data) => data.status !== 'rejected' || data.reason, { message: 'Please give a reason.', path: ['reason'] });

const nullableNumber = (min, max) => z.number().min(min).max(max).optional().nullable();

const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: nullableNumber(0, 100000),
  heading: nullableNumber(0, 360),
  speed: nullableNumber(0, 200),
  // How old the reading was when sent. Age rather than a timestamp, because
  // phone clocks are often wrong.
  age_ms: z.number().min(0).max(5 * 60 * 1000, 'That location reading is too old.').default(0),
});

const deliveryQuerySchema = z.object({
  scope: z.enum(['active', 'closed']).default('active'),
});

const uuidParams = z.object({ id: z.string().uuid('Not found.') });

module.exports = {
  riderCreateSchema, riderUpdateSchema, availabilitySchema, assignSchema, withdrawSchema,
  riderStatusSchema, locationSchema, deliveryQuerySchema, uuidParams,
};
