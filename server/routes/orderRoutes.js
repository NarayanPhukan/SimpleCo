const express = require('express');
const router = express.Router();
const { requireAuth, requireAdmin } = require('../middleware/authMiddleware');
const {
  createOrder,
  preparePendingCheckout,
  attachPaymentToPendingCheckout,
  recoverPendingOrder,
  getUnlinkedRazorpayPayments,
  recordUnlinkedRazorpayPayment,
  getShiprocketPickupAddresses,
  getOrders,
  getOrderById,
  getOrderInvoice,
  advanceOrderStage,
  updateOrderStatus,
  requestOrderReturn,
  cancelOrder,
  deleteOrder,
  syncShiprocket,
  trackOrderWithOtp
} = require('../controllers/orderController');

router.post('/prepare', preparePendingCheckout);
router.post('/attach-payment', attachPaymentToPendingCheckout);
router.post('/recover-pending', recoverPendingOrder);
router.get('/unlinked-payments', requireAdmin, getUnlinkedRazorpayPayments);
router.get('/shiprocket-pickups', requireAdmin, getShiprocketPickupAddresses);
router.post('/record-razorpay-payment', requireAdmin, recordUnlinkedRazorpayPayment);
router.post('/track-verified', trackOrderWithOtp);
router.post('/', createOrder);
router.get('/', requireAuth, getOrders);
router.get('/:orderId/invoice', requireAuth, getOrderInvoice);
router.get('/:orderId', requireAuth, getOrderById);

// Support both POST and PATCH for advance stage (Admin only)
router.patch('/:orderId/advance', requireAdmin, advanceOrderStage);
router.post('/:orderId/advance', requireAdmin, advanceOrderStage);

// Support PUT, PATCH, and POST for order status & tracking updates (Admin only)
router.patch('/:orderId/status', requireAdmin, updateOrderStatus);
router.put('/:orderId/status', requireAdmin, updateOrderStatus);
router.patch('/:orderId/tracking', requireAdmin, updateOrderStatus);
router.put('/:orderId/tracking', requireAdmin, updateOrderStatus);
router.post('/:orderId/tracking', requireAdmin, updateOrderStatus);

router.post('/:orderId/sync-shiprocket', requireAdmin, syncShiprocket);
router.post('/:orderId/return', requireAuth, requestOrderReturn);
router.post('/:orderId/cancel', requireAuth, cancelOrder);
router.delete('/:orderId', requireAdmin, deleteOrder);

module.exports = router;
