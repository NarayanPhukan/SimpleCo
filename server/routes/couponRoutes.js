const express = require('express');
const router = express.Router();
const { optionalAuth, requireAdmin } = require('../middleware/authMiddleware');
const {
  getCoupons,
  validateCoupon,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  resetDefaultCoupons
} = require('../controllers/couponController');

router.get('/', optionalAuth, getCoupons);
router.post('/validate', validateCoupon);
router.post('/reset-defaults', requireAdmin, resetDefaultCoupons);
router.post('/', requireAdmin, createCoupon);
router.put('/:id', requireAdmin, updateCoupon);
router.delete('/:id', requireAdmin, deleteCoupon);

module.exports = router;
