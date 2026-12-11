const express = require('express');
const router = express.Router();
const { requireAdmin } = require('../middleware/authMiddleware');
const {
  createOrder,
  verifyPayment,
  getKey,
  getAllRefunds,
  issueOrderRefund,
  handleWebhook
} = require('../controllers/paymentController');

// Standard endpoints as specified in task
router.post('/create-order', createOrder);
router.post('/verify-payment', verifyPayment);
router.post('/webhook', handleWebhook);
router.get('/razorpay-key', getKey);
router.get('/key', getKey);
router.get('/refunds', requireAdmin, getAllRefunds);
router.post('/refund', requireAdmin, issueOrderRefund);

module.exports = router;
