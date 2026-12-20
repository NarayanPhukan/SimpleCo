const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const PendingCheckout = require('../models/PendingCheckout');
const shiprocketService = require('../services/shiprocketService');
const { calculateShipping } = require('../services/shippingService');
const paymentController = require('./paymentController');
const { createNotificationInternal } = require('./notificationController');
const { redeemCouponInternal } = require('./couponController');
const { sendOrderConfirmationEmail, sendOrderStatusEmail } = require('../services/emailService');
const { isOtpTokenValid, consumeVerifiedOtp } = require('../models/OtpVerification');
const { extractIncludedGstFromTotalPrice } = require('../utils/gstHelper');

function isRealRazorpayPaymentId(val) {
  if (!val) return false;
  const s = String(val).trim();
  return /^pay_[A-Za-z0-9]{8,}$/.test(s) && !/^pay_\d+$/.test(s);
}

function isRealRazorpayOrderId(val) {
  if (!val) return false;
  const s = String(val).trim();
  return /^order_[A-Za-z0-9]{8,}$/.test(s);
}

async function findExistingOrderByPayment({ razorpayPaymentId, razorpayOrderId }) {
  if (isRealRazorpayPaymentId(razorpayPaymentId)) {
    const byPay = await Order.findOne({ razorpayPaymentId: String(razorpayPaymentId).trim() });
    if (byPay) return byPay;
  }
  if (isRealRazorpayOrderId(razorpayOrderId)) {
    const byOrder = await Order.findOne({ razorpayOrderId: String(razorpayOrderId).trim() });
    if (byOrder) return byOrder;
  }
  return null;
}

async function findPendingCheckoutByRef({ draftId, razorpayOrderId }) {
  if (draftId) {
    const byDraft = await PendingCheckout.findOne({ draftId: String(draftId).trim() });
    if (byDraft) return byDraft;
  }
  if (isRealRazorpayOrderId(razorpayOrderId)) {
    const byRzp = await PendingCheckout.findOne({ razorpayOrderId: String(razorpayOrderId).trim() });
    if (byRzp) return byRzp;
  }
  return null;
}

async function markPendingCheckoutCompleted({ draftId, razorpayOrderId, razorpayPaymentId, convertedOrderId }) {
  try {
    const update = {
      status: 'completed',
      updatedAt: new Date(),
      ...(convertedOrderId ? { convertedOrderId: String(convertedOrderId) } : {}),
      ...(isRealRazorpayPaymentId(razorpayPaymentId) ? { razorpayPaymentId: String(razorpayPaymentId).trim() } : {}),
      ...(isRealRazorpayOrderId(razorpayOrderId) ? { razorpayOrderId: String(razorpayOrderId).trim() } : {})
    };
    if (draftId) {
      await PendingCheckout.findOneAndUpdate(
        { draftId: String(draftId).trim() },
        { $set: update },
        { new: true }
      );
    }
    if (isRealRazorpayOrderId(razorpayOrderId)) {
      await PendingCheckout.findOneAndUpdate(
        { razorpayOrderId: String(razorpayOrderId).trim() },
        { $set: update },
        { new: true }
      );
    }
  } catch (err) {
    console.warn('[PendingCheckout] Mark completed warning:', err.message);
  }
}

function isFakePlaceholderAwb(val) {
  if (!val) return true;
  const s = String(val).trim();
  return !s || /^TRK-.*-IN$/i.test(s) || /^AWB-BGC-/i.test(s);
}

function applyShiprocketAssignment(order, srInfo) {
  if (!order || !srInfo) return false;
  let updated = false;
  const srOrderId = srInfo.order_id || srInfo.shiprocketOrderId;
  const srShipId = srInfo.shipment_id || srInfo.shiprocketShipmentId;
  const srStatus = srInfo.status || srInfo.shiprocketStatus;
  const awbCode = String(srInfo.awb_code || srInfo.awbCode || srInfo.awb || '').trim();
  const courierName = String(srInfo.courier_name || srInfo.courierName || srInfo.courier || '').trim();

  if (srOrderId && order.shiprocketOrderId !== String(srOrderId)) {
    order.shiprocketOrderId = String(srOrderId);
    updated = true;
  }
  if (srShipId && order.shiprocketShipmentId !== String(srShipId)) {
    order.shiprocketShipmentId = String(srShipId);
    updated = true;
  }
  if (srStatus && order.shiprocketStatus !== String(srStatus)) {
    order.shiprocketStatus = String(srStatus);
    updated = true;
  }
  if (srStatus && /cancel/i.test(String(srStatus)) && order.statusCode !== 'cancelled') {
    order.statusCode = 'cancelled';
    order.statusLabel = 'Order Cancelled';
    if (Array.isArray(order.timeline)) {
      order.timeline.forEach(step => {
        step.current = false;
      });
      if (!order.timeline.some(s => s.stage === 'cancelled')) {
        order.timeline.push({
          stage: 'cancelled',
          title: 'Order Cancelled',
          time: formatIstDateTime(new Date()),
          completed: true,
          current: true,
          desc: 'Order was cancelled in Shiprocket dispatch.'
        });
      }
    }
    updated = true;
  }
  if (awbCode && !isFakePlaceholderAwb(awbCode)) {
    if (order.trackingNumber !== awbCode || order.shiprocketAwb !== awbCode) {
      order.trackingNumber = awbCode;
      order.shiprocketAwb = awbCode;
      updated = true;
    }
  } else if (isFakePlaceholderAwb(order.trackingNumber) && order.trackingNumber !== '') {
    order.trackingNumber = '';
    updated = true;
  }
  if (courierName) {
    if (order.carrier !== courierName || order.shiprocketCourier !== courierName) {
      order.carrier = courierName;
      order.shiprocketCourier = courierName;
      updated = true;
    }
  }
  if (srInfo.etd && String(srInfo.etd).trim()) {
    const cleanEtd = String(srInfo.etd).trim();
    if (order.estimatedDelivery !== cleanEtd) {
      order.estimatedDelivery = cleanEtd;
      updated = true;
    }
  }
  const strFields = [
    ['shiprocketCurrentActivity', srInfo.currentActivity],
    ['shiprocketLastScanAt', srInfo.lastScanAt],
    ['shiprocketTrackUrl', srInfo.trackUrl],
    ['shiprocketOrigin', srInfo.origin],
    ['shiprocketDestination', srInfo.destination],
    ['shiprocketPickupScheduledDate', srInfo.pickupScheduledDate],
    ['shiprocketPickedAt', srInfo.pickedAt],
    ['shiprocketDeliveredAt', srInfo.deliveredAt]
  ];
  for (const [key, val] of strFields) {
    const clean = String(val || '').trim();
    if (clean && order[key] !== clean) {
      order[key] = clean;
      updated = true;
    }
  }
  const pickedFlag = Boolean(srInfo.pickedUp);
  if (Boolean(order.shiprocketPickedUp) !== pickedFlag) {
    order.shiprocketPickedUp = pickedFlag;
    updated = true;
  }
  const nextLocation = pickedFlag ? String(srInfo.currentLocation || '').trim() : '';
  if ((order.shiprocketCurrentLocation || '') !== nextLocation) {
    order.shiprocketCurrentLocation = nextLocation;
    updated = true;
  }
  if (Array.isArray(srInfo.scans) && srInfo.scans.length > 0) {
    const prevJson = JSON.stringify(order.shiprocketScans || []);
    const nextJson = JSON.stringify(srInfo.scans);
    if (prevJson !== nextJson) {
      order.shiprocketScans = srInfo.scans;
      updated = true;
    }
  }
  if (srStatus && order.statusCode !== 'cancelled') {
    const lowerStatus = String(srStatus).toLowerCase();
    const isPrePickupStatus =
      /pickup\s*(generated|scheduled|queued|pending)|awb\s*assigned|ready\s*to\s*ship|\bnew\b|manifest\s*generated/i.test(lowerStatus) &&
      !pickedFlag;
    if (/delivered/i.test(lowerStatus) && order.statusCode !== 'delivered') {
      order.statusCode = 'delivered';
      order.statusStage = 4;
      order.statusLabel = 'Delivered to Doorstep';
      updated = true;
    } else if (
      !isPrePickupStatus &&
      pickedFlag &&
      (/in transit|out for delivery|picked up|shipped|dispatched|reached at destination/i.test(lowerStatus)) &&
      (order.statusStage || 0) < 3
    ) {
      order.statusCode = 'shipped';
      order.statusStage = 3;
      order.statusLabel = /out for delivery/i.test(lowerStatus)
        ? 'Out for Delivery'
        : /picked\s*up/i.test(lowerStatus) && !(srInfo.scans && srInfo.scans.length > 0)
          ? 'Package Picked Up'
          : 'In Transit with Courier';
      updated = true;
    }
  }
  return updated;
}

function getShiprocketMilestoneSnapshot(order) {
  return {
    awb: String(order?.trackingNumber || '').trim(),
    courier: String(order?.shiprocketCourier || order?.carrier || '').trim(),
    pickupSched: String(order?.shiprocketPickupScheduledDate || '').trim(),
    pickedUp: Boolean(order?.shiprocketPickedUp),
    location: String(order?.shiprocketCurrentLocation || '').trim(),
    statusCode: String(order?.statusCode || '').trim(),
    statusLabel: String(order?.statusLabel || '').trim()
  };
}

function emitShiprocketMilestoneUpdates(order, beforeSnap) {
  if (!order || !beforeSnap || order.statusCode === 'cancelled') return;
  const recipient = String(order.userEmail || order.shippingAddress?.email || '').trim().toLowerCase();
  const courier = order.shiprocketCourier || order.carrier || 'Courier Partner';
  const awb = order.trackingNumber && !isFakePlaceholderAwb(order.trackingNumber) ? order.trackingNumber : '';
  const sanitized = sanitizeOrderShippingFields(order);

  let title = '';
  let note = '';
  let notifType = 'shipping';

  if (beforeSnap.statusCode !== 'delivered' && order.statusCode === 'delivered') {
    title = `Order #${order.orderId} Delivered!`;
    note = `Your BabyyGurll Crochet package has been delivered${order.shiprocketDestination ? ` to ${order.shiprocketDestination}` : ''}. We hope your handmade creation brings you joy!`;
  } else if (
    order.shiprocketPickedUp &&
    order.shiprocketCurrentLocation &&
    order.shiprocketCurrentLocation !== beforeSnap.location
  ) {
    title = `Order #${order.orderId} reached ${order.shiprocketCurrentLocation}`;
    note = `In transit via ${courier}${awb ? ` (AWB: ${awb})` : ''}${order.shiprocketCurrentActivity ? ` · ${order.shiprocketCurrentActivity}` : ''}.`;
  } else if (!beforeSnap.pickedUp && order.shiprocketPickedUp) {
    title = `Package Picked Up — #${order.orderId}`;
    note = `${courier} has picked up your handmade parcel${order.shiprocketPickedAt ? ` on ${order.shiprocketPickedAt}` : ''}${awb ? ` (AWB: ${awb})` : ''}.`;
  } else if (
    !order.shiprocketPickedUp &&
    ((!beforeSnap.awb && awb) || (!beforeSnap.pickupSched && order.shiprocketPickupScheduledDate))
  ) {
    title = order.shiprocketPickupScheduledDate
      ? `Pickup Scheduled — #${order.orderId}`
      : `Courier Assigned — #${order.orderId}`;
    note = `${courier}${awb ? ` (AWB: ${awb})` : ''} is assigned to your parcel${order.shiprocketPickupScheduledDate ? ` · Pickup scheduled for ${order.shiprocketPickupScheduledDate}` : ''}.`;
  }

  if (!title) return;

  if (recipient && !recipient.startsWith('guest@')) {
    createNotificationInternal({
      recipient,
      role: 'customer',
      title,
      message: note,
      type: notifType,
      data: {
        orderId: order.orderId,
        statusCode: order.statusCode,
        carrier: courier,
        trackingNumber: awb,
        location: order.shiprocketCurrentLocation || '',
        pickupScheduledDate: order.shiprocketPickupScheduledDate || ''
      }
    });

    sendOrderStatusEmail({
      order: sanitized,
      title,
      note
    }).catch((err) => {
      console.warn('[Email] Shiprocket milestone email skipped:', err.message);
    });
  }
}

