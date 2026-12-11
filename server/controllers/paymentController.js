const Razorpay = require('razorpay');
const crypto = require('crypto');

// Initialize Razorpay instance lazily with active environment credentials
const getRazorpayInstance = () => {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;

  if (!key_id || !key_secret) {
    return null;
  }

  return new Razorpay({
    key_id,
    key_secret
  });
};

// @desc    Create Razorpay Order
// @route   POST /api/create-order (or POST /api/payment/create-order)
exports.createOrder = async (req, res) => {
  try {
    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;

    if (!key_id || !key_secret) {
      return res.status(401).json({
        success: false,
        message: 'Razorpay credentials not configured. Please set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.'
      });
    }

    const { amount, currency = 'INR', receipt, draftId, notes } = req.body;

    let numericAmount = parseInt(amount, 10);
    // Authoritative server-side amount enforcement when linked to a prepared checkout draft
    if (draftId) {
      try {
        const PendingCheckout = require('../models/PendingCheckout');
        const pendingDraft = await PendingCheckout.findOne({ draftId: String(draftId).trim() });
        if (pendingDraft && Number(pendingDraft?.totals?.total) > 0) {
          numericAmount = Math.round(Number(pendingDraft.totals.total) * 100);
        }
      } catch (draftErr) {
        console.warn('[Payment] Draft amount lookup warning:', draftErr.message);
      }
    }

    // Validate amount >= 100 paise (₹1.00)
    if (isNaN(numericAmount) || numericAmount < 100) {
      return res.status(400).json({
        success: false,
        message: 'Invalid amount. Minimum amount must be at least 100 paise (₹1.00).'
      });
    }

    const razorpay = getRazorpayInstance();
    const safeNotes = {};
    if (notes && typeof notes === 'object') {
      Object.entries(notes).slice(0, 10).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
          safeNotes[String(k).slice(0, 40)] = String(v).slice(0, 240);
        }
      });
    }
    if (draftId) {
      safeNotes.draftId = String(draftId).trim().slice(0, 100);
    }

    const options = {
      amount: numericAmount, // Amount in paise
      currency: currency.toUpperCase(),
      receipt: receipt || `rcpt_${Date.now()}`,
      ...(Object.keys(safeNotes).length > 0 ? { notes: safeNotes } : {})
    };

    // Automated Route transfer: If Admin's Linked Account ID is configured,
    // automatically route 100% of the funds directly to the Admin's bank account.
    let adminAccountId = process.env.ADMIN_RAZORPAY_ACCOUNT_ID;
    if (!adminAccountId || !adminAccountId.trim().startsWith('acc_')) {
      try {
        const StoreSetting = require('../models/StoreSetting');
        const settingDoc = await StoreSetting.findOne({ key: 'main_store_config' });
        if (settingDoc?.adminRazorpayAccountId?.trim().startsWith('acc_')) {
          adminAccountId = settingDoc.adminRazorpayAccountId.trim();
        }
      } catch (e) {
        // Fallback to env
      }
    }

    if (adminAccountId && adminAccountId.trim().startsWith('acc_')) {
      options.transfers = [
        {
          account: adminAccountId.trim(),
          amount: numericAmount,
          currency: currency.toUpperCase(),
          on_hold: 0 // Settles automatically to Admin's bank account
        }
      ];
    }

    const order = await razorpay.orders.create(options);

    if (draftId) {
      try {
        const PendingCheckout = require('../models/PendingCheckout');
        await PendingCheckout.findOneAndUpdate(
          { draftId: String(draftId).trim() },
          { $set: { razorpayOrderId: order.id, updatedAt: new Date() } },
          { new: true }
        );
      } catch (linkErr) {
        console.warn('[PendingCheckout] Failed to link razorpayOrderId:', linkErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      order_id: order.id,
      id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: key_id
    });
  } catch (error) {
    console.error('Razorpay Order Creation Error:', error);

    // Handle authentication / bad request failures
    if (error.statusCode === 401 || (error.error && error.error.code === 'BAD_REQUEST_ERROR')) {
      return res.status(error.statusCode || 401).json({
        success: false,
        message: error.error?.description || 'Razorpay authentication failed.'
      });
    }

    return res.status(500).json({
      success: false,
      message: error.error?.description || error.message || 'Failed to create Razorpay order.'
    });
  }
};

