const express = require('express');
const router = express.Router();

const ctrl = require('../controllers/ridersController');
const { validate } = require('../utils/validate');
const { protect } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const { riderCreateSchema, riderUpdateSchema, uuidParams } = require('../utils/schemas/deliverySchemas');

// Restaurant staff managing riders. What riders themselves use is in rider.js.
router.use(protect);

router.get('/', requireRole('staff'), ctrl.list);
router.post('/', requireRole('admin'), validate(riderCreateSchema), ctrl.create);
router.patch('/:id', requireRole('admin'), validate(uuidParams, 'params'), validate(riderUpdateSchema), ctrl.update);

module.exports = router;