async function refreshShiprocketAssignmentsBatch(ordersList) {
  const candidates = (ordersList || [])
    .filter(
      o =>
        o &&
        o.shiprocketOrderId &&
        o.statusCode !== 'cancelled' &&
        o.statusCode !== 'delivered'
    )
    .slice(0, 8);

  if (!candidates.length) return;
  await Promise.all(
    candidates.map(async ord => {
      try {
        const beforeSnap = getShiprocketMilestoneSnapshot(ord);
        const srLive = await shiprocketService.getShipmentAssignment(ord);
        if (srLive && applyShiprocketAssignment(ord, srLive)) {
          await ord.save();
          emitShiprocketMilestoneUpdates(ord, beforeSnap);
        }
      } catch (_) { }
    })
  );
}

function formatIstDateTime(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
  return `${datePart}, ${timePart.toUpperCase()} IST`;
}

function normalizeTimelineEntryTime(step, order) {
  const raw = String(step?.time || '').trim();
  if (!raw) return raw;
  const legacyMatch = raw.match(/^(Just now|Updated just now)\s*\(([^)]+)\)$/i);
  if (!legacyMatch) return raw;

  if ((step?.stage === 'received' || /^Just now/i.test(raw)) && order?.createdAt) {
    const formattedCreated = formatIstDateTime(order.createdAt);
    if (formattedCreated) return formattedCreated;
  }

  const timeMatch = legacyMatch[2].trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!timeMatch) return raw.replace(/^(Just now|Updated just now)\s*/i, '');

  let h = parseInt(timeMatch[1], 10);
  const m = parseInt(timeMatch[2], 10);
  const mer = (timeMatch[3] || '').toLowerCase();
  if (mer === 'pm' && h < 12) h += 12;
  if (mer === 'am' && h === 12) h = 0;

  const totalIstMin = (h * 60 + m + 330) % (24 * 60);
  const istH24 = Math.floor(totalIstMin / 60);
  const istM = totalIstMin % 60;
  const istMer = istH24 >= 12 ? 'PM' : 'AM';
  const istH12 = istH24 % 12 || 12;
  const istTimeStr = `${String(istH12).padStart(2, '0')}:${String(istM).padStart(2, '0')} ${istMer} IST`;

  if (step?.current && order?.updatedAt) {
    const updDate = new Date(order.updatedAt);
    if (!Number.isNaN(updDate.getTime())) {
      const datePart = updDate.toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });
      return `${datePart}, ${istTimeStr}`;
    }
  }
  return istTimeStr;
}

function hasRealCourierAndAwb(orderObj) {
  if (!orderObj) return false;
  const courier = String(orderObj.shiprocketCourier || orderObj.carrier || '').trim();
  const awb = String(orderObj.trackingNumber || orderObj.shiprocketAwb || '').trim();
  const hasCourier = Boolean(courier && !/^not assigned/i.test(courier));
  const hasAwb = Boolean(awb && !isFakePlaceholderAwb(awb) && !/^not assigned/i.test(awb));
  return hasCourier && hasAwb;
}

function sanitizeOrderShippingFields(order) {
  const orderObj = typeof order?.toObject === 'function' ? order.toObject() : { ...order };
  const hasFakeAwb = isFakePlaceholderAwb(orderObj.trackingNumber);
  if (hasFakeAwb) {
    orderObj.trackingNumber = '';
  }
  if (orderObj.shiprocketCourier) {
    orderObj.carrier = orderObj.shiprocketCourier;
  } else if (hasFakeAwb) {
    orderObj.carrier = '';
  } else if (orderObj.carrier) {
    orderObj.carrier = String(orderObj.carrier).replace(/\s*\(\d+\s*km\)\s*$/i, '').trim();
  }
  const hasAssignedDispatch = hasRealCourierAndAwb(orderObj);
  if (!hasAssignedDispatch && orderObj.statusCode !== 'delivered') {
    orderObj.estimatedDelivery = '';
  }
  if (Array.isArray(orderObj.timeline)) {
    orderObj.timeline = orderObj.timeline.map(step => {
      const normalizedTime = normalizeTimelineEntryTime(step, orderObj);
      if (
        !hasAssignedDispatch &&
        step?.stage === 'delivered' &&
        !step?.completed &&
        /^Est\./i.test(String(normalizedTime || ''))
      ) {
        return { ...step, time: 'Pending Dispatch' };
      }
      return {
        ...step,
        time: normalizedTime
      };
    });
  }
  const isOrderCancelled =
    orderObj.statusCode === 'cancelled' ||
    /cancel/i.test(String(orderObj.shiprocketStatus || '')) ||
    /cancel/i.test(String(orderObj.statusLabel || ''));
  if (isOrderCancelled) {
    orderObj.statusCode = 'cancelled';
    if (!orderObj.statusLabel || !/cancel/i.test(String(orderObj.statusLabel))) {
      orderObj.statusLabel =
        orderObj.refundStatus === 'processed'
          ? 'Order Cancelled • Refund Processed'
          : 'Order Cancelled';
    }
    if (Array.isArray(orderObj.timeline)) {
      orderObj.timeline = orderObj.timeline.map(step => ({
        ...step,
        current: step.stage === 'cancelled'
      }));
      if (!orderObj.timeline.some(s => s.stage === 'cancelled')) {
        orderObj.timeline.push({
          stage: 'cancelled',
          title: orderObj.statusLabel || 'Order Cancelled',
          time: orderObj.cancelledAt || formatIstDateTime(orderObj.updatedAt || orderObj.createdAt),
          completed: true,
          current: true,
          desc: orderObj.cancelReason
            ? `Cancellation confirmed: ${orderObj.cancelReason}`
            : 'This order has been cancelled.'
        });
      }
    }
  }
  return orderObj;
}

/**
 * Generate guaranteed unique order number distinct from item SKU codes
 * Format: BGC-ORD-YYMMDD-XXXXX (e.g. BGC-ORD-261130-58219)
 */
async function generateUniqueOrderId() {
  const prefix = 'BGC-ORD';
  const now = new Date();
  const datePart = now.getFullYear().toString().slice(-2) +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0');

  for (let attempt = 0; attempt < 25; attempt++) {
    const randomPart = Math.floor(10000 + Math.random() * 90000);
    const candidateId = `${prefix}-${datePart}-${randomPart}`;
    const exists = await Order.findOne({ orderId: candidateId });
    if (!exists) return candidateId;
  }
  return `${prefix}-${datePart}-${Date.now().toString().slice(-6)}`;
}

function isAuthorizedOrderAccess(req, orderOrEmail) {
  if (!req.authUser) return false;
  if (req.authUser.role === 'admin') return true;
  const target = String(
    typeof orderOrEmail === 'string'
      ? orderOrEmail
      : (orderOrEmail?.userEmail || orderOrEmail?.shippingAddress?.email || '')
  ).trim().toLowerCase();
  return Boolean(target && req.authUser.email === target);
}

