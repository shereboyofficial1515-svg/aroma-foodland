const express = require('express');
const router = express.Router();

const ctrl = require('../controllers/deliveriesController');
const { validate } = require('../utils/validate');
const { protect } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const { liveLimiter } = require('../middleware/security');
const { withdrawSchema, deliveryQuerySchema, uuidParams } = require('../utils/schemas/deliverySchemas');

router.use(liveLimiter, protect, requireRole('staff'));

router.get('/', validate(deliveryQuerySchema, 'query'), ctrl.list);
router.post('/:id/withdraw', validate(uuidParams, 'params'), validate(withdrawSchema), ctrl.withdraw);
router.post('/:id/resend-email', validate(uuidParams, 'params'), ctrl.resendEmail);

module.exports = router;