// @desc    Verify Razorpay Payment Signature
// @route   POST /api/verify-payment (or POST /api/payment/verify-payment)
exports.verifyPayment = async (req, res) => {
  try {
    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key_secret) {
      return res.status(401).json({
        success: false,
        message: 'Razorpay secret key not configured on server.'
      });
    }

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      order_id,
      payment_id,
      signature
    } = req.body;

    const effectiveOrderId = razorpay_order_id || order_id;
    const effectivePaymentId = razorpay_payment_id || payment_id;
    const effectiveSignature = razorpay_signature || signature;

    // Validate presence of required verification parameters
    if (!effectiveOrderId || !effectivePaymentId || !effectiveSignature) {
      return res.status(400).json({
        success: false,
        message: 'Missing required payment verification parameters (order_id, payment_id, signature).'
      });
    }

    // HMAC-SHA256 (order_id + "|" + payment_id, KEY_SECRET)
    const hmac = crypto.createHmac('sha256', key_secret);
    hmac.update(`${effectiveOrderId}|${effectivePaymentId}`);
    const generated_signature = hmac.digest('hex');

    // Signature comparison
    if (generated_signature !== effectiveSignature) {
      return res.status(400).json({
        success: false,
        message: 'Payment verification failed: signature mismatch.',
        verified: false
      });
    }

    let recoveredOrder = null;
    try {
      const { finalizeOrRecoverPendingOrder } = require('./orderController');
      const rec = await finalizeOrRecoverPendingOrder({
        draftId: req.body?.draftId || '',
        razorpayOrderId: effectiveOrderId,
        razorpayPaymentId: effectivePaymentId
      });
      if (rec?.recovered && rec?.order) {
        recoveredOrder = rec.order;
      }
    } catch (recErr) {
      console.warn('[Razorpay Verify] Auto-finalize pending checkout skipped:', recErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Payment verified successfully.',
      verified: true,
      order_id: effectiveOrderId,
      payment_id: effectivePaymentId,
      ...(recoveredOrder ? { order_recorded: true, orderId: recoveredOrder.orderId, order: recoveredOrder } : {})
    });
  } catch (error) {
    console.error('Razorpay Signature Verification Error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Internal server error verifying payment signature.'
    });
  }
};

// @desc    Get Razorpay Public Key ID
// @route   GET /api/razorpay-key (or GET /api/payment/key)
exports.getKey = (req, res) => {
  const key_id = process.env.RAZORPAY_KEY_ID || '';
  return res.status(200).json({
    success: true,
    key_id
  });
};

// @desc    Issue a full or partial refund via Razorpay
exports.issueRefund = async (paymentId, amountInPaise, notes = {}) => {
  const razorpay = getRazorpayInstance();
  if (!razorpay) {
    throw new Error('Razorpay credentials not configured');
  }
  const refundOptions = {
    notes,
    speed: 'optimum' // Attempt instant refund if supported by customer's bank/UPI, fallback to normal
  };
  if (amountInPaise && amountInPaise > 0) {
    refundOptions.amount = Math.round(amountInPaise);
  }
  return await razorpay.payments.refund(paymentId, refundOptions);
};

// @desc    Fetch captured payment details for a Razorpay order/payment ID
exports.fetchCapturedPaymentDetails = async (orderId, paymentId = '') => {
  const razorpay = getRazorpayInstance();
  if (!razorpay) return null;

  if (paymentId && /^pay_[A-Za-z0-9]{8,}$/.test(String(paymentId).trim()) && !/^pay_\d+$/.test(String(paymentId).trim())) {
    try {
      const p = await razorpay.payments.fetch(String(paymentId).trim());
      if (p && (p.status === 'captured' || p.captured)) {
        return p;
      }
    } catch (err) {
      if (err?.statusCode === 401) {
        const authErr = new Error('Razorpay API authentication failed — update RAZORPAY_KEY_SECRET in your server environment variables (e.g. Render).');
        authErr.statusCode = 401;
        throw authErr;
      }
    }
  }

  if (orderId && /^order_[A-Za-z0-9]{8,}$/.test(String(orderId).trim())) {
    try {
      const payments = await razorpay.orders.fetchPayments(String(orderId).trim());
      if (payments && Array.isArray(payments.items) && payments.items.length > 0) {
        const captured = payments.items.find(p => p.status === 'captured' || p.captured);
        if (captured) return captured;
      }
    } catch (err) {
      if (err?.statusCode === 401) {
        const authErr = new Error('Razorpay API authentication failed — update RAZORPAY_KEY_SECRET in your server environment variables (e.g. Render).');
        authErr.statusCode = 401;
        throw authErr;
      }
    }
  }

  return null;
};