async function resolveAuthoritativePricing({
  items = [],
  couponCode = '',
  totals = {},
  shippingMethod = 'standard',
  deliveryZip = '787001',
  isCOD = false,
  estimatedDelivery = '',
  fallbackEstDate = '',
  trustTotals = false
} = {}) {
  const itemIdsAndSkus = Array.from(
    new Set(
      (items || []).flatMap(it =>
        [it.id, it.productId, it.sku, it.itemNumber]
          .map(v => String(v || '').trim())
          .filter(Boolean)
      )
    )
  );
  let matchedProducts = [];
  try {
    matchedProducts = await Product.find({
      $or: [
        { id: { $in: itemIdsAndSkus } },
        { sku: { $in: itemIdsAndSkus.map(s => s.toUpperCase()) } }
      ]
    });
  } catch (_) {}
  if ((!matchedProducts || matchedProducts.length === 0) && itemIdsAndSkus.length > 0) {
    try {
      const upperSet = new Set(itemIdsAndSkus.map(s => s.toUpperCase()));
      const allProds = await Product.find({});
      matchedProducts = (allProds || []).filter(
        p =>
          itemIdsAndSkus.includes(String(p.id || '')) ||
          (p._id && itemIdsAndSkus.includes(String(p._id))) ||
          (p.sku && upperSet.has(String(p.sku).trim().toUpperCase()))
      );
    } catch (_) {}
  }

  const normalizedItems = (items || []).map((it, idx) => {
    const itemNum = it.itemNumber || it.itemCode || `ITEM-${(idx + 1).toString().padStart(3, '0')}`;
    const itemSku = it.sku || (it.id ? `SKU-${String(it.id).replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}` : `SKU-PROD-${idx + 1}`);
    const reqSkuUpper = String(it.sku || it.itemNumber || '').trim().toUpperCase();
    const foundProduct = (matchedProducts || []).find(
      p =>
        String(p.id || '') === String(it.id || it.productId || '') ||
        (p._id && String(p._id) === String(it.id || it.productId || '')) ||
        (reqSkuUpper && p.sku && String(p.sku).trim().toUpperCase() === reqSkuUpper)
    );
    const requestedColor = String(it.color || (it.selectedColor && it.selectedColor.name) || '').trim();
    const matchedVariant = foundProduct && Array.isArray(foundProduct.variants)
      ? foundProduct.variants.find(
          v =>
            (it.variantId && String(v.id || '') === String(it.variantId)) ||
            (requestedColor && String(v.color || v.name || '').trim().toLowerCase() === requestedColor.toLowerCase())
        )
      : null;

    const unitPrice = foundProduct
      ? Number(matchedVariant?.price ?? foundProduct.price ?? 0)
      : Math.max(0, Number(it.price) || 0);
    const resolvedCostPrice = Number(foundProduct?.costPrice ?? it.costPrice ?? 0);
    const safeQty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    const itemGst = extractIncludedGstFromTotalPrice(
      unitPrice,
      foundProduct?.basePrice ?? it.basePrice,
      foundProduct?.gstRate ?? it.gstRate,
      foundProduct?.gstAmount ?? it.gstAmount
    );

    return {
      id: String(it.id || it.productId || `item-${idx + 1}`),
      itemNumber: itemNum,
      sku: itemSku,
      name: foundProduct?.name || it.name || 'Handmade Crochet Piece',
      color: requestedColor || 'Pastel Harmony',
      quantity: safeQty,
      price: unitPrice,
      basePrice: itemGst.basePrice,
      gstRate: itemGst.gstRate,
      gstAmount: itemGst.gstAmount,
      costPrice: resolvedCostPrice,
      image: it.image || foundProduct?.image || '/assets/images/strawberry-cow.jpg',
      customNote: it.customNote || ''
    };
  });

  const subtotalVal = normalizedItems.reduce((sum, it) => sum + (it.price * it.quantity), 0);
  const gstIncludedVal = normalizedItems.reduce((sum, it) => sum + ((it.gstAmount || 0) * it.quantity), 0);
  const totalCostVal = normalizedItems.reduce((sum, it) => sum + ((it.costPrice || 0) * it.quantity), 0);
  const totalProfitVal = Math.max(0, subtotalVal - totalCostVal);

  const cleanCouponCode = String(couponCode || totals?.couponCode || '').trim().toUpperCase();
  let discountVal = trustTotals ? Math.max(0, Math.round(Number(totals?.discount || 0))) : 0;
  let couponFreeShipping = false;

  if (!trustTotals && cleanCouponCode) {
    try {
      const coupon = await Coupon.findOne({ code: cleanCouponCode });
      const isCouponUsable = Boolean(
        coupon &&
        coupon.isActive !== false &&
        !(coupon.isOneTimeUse && (coupon.usageCount || 0) >= 1) &&
        !(coupon.expiryDate && new Date() > new Date(coupon.expiryDate)) &&
        subtotalVal >= Number(coupon.minOrderValue || 0)
      );
      if (isCouponUsable) {
        if (coupon.discountType === 'percentage') {
          discountVal = Math.min(subtotalVal, Math.round(subtotalVal * (Number(coupon.discountValue || 0) / 100)));
        } else if (coupon.discountType === 'flat') {
          discountVal = Math.min(subtotalVal, Math.max(0, Math.round(Number(coupon.discountValue || 0))));
        } else if (coupon.discountType === 'free_shipping') {
          couponFreeShipping = true;
          discountVal = 0;
        }
      }
    } catch (_) {}
  }

  const rawShippingMethod = String(shippingMethod || 'standard').toLowerCase();
  const normalizedShippingMethod = (rawShippingMethod === 'express' || rawShippingMethod === 'fastest') ? 'express' : 'standard';
  const hasExplicitShipping = totals && totals.shipping !== undefined && totals.shipping !== null;
  let shippingVal = hasExplicitShipping ? Math.max(0, Math.ceil(Number(totals.shipping) || 0)) : 0;
  let resolvedEstDate = estimatedDelivery || fallbackEstDate;
  const explicitHandling = totals && totals.handling !== undefined && totals.handling !== null
    ? Math.max(0, Math.ceil(Number(totals.handling) || 0))
    : null;
  let codHandlingFee = explicitHandling !== null ? explicitHandling : (isCOD ? 48 : 0);

  if (couponFreeShipping || (normalizedShippingMethod === 'standard' && subtotalVal >= 2500)) {
    shippingVal = 0;
  } else if (!trustTotals || !hasExplicitShipping) {
    try {
      const shipCalc = await calculateShipping({
        deliveryPostcode: String(deliveryZip || '787001'),
        shippingMethod: normalizedShippingMethod,
        weightKg: Math.max(0.4, normalizedItems.length * 0.25),
        subtotal: subtotalVal,
        cod: isCOD ? 1 : 0
      });
      if (shipCalc) {
        if (shipCalc.shippingCost !== undefined && shipCalc.shippingCost !== null) {
          shippingVal = Math.max(0, Math.ceil(Number(shipCalc.shippingCost) || 0));
        }
        if (explicitHandling === null && isCOD && shipCalc.codCharges !== undefined) {
          codHandlingFee = Math.max(0, Math.ceil(Number(shipCalc.codCharges) || 0));
        }
        if (!estimatedDelivery && (shipCalc.expectedDate || shipCalc.partner?.expectedDate)) {
          resolvedEstDate = shipCalc.expectedDate || shipCalc.partner.expectedDate;
        }
      }
    } catch (shipErr) {
      console.warn('Auto shipping calculation fallback in orderController:', shipErr.message);
    }
  }

  const taxVal = Math.max(0, Math.round(Number(totals?.tax || 0)));
  const finalTotal = (trustTotals && Number(totals?.total) > 0)
    ? Math.ceil(Number(totals.total))
    : Math.max(0, subtotalVal - discountVal + shippingVal + codHandlingFee + taxVal);

  return {
    normalizedItems,
    normalizedShippingMethod,
    subtotalVal,
    totalCostVal,
    totalProfitVal,
    discountVal,
    shippingVal,
    codHandlingFee,
    taxVal,
    gstIncludedVal,
    finalTotal,
    couponCode: cleanCouponCode,
    resolvedEstDate,
    totalsSummary: {
      subtotal: subtotalVal,
      shipping: shippingVal,
      handling: codHandlingFee,
      discount: discountVal,
      tax: taxVal,
      gstIncluded: gstIncludedVal,
      total: finalTotal
    }
  };
}

async function createOrderInternal(payload = {}) {
  const {
    userEmail,
    shippingAddress,
    paymentMethod,
    paymentStatus,
    razorpayPaymentId,
    razorpayOrderId,
    draftId,
    items,
    totals,
    trustTotals = false
  } = payload;

  const existing = await findExistingOrderByPayment({ razorpayPaymentId, razorpayOrderId });
  if (existing) {
    await markPendingCheckoutCompleted({
      draftId,
      razorpayOrderId: razorpayOrderId || existing.razorpayOrderId,
      razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
      convertedOrderId: existing.orderId
    });
    return { order: existing, duplicate: true };
  }

  const isCOD = Boolean(
    (paymentMethod && (paymentMethod.toLowerCase().includes('cod') || paymentMethod.toLowerCase().includes('cash on delivery'))) ||
    payload.isCOD
  );

  // Guaranteed unique order number distinct from product/item codes
  const newOrderId = payload.orderId && String(payload.orderId).startsWith('BGC-ORD-')
    ? String(payload.orderId).trim()
    : await generateUniqueOrderId();
  const trackingNumber = '';
  const now = new Date();
  const dateFormatted = now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric', year: 'numeric' });
  const estDate = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric', year: 'numeric' });

  const normalizedAddress = {
    recipientName: shippingAddress?.recipientName || shippingAddress?.name || 'Valued Customer',
    phone: shippingAddress?.phone || '+91 98200 00000',
    street: shippingAddress?.street || shippingAddress?.addressLine1 || shippingAddress?.address || 'Delivery Address',
    city: shippingAddress?.city || 'North Lakhimpur',
    state: shippingAddress?.state || 'Assam',
    zip: String(shippingAddress?.zip || shippingAddress?.pincode || '787001'),
    country: shippingAddress?.country || 'India'
  };

  const pricing = await resolveAuthoritativePricing({
    items,
    couponCode: payload.couponCode || totals?.couponCode || '',
    totals,
    shippingMethod: payload.shippingMethod,
    deliveryZip: normalizedAddress.zip,
    isCOD,
    estimatedDelivery: payload.estimatedDelivery,
    fallbackEstDate: estDate,
    trustTotals
  });

  const assignedCarrier = '';
  const timeline = [
    {
      stage: 'received',
      title: 'Order Placed & Yarn Selected',
      time: formatIstDateTime(now),
      completed: true,
      current: true,
      desc: 'Order confirmed! Artisanal milk cotton yarn skeins assigned to master crochet hook.'
    },
    {
      stage: 'crafted',
      title: 'Handmade Stitched with Love',
      time: 'Pending Crafting',
      completed: false,
      current: false,
      desc: 'Our master crafter is preparing the crochet hooks for your bespoke order.'
    },
    {
      stage: 'packed',
      title: 'Ribbon Wrapped & Sweet Scented',
      time: 'Pending Inspection',
      completed: false,
      current: false,
      desc: 'Will be checked for neat stitches, tied with satin ribbon and scented with sweet floral mist.'
    },
    {
      stage: 'shipped',
      title: 'Departed Studio & In Transit',
      time: 'Pending Pickup',
      completed: false,
      current: false,
      desc: 'Departed from studio: Tracking waybill will activate upon transit scan.'
    },
    {
      stage: 'delivered',
      title: 'Delivered to Doorstep',
      time: 'Est. ' + pricing.resolvedEstDate,
      completed: false,
      current: false,
      desc: 'Artisan package will be gently delivered to your doorstep across India.'
    }
  ];

  const order = await Order.create({
    orderId: newOrderId,
    userEmail: (userEmail || shippingAddress?.email || 'guest@babyygurll.in').trim().toLowerCase(),
    dateFormatted,
    statusStage: 0,
    statusLabel: 'Order Placed & Yarn Selected',
    statusCode: 'received',
    shippingMethod: pricing.normalizedShippingMethod,
    carrier: assignedCarrier,
    trackingNumber,
    estimatedDelivery: pricing.resolvedEstDate,
    shippingAddress: normalizedAddress,
    paymentMethod: paymentMethod || (isCOD ? 'Cash on Delivery' : 'Online Payment'),
    paymentStatus: paymentStatus || (isCOD ? 'Pending (Cash on Delivery)' : 'Paid'),
    razorpayPaymentId: razorpayPaymentId || '',
    razorpayOrderId: razorpayOrderId || '',
    subtotal: pricing.subtotalVal,
    costTotal: pricing.totalCostVal,
    profitTotal: pricing.totalProfitVal,
    discount: pricing.discountVal,
    couponCode: pricing.couponCode,
    shippingCost: pricing.shippingVal,
    handlingFee: pricing.codHandlingFee,
    tax: pricing.taxVal,
    gstIncluded: pricing.gstIncludedVal || 0,
    total: pricing.finalTotal,
    items: pricing.normalizedItems,
    timeline
  });

  await markPendingCheckoutCompleted({
    draftId,
    razorpayOrderId,
    razorpayPaymentId,
    convertedOrderId: order.orderId
  });

  // Mark coupon used & auto-expire if it is a one-time-use promo code
  if (pricing.couponCode) {
    await redeemCouponInternal(pricing.couponCode, order.orderId, order.userEmail);
  }

  // Send automatic notifications to Admin & Customer
  createNotificationInternal({
    recipient: 'admin',
    role: 'admin',
    title: `New Order #${order.orderId} 🛍️`,
    message: `Customer ${order.shippingAddress.recipientName} placed an order for ₹${Number(order.total || 0).toLocaleString('en-IN')} (${(order.items || []).length} item${(order.items || []).length > 1 ? 's' : ''}).`,
    type: 'order',
    data: {
      orderId: order.orderId,
      customerName: order.shippingAddress.recipientName,
      amount: order.total,
      itemsCount: (order.items || []).length
    }
  });

  createNotificationInternal({
    recipient: order.userEmail,
    role: 'customer',
    title: `Order #${order.orderId} Confirmed! 🌸`,
    message: `Thank you for your order! Artisans at BabyyGurll have selected your yarn and are preparing to craft your piece.`,
    type: 'order',
    data: {
      orderId: order.orderId,
      status: order.statusCode
    }
  });

  // Orders start unlinked from Shiprocket so the admin can confirm the pickup warehouse once the item is crafted

  sendOrderConfirmationEmail({ order: sanitizeOrderShippingFields(order) }).catch((err) => {
    console.warn('[Email] Order confirmation email skipped:', err.message);
  });

  return { order, duplicate: false };
}

exports.createOrderInternal = createOrderInternal;

