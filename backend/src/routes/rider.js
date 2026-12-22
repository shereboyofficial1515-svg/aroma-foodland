const express = require('express');
const router = express.Router();

const ctrl = require('../controllers/riderController');
const { validate } = require('../utils/validate');
const { protect } = require('../middleware/auth');
const { requireRider } = require('../middleware/roles');
const { liveLimiter, locationLimiter } = require('../middleware/security');
const { availabilitySchema, riderStatusSchema, locationSchema, uuidParams } = require('../utils/schemas/deliverySchemas');

router.use(liveLimiter, protect, requireRider);

router.get('/overview', ctrl.overview);
router.get('/history', ctrl.history);
router.patch('/availability', validate(availabilitySchema), ctrl.setAvailability);
router.post('/deliveries/:id/status', validate(uuidParams, 'params'), validate(riderStatusSchema), ctrl.updateStatus);
router.post('/location', locationLimiter, validate(locationSchema), ctrl.updateLocation);

module.exports = router;
