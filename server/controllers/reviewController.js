const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order');

const computeInitials = (fullName) => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return (String(fullName || 'BG').trim().slice(0, 2) || 'BG').toUpperCase();
};

const serializeReview = (doc, includePrivate = false) => {
  const plain = doc && typeof doc.toObject === 'function' ? doc.toObject() : { ...(doc || {}) };
  if (!includePrivate) {
    delete plain.email;
  }
  return {
    ...plain,
    id: String(plain._id || plain.id || ''),
    product: plain.productName || plain.product || 'Handmade Piece'
  };
};

async function recalculateProductRating(productId, productName) {
  try {
    if (!productId && !productName) return;
    const allProducts = await Product.find({});
    const targetProduct = (Array.isArray(allProducts) ? allProducts : []).find((p) => {
      if (productId && (String(p.id || '') === String(productId) || String(p._id || '') === String(productId))) {
        return true;
      }
      if (productName && String(p.name || '').trim().toLowerCase() === String(productName).trim().toLowerCase()) {
        return true;
      }
      return false;
    });
    if (!targetProduct) return;

    const allReviews = await Review.find({});
    const matching = (Array.isArray(allReviews) ? allReviews : []).filter((r) => {
      const idMatch = targetProduct.id && r.productId && String(r.productId) === String(targetProduct.id);
      const mongoIdMatch = targetProduct._id && r.productId && String(r.productId) === String(targetProduct._id);
      const nameMatch = String(r.productName || '').trim().toLowerCase() === String(targetProduct.name || '').trim().toLowerCase();
      return idMatch || mongoIdMatch || nameMatch;
    });

    const count = matching.length;
    const avg = count
      ? Number((matching.reduce((sum, r) => sum + Number(r.rating || 5), 0) / count).toFixed(1))
      : 5.0;

    await Product.findByIdAndUpdate(
      targetProduct._id,
      { rating: avg, reviewsCount: count },
      { new: true }
    );
  } catch (err) {
    console.warn('[Reviews] Failed to recalculate product rating:', err.message);
  }
}

async function resolveVerifiedPurchase(email, productId, productName) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return false;
  try {
    const orders = await Order.find({});
    const activeOrders = (Array.isArray(orders) ? orders : []).filter((ord) => {
      const ordEmail = String(ord.userEmail || ord.customerEmail || ord.shippingAddress?.email || '').trim().toLowerCase();
      return ordEmail === normalizedEmail && String(ord.statusCode || '').toLowerCase() !== 'cancelled';
    });
    if (!activeOrders.length) return false;

    if (!productId && !productName) return true;
    const targetName = String(productName || '').trim().toLowerCase();
    return activeOrders.some((ord) =>
      Array.isArray(ord.items) && ord.items.some((it) => {
        if (productId && (String(it.productId || '') === String(productId) || String(it.id || '') === String(productId))) {
          return true;
        }
        if (targetName && String(it.name || '').trim().toLowerCase() === targetName) {
          return true;
        }
        return false;
      })
    );
  } catch (err) {
    return false;
  }
}

// @desc    Get all customer reviews (optionally filtered by productId / productName)
// @route   GET /api/reviews
// @access  Public
exports.getReviews = async (req, res) => {
  try {
    const { productId = '', productName = '', limit = '' } = req.query || {};
    const raw = await Review.find({});
    let list = Array.isArray(raw) ? raw : [];

    const filterId = String(productId || '').trim();
    const filterName = String(productName || '').trim().toLowerCase();

    if (filterId || filterName) {
      list = list.filter((r) => {
        const matchesId = filterId && String(r.productId || '') === filterId;
        const matchesName = filterName && String(r.productName || '').trim().toLowerCase() === filterName;
        return matchesId || matchesName;
      });
    }

    list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    const totalCount = list.length;
    const averageRating = totalCount
      ? Number((list.reduce((sum, r) => sum + Number(r.rating || 5), 0) / totalCount).toFixed(1))
      : 5.0;

    const maxLimit = Number(limit);
    const sliced = maxLimit > 0 ? list.slice(0, maxLimit) : list;
    const isAdmin = req.authUser?.role === 'admin';

    res.json({
      success: true,
      data: sliced.map((doc) => serializeReview(doc, isAdmin)),
      meta: {
        totalCount,
        averageRating
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load reviews: ' + error.message });
  }
};

// @desc    Create a customer review (persisted to MongoDB for all visitors)
// @route   POST /api/reviews
// @access  Public / Optional Auth
exports.createReview = async (req, res) => {
  try {
    const {
      productId = '',
      productName = '',
      product = '',
      name = '',
      city = 'India',
      rating = 5,
      quote = '',
      photo = '',
      email = ''
    } = req.body || {};

    const cleanName = String(name || req.authUser?.name || '').trim();
    const cleanQuote = String(quote || '').trim();
    const cleanCity = String(city || '').trim() || 'India';
    const rawProductName = String(productName || product || '').trim();

    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Please enter your name.' });
    }
    if (!cleanQuote) {
      return res.status(400).json({ success: false, message: 'Please write a short review.' });
    }

    const numericRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));

    let matchedProduct = null;
    try {
      const allProducts = await Product.find({});
      matchedProduct = (Array.isArray(allProducts) ? allProducts : []).find((p) => {
        if (productId && (String(p.id || '') === String(productId) || String(p._id || '') === String(productId))) {
          return true;
        }
        if (rawProductName && String(p.name || '').trim().toLowerCase() === rawProductName.toLowerCase()) {
          return true;
        }
        return false;
      }) || null;
    } catch (_) {}

    const resolvedProductId = String(matchedProduct?.id || productId || '').trim();
    const resolvedProductName = String(matchedProduct?.name || rawProductName || 'Custom Bouquet / Commission').trim();
    const verifierEmail = String(req.authUser?.email || email || '').trim().toLowerCase();
    const isVerified = await resolveVerifiedPurchase(verifierEmail, resolvedProductId, resolvedProductName);

    const created = await Review.create({
      productId: resolvedProductId,
      productName: resolvedProductName,
      name: cleanName.slice(0, 80),
      city: cleanCity.slice(0, 60),
      email: verifierEmail,
      rating: numericRating,
      quote: cleanQuote.slice(0, 1200),
      photo: String(photo || '').slice(0, 200000),
      initials: computeInitials(cleanName),
      verified: isVerified,
      createdAt: new Date()
    });

    await recalculateProductRating(resolvedProductId, resolvedProductName);

    res.status(201).json({
      success: true,
      message: 'Thank you! Your review is now live for all studio visitors.',
      data: serializeReview(created, req.authUser?.role === 'admin')
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to submit review: ' + error.message });
  }
};

// @desc    Delete a customer review (Admin only)
// @route   DELETE /api/reviews/:id
// @access  Admin
exports.deleteReview = async (req, res) => {
  try {
    const targetId = String(req.params.id || '').trim();
    const deleted = await Review.findByIdAndDelete(targetId);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }
    await recalculateProductRating(deleted.productId, deleted.productName);
    res.json({ success: true, message: 'Review removed successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete review: ' + error.message });
  }
};
