const express = require('express');
const router = express.Router();

const ctrl = require('../controllers/ordersController');
const deliveries = require('../controllers/deliveriesController');
const { liveLimiter } = require('../middleware/security');
const { assignSchema, uuidParams } = require('../utils/schemas/deliverySchemas');
const { validate } = require('../utils/validate');
const { protect } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const { checkoutSchema, orderStatusSchema, orderQuerySchema } = require('../utils/schemas/orderSchemas');

// Before the router-wide protect so its own limiter runs first.
router.get('/:id/tracking', liveLimiter, protect, validate(uuidParams, 'params'), deliveries.track);

router.use(protect);

router.post('/', validate(checkoutSchema), ctrl.checkout);
router.get('/', validate(orderQuerySchema, 'query'), ctrl.list);
router.get('/:id', ctrl.getById);
router.patch('/:id/status', requireRole('staff'), validate(orderStatusSchema), ctrl.updateStatus);
router.post('/:id/delivery', requireRole('staff'), validate(uuidParams, 'params'), validate(assignSchema), deliveries.assign);

module.exports = router;
