// API Client connecting React Frontend to Express & MongoDB Backend
const CLOUD_API_BASE = 'https://simpleco.onrender.com/api';

const isLocalhost = typeof window !== 'undefined' && 
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

// When deployed on Vercel or preview, connect directly to Render cloud backend
export const API_BASE = isLocalhost ? '/api' : ((typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || CLOUD_API_BASE);

export async function requestWithFallback(path, options = {}) {
  const primaryUrl = `${API_BASE}${path}`;
  const runFetch = async (url) => {
    if (options.signal) return fetch(url, options);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    const res = await runFetch(primaryUrl);
    if (!res.ok && [502, 503, 504].includes(res.status) && API_BASE !== CLOUD_API_BASE) {
      return await runFetch(`${CLOUD_API_BASE}${path}`);
    }
    return res;
  } catch (err) {
    if (API_BASE !== CLOUD_API_BASE) {
      return await runFetch(`${CLOUD_API_BASE}${path}`);
    }
    throw err;
  }
}

export const api = {
  // Products
  async getProducts(params = {}) {
    const query = new URLSearchParams();
    if (params.category && params.category !== 'all') query.append('category', params.category);
    if (params.subcategory && params.subcategory !== 'all') query.append('subcategory', params.subcategory);
    if (params.search) query.append('search', params.search);
    if (params.sort) query.append('sort', params.sort);
    
    const queryStr = query.toString() ? `?${query.toString()}` : '';
    const res = await requestWithFallback(`/products${queryStr}`);
    if (!res.ok) throw new Error('Failed to fetch products');
    return res.json();
  },

  async getProductById(id) {
    const res = await requestWithFallback(`/products/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error('Failed to fetch product details');
    return res.json();
  },

  async createProduct(productData) {
    const res = await requestWithFallback('/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(productData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to create product');
    }
    return res.json();
  },

  async addProduct(productData) {
    return this.createProduct(productData);
  },

  async updateProduct(id, productData) {
    const res = await requestWithFallback(`/products/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(productData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to update product');
    }
    return res.json();
  },

  async deleteProduct(id) {
    const res = await requestWithFallback(`/products/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to delete product');
    }
    return res.json();
  },

  // Auth & Addresses
  async login(email, password, extra = {}) {
    const res = await requestWithFallback('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, ...(extra || {}) })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Login failed');
    }
    return res.json();
  },

  async googleSignIn(idToken) {
    const res = await requestWithFallback('/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Google sign-in failed');
    }
    return data;
  },

  async sendOtp(payload) {
    const res = await requestWithFallback('/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.emailFailed || data.emailSent === false) {
      const err = new Error(
        data.message || 'Unable to send email. Please contact the seller.',
      );
      err.emailFailed = Boolean(
        data.emailFailed || res.status === 503 || data.emailSent === false,
      );
      err.sellerEmail = data.sellerEmail || 'babygurlcrochet@gmail.com';
      throw err;
    }
    return data;
  },

  async verifyOtp(payload) {
    const res = await requestWithFallback('/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Verification failed');
    }
    return data;
  },

  async resetPassword(payload) {
    const res = await requestWithFallback('/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Password reset failed');
    }
    return data;
  },

  async getEmailStatus() {
    const res = await requestWithFallback('/auth/email-status');
    return res.json();
  },

  async sendTestEmail(to) {
    const res = await requestWithFallback('/auth/test-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to })
    });
    return res.json();
  },

  async sendContactMessage(payload) {
    const res = await requestWithFallback('/auth/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Could not send message');
    }
    return data;
  },

  async register(userData) {
    const res = await requestWithFallback('/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Registration failed');
    }
    return res.json();
  },

  async forgotPassword(email, newPassword) {
    const res = await requestWithFallback('/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, newPassword })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Password reset failed');
    }
    return res.json();
  },

  async getMe(email) {
    const res = await requestWithFallback(`/auth/me?email=${encodeURIComponent(email)}`);
    if (!res.ok) throw new Error('Failed to fetch user profile');
    return res.json();
  },

  async addAddress(email, address) {
    const res = await requestWithFallback('/auth/addresses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, address })
    });
    if (!res.ok) throw new Error('Failed to add address');
    return res.json();
  },

  async updateAddress(email, addressId, address) {
    const res = await requestWithFallback(`/auth/addresses/${encodeURIComponent(addressId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, address })
    });
    if (!res.ok) throw new Error('Failed to update address');
    return res.json();
  },

  async deleteAddress(email, addressId) {
    const res = await requestWithFallback(`/auth/addresses/${encodeURIComponent(addressId)}?email=${encodeURIComponent(email)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to delete address');
    return res.json();
  },

  async setDefaultAddress(email, addressId) {
    const res = await requestWithFallback(`/auth/addresses/${encodeURIComponent(addressId)}/default`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    if (!res.ok) throw new Error('Failed to set default address');
    return res.json();
  },

  // Orders & Live Tracking
  async preparePendingCheckout(draftData) {
    const res = await requestWithFallback('/orders/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draftData)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Failed to prepare checkout session');
    }
    return data;
  },

  async attachPaymentToPendingCheckout({ draftId, razorpayOrderId }) {
    const res = await requestWithFallback('/orders/attach-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draftId, razorpayOrderId })
    });
    return res.json().catch(() => ({}));
  },

  async recoverPendingOrder(payload) {
    const res = await requestWithFallback('/orders/recover-pending', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    return res.json().catch(() => ({ success: false, recovered: false }));
  },

  async getUnlinkedRazorpayPayments() {
    const res = await requestWithFallback('/orders/unlinked-payments');
    if (!res.ok) return { success: false, data: [] };
    return res.json().catch(() => ({ success: false, data: [] }));
  },

  async recordUnlinkedRazorpayPayment(payload) {
    const res = await requestWithFallback('/orders/record-razorpay-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Failed to record Razorpay payment as order');
    }
    return data;
  },

  async createOrder(orderData) {
    const res = await requestWithFallback('/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to place order');
    }
    return res.json();
  },

  async getOrders(email) {
    const url = email ? `/orders?email=${encodeURIComponent(email)}` : `/orders?all=true`;
    const res = await requestWithFallback(url);
    if (!res.ok) throw new Error('Failed to fetch orders');
    return res.json();
  },

  async getAllOrders() {
    const res = await requestWithFallback('/orders?all=true');
    if (!res.ok) throw new Error('Failed to fetch all orders');
    return res.json();
  },

  async getOrderById(orderId) {
    const clean = String(orderId || '').trim().replace(/^#/, '');
    const res = await requestWithFallback(`/orders/${encodeURIComponent(clean)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Order not found');
    }
    return res.json();
  },

  async trackOrderWithOtp({ email = '', orderId = '', otp = '', verificationToken = '' } = {}) {
    const clean = String(orderId || '').trim().replace(/^#/, '');
    const res = await requestWithFallback('/orders/track-verified', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        orderId: clean,
        otp,
        verificationToken
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Could not verify tracking OTP');
    }
    return data;
  },

  async advanceOrderStage(orderId) {
    const res = await requestWithFallback(`/orders/${encodeURIComponent(orderId)}/advance`, {
      method: 'PATCH'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to advance order stage');
    }
    return res.json();
  },

  async updateOrderStage(orderId) {
    return this.advanceOrderStage(orderId);
  },

  async updateOrderStatus(orderId, statusData) {
    const payload = typeof statusData === 'string' ? { statusCode: statusData } : (statusData || {});
    const res = await requestWithFallback(`/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to update order status');
    }
    return res.json();
  },

  async updateOrderTracking(orderId, trackingData) {
    const res = await requestWithFallback(`/orders/${encodeURIComponent(orderId)}/tracking`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trackingData || {})
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to update order tracking');
    }
    return res.json();
  },

  async requestReturn(orderId, reason) {
    const res = await fetch(`${API_BASE}/orders/${encodeURIComponent(orderId)}/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || 'Failed to submit return request');
    }
    return res.json();
  },

  async cancelOrder(orderId, reason) {
    const res = await fetch(`${API_BASE}/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to cancel order');
    }
    return res.json();
  },

  async deleteOrder(orderId) {
    const res = await fetch(`${API_BASE}/orders/${encodeURIComponent(orderId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to delete order');
    }
    return res.json();
  },

  async getShiprocketPickupAddresses(refresh = false) {
    const suffix = refresh ? '?refresh=true' : '';
    const res = await requestWithFallback(`/orders/shiprocket-pickups${suffix}`);
    if (!res.ok) return { success: false, data: [] };
    return res.json().catch(() => ({ success: false, data: [] }));
  },

  async syncShiprocket(orderId, pickupLocation = '') {
    const res = await requestWithFallback(`/orders/${encodeURIComponent(orderId)}/sync-shiprocket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pickupLocation ? { pickupLocation } : {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Failed to sync with Shiprocket');
    }
    return data;
  },

  // Dynamic Coupons Management
  async getCoupons() {
    const res = await requestWithFallback('/coupons');
    if (!res.ok) throw new Error('Failed to fetch coupons');
    return res.json();
  },

  async validateCoupon(code, cartSubtotal = 0) {
    const res = await requestWithFallback('/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, cartSubtotal })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Invalid coupon');
    }
    return res.json();
  },

  async createCoupon(couponData) {
    const res = await requestWithFallback('/coupons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(couponData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to create coupon');
    }
    return res.json();
  },

  async updateCoupon(id, couponData) {
    const res = await requestWithFallback(`/coupons/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(couponData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to update coupon');
    }
    return res.json();
  },

  async deleteCoupon(id) {
    const res = await requestWithFallback(`/coupons/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to delete coupon');
    }
    return res.json();
  },

  async resetDefaultCoupons() {
    const res = await fetch(`${API_BASE}/coupons/reset-defaults`, {
      method: 'POST'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to restore default coupons');
    }
    return res.json();
  },

  // Store Settings & Admin Auth
  async getSettings() {
    const res = await fetch(`${API_BASE}/settings`);
    if (!res.ok) throw new Error('Failed to fetch store settings');
    return res.json();
  },

  async updateSettings(settingsData) {
    const res = await fetch(`${API_BASE}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settingsData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to update store settings');
    }
    return res.json();
  },

  async verifyAdminPassword(password, email) {
    const res = await requestWithFallback('/settings/verify-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, email })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Invalid administrator credentials');
    }
    return res.json();
  },

  async verifyAdminGoogleToken(idToken) {
    const res = await requestWithFallback('/settings/verify-admin-google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'Google account is not authorized for Studio Portal.');
    }
    return data;
  },

  // Shiprocket Shipping Client API
  async getShippingStatus() {
    const res = await fetch(`${API_BASE}/shipping/status`);
    if (!res.ok) return { connected: false };
    return res.json();
  },

  async calculateShipping({ deliveryPostcode, shippingMethod = 'standard', subtotal = 0, weightKg = 0.5 }) {
    const res = await fetch(`${API_BASE}/shipping/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryPostcode, shippingMethod, subtotal, weightKg })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Shipping calculation failed');
    }
    return res.json();
  },

  async checkPincodeServiceability(deliveryPostcode) {
    const res = await fetch(`${API_BASE}/shipping/serviceability`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deliveryPostcode })
    });
    if (!res.ok) throw new Error('Serviceability check failed');
    return res.json();
  },

  async trackShiprocketAWB(awb) {
    const res = await fetch(`${API_BASE}/shipping/track/${encodeURIComponent(awb)}`);
    if (!res.ok) throw new Error('AWB tracking lookup failed');
    return res.json();
  },

  // PayU Hosted Checkout API
  async initiatePayUPayment(payload) {
    const res = await fetch(`${API_BASE}/payu/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to initiate PayU payment');
    }
    return res.json();
  },

  // Razorpay Standard Web Checkout API
  async createRazorpayOrder(payload) {
    const res = await requestWithFallback('/create-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to initialize Razorpay checkout order');
    }
    return res.json();
  },

  async verifyRazorpayPayment(payload) {
    const res = await requestWithFallback('/verify-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Payment signature verification failed');
    }
    return res.json();
  },

  async getRazorpayKey() {
    try {
      const res = await requestWithFallback('/razorpay-key');
      if (res.ok) {
        const data = await res.json();
        return data.key_id;
      }
    } catch (e) {}
    return (typeof import.meta !== 'undefined' && import.meta.env?.VITE_RAZORPAY_KEY_ID) || 'rzp_live_TmiLSHkOVIFPyZ';
  },

  // Notifications
  async getNotifications(params = {}) {
    const query = new URLSearchParams();
    if (params.userEmail) query.append('userEmail', params.userEmail);
    if (params.role) query.append('role', params.role);
    if (params.limit) query.append('limit', params.limit);

    const res = await fetch(`${API_BASE}/notifications?${query.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch notifications');
    return res.json();
  },

  async markNotificationRead(id) {
    const res = await fetch(`${API_BASE}/notifications/${id}/read`, {
      method: 'PATCH'
    });
    if (!res.ok) throw new Error('Failed to mark notification as read');
    return res.json();
  },

  async markAllNotificationsRead(payload = {}) {
    const res = await fetch(`${API_BASE}/notifications/read-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to mark all as read');
    return res.json();
  },

  async createNotification(payload) {
    const res = await fetch(`${API_BASE}/notifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to create notification');
    return res.json();
  }
};