exports.preparePendingCheckout = async (req, res) => {
  try {
    const {
      draftId: incomingDraftId,
      userEmail,
      shippingMethod = 'standard',
      estimatedDelivery = '',
      shippingAddress,
      items,
      totals,
      couponCode = '',
      checkoutOtpToken = '',
      otp = '',
      requireCheckoutOtp = false
    } = req.body || {};

    const cleanEmail = String(userEmail || shippingAddress?.email || '').trim().toLowerCase();
    if (!cleanEmail || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Valid email and cart items are required before starting payment.'
      });
    }

    if (requireCheckoutOtp || checkoutOtpToken || otp) {
      const otpCheck = await isOtpTokenValid({
        email: cleanEmail,
        purpose: 'checkout',
        token: checkoutOtpToken,
        otp
      });
      if (!otpCheck.valid) {
        return res.status(400).json({ success: false, message: otpCheck.message });
      }
    }

    const verifiedPricing = await resolveAuthoritativePricing({
      items,
      couponCode,
      totals,
      shippingMethod,
      deliveryZip: shippingAddress?.zip || shippingAddress?.pincode || '787001',
      isCOD: false,
      estimatedDelivery
    });

    const draftId = String(incomingDraftId || '').trim() || `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const draftPayload = {
      draftId,
      userEmail: cleanEmail,
      shippingMethod: verifiedPricing.normalizedShippingMethod,
      estimatedDelivery: verifiedPricing.resolvedEstDate || estimatedDelivery,
      shippingAddress: shippingAddress || {},
      items: verifiedPricing.normalizedItems,
      totals: verifiedPricing.totalsSummary,
      couponCode: verifiedPricing.couponCode,
      status: 'pending',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    };

    const existing = await PendingCheckout.findOne({ draftId });
    if (existing) {
      await PendingCheckout.findOneAndUpdate({ draftId }, { $set: draftPayload }, { new: true });
    } else {
      await PendingCheckout.create(draftPayload);
    }

    return res.status(200).json({ success: true, draftId, totals: verifiedPricing.totalsSummary });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.attachPaymentToPendingCheckout = async (req, res) => {
  try {
    const { draftId, razorpayOrderId } = req.body || {};
    if (!draftId || !isRealRazorpayOrderId(razorpayOrderId)) {
      return res.status(400).json({ success: false, message: 'draftId and valid razorpayOrderId are required.' });
    }
    const updated = await PendingCheckout.findOneAndUpdate(
      { draftId: String(draftId).trim() },
      { $set: { razorpayOrderId: String(razorpayOrderId).trim(), updatedAt: new Date() } },
      { new: true }
    );
    return res.status(200).json({ success: true, attached: Boolean(updated) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.finalizeOrRecoverPendingOrder = async ({
  draftId = '',
  razorpayOrderId = '',
  razorpayPaymentId = '',
  orderPayload = null
} = {}) => {
  const existing = await findExistingOrderByPayment({ razorpayPaymentId, razorpayOrderId });
  if (existing) {
    await markPendingCheckoutCompleted({
      draftId,
      razorpayOrderId: razorpayOrderId || existing.razorpayOrderId,
      razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
      convertedOrderId: existing.orderId
    });
    return { recovered: true, alreadyExists: true, order: existing };
  }

  const pendingDoc = await findPendingCheckoutByRef({ draftId, razorpayOrderId });
  const effectiveRzpOrderId = String(razorpayOrderId || pendingDoc?.razorpayOrderId || '').trim();
  const effectiveRzpPaymentId = String(razorpayPaymentId || pendingDoc?.razorpayPaymentId || '').trim();

  let capturedPayment = null;
  if (typeof paymentController.fetchCapturedPaymentDetails === 'function') {
    capturedPayment = await paymentController.fetchCapturedPaymentDetails(
      effectiveRzpOrderId,
      effectiveRzpPaymentId
    );
  }

  if (!capturedPayment) {
    return { recovered: false, captured: false };
  }

  const source = pendingDoc || orderPayload;
  if (!source || !Array.isArray(source.items) || source.items.length === 0) {
    return {
      recovered: false,
      captured: true,
      missingCheckoutData: true,
      payment: capturedPayment
    };
  }

  const expectedPaise = Math.round(Number(source.totals?.total || 0) * 100);
  if (expectedPaise > 0 && Number(capturedPayment.amount || 0) < expectedPaise - 100) {
    console.warn(`[Orders] Captured payment amount (${capturedPayment.amount}p) is lower than expected (${expectedPaise}p) for draft ${pendingDoc?.draftId || draftId}`);
    return {
      recovered: false,
      captured: true,
      amountMismatch: true,
      payment: capturedPayment
    };
  }

  const { order, duplicate } = await createOrderInternal({
    userEmail: source.userEmail,
    shippingMethod: source.shippingMethod || 'standard',
    estimatedDelivery: source.estimatedDelivery || '',
    shippingAddress: source.shippingAddress,
    paymentMethod: 'Online Payment',
    paymentStatus: 'Paid',
    razorpayPaymentId: capturedPayment.id,
    razorpayOrderId: capturedPayment.order_id || effectiveRzpOrderId,
    draftId: pendingDoc?.draftId || draftId,
    items: source.items,
    totals: source.totals,
    couponCode: source.couponCode || ''
  });

  return { recovered: true, alreadyExists: duplicate, order, payment: capturedPayment };
};

exports.recoverPendingOrder = async (req, res) => {
  try {
    const {
      draftId = '',
      razorpayOrderId = '',
      razorpayPaymentId = '',
      orderPayload = null
    } = req.body || {};

    const result = await exports.finalizeOrRecoverPendingOrder({
      draftId,
      razorpayOrderId,
      razorpayPaymentId,
      orderPayload
    });

    if (result.recovered && result.order) {
      return res.status(200).json({
        success: true,
        recovered: true,
        alreadyExists: Boolean(result.alreadyExists),
        data: result.order
      });
    }

    return res.status(200).json({
      success: false,
      recovered: false,
      captured: Boolean(result.captured),
      message: result.missingCheckoutData
        ? 'Payment was captured by Razorpay, but cart/address draft details were unavailable.'
        : 'No captured payment found for this checkout session yet.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getUnlinkedRazorpayPayments = async (req, res) => {
  try {
    await exports.syncRecentPendingCheckoutsJob().catch(() => { });

    if (typeof paymentController.fetchRecentCapturedPayments !== 'function') {
      return res.status(200).json({ success: true, data: [] });
    }

    const recentCaptured = await paymentController.fetchRecentCapturedPayments({ count: 50 });
    if (!recentCaptured.length) {
      return res.status(200).json({ success: true, data: [] });
    }

    const lookbackDays = Math.max(1, Math.min(90, Number(req.query?.days || 7)));
    const cutoffTs = Date.now() - lookbackDays * 24 * 60 * 60 * 1000;

    const allOrders = (await Order.find({})) || [];
    const allUsers = (await User.find({})) || [];
    const pendingDrafts = (await PendingCheckout.find({ status: 'pending' })) || [];

    const unlinked = [];
    for (const pay of recentCaptured) {
      const payTs = pay.createdAt ? new Date(pay.createdAt).getTime() : 0;
      if (payTs && payTs < cutoffTs) continue;
      if (pay.email === 'void@razorpay.com') continue;

      const matchedByIds = allOrders.find(
        (o) =>
          (pay.id && o.razorpayPaymentId && o.razorpayPaymentId === pay.id) ||
          (pay.orderId && o.razorpayOrderId && o.razorpayOrderId === pay.orderId)
      );
      if (matchedByIds) continue;

      // Avoid flagging legacy orders created before razorpayPaymentId was stored properly
      const matchedLegacy = allOrders.find((o) => {
        if (o.razorpayPaymentId && isRealRazorpayPaymentId(o.razorpayPaymentId)) return false;
        const sameEmail = pay.email && String(o.userEmail || '').trim().toLowerCase() === pay.email;
        const sameAmount = Math.round(Number(o.total || 0)) === pay.amountRupees;
        const ordTs = o.createdAt ? new Date(o.createdAt).getTime() : 0;
        const closeInTime = payTs && ordTs ? Math.abs(payTs - ordTs) < 24 * 60 * 60 * 1000 : false;
        return sameEmail && sameAmount && closeInTime;
      });
      if (matchedLegacy) continue;

      const userDoc = allUsers.find(
        (u) => pay.email && String(u.email || '').trim().toLowerCase() === pay.email
      );
      const draftDoc = pendingDrafts.find(
        (d) =>
          (pay.orderId && d.razorpayOrderId === pay.orderId) ||
          (pay.notes?.draftId && d.draftId === pay.notes.draftId)
      );

      unlinked.push({
        ...pay,
        customerName: userDoc?.name || pay.notes?.customerName || (pay.email ? pay.email.split('@')[0] : 'Customer'),
        savedAddresses: Array.isArray(userDoc?.savedAddresses) ? userDoc.savedAddresses : [],
        pendingDraft: draftDoc || null
      });
    }

    return res.status(200).json({ success: true, data: unlinked });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.recordUnlinkedRazorpayPayment = async (req, res) => {
  try {
    const {
      razorpayPaymentId,
      razorpayOrderId,
      userEmail,
      shippingAddress,
      items,
      shippingMethod = 'standard',
      totals,
      estimatedDelivery = '',
      couponCode = ''
    } = req.body || {};

    if (!isRealRazorpayPaymentId(razorpayPaymentId)) {
      return res.status(400).json({ success: false, message: 'Valid Razorpay payment ID is required.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one item is required to record this order.' });
    }
    if (!shippingAddress?.street || !shippingAddress?.city || !shippingAddress?.zip) {
      return res.status(400).json({ success: false, message: 'Complete delivery address (street, city, PIN code) is required.' });
    }

    const existing = await findExistingOrderByPayment({ razorpayPaymentId, razorpayOrderId });
    if (existing) {
      return res.status(200).json({ success: true, alreadyExists: true, data: existing });
    }

    let captured = null;
    try {
      captured = await paymentController.fetchCapturedPaymentDetails?.(razorpayOrderId, razorpayPaymentId);
    } catch (rzpErr) {
      return res.status(rzpErr.statusCode || 401).json({
        success: false,
        message: rzpErr.message || 'Razorpay API verification failed.'
      });
    }
    if (!captured) {
      return res.status(400).json({
        success: false,
        message: 'Could not verify a captured payment in Razorpay for this ID.'
      });
    }

    const { order } = await createOrderInternal({
      userEmail: userEmail || captured.email || 'guest@babyygurll.in',
      shippingMethod,
      estimatedDelivery,
      shippingAddress,
      paymentMethod: 'Online Payment',
      paymentStatus: 'Paid',
      razorpayPaymentId: captured.id,
      razorpayOrderId: captured.order_id || razorpayOrderId || '',
      items,
      trustTotals: true,
      totals: totals || {
        subtotal: Math.round((captured.amount || 0) / 100),
        shipping: 0,
        handling: 0,
        discount: 0,
        total: Math.round((captured.amount || 0) / 100)
      },
      couponCode
    });

    return res.status(201).json({ success: true, data: order });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create new crochet order
// @route   POST /api/orders
exports.createOrder = async (req, res) => {
  try {
    const {
      userEmail,
      shippingAddress,
      paymentMethod,
      paymentStatus,
      razorpayPaymentId,
      razorpayOrderId,
      draftId,
      items,
      totals,
      checkoutOtpToken,
      otp,
      requireCheckoutOtp
    } = req.body;

    // 1. Idempotency: Never duplicate or fail an already-recorded Razorpay payment
    const existing = await findExistingOrderByPayment({ razorpayPaymentId, razorpayOrderId });
    if (existing) {
      await markPendingCheckoutCompleted({
        draftId,
        razorpayOrderId: razorpayOrderId || existing.razorpayOrderId,
        razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
        convertedOrderId: existing.orderId
      });
      return res.status(200).json({ success: true, data: existing, recovered: true });
    }

    const pendingDoc = await findPendingCheckoutByRef({ draftId, razorpayOrderId });
    const hasRealRzpPayment = isRealRazorpayPaymentId(razorpayPaymentId);
    const hasRealRzpOrder = isRealRazorpayOrderId(razorpayOrderId || pendingDoc?.razorpayOrderId);

    // 2. Email OTP check: NEVER reject a verified/captured online payment due to OTP expiry or retry
    if (requireCheckoutOtp || checkoutOtpToken || otp) {
      const otpCheck = await consumeVerifiedOtp({
        email: userEmail || pendingDoc?.userEmail,
        purpose: 'checkout',
        token: checkoutOtpToken,
        otp
      });
      if (!otpCheck.valid) {
        let verifiedPaidBypass = Boolean(pendingDoc);
        if (!verifiedPaidBypass && (hasRealRzpPayment || hasRealRzpOrder)) {
          let captured = null;
          try {
            captured = await paymentController.fetchCapturedPaymentDetails?.(
              razorpayOrderId || pendingDoc?.razorpayOrderId,
              razorpayPaymentId
            );
          } catch (_) { }
          if (captured || hasRealRzpPayment) {
            verifiedPaidBypass = true;
          }
        }
        if (!verifiedPaidBypass) {
          return res.status(400).json({ success: false, message: otpCheck.message });
        }
        console.warn('[Orders] Allowing post-payment order save despite OTP expiration/reuse for', userEmail);
      }
    }

    // 3. Hydrate missing payload fields from server PendingCheckout draft if needed
    const effectiveItems = Array.isArray(items) && items.length > 0 ? items : (pendingDoc?.items || []);
    if (!effectiveItems || effectiveItems.length === 0) {
      return res.status(400).json({ success: false, message: 'Cannot create an order without items.' });
    }

    // If client passed a fallback/missing payment ID despite having a real Razorpay order, resolve the real payment ID
    let resolvedRzpPaymentId = razorpayPaymentId || '';
    const effectiveRzpOrderId = razorpayOrderId || pendingDoc?.razorpayOrderId || '';
    if (!isRealRazorpayPaymentId(resolvedRzpPaymentId) && isRealRazorpayOrderId(effectiveRzpOrderId)) {
      try {
        const captured = await paymentController.fetchCapturedPaymentDetails?.(effectiveRzpOrderId, '');
        if (captured?.id) {
          resolvedRzpPaymentId = captured.id;
        }
      } catch (_) { }
    }

    const { order, duplicate } = await createOrderInternal({
      ...req.body,
      userEmail: userEmail || pendingDoc?.userEmail,
      shippingAddress: shippingAddress || pendingDoc?.shippingAddress,
      shippingMethod: req.body.shippingMethod || pendingDoc?.shippingMethod,
      estimatedDelivery: req.body.estimatedDelivery || pendingDoc?.estimatedDelivery,
      items: effectiveItems,
      totals: totals || pendingDoc?.totals,
      couponCode: req.body.couponCode || pendingDoc?.couponCode || '',
      razorpayPaymentId: resolvedRzpPaymentId,
      razorpayOrderId: effectiveRzpOrderId,
      draftId: draftId || pendingDoc?.draftId || ''
    });

    res.status(duplicate ? 200 : 201).json({ success: true, data: order, ...(duplicate ? { recovered: true } : {}) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get user's past orders or all orders for Admin
// @route   GET /api/orders
exports.getOrders = async (req, res) => {
  try {
    const rawEmail = req.query.email ? req.query.email.trim().toLowerCase() : null;
    if (req.query.all === 'true' || !rawEmail) {
      if (req.authUser?.role !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Administrator access is required to list all studio orders.'
        });
      }
      const orders = await Order.find({}).sort({ createdAt: -1 });
      await refreshShiprocketAssignmentsBatch(orders);
      const sanitized = orders.map(sanitizeOrderShippingFields);
      return res.json({ success: true, count: sanitized.length, data: sanitized });
    }

    if (!isAuthorizedOrderAccess(req, rawEmail)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: cannot view another customer orders.'
      });
    }

    const emailPattern = new RegExp(`^${rawEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    const conditions = [
      { userEmail: emailPattern },
      { 'shippingAddress.email': emailPattern }
    ];

    // Check if the user exists and has a phone number to also match orders placed by phone
    try {
      const User = require('../models/User');
      const user = await User.findOne({ email: emailPattern });
      if (user && user.phone) {
        const rawPhone = user.phone.replace(/[^0-9]/g, '').slice(-10);
        if (rawPhone.length >= 10) {
          conditions.push({ 'shippingAddress.phone': { $regex: rawPhone } });
        }
      }
    } catch (uErr) {
      // Ignore user lookup error
    }

    // Special match for narayanphukan variants (e.g. narayanphukn30 typo)
    if (rawEmail.includes('narayanphuk')) {
      conditions.push({ userEmail: { $regex: 'narayanphuk', $options: 'i' } });
    }

    const orders = await Order.find({ $or: conditions }).sort({ createdAt: -1 });
    await refreshShiprocketAssignmentsBatch(orders);
    const sanitized = orders.map(sanitizeOrderShippingFields);
    res.json({ success: true, count: sanitized.length, data: sanitized });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update order status directly (Admin)
// @route   PATCH /api/orders/:orderId/status
exports.updateOrderStatus = async (req, res) => {
  try {
    const cleanId = req.params.orderId.trim().toUpperCase();
    const order = await Order.findOne({ orderId: cleanId });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const bodyPayload = typeof req.body === 'string' ? { statusCode: req.body } : (req.body || {});
    const { statusCode, statusLabel, paymentStatus, carrier, trackingNumber, estimatedDelivery } = bodyPayload;
    if (statusCode) order.statusCode = statusCode;
    if (statusCode === 'cancelled') {
      order.statusLabel = (statusLabel && /cancel/i.test(statusLabel)) ? statusLabel : 'Order Cancelled';
      order.cancelledAt = order.cancelledAt || formatIstDateTime(new Date());
      if (Array.isArray(order.timeline)) {
        order.timeline.forEach(item => {
          item.current = false;
        });
        const cancelTimeStr = formatIstDateTime(new Date());
        const existingCancel = order.timeline.find(item => item.stage === 'cancelled');
        if (existingCancel) {
          existingCancel.completed = true;
          existingCancel.current = true;
          existingCancel.time = cancelTimeStr;
        } else {
          order.timeline.push({
            stage: 'cancelled',
            title: 'Order Cancelled',
            time: cancelTimeStr,
            completed: true,
            current: true,
            desc: 'This order has been cancelled by the studio administrator.'
          });
        }
      }
      createNotificationInternal({
        recipient: order.userEmail,
        role: 'customer',
        title: `Order #${order.orderId} Cancelled`,
        message: `Your order #${order.orderId} has been marked as Cancelled.`,
        type: 'order',
        data: { orderId: order.orderId, statusCode: 'cancelled' }
      });
    } else if (statusLabel) {
      order.statusLabel = statusLabel;
    } else if (statusCode === 'returned') {
      order.statusLabel = 'Return Scheduled';
    }
    if (paymentStatus) order.paymentStatus = paymentStatus;
    if (carrier) order.carrier = carrier;
    if (trackingNumber) order.trackingNumber = trackingNumber;
    if (estimatedDelivery) order.estimatedDelivery = estimatedDelivery;

    const stages = ['received', 'crafted', 'packed', 'shipped', 'delivered'];
    const stageIdx = stages.indexOf(statusCode);
    if (stageIdx !== -1) {
      order.statusStage = stageIdx;
      if (!statusLabel) {
        const labels = [
          'Order Placed & Yarn Selected',
          'Artisan Handcrafting in Progress',
          'Ribbon Wrapped & Sweet Scented',
          'In Transit with Courier',
          'Delivered to Doorstep'
        ];
        order.statusLabel = labels[stageIdx];
      }
      const updateIstStr = formatIstDateTime(new Date());
      order.timeline.forEach((item, idx) => {
        if (idx < stageIdx) {
          item.completed = true;
          item.current = false;
          if (!item.time || /^Pending/i.test(String(item.time))) {
            item.time = updateIstStr;
          }
        } else if (idx === stageIdx) {
          item.completed = true;
          item.current = true;
          item.time = updateIstStr;
        } else {
          item.completed = false;
          item.current = false;
        }
      });
      // Create customer notification based on stage
      let customerTitle = `Order #${order.orderId} Update 📦`;
      let customerMessage = `Your order status has been updated to "${order.statusLabel}".`;
      let notifType = 'order';

      if (statusCode === 'crafted') {
        customerTitle = `Handcrafting in Progress 🧶`;
        customerMessage = `Artisans at BabyyGurll have begun crafting your order #${order.orderId} stitch by stitch with love.`;
      } else if (statusCode === 'packed') {
        customerTitle = `Ribbon Wrapped & Scented 🎀`;
        customerMessage = `Your order #${order.orderId} has been carefully inspected, tied with satin ribbon, and scented with floral mist.`;
      } else if (statusCode === 'shipped') {
        notifType = 'shipping';
        customerTitle = `Order #${order.orderId} Dispatched! 🚚`;
        customerMessage = `Your package has left the atelier via ${order.carrier || 'Express Delivery'}. Tracking: ${order.trackingNumber || 'Active'}.`;
      } else if (statusCode === 'delivered') {
        notifType = 'shipping';
        customerTitle = `Delivered to Your Doorstep! 🌸✨`;
        customerMessage = `Order #${order.orderId} has arrived! We hope your handmade crochet piece brings you endless warmth and joy.`;
      }

      createNotificationInternal({
        recipient: order.userEmail,
        role: 'customer',
        title: customerTitle,
        message: customerMessage,
        type: notifType,
        data: {
          orderId: order.orderId,
          statusCode: order.statusCode,
          trackingNumber: order.trackingNumber,
          carrier: order.carrier
        }
      });

      // Also notify Admin of stage advance
      createNotificationInternal({
        recipient: 'admin',
        role: 'admin',
        title: `Order #${order.orderId} → ${order.statusLabel}`,
        message: `Order #${order.orderId} stage updated to ${order.statusCode}. Customer notified automatically.`,
        type: 'order',
        data: { orderId: order.orderId, statusCode: order.statusCode }
      });
    }

    await order.save();
    const sanitizedUpdated = sanitizeOrderShippingFields(order);

    let emailTitle = `Order #${order.orderId} — ${sanitizedUpdated.statusLabel || 'Status Updated'}`;
    let emailNote = `Your order #${order.orderId} status has been updated to "${sanitizedUpdated.statusLabel}".`;

    if (order.statusCode === 'returned') {
      const reasonSuffix = order.returnReason ? ` (${order.returnReason})` : '';
      emailTitle = `Order #${order.orderId} — Return Requested`;
      emailNote = `Return pickup scheduled for Order #${order.orderId}${reasonSuffix}.`;

      createNotificationInternal({
        recipient: order.userEmail,
        role: 'customer',
        title: `Return Scheduled — #${order.orderId}`,
        message: emailNote,
        type: 'order',
        data: { orderId: order.orderId, statusCode: 'returned' }
      });

      createNotificationInternal({
        recipient: 'admin',
        role: 'admin',
        title: `Return Requested (#${order.orderId})`,
        message: emailNote,
        type: 'order',
        data: { orderId: order.orderId, statusCode: 'returned' }
      });
    } else if (order.statusCode === 'cancelled') {
      emailTitle = `Order #${order.orderId} Cancelled`;
      emailNote = order.cancelReason
        ? `Your order #${order.orderId} has been cancelled (${order.cancelReason}).`
        : `Your order #${order.orderId} has been marked as Cancelled.`;
    } else if (order.statusCode === 'received') {
      emailTitle = `Order #${order.orderId} Confirmed`;
      emailNote = `Thank you for your order! Artisans at BabyyGurll have selected your yarn and are preparing to craft your piece.`;
    } else if (order.statusCode === 'crafted') {
      emailTitle = `Handcrafting in Progress — #${order.orderId}`;
      emailNote = `Artisans at BabyyGurll have begun crafting your order #${order.orderId} stitch by stitch with love.`;
    } else if (order.statusCode === 'packed') {
      emailTitle = `Ribbon Wrapped & Scented — #${order.orderId}`;
      emailNote = `Your order #${order.orderId} has been carefully inspected, tied with satin ribbon, and scented with floral mist.`;
    } else if (order.statusCode === 'shipped') {
      emailTitle = `Order #${order.orderId} Dispatched!`;
      emailNote = `Your package has left our atelier${sanitizedUpdated.shiprocketCourier || sanitizedUpdated.carrier ? ` via ${sanitizedUpdated.shiprocketCourier || sanitizedUpdated.carrier}` : ''}${sanitizedUpdated.trackingNumber ? ` (AWB: ${sanitizedUpdated.trackingNumber})` : ''}.`;
    } else if (order.statusCode === 'delivered') {
      emailTitle = `Order #${order.orderId} Delivered!`;
      emailNote = `Order #${order.orderId} has arrived! We hope your handmade crochet piece brings you endless warmth and joy.`;
    }

    sendOrderStatusEmail({
      order: sanitizedUpdated,
      title: emailTitle,
      note: emailNote
    }).catch((err) => {
      console.warn('[Email] Status update email skipped:', err.message);
    });

    res.json({ success: true, data: sanitizedUpdated });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete an order (Admin)
// @route   DELETE /api/orders/:orderId
exports.deleteOrder = async (req, res) => {
  try {
    const rawId = (req.params.orderId || '').trim();
    const cleanId = rawId.toUpperCase();
    let order = await Order.findOneAndDelete({ orderId: cleanId });
    if (!order && rawId.length === 24) {
      order = await Order.findByIdAndDelete(rawId);
    }
    if (!order) {
      order = await Order.findOneAndDelete({ _id: rawId });
    }
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    res.json({ success: true, message: `Order #${order.orderId || cleanId} deleted successfully` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get order by Order ID or Tracking Number (for live order tracking)
// @route   GET /api/orders/:orderId
exports.getOrderById = async (req, res) => {
  try {
    const rawId = (req.params.orderId || '').trim();
    const cleanId = rawId.replace(/^#/, '').toUpperCase();

    // Look up by exact orderId, trackingNumber, or normalized clean ID
    let order = await Order.findOne({
      $or: [
        { orderId: cleanId },
        { orderId: rawId },
        { trackingNumber: cleanId },
        { trackingNumber: rawId }
      ]
    });

    if (!order) {
      order = await Order.findOne({
        orderId: { $regex: new RegExp(`^${cleanId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      });
    }

    if (!order) {
      return res.status(404).json({ success: false, message: `Order #${rawId} not found in the atelier` });
    }

    if (!isAuthorizedOrderAccess(req, order)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you are not authorized to view this order.'
      });
    }

    // Pull live Shiprocket courier, AWB, and live transit scans if active
    if (
      !order.shiprocketCourier ||
      isFakePlaceholderAwb(order.trackingNumber) ||
      ((order.shiprocketOrderId || order.trackingNumber) && order.statusCode !== 'cancelled' && order.statusCode !== 'delivered')
    ) {
      try {
        const beforeSnap = getShiprocketMilestoneSnapshot(order);
        const srLive = await shiprocketService.getShipmentAssignment(order);
        if (srLive && applyShiprocketAssignment(order, srLive)) {
          await order.save();
          emitShiprocketMilestoneUpdates(order, beforeSnap);
        }
      } catch (_) { }
    }

    res.json({ success: true, data: sanitizeOrderShippingFields(order) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Simulate advancing order stage (0 to 4)
// @route   PATCH /api/orders/:orderId/advance
exports.advanceOrderStage = async (req, res) => {
  try {
    const cleanId = req.params.orderId.trim().toUpperCase();
    const order = await Order.findOne({ orderId: cleanId });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (order.statusStage < 4) {
      order.statusStage += 1;
      const stages = ['received', 'crafted', 'packed', 'shipped', 'delivered'];
      const labels = [
        'Order Placed & Yarn Selected',
        'Artisan Handcrafting in Progress',
        'Ribbon Wrapped & Sweet Scented',
        'In Transit with Courier',
        'Delivered to Doorstep'
      ];
      order.statusLabel = labels[order.statusStage];
      order.statusCode = stages[order.statusStage];

      const advanceIstStr = formatIstDateTime(new Date());
      order.timeline.forEach((item, idx) => {
        if (idx < order.statusStage) {
          item.completed = true;
          item.current = false;
          if (!item.time || /^Pending/i.test(String(item.time))) {
            item.time = advanceIstStr;
          }
        } else if (idx === order.statusStage) {
          item.completed = true;
          item.current = true;
          item.time = advanceIstStr;
        } else {
          item.completed = false;
          item.current = false;
        }
      });

      await order.save();
      const sanitizedAdvanced = sanitizeOrderShippingFields(order);
      const advTitle = `Order #${order.orderId} — ${sanitizedAdvanced.statusLabel}`;
      const advNote = `Your handmade order has progressed to "${sanitizedAdvanced.statusLabel}".`;

      createNotificationInternal({
        recipient: order.userEmail,
        role: 'customer',
        title: advTitle,
        message: advNote,
        type: order.statusStage >= 3 ? 'shipping' : 'order',
        data: {
          orderId: order.orderId,
          statusCode: order.statusCode,
          trackingNumber: order.trackingNumber,
          carrier: order.carrier
        }
      });

      createNotificationInternal({
        recipient: 'admin',
        role: 'admin',
        title: `Order #${order.orderId} → ${sanitizedAdvanced.statusLabel}`,
        message: `Order #${order.orderId} stage updated to ${order.statusCode}. Customer notified automatically.`,
        type: 'order',
        data: { orderId: order.orderId, statusCode: order.statusCode }
      });

      sendOrderStatusEmail({
        order: sanitizedAdvanced,
        title: advTitle,
        note: advNote
      }).catch((err) => {
        console.warn('[Email] Advance stage email skipped:', err.message);
      });
    }

    res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Request return on an order
// @route   POST /api/orders/:orderId/return
exports.requestOrderReturn = async (req, res) => {
  try {
    const cleanId = req.params.orderId.trim().toUpperCase();
    const order = await Order.findOne({ orderId: cleanId });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (!isAuthorizedOrderAccess(req, order)) {
      return res.status(403).json({ success: false, message: 'Forbidden: you are not authorized to modify this order.' });
    }

    const { reason } = req.body;
    order.statusCode = 'returned';
    order.statusLabel = 'Return Requested • Doorstep Pickup Scheduled';
    order.returnReason = reason || 'Customer requested return / exchange';
    order.returnDate = new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric', year: 'numeric' });
    order.returnStatus = 'Pickup Scheduled with Doorstep Courier';

    await order.save();
    const sanitizedUpdated = sanitizeOrderShippingFields(order);

    let emailTitle = `Order #${order.orderId} — ${sanitizedUpdated.statusLabel || 'Status Updated'}`;
    let emailNote = `Your order #${order.orderId} status has been updated to "${sanitizedUpdated.statusLabel}".`;

    if (order.statusCode === 'returned') {
      const reasonSuffix = order.returnReason ? ` (${order.returnReason})` : '';
      emailTitle = `Order #${order.orderId} — Return Requested`;
      emailNote = `Return pickup scheduled for Order #${order.orderId}${reasonSuffix}.`;

      createNotificationInternal({
        recipient: order.userEmail,
        role: 'customer',
        title: `Return Scheduled — #${order.orderId}`,
        message: emailNote,
        type: 'order',
        data: { orderId: order.orderId, statusCode: 'returned' }
      });

      createNotificationInternal({
        recipient: 'admin',
        role: 'admin',
        title: `Return Requested (#${order.orderId})`,
        message: emailNote,
        type: 'order',
        data: { orderId: order.orderId, statusCode: 'returned' }
      });
    } else if (order.statusCode === 'cancelled') {
      emailTitle = `Order #${order.orderId} Cancelled`;
      emailNote = order.cancelReason
        ? `Your order #${order.orderId} has been cancelled (${order.cancelReason}).`
        : `Your order #${order.orderId} has been marked as Cancelled.`;
    } else if (order.statusCode === 'received') {
      emailTitle = `Order #${order.orderId} Confirmed`;
      emailNote = `Thank you for your order! Artisans at BabyyGurll have selected your yarn and are preparing to craft your piece.`;
    } else if (order.statusCode === 'crafted') {
      emailTitle = `Handcrafting in Progress — #${order.orderId}`;
      emailNote = `Artisans at BabyyGurll have begun crafting your order #${order.orderId} stitch by stitch with love.`;
    } else if (order.statusCode === 'packed') {
      emailTitle = `Ribbon Wrapped & Scented — #${order.orderId}`;
      emailNote = `Your order #${order.orderId} has been carefully inspected, tied with satin ribbon, and scented with floral mist.`;
    } else if (order.statusCode === 'shipped') {
      emailTitle = `Order #${order.orderId} Dispatched!`;
      emailNote = `Your package has left our atelier${sanitizedUpdated.shiprocketCourier || sanitizedUpdated.carrier ? ` via ${sanitizedUpdated.shiprocketCourier || sanitizedUpdated.carrier}` : ''}${sanitizedUpdated.trackingNumber ? ` (AWB: ${sanitizedUpdated.trackingNumber})` : ''}.`;
    } else if (order.statusCode === 'delivered') {
      emailTitle = `Order #${order.orderId} Delivered!`;
      emailNote = `Order #${order.orderId} has arrived! We hope your handmade crochet piece brings you endless warmth and joy.`;
    }

    sendOrderStatusEmail({
      order: sanitizedUpdated,
      title: emailTitle,
      note: emailNote
    }).catch((err) => {
      console.warn('[Email] Status update email skipped:', err.message);
    });

    res.json({ success: true, data: sanitizedUpdated });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Cancel an order (if in-progress or placed)
// @route   POST /api/orders/:orderId/cancel
exports.cancelOrder = async (req, res) => {
  try {
    const cleanId = req.params.orderId.trim().toUpperCase();
    const order = await Order.findOne({ orderId: cleanId });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (!isAuthorizedOrderAccess(req, order)) {
      return res.status(403).json({ success: false, message: 'Forbidden: you are not authorized to cancel this order.' });
    }

    if (order.statusCode === 'delivered') {
      return res.status(400).json({
        success: false,
        message: 'Delivered orders cannot be cancelled. You can request a return or exchange instead.'
      });
    }

    if (order.statusCode === 'cancelled') {
      return res.status(400).json({
        success: false,
        message: 'Order is already cancelled.'
      });
    }

    const { reason } = req.body;
    const cancelReason = (reason && reason.trim()) ? reason.trim() : 'Customer requested order cancellation';
    const now = new Date();
    const cancelDateFormatted = now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric', year: 'numeric' });
    const isPrepaid = order.paymentStatus === 'paid' ||
      (!order.paymentMethod?.toLowerCase().includes('cod') && order.paymentStatus !== 'failed');

    let refundSuccess = false;
    let refundId = null;

    // Issue automatic Razorpay refund for prepaid orders
    if (isPrepaid) {
      try {
        let paymentId = order.razorpayPaymentId;

        // Try extracting payment ID from paymentMethod if not recorded in razorpayPaymentId
        if (!paymentId && order.paymentMethod && order.paymentMethod.includes('pay_')) {
          const match = order.paymentMethod.match(/pay_[A-Za-z0-9]+/);
          if (match) {
            paymentId = match[0];
            order.razorpayPaymentId = paymentId;
          }
        }

        if (!paymentId && order.razorpayOrderId) {
          paymentId = await paymentController.fetchPaymentForOrder(order.razorpayOrderId);
          if (paymentId) {
            order.razorpayPaymentId = paymentId;
          }
        }

        if (paymentId) {
          const amountInPaise = Math.round(order.total * 100);
          const refund = await paymentController.issueRefund(paymentId, amountInPaise, {
            orderId: cleanId,
            reason: cancelReason
          });
          refundId = refund.id;
          order.razorpayRefundId = refund.id;
          order.refundStatus = refund.status || 'processed';
          order.refundAmount = (refund.amount || amountInPaise) / 100;
          order.paymentStatus = 'refunded';
          refundSuccess = true;
        } else {
          order.paymentStatus = 'refund_pending';
          order.refundStatus = 'manual_review';
        }
      } catch (refundError) {
        console.error(`Razorpay Refund processing for Order #${cleanId}:`, refundError.message);
        if (refundError.message && refundError.message.toLowerCase().includes('already been refunded')) {
          order.paymentStatus = 'refunded';
          order.refundStatus = 'processed';
          refundSuccess = true;
        } else {
          order.paymentStatus = 'refund_pending';
          order.refundStatus = 'failed: ' + refundError.message;
        }
      }
    } else {
      order.paymentStatus = 'cancelled';
    }

    order.statusCode = 'cancelled';
    order.statusLabel = refundSuccess
      ? 'Order Cancelled • Refund Processed'
      : (isPrepaid ? 'Order Cancelled • Refund Initiated' : 'Order Cancelled');
    order.cancelReason = cancelReason;
    order.cancelledAt = cancelDateFormatted;

    // Mark current timeline steps as completed/cancelled
    order.timeline.forEach(step => {
      step.current = false;
    });

    const refundDesc = refundSuccess
      ? `Cancellation confirmed: ${cancelReason}. Razorpay full refund of ₹${order.total} has been issued (Refund ID: ${refundId}) back to your original payment method / UPI.`
      : (isPrepaid
        ? `Cancellation confirmed: ${cancelReason}. Full refund of ₹${order.total} has been initiated back to your source account / UPI (settlement in 2-3 business days).`
        : `Cancellation confirmed: ${cancelReason}. As this was a Cash on Delivery order, no amount was charged.`);

    order.timeline.push({
      stage: 'cancelled',
      title: refundSuccess ? 'Order Cancelled & Refund Processed' : 'Order Cancelled & Refund Initiated',
      time: formatIstDateTime(now),
      completed: true,
      current: true,
      desc: refundDesc
    });

    await order.save();
    const sanitizedCancelled = sanitizeOrderShippingFields(order);
    createNotificationInternal({
      recipient: order.userEmail,
      role: 'customer',
      title: `Order #${cleanId} Cancelled`,
      message: refundDesc,
      type: 'order',
      data: { orderId: cleanId, statusCode: 'cancelled' }
    });
    createNotificationInternal({
      recipient: 'admin',
      role: 'admin',
      title: `Order #${cleanId} Cancelled by Customer`,
      message: refundDesc,
      type: 'order',
      data: { orderId: cleanId, statusCode: 'cancelled' }
    });
    sendOrderStatusEmail({
      order: sanitizedCancelled,
      title: `Order #${cleanId} Cancelled`,
      note: refundDesc
    }).catch((err) => {
      console.warn('[Email] Cancel notification email skipped:', err.message);
    });

    res.json({
      success: true,
      message: `Order #${cleanId} has been successfully cancelled${refundSuccess ? ' and refund processed via Razorpay' : ''}`,
      data: sanitizedCancelled
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    List pickup addresses registered in Shiprocket
// @route   GET /api/orders/shiprocket-pickups
exports.getShiprocketPickupAddresses = async (req, res) => {
  try {
    const forceRefresh = req.query?.refresh === 'true';
    const locations = await shiprocketService.getPickupLocations({ forceRefresh });
    return res.json({ success: true, data: locations });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create Shiprocket shipment with admin-selected pickup address, or refresh assigned courier + AWB
// @route   POST /api/orders/:orderId/sync-shiprocket
exports.syncShiprocket = async (req, res) => {
  try {
    const cleanId = req.params.orderId.trim().toUpperCase();
    const order = await Order.findOne({ orderId: cleanId });
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const beforeSnap = getShiprocketMilestoneSnapshot(order);
    let srResult = null;
    if (!order.shiprocketOrderId) {
      if (order.statusCode === 'cancelled') {
        return res.status(400).json({ success: false, message: 'Cannot create Shiprocket shipment for a cancelled order.' });
      }
      const requestedPickup = String(req.body?.pickupLocation || order.shiprocketPickupLocation || '').trim();
      if (!requestedPickup) {
        return res.status(400).json({
          success: false,
          message: 'Please select a pickup location and confirm before creating the order in Shiprocket.'
        });
      }

      const pickupList = await shiprocketService.getPickupLocations({ forceRefresh: true });
      const matchedPickup = Array.isArray(pickupList)
        ? pickupList.find((p) => String(p.pickupLocation || '').toLowerCase() === requestedPickup.toLowerCase())
        : null;
      if (Array.isArray(pickupList) && pickupList.length > 0 && !matchedPickup) {
        return res.status(400).json({
          success: false,
          message: `Selected pickup address "${requestedPickup}" was not found in Shiprocket.`
        });
      }

      const canonicalPickup = matchedPickup?.pickupLocation || requestedPickup;
      order.shiprocketPickupLocation = canonicalPickup;
      if (matchedPickup?.city || matchedPickup?.state) {
        order.shiprocketOrigin = [matchedPickup.city, matchedPickup.state].filter(Boolean).join(', ');
      }

      srResult = await shiprocketService.createShipmentOrder(order, { pickupLocation: canonicalPickup });
      if (srResult && (srResult.order_id || srResult.shipment_id)) {
        applyShiprocketAssignment(order, srResult);
      } else {
        return res.status(400).json({
          success: false,
          message: srResult?.message || srResult?.error || 'Shiprocket sync returned without order confirmation',
          details: srResult
        });
      }
    }

    const liveSr = await shiprocketService.getShipmentAssignment(order);
    if (liveSr) {
      applyShiprocketAssignment(order, liveSr);
    }

    await order.save();
    emitShiprocketMilestoneUpdates(order, beforeSnap);
    return res.json({
      success: true,
      message: order.trackingNumber
        ? `Synced with Shiprocket! ${order.shiprocketCourier || order.carrier} · AWB: ${order.trackingNumber}`
        : `Order #${cleanId} synced with Shiprocket (AWB/Courier not assigned yet)`,
      awbCode: order.trackingNumber || '',
      courierName: order.shiprocketCourier || order.carrier || '',
      data: order,
      shiprocket: liveSr || srResult
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    OTP-verified live order tracking lookup
// @route   POST /api/orders/track-verified
exports.trackOrderWithOtp = async (req, res) => {
  try {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const rawOrderId = String(req.body?.orderId || '').trim().replace(/^#/, '').toUpperCase();
    const { otp, verificationToken } = req.body || {};

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'A valid email address is required' });
    }

    const otpCheck = await consumeVerifiedOtp({
      email: cleanEmail,
      purpose: 'tracking',
      token: verificationToken,
      otp
    });
    if (!otpCheck.valid) {
      return res.status(400).json({ success: false, message: otpCheck.message });
    }

    const emailRegex = new RegExp(`^${cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    const allEmailOrders = await Order.find({
      $or: [{ userEmail: emailRegex }, { 'shippingAddress.email': emailRegex }]
    }).sort({ createdAt: -1 });

    const matchesEmail = (ord) => {
      if (!ord) return false;
      const u = String(ord.userEmail || '').trim().toLowerCase();
      const s = String(ord.shippingAddress?.email || '').trim().toLowerCase();
      return u === cleanEmail || s === cleanEmail;
    };

    const userOrders = (allEmailOrders || []).filter(matchesEmail);

    if (rawOrderId) {
      let exact = userOrders.find((o) => String(o.orderId || '').toUpperCase() === rawOrderId);
      if (!exact) {
        const direct = await Order.findOne({
          $or: [
            { orderId: rawOrderId },
            { orderId: new RegExp(`^${rawOrderId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
          ]
        });
        if (direct && matchesEmail(direct)) {
          exact = direct;
        }
      }
      if (!exact) {
        return res.status(404).json({
          success: false,
          message: `No orders found matching Order #${rawOrderId} and ${cleanEmail}.`
        });
      }

      if (
        !exact.shiprocketCourier ||
        isFakePlaceholderAwb(exact.trackingNumber) ||
        ((exact.shiprocketOrderId || exact.trackingNumber) && exact.statusCode !== 'cancelled' && exact.statusCode !== 'delivered')
      ) {
        try {
          const beforeSnap = getShiprocketMilestoneSnapshot(exact);
          const srLive = await shiprocketService.getShipmentAssignment(exact);
          if (srLive && applyShiprocketAssignment(exact, srLive)) {
            await exact.save();
            emitShiprocketMilestoneUpdates(exact, beforeSnap);
          }
        } catch (_) { }
      }

      const sanitizedPrimary = sanitizeOrderShippingFields(exact);
      const others = userOrders
        .filter((o) => String(o.orderId).toUpperCase() !== String(exact.orderId).toUpperCase())
        .map(sanitizeOrderShippingFields);

      return res.json({
        success: true,
        data: sanitizedPrimary,
        otherOrders: others
      });
    }

    if (!userOrders.length) {
      return res.status(404).json({
        success: false,
        message: `No orders found for ${cleanEmail}.`
      });
    }

    await refreshShiprocketAssignmentsBatch(userOrders);
    const sanitizedList = userOrders.map(sanitizeOrderShippingFields);
    return res.json({
      success: true,
      data: sanitizedList[0],
      otherOrders: sanitizedList.slice(1)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

let backgroundSyncRunning = false;

// Background Shiprocket sync job so customers automatically receive pickup, transit hub & delivery emails/notifications
exports.syncActiveShiprocketOrdersJob = async () => {
  if (backgroundSyncRunning) return { skipped: true };
  backgroundSyncRunning = true;
  try {
    const activeOrders = await Order.find({
      statusCode: { $nin: ['cancelled', 'delivered', 'returned'] },
      shiprocketOrderId: { $nin: ['', null] }
    }).sort({ createdAt: -1 });
    const slice = (activeOrders || []).slice(0, 15);
    let updatedCount = 0;
    for (const ord of slice) {
      try {
        const beforeSnap = getShiprocketMilestoneSnapshot(ord);
        const srLive = await shiprocketService.getShipmentAssignment(ord);
        if (srLive && applyShiprocketAssignment(ord, srLive)) {
          await ord.save();
          emitShiprocketMilestoneUpdates(ord, beforeSnap);
          updatedCount += 1;
        }
      } catch (_) { }
    }
    return { checked: slice.length, updated: updatedCount };
  } catch (err) {
    return { error: err.message };
  } finally {
    backgroundSyncRunning = false;
  }
};

let pendingSyncRunning = false;

// Recover any recent PendingCheckout whose payment was captured on Razorpay even if the customer closed their tab early
exports.syncRecentPendingCheckoutsJob = async () => {
  if (pendingSyncRunning) return { skipped: true };
  pendingSyncRunning = true;
  try {
    const allPending = await PendingCheckout.find({ status: 'pending' });
    const recent = (allPending || [])
      .filter((d) => isRealRazorpayOrderId(d.razorpayOrderId))
      .slice(0, 15);
    let recoveredCount = 0;
    for (const draft of recent) {
      try {
        const res = await exports.finalizeOrRecoverPendingOrder({
          draftId: draft.draftId,
          razorpayOrderId: draft.razorpayOrderId,
          razorpayPaymentId: draft.razorpayPaymentId
        });
        if (res.recovered && !res.alreadyExists) {
          recoveredCount += 1;
        }
      } catch (_) { }
    }
    return { checked: recent.length, recovered: recoveredCount };
  } catch (err) {
    return { error: err.message };
  } finally {
    pendingSyncRunning = false;
  }
};

const escapeInvoiceHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatInr = (num) => {
  const n = Number(num || 0);
  return '₹' + Math.round(Number.isFinite(n) ? n : 0).toLocaleString('en-IN');
};

// @desc    Generate printable / downloadable HTML Invoice for an order
// @route   GET /api/orders/:orderId/invoice
// @access  Owner or Admin
exports.getOrderInvoice = async (req, res) => {
  try {
    const rawId = (req.params.orderId || '').trim();
    const cleanId = rawId.replace(/^#/, '').toUpperCase();

    let order = await Order.findOne({
      $or: [
        { orderId: cleanId },
        { orderId: rawId }
      ]
    });
    if (!order) {
      order = await Order.findOne({
        orderId: { $regex: new RegExp(`^${cleanId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      });
    }
    if (!order) {
      return res.status(404).json({ success: false, message: `Order #${rawId} not found` });
    }
    if (!isAuthorizedOrderAccess(req, order)) {
      return res.status(403).json({ success: false, message: 'Forbidden: you are not authorized to view this invoice.' });
    }

    const safeOrder = sanitizeOrderShippingFields(order);
    const items = Array.isArray(safeOrder.items) ? safeOrder.items : [];
    const totals = safeOrder.totals || {};
    const subtotalVal = Number(totals.subtotal ?? safeOrder.subtotal ?? items.reduce((s, i) => s + Number(i.price || 0) * Number(i.quantity || 1), 0));
    const discountVal = Number(safeOrder.discount ?? totals.discount ?? 0);
    const giftFee = safeOrder.giftPackaging?.enabled ? Number(safeOrder.giftPackaging?.price ?? 99) : 0;
    const shippingFee = Number(totals.shippingFee ?? safeOrder.shippingCost ?? (safeOrder.shippingMethod === 'express' ? 120 : 0));
    const gstIncludedAmt = Number(
      safeOrder.gstIncluded ??
      totals.gstIncluded ??
      items.reduce((sum, it) => {
        const q = Math.max(1, Number(it.quantity || 1));
        const g = extractIncludedGstFromTotalPrice(it.price, it.basePrice, it.gstRate, it.gstAmount).gstAmount;
        return sum + g * q;
      }, 0)
    );
    const grandTotal = Number(safeOrder.total ?? totals.total ?? Math.max(0, subtotalVal - discountVal + giftFee + shippingFee));

    const addr = safeOrder.shippingAddress || {};
    const recipient = addr.recipientName || safeOrder.customerName || 'Valued Collector';
    const orderDate = safeOrder.dateFormatted || (safeOrder.createdAt ? new Date(safeOrder.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

    const rowsHtml = items.map((it, idx) => {
      const qty = Math.max(1, Number(it.quantity || 1));
      const unitPrice = Number(it.price || 0);
      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #ece5db;">${idx + 1}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #ece5db;">
            <strong>${escapeInvoiceHtml(it.name || 'Handmade Piece')}</strong>
            ${it.color ? `<div style="font-size:12px;color:#6b655d;">Colour: ${escapeInvoiceHtml(it.color)}</div>` : ''}
            ${it.itemNumber || it.sku ? `<div style="font-size:11px;color:#8b847a;">SKU: ${escapeInvoiceHtml(it.itemNumber || it.sku)}</div>` : ''}
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #ece5db;text-align:center;">${qty}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #ece5db;text-align:right;">${formatInr(unitPrice)}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #ece5db;text-align:right;font-weight:600;">${formatInr(unitPrice * qty)}</td>
        </tr>
      `;
    }).join('');

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Invoice #${escapeInvoiceHtml(safeOrder.orderId)} — BabyyGurll Crochet</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:#f7f3ec; color:#202020; margin:0; padding:24px; }
    .sheet { max-width:760px; margin:0 auto; background:#ffffff; border:1px solid #e4ddd3; border-radius:10px; padding:32px; box-shadow:0 12px 32px rgba(0,0,0,0.06); }
    .header { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; border-bottom:2px solid #202020; padding-bottom:18px; margin-bottom:22px; flex-wrap:wrap; }
    .brand { font-family: Georgia, serif; font-size:24px; letter-spacing:0.03em; margin:0; }
    .sub { font-size:11px; letter-spacing:0.14em; color:#6b655d; text-transform:uppercase; margin-top:4px; }
    .meta-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:18px; margin-bottom:24px; }
    .box { background:#faf7f2; border:1px solid #ece5db; border-radius:8px; padding:14px; font-size:13px; line-height:1.55; }
    .box h4 { margin:0 0 6px; font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:#6b655d; }
    table { width:100%; border-collapse:collapse; font-size:13.5px; margin-bottom:20px; }
    th { text-align:left; padding:10px 8px; border-bottom:2px solid #202020; font-size:11px; text-transform:uppercase; letter-spacing:0.06em; color:#524c45; }
    .totals { max-width:300px; margin-left:auto; font-size:13.5px; }
    .totals-row { display:flex; justify-content:space-between; padding:5px 0; }
    .totals-grand { border-top:2px solid #202020; margin-top:8px; padding-top:10px; font-size:16px; font-weight:700; }
    .actions { display:flex; justify-content:flex-end; gap:10px; margin-bottom:16px; }
    .btn { background:#202020; color:#ffffff; border:none; padding:10px 18px; border-radius:6px; font-weight:600; font-size:13px; cursor:pointer; }
    @media print {
      body { background:#ffffff; padding:0; }
      .sheet { border:none; box-shadow:none; padding:12px; }
      .no-print { display:none !important; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="actions no-print">
      <button class="btn" onclick="window.print()">Print / Save as PDF</button>
    </div>
    <div class="header">
      <div>
        <h1 class="brand">BabyyGurll</h1>
        <div class="sub">The Crochet Atelier · Assam, India</div>
        <div style="font-size:12px;color:#524c45;margin-top:8px;">
          North Lakhimpur, Assam 787001 · babygurlcrochet@gmail.com
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#6b655d;">Order Confirmation &amp; Invoice</div>
        <div style="font-size:18px;font-weight:700;margin-top:4px;">#${escapeInvoiceHtml(safeOrder.orderId)}</div>
        <div style="font-size:12px;color:#524c45;margin-top:3px;">Date: ${escapeInvoiceHtml(orderDate)}</div>
        <div style="font-size:12px;color:#524c45;">Status: ${escapeInvoiceHtml((safeOrder.statusLabel || safeOrder.statusCode || 'Confirmed').toUpperCase())}</div>
      </div>
    </div>

    <div class="meta-grid">
      <div class="box">
        <h4>Billed &amp; Shipped To</h4>
        <div><strong>${escapeInvoiceHtml(recipient)}</strong></div>
        <div>${escapeInvoiceHtml(addr.street || '')}</div>
        <div>${escapeInvoiceHtml([addr.city, addr.state, addr.zip].filter(Boolean).join(', '))}</div>
        <div>${escapeInvoiceHtml(addr.country || 'India')}</div>
        ${addr.phone || safeOrder.customerPhone ? `<div>Phone: ${escapeInvoiceHtml(addr.phone || safeOrder.customerPhone)}</div>` : ''}
        ${safeOrder.userEmail || safeOrder.customerEmail ? `<div>Email: ${escapeInvoiceHtml(safeOrder.userEmail || safeOrder.customerEmail)}</div>` : ''}
      </div>
      <div class="box">
        <h4>Payment &amp; Dispatch</h4>
        <div>Method: <strong>${escapeInvoiceHtml(safeOrder.paymentMethod || 'Razorpay Online')}</strong></div>
        <div>Payment Status: <strong>${escapeInvoiceHtml(safeOrder.paymentStatus || 'Paid')}</strong></div>
        ${safeOrder.paymentId ? `<div>Transaction ID: <code>${escapeInvoiceHtml(safeOrder.paymentId)}</code></div>` : ''}
        <div>Courier: ${escapeInvoiceHtml(safeOrder.shiprocketCourier || 'Pending studio dispatch')}</div>
        ${safeOrder.trackingNumber ? `<div>AWB: <code>${escapeInvoiceHtml(safeOrder.trackingNumber)}</code></div>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:40px;">#</th>
          <th>Handcrafted Piece</th>
          <th style="text-align:center;width:60px;">Qty</th>
          <th style="text-align:right;width:100px;">Price</th>
          <th style="text-align:right;width:110px;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="totals">
      <div class="totals-row"><span>Items Subtotal</span><span>${formatInr(subtotalVal)}</span></div>
      ${discountVal > 0 ? `<div class="totals-row" style="color:#166534;"><span>Promo Savings${safeOrder.couponCode ? ` (${escapeInvoiceHtml(safeOrder.couponCode)})` : ''}</span><span>−${formatInr(discountVal)}</span></div>` : ''}
      ${giftFee > 0 ? `<div class="totals-row"><span>Gift Wrapping</span><span>${formatInr(giftFee)}</span></div>` : ''}
      <div class="totals-row"><span>Delivery</span><span>${shippingFee > 0 ? formatInr(shippingFee) : 'Complimentary'}</span></div>
      <div class="totals-row totals-grand"><span>Total Paid</span><span>${formatInr(grandTotal)}</span></div>
      <div style="text-align:right;font-size:11.5px;color:#524c45;margin-top:4px;">GST included${gstIncludedAmt > 0 ? ` (${formatInr(gstIncludedAmt)})` : ''}</div>
    </div>

    <div style="margin-top:28px;padding-top:16px;border-top:1px solid #ece5db;font-size:12px;color:#6b655d;text-align:center;">
      Every BabyyGurll piece is handmade to order with care. Thank you for supporting slow, artisanal craft.<br/>
      Questions? Reach us anytime at babygurlcrochet@gmail.com
    </div>
  </div>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="BabyyGurll-Invoice-${String(safeOrder.orderId || 'order').replace(/[^a-zA-Z0-9_-]/g, '')}.html"`);
    res.send(html);
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to generate invoice: ' + error.message });
  }
};