// @desc    List recent captured Razorpay payments for reconciliation
exports.fetchRecentCapturedPayments = async ({ count = 50 } = {}) => {
  const razorpay = getRazorpayInstance();
  if (!razorpay) return [];
  try {
    const response = await razorpay.payments.all({ count });
    const items = Array.isArray(response?.items) ? response.items : [];
    return items
      .filter((p) => p && (p.status === 'captured' || p.captured))
      .map((p) => ({
        id: p.id,
        orderId: p.order_id || '',
        amount: p.amount || 0,
        amountRupees: Math.round((p.amount || 0) / 100),
        currency: p.currency || 'INR',
        method: p.method || '',
        vpa: p.vpa || p.upi?.vpa || '',
        rrn: p.acquirer_data?.rrn || '',
        email: String(p.email || '').trim().toLowerCase(),
        contact: String(p.contact || '').trim(),
        createdAt: p.created_at ? new Date(p.created_at * 1000).toISOString() : '',
        notes: p.notes && typeof p.notes === 'object' ? p.notes : {}
      }));
  } catch (err) {
    console.warn('[Razorpay] Could not fetch recent captured payments:', err.message);
    return [];
  }
};

// @desc    Fetch successful payment ID for an order ID from Razorpay
exports.fetchPaymentForOrder = async (orderId) => {
  const razorpay = getRazorpayInstance();
  if (!razorpay || !orderId) return null;
  const payments = await razorpay.orders.fetchPayments(orderId);
  if (payments && payments.items && payments.items.length > 0) {
    const successful = payments.items.find(p => p.status === 'captured') || payments.items[0];
    return successful ? successful.id : null;
  }
  return null;
};

// @desc    List recent captured Razorpay payments for reconciliation
exports.fetchRecentCapturedPayments = async ({ count = 50 } = {}) => {
  const razorpay = getRazorpayInstance();
  if (!razorpay) return [];
  try {
    const response = await razorpay.payments.all({ count });
    const items = Array.isArray(response?.items) ? response.items : [];
    return items
      .filter((p) => p && (p.status === 'captured' || p.captured))
      .map((p) => ({
        id: p.id,
        orderId: p.order_id || '',
        amount: p.amount || 0,
        amountRupees: Math.round((p.amount || 0) / 100),
        currency: p.currency || 'INR',
        method: p.method || '',
        vpa: p.vpa || p.upi?.vpa || '',
        rrn: p.acquirer_data?.rrn || '',
        email: String(p.email || '').trim().toLowerCase(),
        contact: String(p.contact || '').trim(),
        createdAt: p.created_at ? new Date(p.created_at * 1000).toISOString() : '',
        notes: p.notes && typeof p.notes === 'object' ? p.notes : {}
      }));
  } catch (err) {
    console.warn('[Razorpay] Could not fetch recent captured payments:', err.message);
    return [];
  }
};

// @desc    Razorpay Webhook to guarantee paid orders are recorded even if browser closes during UPI intent
// @route   POST /api/payment/webhook (or POST /api/webhook)
exports.handleWebhook = async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    const signature = req.headers['x-razorpay-signature'] || '';

    if (webhookSecret && signature) {
      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(req.rawBody || JSON.stringify(req.body || {}))
        .digest('hex');
      if (expected !== signature) {
        return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
      }
    }

    const event = req.body?.event || '';
    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = req.body?.payload?.payment?.entity || {};
      const orderEntity = req.body?.payload?.order?.entity || {};
      const rzpOrderId = paymentEntity.order_id || orderEntity.id || '';
      const rzpPaymentId = paymentEntity.id || '';
      const draftId = paymentEntity.notes?.draftId || orderEntity.notes?.draftId || '';

      if (rzpOrderId || rzpPaymentId) {
        // finalizeOrRecoverPendingOrder verifies captured payment directly with Razorpay API
        const { finalizeOrRecoverPendingOrder } = require('./orderController');
        const result = await finalizeOrRecoverPendingOrder({
          draftId,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: rzpPaymentId
        });
        return res.status(200).json({
          success: true,
          event,
          recovered: Boolean(result?.recovered),
          orderId: result?.order?.orderId || ''
        });
      }
    }

    return res.status(200).json({ success: true, ignored: true, event });
  } catch (error) {
    console.error('Razorpay webhook processing error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all refunds from Razorpay API + DB records
// @route   GET /api/payment/refunds
exports.getAllRefunds = async (req, res) => {
  try {
    const razorpay = getRazorpayInstance();
    let rzpRefunds = [];
    if (razorpay) {
      try {
        const response = await razorpay.refunds.all({ count: 50 });
        if (response && response.items) {
          rzpRefunds = response.items;
        }
      } catch (err) {
        console.warn('Razorpay refunds.all fetch error (falling back to database):', err.message);
      }
    }

    const Order = require('../models/Order');
    let orderRefunds = [];
    try {
      const orders = await Order.find({});
      orderRefunds = (orders || []).filter(o =>
        (o.razorpayRefundId && o.razorpayRefundId.trim() !== '') ||
        (o.refundStatus && o.refundStatus.trim() !== '') ||
        o.paymentStatus === 'refunded' ||
        o.paymentStatus === 'refund_pending'
      ).map(o => ({
        id: o.razorpayRefundId || `rfnd_${o.orderId}`,
        orderId: o.orderId,
        paymentId: o.razorpayPaymentId || '',
        amount: Math.round((o.refundAmount || o.total || 0) * 100), // in paise
        currency: 'INR',
        status: o.refundStatus || (o.paymentStatus === 'refunded' ? 'processed' : 'pending'),
        speed_processed: 'optimum',
        created_at: o.cancelledAt ? Math.floor(new Date(o.cancelledAt).getTime() / 1000) : Math.floor(Date.now() / 1000),
        customerName: o.shippingAddress?.recipientName || (o.userEmail ? o.userEmail.split('@')[0] : 'Customer'),
        customerEmail: o.userEmail || '',
        notes: {
          reason: o.cancelReason || 'Order cancellation refund',
          orderId: o.orderId
        }
      }));
    } catch (e) {
      console.error('Error fetching order refunds from DB:', e);
    }

    const allRefundMap = new Map();
    orderRefunds.forEach(r => allRefundMap.set(r.id, r));
    rzpRefunds.forEach(r => {
      allRefundMap.set(r.id, {
        id: r.id,
        orderId: r.notes?.orderId || r.payment_id || '',
        paymentId: r.payment_id,
        amount: r.amount,
        currency: r.currency || 'INR',
        status: r.status,
        speed_processed: r.speed_processed || 'normal',
        created_at: r.created_at,
        customerName: r.notes?.customerName || '',
        customerEmail: r.notes?.customerEmail || '',
        notes: r.notes || {}
      });
    });

    const refunds = Array.from(allRefundMap.values()).sort((a, b) => (b.created_at || 0) - (a.created_at || 0));

    return res.status(200).json({
      success: true,
      count: refunds.length,
      refunds
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to fetch refunds'
    });
  }
};

// @desc    Issue a manual or automated refund for an order via Razorpay API
// @route   POST /api/payment/refund
exports.issueOrderRefund = async (req, res) => {
  try {
    const { orderId, amount, reason } = req.body;
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'Order ID is required' });
    }

    const Order = require('../models/Order');
    const order = await Order.findOne({ orderId: String(orderId) });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    let paymentId = order.razorpayPaymentId;
    if (!paymentId && order.razorpayOrderId) {
      paymentId = await exports.fetchPaymentForOrder(order.razorpayOrderId);
      if (paymentId) order.razorpayPaymentId = paymentId;
    }

    if (!paymentId) {
      return res.status(400).json({
        success: false,
        message: 'No Razorpay payment ID recorded for this order. It might be COD or unpaid.'
      });
    }

    const refundAmountInPaise = amount ? Math.round(Number(amount) * 100) : Math.round(order.total * 100);
    const refund = await exports.issueRefund(paymentId, refundAmountInPaise, {
      orderId: String(orderId),
      reason: reason || 'Admin initiated refund'
    });

    order.razorpayRefundId = refund.id;
    order.refundStatus = refund.status || 'processed';
    order.refundAmount = refund.amount ? refund.amount / 100 : (refundAmountInPaise / 100);
    order.paymentStatus = 'refunded';
    await order.save();

    return res.status(200).json({
      success: true,
      message: `Refund of ₹${order.refundAmount} issued successfully.`,
      refund
    });
  } catch (error) {
    console.error('Issue order refund error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to issue refund'
    });
  }
};

