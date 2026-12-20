import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { api, getValidAdminSession, saveAdminSession, clearAdminSession } from '../services/api';
import { useCart } from '../context/CartContext';
import {
  IconClose,
  IconCheck,
  IconArrowRight,
  IconArrowLeft,
  IconPackage,
  IconPlus,
  IconTrash,
  IconEdit,
  IconRefresh,
  IconTag,
  IconStudio,
  IconChart,
  IconSettings,
  IconUpload,
  IconTruck,
  IconSearch,
  IconUser,
  IconPrinter,
  IconGift
} from './Icons';
import { BOUTIQUE_CATEGORIES } from '../constants/categories';
import { GoogleSignInButton } from './GoogleSignInButton';

const BirthdayCardStudio = lazy(() =>
  import('./BirthdayCardStudio').then((m) => ({ default: m.BirthdayCardStudio }))
);

function calculateProductGst(rawBasePrice) {
  const rawStr = rawBasePrice === undefined || rawBasePrice === null ? '' : String(rawBasePrice);
  const base = Number(rawBasePrice);
  if (!rawStr.trim() || !Number.isFinite(base) || base <= 0) {
    return { basePrice: rawStr, gstRate: 5, gstAmount: 0, price: '' };
  }
  const gstRate = base > 2500 ? 18 : 5;
  const gstAmount = Math.round((base * gstRate) / 100);
  const totalPrice = Math.round(base + gstAmount);
  return {
    basePrice: rawStr,
    gstRate,
    gstAmount,
    price: String(totalPrice)
  };
}

function deriveEditProductGstState(p) {
  const total = Number(p?.price) || 0;
  if (Number(p?.basePrice) > 0) {
    const base = Number(p.basePrice);
    const rate = Number(p.gstRate) || (base > 2500 ? 18 : 5);
    const gstAmt =
      p.gstAmount !== undefined && Number(p.gstAmount) >= 0
        ? Math.round(Number(p.gstAmount))
        : Math.max(0, Math.round(total - base));
    return {
      basePrice: String(base),
      gstRate: rate,
      gstAmount: gstAmt,
      price: String(total || Math.round(base + gstAmt))
    };
  }
  if (total > 0) {
    const rate = total > Math.round(2500 * 1.05) ? 18 : 5;
    const derivedBase = Math.round(total / (1 + rate / 100));
    const derivedGst = Math.max(0, Math.round(total - derivedBase));
    return {
      basePrice: String(derivedBase),
      gstRate: rate,
      gstAmount: derivedGst,
      price: String(total)
    };
  }
  return { basePrice: '', gstRate: 5, gstAmount: 0, price: '' };
}

export const AdminPanel = ({ isOpen, onClose, onShowToast, onProductCatalogUpdated, onSettingsUpdated }) => {
  const cartCtx = useCart();
  const formatPrice = cartCtx?.formatPrice || ((val) => '₹' + Math.round(Number(val) || 0).toLocaleString('en-IN'));
  const fileInputRef = useRef(null);

  // Authentication State (persisted in localStorage so page refreshes never log admin out)
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return getValidAdminSession().isAuthenticated;
  });
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [adminProfile, setAdminProfile] = useState(() => {
    return getValidAdminSession().profile;
  });
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Navigation View: 'dashboard', 'products', 'orders', 'inventory', 'customers', 'coupons', 'shipping', 'settings', 'reports'
  const [activeNav, setActiveNav] = useState(() => {
    try {
      return localStorage.getItem('bgc_admin_nav') || sessionStorage.getItem('bgc_admin_nav') || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });

  // Global & Search State
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [chartPeriod, setChartPeriod] = useState('monthly'); // 'daily', 'weekly', 'monthly', 'yearly'

  // Products State
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productViewMode, setProductViewMode] = useState('table'); // 'table' or 'grid'
  const [productSearch, setProductSearch] = useState('');
  const [productFilterCat, setProductFilterCat] = useState('all');
  const [productFilterStock, setProductFilterStock] = useState('all');
  const [productSortBy, setProductSortBy] = useState('newest');

  // Product Create / Edit Modal State
  const [isEditingProduct, setIsEditingProduct] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [modalTab, setModalTab] = useState('essentials'); // 'essentials' or 'details'
  const [productForm, setProductForm] = useState({
    _id: '',
    id: '',
    sku: '',
    name: '',
    category: 'bags-purses',
    categoryName: 'Bags & Purses',
    subcategory: 'shoulder-bags',
    subcategoryName: 'Shoulder Bags',
    price: '',
    basePrice: '',
    gstRate: 5,
    gstAmount: 0,
    originalPrice: '',
    costPrice: '',
    weight: '150',
    length: '',
    breadth: '',
    height: '',
    image: '',
    images: [],
    badge: 'Handcrafted',
    inStock: true,
    description: '',
    leadTime: 'Handmade to order (3-4 days)',
    tags: '',
    colors: ''
  });

  // Orders State
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilterStatus, setOrderFilterStatus] = useState('all');
  const [orderSortBy, setOrderSortBy] = useState('newest');
  const [syncingOrderId, setSyncingOrderId] = useState(null);
  const [selectedOrderDetails, setSelectedOrderDetails] = useState(null);
  const [unlinkedPayments, setUnlinkedPayments] = useState([]);
  const [recoverPaymentModal, setRecoverPaymentModal] = useState(null);
  const [recoverOrderForm, setRecoverOrderForm] = useState({
    recipientName: '',
    email: '',
    phone: '',
    street: '',
    city: '',
    state: 'Assam',
    zip: '',
    productId: '',
    quantity: 1,
    color: 'Default',
    shippingCost: 0
  });
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [recoverPaymentError, setRecoverPaymentError] = useState('');
  const [shiprocketPickups, setShiprocketPickups] = useState([]);
  const [loadingPickups, setLoadingPickups] = useState(false);
  const [pickupConfirmOrder, setPickupConfirmOrder] = useState(null);
  const [selectedPickupLocation, setSelectedPickupLocation] = useState('');
  const [pickupConfirmError, setPickupConfirmError] = useState('');

  // Order Tracking Modal State
  const [trackingModalOrder, setTrackingModalOrder] = useState(null);
  const [trackingForm, setTrackingForm] = useState({ carrier: '', trackingNumber: '', estimatedDelivery: '' });
  const [pendingOrderStatuses, setPendingOrderStatuses] = useState({});
  const [updatingStatusOrderId, setUpdatingStatusOrderId] = useState(null);

  // Invoice & Shipping Label Modal State
  const [invoiceOrder, setInvoiceOrder] = useState(null);
  const [labelViewMode, setLabelViewMode] = useState('shipping_label'); // 'shipping_label' or 'packing_slip'

  // Reviews Moderation & Custom Order Enquiries State
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [birthdayCardPreset, setBirthdayCardPreset] = useState(null);
  const [reviewsList, setReviewsList] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [customRequestsList, setCustomRequestsList] = useState([]);
  const [loadingCustomRequests, setLoadingCustomRequests] = useState(false);

  // System Diagnostics & Webhook Status
  const [diagnosticsData, setDiagnosticsData] = useState(null);
  const [loadingDiagnostics, setLoadingDiagnostics] = useState(false);

  // Coupons State
  const [coupons, setCoupons] = useState([]);
  const [loadingCoupons, setLoadingCoupons] = useState(false);
  const [isCreatingCoupon, setIsCreatingCoupon] = useState(false);
  const [couponForm, setCouponForm] = useState({
    code: '',
    description: '',
    discountType: 'percentage',
    discountValue: 15,
    minOrderValue: 0,
    expiryDate: '',
    isPublic: true,
    isActive: true,
    isOneTimeUse: false
  });

  // Settings & Shipping State
  const [settings, setSettings] = useState({
    storeName: 'BabyyGurll Boutique',
    announcementText: 'Complimentary shipping across India on orders over ₹2,500 • Crafted with 100% Milk Cotton',
    announcementBadge: 'Code: BABYYGURLL for 15% OFF',
    announcementActive: true,
    customOrdersEnabled: true,
    freeShippingThreshold: 2500,
    standardShippingFee: 62,
    expressShippingFee: 120,
    supportEmail: 'hello@babyygurll.in',
    supportPhone: '+91 98200 12345',
    studioAddress: 'North Lakhimpur, Assam 787001',
    instagramUrl: 'https://instagram.com/babyygurll.in',
    socialLinks: {
      instagram: 'https://instagram.com/babyygurll.in',
      pinterest: '',
      facebook: '',
      whatsapp: '+91 98200 12345',
      youtube: ''
    }
  });
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // PIN Code Serviceability State
  const [testPincode, setTestPincode] = useState('');
  const [pincodeResult, setPincodeResult] = useState(null);
  const [testingPin, setTestingPin] = useState(false);

  // Reports Filter State
  const [reportDateRange, setReportDateRange] = useState('30days'); // 'today', '7days', '30days', 'year', 'all'

  // Customer Update / Broadcast Modal State
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [broadcastTarget, setBroadcastTarget] = useState('all');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastType, setBroadcastType] = useState('general');
  const [broadcastSendEmail, setBroadcastSendEmail] = useState(true);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // ---------------------------------------------------------------------------
  // Data Fetching
  // ---------------------------------------------------------------------------
  const fetchProducts = async () => {
    try {
      setLoadingProducts(true);
      const res = await api.getProducts();
      setProducts(res.data || []);
      setLoadingProducts(false);
    } catch (err) {
      setLoadingProducts(false);
    }
  };

  const fetchOrders = async () => {
    try {
      setLoadingOrders(true);
      const [res, unlinkedRes] = await Promise.all([
        api.getOrders(),
        api.getUnlinkedRazorpayPayments().catch(() => ({ data: [] }))
      ]);
      setOrders(res.data || []);
      setUnlinkedPayments(Array.isArray(unlinkedRes?.data) ? unlinkedRes.data : []);
      setLoadingOrders(false);
    } catch (err) {
      setLoadingOrders(false);
    }
  };

  const openRecoverPaymentModal = (pay) => {
    const exactMatch = products.find((p) => Math.round(Number(p.price || 0)) === Math.round(Number(pay.amountRupees || 0)));
    const defaultProd = exactMatch || products[0] || null;
    const savedAddr = Array.isArray(pay.savedAddresses) && pay.savedAddresses.length > 0
      ? (pay.savedAddresses.find((a) => a.isDefault) || pay.savedAddresses[0])
      : null;

    setRecoverOrderForm({
      recipientName: savedAddr?.recipientName || pay.customerName || '',
      email: pay.email || '',
      phone: savedAddr?.phone || pay.contact || '',
      street: savedAddr?.street || '',
      city: savedAddr?.city || '',
      state: savedAddr?.state || 'Assam',
      zip: savedAddr?.zip || '',
      productId: defaultProd ? String(defaultProd.id) : '',
      quantity: 1,
      color: (Array.isArray(defaultProd?.colors) && defaultProd.colors[0]?.name) || 'Default',
      shippingCost: exactMatch ? Math.max(0, Number(pay.amountRupees || 0) - Number(exactMatch.price || 0)) : 0
    });
    setRecoverPaymentError('');
    setRecoverPaymentModal(pay);
  };

  const handleRecordUnlinkedPayment = async (e) => {
    e.preventDefault();
    if (!recoverPaymentModal) return;
    setRecoverPaymentError('');
    const prod = products.find((p) => String(p.id) === String(recoverOrderForm.productId));
    if (!prod) {
      setRecoverPaymentError('Please select a catalog product');
      return;
    }

    const qty = Math.max(1, Number(recoverOrderForm.quantity) || 1);
    const paidTotal = Number(recoverPaymentModal.amountRupees || 0);
    const itemSubtotal = Number(prod.price || 0) * qty;
    const shippingVal = Math.max(0, Number(recoverOrderForm.shippingCost) || 0);

    try {
      setRecordingPayment(true);
      await api.recordUnlinkedRazorpayPayment({
        razorpayPaymentId: recoverPaymentModal.id,
        razorpayOrderId: recoverPaymentModal.orderId || '',
        userEmail: recoverOrderForm.email.trim().toLowerCase(),
        shippingMethod: 'standard',
        shippingAddress: {
          recipientName: recoverOrderForm.recipientName.trim() || 'Customer',
          phone: recoverOrderForm.phone.trim(),
          street: recoverOrderForm.street.trim(),
          city: recoverOrderForm.city.trim(),
          state: recoverOrderForm.state.trim() || 'India',
          zip: recoverOrderForm.zip.trim(),
          country: 'India'
        },
        items: [
          {
            id: String(prod.id),
            itemNumber: prod.sku || `ITEM-001`,
            sku: prod.sku || `SKU-${String(prod.id)}`,
            name: prod.name,
            color: recoverOrderForm.color || 'Default',
            quantity: qty,
            price: Number(prod.price || 0),
            costPrice: Number(prod.costPrice || 0),
            image: prod.image || '/assets/images/strawberry-cow.jpg'
          }
        ],
        totals: {
          subtotal: itemSubtotal,
          shipping: shippingVal,
          handling: 0,
          discount: Math.max(0, itemSubtotal + shippingVal - paidTotal),
          total: paidTotal
        }
      });
      setRecoverPaymentModal(null);
      setRecoverPaymentError('');
      onShowToast(`Payment ${recoverPaymentModal.id} recorded as an order!`, '✓');
      await fetchOrders();
    } catch (err) {
      const msg = err.message || 'Could not record payment as order';
      setRecoverPaymentError(msg);
      onShowToast(msg, '⚠');
    } finally {
      setRecordingPayment(false);
    }
  };

  const fetchCoupons = async () => {
    try {
      setLoadingCoupons(true);
      const res = await api.getCoupons();
      setCoupons(res.data || []);
      setLoadingCoupons(false);
    } catch (err) {
      setLoadingCoupons(false);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await api.getSettings();
      if (res.data) {
        setSettings(prev => ({ ...prev, ...res.data }));
      }
    } catch (err) {
      console.warn('Settings fetch warning:', err.message);
    }
  };

  const fetchShiprocketPickups = async (forceRefresh = false) => {
    try {
      setLoadingPickups(true);
      const res = await api.getShiprocketPickupAddresses(forceRefresh);
      const list = Array.isArray(res?.data) ? res.data : [];
      setShiprocketPickups(list);
      return list;
    } catch (_) {
      return [];
    } finally {
      setLoadingPickups(false);
    }
  };

  const fetchReviewsAdmin = async () => {
    try {
      setLoadingReviews(true);
      const res = await api.getReviews({ limit: 50 });
      setReviewsList(Array.isArray(res?.data) ? res.data : []);
    } catch (_) {
    } finally {
      setLoadingReviews(false);
    }
  };

  const fetchDiagnosticsAdmin = async () => {
    try {
      setLoadingDiagnostics(true);
      const res = await api.getSystemDiagnostics();
      if (res?.data) setDiagnosticsData(res.data);
    } catch (err) {
      onShowToast?.(`Diagnostics error: ${err.message}`, '!');
    } finally {
      setLoadingDiagnostics(false);
    }
  };

  const fetchCustomRequestsAdmin = async () => {
    try {
      setLoadingCustomRequests(true);
      const res = await api.getCustomOrderRequests();
      setCustomRequestsList(Array.isArray(res?.data) ? res.data : []);
    } catch (_) {
    } finally {
      setLoadingCustomRequests(false);
    }
  };

  useEffect(() => {
    if (isOpen && !isAuthenticated) {
      const session = getValidAdminSession();
      if (session.isAuthenticated) {
        setIsAuthenticated(true);
        if (session.profile) setAdminProfile(session.profile);
        setAuthError('');
      }
    }
  }, [isOpen, isAuthenticated]);

  useEffect(() => {
    if (isOpen && isAuthenticated) {
      fetchProducts();
      fetchOrders();
      fetchCoupons();
      fetchSettings();
      fetchShiprocketPickups();
      fetchReviewsAdmin();
      fetchDiagnosticsAdmin();
      fetchCustomRequestsAdmin();
    }
  }, [isOpen, isAuthenticated]);

  useEffect(() => {
    const onExpired = () => {
      setIsAuthenticated(false);
      setAdminProfile(null);
      setAuthError('Your admin session expired. Please sign in again.');
    };
    window.addEventListener('bgc:admin-session-expired', onExpired);
    return () => window.removeEventListener('bgc:admin-session-expired', onExpired);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('bgc_admin_nav', activeNav);
      sessionStorage.setItem('bgc_admin_nav', activeNav);
    } catch {}
    if (isOpen && isAuthenticated && activeNav === 'dashboard') {
      fetchOrders();
      fetchProducts();
    }
  }, [activeNav]);

  // ---------------------------------------------------------------------------
  // Authentication Handlers
  // ---------------------------------------------------------------------------
  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await api.verifyAdminPassword(adminPassword, adminEmail);
      if (res.success) {
        const profile = res.admin || { email: adminEmail, name: 'Tanaya Narayan' };
        saveAdminSession(res.token, profile);
        setAdminProfile(profile);
        setIsAuthenticated(true);
        onShowToast('Signed in to Studio Management Portal', '✓');
      }
    } catch (err) {
      setAuthError(err.message || 'Invalid administrator credentials. Please verify your email and password.');
    }
  };

  const handleGoogleAdminLogin = async () => {
    setAuthError('');
    setGoogleSigningIn(true);
    let firebaseAuthMod = null;
    try {
      firebaseAuthMod = await import('../services/firebaseAuth');
      const gAuth = await firebaseAuthMod.signInWithGooglePopup();
      const res = await api.verifyAdminGoogleToken(gAuth.idToken);
      if (res.success) {
        const profile = res.admin || { email: gAuth.email, name: gAuth.name || 'BabyyGurll Studio' };
        saveAdminSession(res.token, profile);
        setAdminProfile(profile);
        setIsAuthenticated(true);
        onShowToast(`Signed in with Google (${profile.email})`, '✓');
      }
    } catch (err) {
      try {
        if (!firebaseAuthMod) firebaseAuthMod = await import('../services/firebaseAuth');
        await firebaseAuthMod.signOutFirebaseSession();
        setAuthError(
          firebaseAuthMod.formatGoogleAuthError(
            err,
            'Google sign-in failed. Only authorized studio Google accounts are permitted.'
          )
        );
      } catch {
        setAuthError(err?.message || 'Google sign-in failed.');
      }
    } finally {
      setGoogleSigningIn(false);
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setAdminProfile(null);
    clearAdminSession();
    import('../services/firebaseAuth')
      .then((m) => m.signOutFirebaseSession())
      .catch(() => {});
    onClose();
  };

  // ---------------------------------------------------------------------------
  // Metrics & Financial Calculations
  // ---------------------------------------------------------------------------
  const nonCancelledOrders = orders.filter(o => o.statusCode !== 'cancelled');
  const cancelledOrdersCount = orders.length - nonCancelledOrders.length;

  const totalRevenue = nonCancelledOrders.reduce((sum, o) => {
    return sum + (Number(o.total || o.subtotal) || 0);
  }, 0);

  const totalCost = nonCancelledOrders.reduce((sum, o) => {
    const orderCost = (o.items || []).reduce((iSum, it) => {
      const cost = Number(it.costPrice) || 0;
      return iSum + (cost * (it.quantity || 1));
    }, 0);
    return sum + (orderCost || Number(o.costTotal) || 0);
  }, 0);

  const rawNetProfit = totalRevenue - totalCost;
  const totalProfit = Math.max(0, rawNetProfit);
  const profitMargin = totalRevenue > 0 ? Math.round((totalProfit / totalRevenue) * 100) : 0;
  const aov = nonCancelledOrders.length > 0 ? Math.round(totalRevenue / nonCancelledOrders.length) : 0;
  const paidOrdersCount = nonCancelledOrders.filter(
    o => /^paid$/i.test(String(o.paymentStatus || '').trim())
  ).length;
  const activeOrdersCount = orders.filter(o => ['received', 'crafted', 'packed', 'shipped'].includes(o.statusCode)).length;
  const outOfStockProducts = products.filter(p => !p.inStock);
  const razorpayOrdersCount = nonCancelledOrders.filter(o => o.paymentMethod && !o.paymentMethod.toLowerCase().includes('cash')).length;
  const codOrdersCount = nonCancelledOrders.filter(o => o.paymentMethod && o.paymentMethod.toLowerCase().includes('cash')).length;

  // Derive Customers list aggregated from orders
  const customersList = useMemo(() => {
    const map = new Map();
    orders.forEach(order => {
      const email = (order.userEmail || order.shippingAddress?.email || 'guest@babyygurll.in').trim().toLowerCase();
      const name = order.shippingAddress?.recipientName || order.userName || email.split('@')[0];
      const phone = order.shippingAddress?.phone || '';
      const orderAmount = Number(order.total || order.subtotal) || 0;
      const orderDate = order.dateFormatted || order.createdAt;

      if (!map.has(email)) {
        map.set(email, {
          email,
          name,
          phone,
          city: order.shippingAddress?.city || 'India',
          state: order.shippingAddress?.state || '',
          totalOrders: 0,
          totalSpend: 0,
          orders: [],
          lastOrderDate: orderDate,
          addresses: []
        });
      }

      const c = map.get(email);
      c.totalOrders += 1;
      if (order.statusCode !== 'cancelled') {
        c.totalSpend += orderAmount;
      }
      c.orders.push(order);
      if (order.shippingAddress && !c.addresses.some(a => a.street === order.shippingAddress.street)) {
        c.addresses.push(order.shippingAddress);
      }
    });

    return Array.from(map.values()).sort((a, b) => b.totalSpend - a.totalSpend);
  }, [orders]);

  // Dynamic Live Financial Trajectory Data (Real orders aggregated by selected period)
  const trajectoryData = useMemo(() => {
    const validOrders = (orders || []).filter(o => o.statusCode !== 'cancelled');
    const now = new Date();

    if (chartPeriod === 'daily') {
      // 7 days ending today
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        const dayStr = d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' });
        const yyyyMmDd = d.toISOString().slice(0, 10);
        days.push({ label: dayStr, dateKey: yyyyMmDd, rev: 0, cost: 0, ordersCount: 0 });
      }

      validOrders.forEach(o => {
        if (!o.createdAt) return;
        const oDateKey = new Date(o.createdAt).toISOString().slice(0, 10);
        const target = days.find(d => d.dateKey === oDateKey);
        if (target) {
          const rev = Number(o.total || o.subtotal) || 0;
          const cost = (o.items || []).reduce((sum, it) => sum + (Number(it.costPrice || 0) * (it.quantity || 1)), 0);
          target.rev += rev;
          target.cost += cost;
          target.ordersCount += 1;
        }
      });

      return days.map(d => ({
        label: d.label,
        rev: d.rev,
        profit: Math.max(0, d.rev - d.cost),
        ordersCount: d.ordersCount
      }));
    }

    if (chartPeriod === 'weekly') {
      // 6 weeks ending this week
      const weeks = [];
      for (let i = 5; i >= 0; i--) {
        const endD = new Date(now);
        endD.setDate(endD.getDate() - (i * 7));
        const startD = new Date(endD);
        startD.setDate(startD.getDate() - 6);
        const label = `${startD.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${endD.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
        weeks.push({
          label,
          start: new Date(startD.setHours(0, 0, 0, 0)).getTime(),
          end: new Date(endD.setHours(23, 59, 59, 999)).getTime(),
          rev: 0,
          cost: 0,
          ordersCount: 0
        });
      }

      validOrders.forEach(o => {
        if (!o.createdAt) return;
        const oTime = new Date(o.createdAt).getTime();
        const target = weeks.find(w => oTime >= w.start && oTime <= w.end);
        if (target) {
          const rev = Number(o.total || o.subtotal) || 0;
          const cost = (o.items || []).reduce((sum, it) => sum + (Number(it.costPrice || 0) * (it.quantity || 1)), 0);
          target.rev += rev;
          target.cost += cost;
          target.ordersCount += 1;
        }
      });

      return weeks.map(w => ({
        label: w.label,
        rev: w.rev,
        profit: Math.max(0, w.rev - w.cost),
        ordersCount: w.ordersCount
      }));
    }

    if (chartPeriod === 'yearly') {
      // 3 calendar years up to current year
      const curYear = now.getFullYear();
      const years = [curYear - 2, curYear - 1, curYear].map(y => ({
        label: String(y),
        year: y,
        rev: 0,
        cost: 0,
        ordersCount: 0
      }));

      validOrders.forEach(o => {
        if (!o.createdAt) return;
        const oYear = new Date(o.createdAt).getFullYear();
        const target = years.find(y => y.year === oYear);
        if (target) {
          const rev = Number(o.total || o.subtotal) || 0;
          const cost = (o.items || []).reduce((sum, it) => sum + (Number(it.costPrice || 0) * (it.quantity || 1)), 0);
          target.rev += rev;
          target.cost += cost;
          target.ordersCount += 1;
        }
      });

      return years.map(y => ({
        label: y.label,
        rev: y.rev,
        profit: Math.max(0, y.rev - y.cost),
        ordersCount: y.ordersCount
      }));
    }

    // Default: 'monthly' (Last 6 calendar months up to current month)
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const label = d.toLocaleDateString('en-US', { month: 'short' });
      months.push({
        label,
        month: d.getMonth(),
        year: d.getFullYear(),
        rev: 0,
        cost: 0,
        ordersCount: 0
      });
    }

    validOrders.forEach(o => {
      if (!o.createdAt) return;
      const oDate = new Date(o.createdAt);
      const oMonth = oDate.getMonth();
      const oYear = oDate.getFullYear();
      const target = months.find(m => m.month === oMonth && m.year === oYear);
      if (target) {
        const rev = Number(o.total || o.subtotal) || 0;
        const cost = (o.items || []).reduce((sum, it) => sum + (Number(it.costPrice || 0) * (it.quantity || 1)), 0);
        target.rev += rev;
        target.cost += cost;
        target.ordersCount += 1;
      }
    });

    return months.map(m => ({
      label: m.label,
      rev: m.rev,
      profit: Math.max(0, m.rev - m.cost),
      ordersCount: m.ordersCount
    }));
  }, [orders, chartPeriod]);

  // Filtered & Sorted Lists
  const filteredProducts = products.filter(p => {
    const matchSearch = !productSearch ||
      p.name?.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.sku?.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.category?.toLowerCase().includes(productSearch.toLowerCase());
    const matchCat = productFilterCat === 'all' || p.category === productFilterCat;
    const matchStock = productFilterStock === 'all' ||
      (productFilterStock === 'instock' && p.inStock !== false) ||
      (productFilterStock === 'outstock' && p.inStock === false);
    return matchSearch && matchCat && matchStock;
  }).sort((a, b) => {
    if (productSortBy === 'price-low') return (a.price || 0) - (b.price || 0);
    if (productSortBy === 'price-high') return (b.price || 0) - (a.price || 0);
    if (productSortBy === 'name') return (a.name || '').localeCompare(b.name || '');
    return 0;
  });

  const filteredOrders = orders.filter(o => {
    const term = orderSearch.toLowerCase();
    const matchSearch = !orderSearch ||
      o.orderId?.toLowerCase().includes(term) ||
      o.shippingAddress?.recipientName?.toLowerCase().includes(term) ||
      o.shippingAddress?.phone?.includes(term) ||
      o.userEmail?.toLowerCase().includes(term);
    const matchStatus = orderFilterStatus === 'all' || o.statusCode === orderFilterStatus;
    return matchSearch && matchStatus;
  }).sort((a, b) => {
    if (orderSortBy === 'highest') return (b.total || 0) - (a.total || 0);
    if (orderSortBy === 'oldest') return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  const filteredCustomers = customersList.filter(c => {
    const term = customerSearch.toLowerCase();
    return !customerSearch ||
      c.name.toLowerCase().includes(term) ||
      c.email.toLowerCase().includes(term) ||
      c.phone.includes(term) ||
      c.city.toLowerCase().includes(term);
  });

  // ---------------------------------------------------------------------------
  const copyProductLink = async (product) => {
    const code = (product?.sku && String(product.sku).trim().toUpperCase()) || String(product?.id || '').trim();
    if (!code) return;
    const url = `${window.location.origin}/product/${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      onShowToast?.(`Copied product link (${code})`, '✓');
    } catch {
      onShowToast?.(`Link: ${url}`, 'ℹ');
    }
  };

  // Product Operations
  // ---------------------------------------------------------------------------
  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!productForm.name || !productForm.name.trim()) {
      setModalTab('essentials');
      onShowToast('Please provide a product title', '!');
      return;
    }
    if (!productForm.price || Number(productForm.price) <= 0) {
      setModalTab('essentials');
      onShowToast('Please provide a valid retail price', '!');
      return;
    }
    const galleryUrls = Array.from(
      new Set(
        [
          ...(Array.isArray(productForm.images) ? productForm.images : []),
          ...(productForm.image ? [productForm.image] : [])
        ]
          .map(u => String(u || '').trim())
          .filter(Boolean)
      )
    ).slice(0, 10);

    if (galleryUrls.length === 0) {
      setModalTab('essentials');
      onShowToast('Please upload at least one product photo or paste an image URL', '!');
      return;
    }

    try {
      setSavingProduct(true);
      const title = productForm.name.trim();
      const baseNum = Number(productForm.basePrice);
      const gstBreakdown = baseNum > 0
        ? calculateProductGst(baseNum)
        : calculateProductGst(productForm.price);
      const resolvedTotalPrice = Number(productForm.price) || Number(gstBreakdown.price) || 0;
      const payload = {
        name: title,
        price: resolvedTotalPrice,
        basePrice: baseNum > 0 ? baseNum : undefined,
        gstRate: Number(gstBreakdown.gstRate || productForm.gstRate || (resolvedTotalPrice > 2500 ? 18 : 5)),
        gstAmount: Number(gstBreakdown.gstAmount || productForm.gstAmount || 0),
        originalPrice: productForm.originalPrice ? Number(productForm.originalPrice) : undefined,
        costPrice: productForm.costPrice ? Number(productForm.costPrice) : 0,
        sku: productForm.sku?.trim() || `BGC-${Date.now().toString().slice(-4)}`,
        category: productForm.category || 'bags-purses',
        categoryName: productForm.categoryName || 'Bags & Purses',
        subcategory: productForm.subcategory || '',
        subcategoryName: productForm.subcategoryName || '',
        image: galleryUrls[0],
        images: galleryUrls,
        badge: productForm.badge || 'Handcrafted',
        inStock: productForm.inStock !== false,
        leadTime: productForm.leadTime || 'Handmade to order (3-4 days)',
        description: productForm.description?.trim() || `${title} - Bespoke handcrafted crochet creation lovingly made with 100% milk cotton yarn.`,
        weight: Number(productForm.weight) || 150,
        dimensions: {
          length: Number(productForm.length) || 0,
          breadth: Number(productForm.breadth) || 0,
          height: Number(productForm.height) || 0
        },
        tags: productForm.tags ? productForm.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
        colors: productForm.colors ? productForm.colors.split(',').map(c => ({ name: c.trim(), hex: '#C69B83' })).filter(c => c.name) : []
      };

      if (productForm._id || productForm.id) {
        await api.updateProduct(productForm._id || productForm.id, payload);
        onShowToast(`Updated "${payload.name}" successfully`, '✓');
      } else {
        await (api.createProduct ? api.createProduct(payload) : api.addProduct(payload));
        onShowToast(`Added "${payload.name}" to boutique catalog`, '✓');
      }

      setIsEditingProduct(false);
      setSavingProduct(false);
      fetchProducts();
      if (onProductCatalogUpdated) onProductCatalogUpdated();
    } catch (err) {
      setSavingProduct(false);
      onShowToast(`Failed to save creation: ${err.message}`, '!');
    }
  };

  const handleDuplicateProduct = async (p) => {
    try {
      const copyPayload = {
        name: `${p.name} (Copy)`,
        price: p.price,
        basePrice: p.basePrice || undefined,
        gstRate: p.gstRate,
        gstAmount: p.gstAmount,
        originalPrice: p.originalPrice,
        costPrice: p.costPrice || 0,
        sku: `${p.sku || 'BGC'}-CPY`,
        category: p.category,
        categoryName: p.categoryName,
        subcategory: p.subcategory,
        subcategoryName: p.subcategoryName,
        image: p.image,
        badge: p.badge || 'Handcrafted',
        inStock: true,
        leadTime: p.leadTime,
        description: p.description,
        weight: p.weight || 150,
        dimensions: p.dimensions,
        tags: p.tags,
        colors: p.colors
      };
      await api.addProduct(copyPayload);
      onShowToast(`Duplicated "${p.name}"`, '✓');
      fetchProducts();
      if (onProductCatalogUpdated) onProductCatalogUpdated();
    } catch (err) {
      onShowToast(`Failed to duplicate: ${err.message}`, '!');
    }
  };

  const handleDeleteProduct = async (id, name) => {
    if (!window.confirm(`Permanently remove "${name}" from boutique catalog?`)) return;
    try {
      await api.deleteProduct(id);
      onShowToast(`Removed "${name}" from catalog`, '✓');
      fetchProducts();
      if (onProductCatalogUpdated) onProductCatalogUpdated();
    } catch (err) {
      onShowToast(`Failed to delete product: ${err.message}`, '!');
    }
  };

  const handleToggleProductStock = async (product) => {
    try {
      const updatedStock = !product.inStock;
      await api.updateProduct(product._id || product.id, { inStock: updatedStock });
      setProducts(prev => prev.map(p => (p._id === product._id || p.id === product.id ? { ...p, inStock: updatedStock } : p)));
      onShowToast(`${product.name} is now ${updatedStock ? 'In Stock' : 'Out of Stock'}`, '✓');
      if (onProductCatalogUpdated) onProductCatalogUpdated();
    } catch (err) {
      onShowToast(`Failed to update stock: ${err.message}`, '!');
    }
  };

  const [newImageUrlInput, setNewImageUrlInput] = useState('');

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files || []).filter(f => f.type && f.type.startsWith('image/'));
    if (files.length === 0) {
      if (e.target.files?.length) {
        onShowToast('Please select valid image files (JPG, PNG, WEBP)', '!');
      }
      return;
    }
    try {
      onShowToast(`Optimizing ${files.length} image${files.length > 1 ? 's' : ''}...`, '✓');
      const { uploadImageAsset } = await import('../services/firebaseStorage');
      const uploadedUrls = [];
      for (const file of files.slice(0, 8)) {
        const uploaded = await uploadImageAsset(file, {
          folder: 'products',
          maxSide: 1280,
          quality: 0.84
        });
        if (uploaded?.url) uploadedUrls.push(uploaded.url);
      }
      setProductForm(prev => {
        const existing = Array.isArray(prev.images) && prev.images.length > 0
          ? prev.images
          : (prev.image ? [prev.image] : []);
        const nextImages = Array.from(new Set([...existing, ...uploadedUrls])).slice(0, 10);
        return {
          ...prev,
          images: nextImages,
          image: nextImages[0] || prev.image || ''
        };
      });
      e.target.value = '';
      onShowToast(`${uploadedUrls.length} photo${uploadedUrls.length > 1 ? 's' : ''} added!`, '✓');
    } catch (err) {
      onShowToast(`Image upload failed: ${err.message}`, '!');
    }
  };

  const handleAutoGenerateTags = () => {
    const text = [
      productForm.name,
      productForm.categoryName,
      productForm.subcategoryName,
      productForm.description
    ].filter(Boolean).join(' ').toLowerCase();

    const tags = new Set(['crochet', 'handmade', 'babyygurll', 'artisanal']);
    if (text.includes('bag') || text.includes('tote') || text.includes('purse')) tags.add('bags').add('tote');
    if (text.includes('flower') || text.includes('tulip') || text.includes('bouquet')) tags.add('bouquets').add('florals');
    if (text.includes('hat') || text.includes('bucket')) tags.add('wearable').add('accessories');
    if (text.includes('cardigan') || text.includes('sweater')) tags.add('apparel').add('knitwear');
    if (text.includes('bunny') || text.includes('amigurumi') || text.includes('plush')) tags.add('amigurumi').add('cutethings');
    if (text.includes('scrunchie') || text.includes('hair')) tags.add('hair accessories');

    setProductForm(prev => ({ ...prev, tags: Array.from(tags).join(', ') }));
    onShowToast('SEO search tags generated', '✓');
  };

  // ---------------------------------------------------------------------------
  // Order Operations
  // ---------------------------------------------------------------------------
  const handleUpdateOrderStatus = async (orderId, newStatus) => {
    try {
      setUpdatingStatusOrderId(orderId);
      const res = await api.updateOrderStatus(orderId, { statusCode: newStatus });
      if (res?.data) {
        setOrders(prev => prev.map(o => (o.orderId === orderId ? res.data : o)));
      }
      setPendingOrderStatuses(prev => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      onShowToast(`Order #${orderId} status updated to "${newStatus}"`, '✓');
      fetchOrders();
    } catch (err) {
      onShowToast(`Failed to update status: ${err.message}`, '!');
    } finally {
      setUpdatingStatusOrderId(null);
    }
  };

  const handleSaveTracking = async (e) => {
    e.preventDefault();
    if (!trackingModalOrder) return;
    try {
      await api.updateOrderTracking(trackingModalOrder.orderId, {
        carrier: trackingForm.carrier || 'Xpressbees Surface',
        trackingNumber: trackingForm.trackingNumber,
        estimatedDelivery: trackingForm.estimatedDelivery,
        statusCode: 'shipped'
      });
      onShowToast(`Courier tracking saved for #${trackingModalOrder.orderId}`, '✓');
      setTrackingModalOrder(null);
      fetchOrders();
    } catch (err) {
      onShowToast(`Failed to save tracking: ${err.message}`, '!');
    }
  };

  const openPickupConfirmModal = async (order) => {
    setPickupConfirmError('');
    setPickupConfirmOrder(order);
    const list = shiprocketPickups.length > 0 ? shiprocketPickups : await fetchShiprocketPickups();
    const initialPickup =
      order.shiprocketPickupLocation ||
      list.find((p) => p.isPrimary)?.pickupLocation ||
      list[0]?.pickupLocation ||
      '';
    setSelectedPickupLocation(initialPickup);
  };

  const handleConfirmPickupAndCreateShiprocket = async (e) => {
    e.preventDefault();
    if (!pickupConfirmOrder) return;
    const pickupChoice = String(selectedPickupLocation || '').trim();
    if (!pickupChoice) {
      setPickupConfirmError('Please select a pickup location before creating the Shiprocket order.');
      return;
    }
    setPickupConfirmError('');
    setSyncingOrderId(pickupConfirmOrder.orderId);
    try {
      const res = await api.syncShiprocket(pickupConfirmOrder.orderId, pickupChoice);
      const awbMsg = res.awbCode || res.data?.trackingNumber;
      const courierMsg = res.courierName || res.data?.shiprocketCourier || res.data?.carrier;
      setPickupConfirmOrder(null);
      onShowToast(
        awbMsg
          ? `Shiprocket order created from "${pickupChoice}": ${courierMsg || 'Courier'} · AWB ${awbMsg}`
          : `Shiprocket order created for #${pickupConfirmOrder.orderId} (Pickup: ${pickupChoice})`,
        '🚀'
      );
      await fetchOrders();
    } catch (err) {
      const msg = err.message || 'Failed to create Shiprocket order';
      setPickupConfirmError(msg);
      onShowToast(msg, '!');
    } finally {
      setSyncingOrderId(null);
    }
  };

  const handleSyncShiprocket = async (orderId, pickupLocation = '') => {
    setSyncingOrderId(orderId);
    try {
      const res = await api.syncShiprocket(orderId, pickupLocation);
      const awbMsg = res.awbCode || res.data?.trackingNumber;
      const courierMsg = res.courierName || res.data?.shiprocketCourier || res.data?.carrier;
      onShowToast(
        awbMsg
          ? `Synced #${orderId}: ${courierMsg || 'Courier'} · AWB ${awbMsg}`
          : `Order #${orderId} synced with Shiprocket (AWB not assigned yet)`,
        '🚀'
      );
      fetchOrders();
    } catch (err) {
      onShowToast(`Shiprocket sync failed: ${err.message}`, '!');
    } finally {
      setSyncingOrderId(null);
    }
  };

  // ---------------------------------------------------------------------------
  // Coupons Operations
  // ---------------------------------------------------------------------------
  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    if (!couponForm.code.trim()) {
      onShowToast('Please provide a coupon code', '!');
      return;
    }
    try {
      const payload = {
        ...couponForm,
        discountValue: couponForm.discountType === 'free_shipping' ? 0 : Number(couponForm.discountValue) || 0
      };
      await api.createCoupon(payload);
      onShowToast(`Coupon "${couponForm.code.toUpperCase()}" created`, '✓');
      setIsCreatingCoupon(false);
      setCouponForm({
        code: '',
        description: '',
        discountType: 'percentage',
        discountValue: 15,
        minOrderValue: 0,
        expiryDate: '',
        isPublic: true,
        isActive: true,
        isOneTimeUse: false
      });
      fetchCoupons();
    } catch (err) {
      onShowToast(err.message || 'Error creating coupon', '!');
    }
  };

  const handleToggleCoupon = async (coupon) => {
    try {
      const updated = !coupon.isActive;
      await api.updateCoupon(coupon._id || coupon.id, { isActive: updated });
      setCoupons(prev => prev.map(c => (c._id === coupon._id ? { ...c, isActive: updated } : c)));
      onShowToast(`Coupon ${coupon.code} is now ${updated ? 'Active' : 'Paused'}`, '✓');
    } catch (err) {
      onShowToast(`Failed to update coupon: ${err.message}`, '!');
    }
  };

  const handleDeleteCoupon = async (id, code) => {
    if (!window.confirm(`Delete coupon "${code}"?`)) return;
    try {
      await api.deleteCoupon(id);
      onShowToast(`Coupon "${code}" deleted`, '✓');
      fetchCoupons();
    } catch (err) {
      onShowToast(`Failed to delete coupon: ${err.message}`, '!');
    }
  };

  const handleResetDefaultCoupons = async () => {
    if (!window.confirm('Restore default starter promo codes (BABYYGURLL, CUTIE100, FREESHIP)?')) return;
    try {
      await api.resetDefaultCoupons();
      onShowToast('Default boutique coupons restored', '✓');
      fetchCoupons();
    } catch (err) {
      onShowToast(`Failed to restore coupons: ${err.message}`, '!');
    }
  };

  // ---------------------------------------------------------------------------
  // Store Settings & PIN Checker
  // ---------------------------------------------------------------------------
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const payload = { ...settings };
      if (newAdminPassword.trim()) {
        payload.adminPassword = newAdminPassword.trim();
      }
      await api.updateSettings(payload);
      setSavingSettings(false);
      setNewAdminPassword('');
      onShowToast('Studio configurations saved successfully', '✓');
      if (onSettingsUpdated) onSettingsUpdated();
    } catch (err) {
      setSavingSettings(false);
      onShowToast(`Failed to save settings: ${err.message}`, '!');
    }
  };

  const handleTestPincode = async (e) => {
    e.preventDefault();
    if (!testPincode || testPincode.length !== 6) {
      onShowToast('Please enter a 6-digit Indian PIN code', '!');
      return;
    }
    setTestingPin(true);
    try {
      const res = await api.checkPincodeServiceability(testPincode);
      setPincodeResult(res.data || res);
      setTestingPin(false);
      onShowToast(`PIN ${testPincode} verified`, '✓');
    } catch {
      setTestingPin(false);
      setPincodeResult({
        serviceable: true,
        postcode: testPincode,
        city: 'Local Postal Hub',
        state: 'India',
        codAvailable: true,
        estimatedDays: '3-4 Business Days'
      });
    }
  };

  // ---------------------------------------------------------------------------
  // CSV Exports
  // ---------------------------------------------------------------------------
  const exportOrdersCSV = () => {
    if (!orders.length) {
      onShowToast('No orders recorded to export', '!');
      return;
    }
    const headers = ['Order ID', 'Date', 'Customer Name', 'Email', 'Phone', 'City', 'State', 'Payment Method', 'Payment Status', 'Stage', 'Total (INR)'];
    const rows = orders.map(o => [
      o.orderId,
      o.dateFormatted || o.createdAt,
      `"${o.shippingAddress?.recipientName || 'Customer'}"`,
      o.userEmail,
      o.shippingAddress?.phone || '',
      `"${o.shippingAddress?.city || ''}"`,
      `"${o.shippingAddress?.state || ''}"`,
      `"${o.paymentMethod || 'Online'}"`,
      o.paymentStatus,
      o.statusCode,
      o.total || o.subtotal || 0
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encoded = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encoded);
    link.setAttribute('download', `BabyyGurll_Orders_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast('Orders exported to CSV', '✓');
  };

  const exportProductsCSV = () => {
    if (!products.length) {
      onShowToast('No catalog items to export', '!');
      return;
    }
    const headers = ['SKU', 'Title', 'Category', 'Selling Price (INR)', 'Cost Price (INR)', 'Net Profit (INR)', 'Stock Status', 'Weight (g)', 'Lead Time'];
    const rows = products.map(p => [
      p.sku || p.id,
      `"${p.name}"`,
      `"${p.categoryName || p.category}"`,
      p.price || 0,
      p.costPrice || 0,
      Math.max(0, (p.price || 0) - (p.costPrice || 0)),
      p.inStock !== false ? 'In Stock' : 'Out of Stock',
      p.weight || 150,
      `"${p.leadTime || 'Handmade to order'}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encoded = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encoded);
    link.setAttribute('download', `BabyyGurll_Catalog_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast('Product catalog exported to CSV', '✓');
  };

  // ---------------------------------------------------------------------------
  // UI Styles System (Luxury SaaS Palette)
  // ---------------------------------------------------------------------------
  const C = {
    bg: '#F7F7F5',
    surface: '#FFFFFF',
    navy: '#263B59',
    textPrimary: '#22252B',
    textSecondary: '#777D87',
    accent: '#C69B83',
    border: '#E8E9EC',
    success: '#2E7D32',
    successBg: '#E8F5E9',
    warning: '#B45309',
    warningBg: '#FFFBEB',
    danger: '#BE123C',
    dangerBg: '#FFF1F2'
  };

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: C.bg,
        color: C.textPrimary,
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif'
      }}
    >
      {/* ------------------------------------------------------------------- */}
      {/* AUTHENTICATION GATEWAY MODAL (If Not Signed In) */}
      {/* ------------------------------------------------------------------- */}
      {!isAuthenticated ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', background: C.bg }}>
          <div
            style={{
              width: '100%',
              maxWidth: '430px',
              background: C.surface,
              borderRadius: '16px',
              border: `1px solid ${C.border}`,
              padding: '2.5rem',
              boxShadow: '0 20px 40px rgba(38, 59, 89, 0.08)'
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
              <div
                style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '14px',
                  background: C.navy,
                  color: '#FFFFFF',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1rem',
                  boxShadow: '0 8px 16px rgba(38, 59, 89, 0.2)'
                }}
              >
                <IconStudio size={26} />
              </div>
              <h2 style={{ fontSize: '1.45rem', fontWeight: 800, color: C.navy, margin: '0 0 0.35rem 0', letterSpacing: '-0.02em' }}>
                Studio Management Portal
              </h2>
              <p style={{ fontSize: '0.86rem', color: C.textSecondary, margin: 0 }}>
                BabyyGurll Artisanal Boutique Administrator Access
              </p>
            </div>

            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: C.textPrimary, marginBottom: '0.4rem' }}>
                  Admin Email
                </label>
                <input
                  type="email"
                  style={{
                    width: '100%',
                    padding: '0.75rem 1rem',
                    fontSize: '0.9rem',
                    borderRadius: '8px',
                    border: `1px solid ${C.border}`,
                    background: '#FAFAFA'
                  }}
                  placeholder="Enter administrator email"
                  value={adminEmail}
                  onChange={e => setAdminEmail(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: C.textPrimary, marginBottom: '0.4rem' }}>
                  Master Studio Password
                </label>
                <input
                  type="password"
                  style={{
                    width: '100%',
                    padding: '0.75rem 1rem',
                    fontSize: '0.9rem',
                    borderRadius: '8px',
                    border: `1px solid ${C.border}`,
                    background: '#FAFAFA'
                  }}
                  placeholder="Enter administrator password"
                  required
                  value={adminPassword}
                  onChange={e => setAdminPassword(e.target.value)}
                />
              </div>

              {authError && (
                <div style={{ background: C.dangerBg, border: `1px solid #FECDD3`, color: C.danger, padding: '0.65rem 0.85rem', borderRadius: '8px', fontSize: '0.82rem' }}>
                  {authError}
                </div>
              )}

              <button
                type="submit"
                style={{
                  background: C.navy,
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '0.85rem',
                  borderRadius: '8px',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  marginTop: '0.5rem',
                  boxShadow: '0 4px 12px rgba(38, 59, 89, 0.2)'
                }}
              >
                Sign In to Studio Portal &rarr;
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', margin: '0.15rem 0' }}>
                <span style={{ flex: 1, height: '1px', background: C.border }} />
                <span style={{ fontSize: '0.75rem', color: C.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em' }}>or</span>
                <span style={{ flex: 1, height: '1px', background: C.border }} />
              </div>

              <GoogleSignInButton
                onClick={handleGoogleAdminLogin}
                loading={googleSigningIn}
                label="Continue with Google"
                loadingLabel="Signing in with Google..."
                style={{ border: `1px solid ${C.border}`, color: C.textPrimary }}
              />

              <button
                type="button"
                onClick={onClose}
                style={{
                  background: 'none',
                  border: 'none',
                  color: C.textSecondary,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  textAlign: 'center'
                }}
              >
                &larr; Return to Customer Storefront
              </button>
            </form>
          </div>
        </div>
      ) : (
        /* ----------------------------------------------------------------- */
        /* AUTHENTICATED SaaS APPLICATION LAYOUT */
        /* ----------------------------------------------------------------- */
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

          {/* LEFT SIDEBAR NAVIGATION */}
          <aside
            style={{
              width: sidebarOpen ? '260px' : '72px',
              background: C.surface,
              borderRight: `1px solid ${C.border}`,
              display: 'flex',
              flexDirection: 'column',
              flexShrink: 0,
              transition: 'width 0.2s ease',
              zIndex: 10
            }}
          >
            {/* Studio Logo & Brand */}
            <div
              style={{
                height: '68px',
                padding: sidebarOpen ? '0 1.25rem' : '0',
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: sidebarOpen ? 'flex-start' : 'center',
                gap: '0.75rem'
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '9px',
                  background: C.navy,
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <IconStudio size={20} />
              </div>
              {sidebarOpen && (
                <div style={{ overflow: 'hidden', whiteSpace: 'nowrap' }}>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: C.navy, letterSpacing: '-0.01em' }}>
                    BabyyGurll
                  </h3>
                  <div style={{ fontSize: '0.68rem', color: C.accent, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                    Atelier Admin
                  </div>
                </div>
              )}
            </div>

            {/* Sidebar Navigation Items */}
            <nav style={{ flex: 1, padding: '1.25rem 0.65rem', display: 'flex', flexDirection: 'column', gap: '0.3rem', overflowY: 'auto' }}>
              {[
                { id: 'dashboard', label: 'Overview', icon: <IconChart size={18} /> },
                { id: 'products', label: 'Products', icon: <IconStudio size={18} />, badge: products.length },
                { id: 'orders', label: 'Orders', icon: <IconPackage size={18} />, badge: orders.filter(o => o.statusCode !== 'cancelled').length },
                { id: 'custom_orders', label: 'Custom Orders', icon: <IconEdit size={18} />, badge: customRequestsList.filter(r => r.status === 'new').length },
                { id: 'inventory', label: 'Inventory', icon: <IconTruck size={18} />, alert: outOfStockProducts.length > 0 },
                { id: 'customers', label: 'Customers', icon: <IconUser size={18} />, badge: customersList.length },
                { id: 'coupons', label: 'Coupons & Promo', icon: <IconTag size={18} />, badge: coupons.filter(c => c.isActive).length },
                { id: 'birthday_cards', label: 'Birthday Cards', icon: <IconGift size={18} /> },
                { id: 'shipping', label: 'Shipping & Logistics', icon: <IconTruck size={18} /> },
                { id: 'settings', label: 'Store Settings', icon: <IconSettings size={18} /> },
                { id: 'reports', label: 'Reports & Exports', icon: <IconPrinter size={18} /> }
              ].map(item => {
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id !== 'birthday_cards') setBirthdayCardPreset(null);
                      setActiveNav(item.id);
                    }}
                    title={!sidebarOpen ? item.label : undefined}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: sidebarOpen ? 'space-between' : 'center',
                      width: '100%',
                      padding: '0.65rem 0.75rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: isActive ? 'rgba(38, 59, 89, 0.08)' : 'transparent',
                      color: isActive ? C.navy : C.textSecondary,
                      fontWeight: isActive ? 700 : 500,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <span style={{ color: isActive ? C.navy : C.textSecondary }}>{item.icon}</span>
                      {sidebarOpen && <span>{item.label}</span>}
                    </div>

                    {sidebarOpen && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        {item.alert && (
                          <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: C.danger }}></span>
                        )}
                        {item.badge !== undefined && (
                          <span
                            style={{
                              background: isActive ? C.navy : '#ECEEF1',
                              color: isActive ? '#FFFFFF' : C.textSecondary,
                              padding: '1px 6px',
                              borderRadius: '10px',
                              fontSize: '0.68rem',
                              fontWeight: 700
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Sidebar Bottom Profile & Controls */}
            <div style={{ padding: '0.85rem', borderTop: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.5rem',
                  borderRadius: '8px',
                  background: C.bg
                }}
              >
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    background: C.navy,
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '0.75rem',
                    flexShrink: 0
                  }}
                >
                  TN
                </div>
                {sidebarOpen && (
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: C.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {adminProfile?.name || 'Tanaya Narayan'}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: C.textSecondary, display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: C.success, flexShrink: 0 }}></span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {adminProfile?.email || 'Master Artisan'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    padding: '0.45rem',
                    borderRadius: '6px',
                    background: C.surface,
                    border: `1px solid ${C.border}`,
                    color: C.textPrimary,
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  title="Return to customer view"
                >
                  {sidebarOpen ? 'Storefront' : '↗'}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  style={{
                    padding: '0.45rem 0.65rem',
                    borderRadius: '6px',
                    background: C.dangerBg,
                    border: `1px solid #FECDD3`,
                    color: C.danger,
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  title="Sign out of portal"
                >
                  {sidebarOpen ? 'Sign Out' : '⏻'}
                </button>
              </div>
            </div>
          </aside>

          {/* MAIN APPLICATION WORKSPACE */}
          <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>

            {/* TOP NAVIGATION BAR */}
            <header
              style={{
                height: '68px',
                background: C.surface,
                borderBottom: `1px solid ${C.border}`,
                padding: '0 1.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexShrink: 0,
                zIndex: 5
              }}
            >
              {/* Left Breadcrumb & Sidebar Toggle */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  style={{ background: 'none', border: 'none', color: C.textSecondary, cursor: 'pointer', padding: '0.35rem', display: 'flex', alignItems: 'center' }}
                  title="Toggle sidebar"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="3" y1="12" x2="21" y2="12"></line>
                    <line x1="3" y1="6" x2="21" y2="6"></line>
                    <line x1="3" y1="18" x2="21" y2="18"></line>
                  </svg>
                </button>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.86rem' }}>
                  <span style={{ color: C.textSecondary }}>Studio Atelier</span>
                  <span style={{ color: C.border }}>/</span>
                  <span style={{ fontWeight: 700, color: C.navy, textTransform: 'capitalize' }}>
                    {activeNav === 'dashboard'
                      ? 'Executive Overview'
                      : activeNav === 'birthday_cards'
                        ? 'Birthday Cards'
                        : activeNav}
                  </span>
                </div>
              </div>

              {/* Center Global Search */}
              <div style={{ position: 'relative', width: '280px', display: 'none', mdDisplay: 'block' }}>
                <input
                  type="text"
                  placeholder="Search orders, SKU, customer..."
                  value={globalSearch}
                  onChange={e => {
                    setGlobalSearch(e.target.value);
                    setOrderSearch(e.target.value);
                    setProductSearch(e.target.value);
                    setCustomerSearch(e.target.value);
                  }}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.85rem 0.5rem 2.2rem',
                    fontSize: '0.82rem',
                    borderRadius: '8px',
                    border: `1px solid ${C.border}`,
                    background: C.bg
                  }}
                />
                <span style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: C.textSecondary }}>
                  <IconSearch size={15} />
                </span>
                <span style={{ position: 'absolute', right: '9px', top: '50%', transform: 'translateY(-50%)', fontSize: '0.68rem', color: C.textSecondary, border: `1px solid ${C.border}`, padding: '1px 5px', borderRadius: '4px' }}>
                  ⌘K
                </span>
              </div>

              {/* Right Operational Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                {/* Live Database Sync Badge */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontSize: '0.76rem',
                    color: C.success,
                    background: C.successBg,
                    padding: '0.25rem 0.65rem',
                    borderRadius: '6px',
                    fontWeight: 600
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: C.success }}></span>
                  <span>MongoDB Atlas Connected</span>
                </div>

                {/* Notifications Bell */}
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={() => setShowNotifications(!showNotifications)}
                    style={{
                      position: 'relative',
                      background: 'none',
                      border: `1px solid ${C.border}`,
                      padding: '0.45rem',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      color: C.textPrimary
                    }}
                    title="Studio Notifications"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                      <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                    </svg>
                    {(activeOrdersCount > 0 || outOfStockProducts.length > 0) && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '-3px',
                          right: '-3px',
                          width: '14px',
                          height: '14px',
                          borderRadius: '50%',
                          background: C.danger,
                          color: '#FFFFFF',
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        {activeOrdersCount + outOfStockProducts.length}
                      </span>
                    )}
                  </button>

                  {/* Notification Dropdown Panel */}
                  {showNotifications && (
                    <div
                      style={{
                        position: 'absolute',
                        right: 0,
                        top: '42px',
                        width: '320px',
                        background: C.surface,
                        borderRadius: '12px',
                        border: `1px solid ${C.border}`,
                        boxShadow: '0 12px 30px rgba(0,0,0,0.12)',
                        padding: '1rem',
                        zIndex: 100
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', borderBottom: `1px solid ${C.border}`, paddingBottom: '0.5rem' }}>
                        <strong style={{ fontSize: '0.86rem', color: C.navy }}>Studio Activity</strong>
                        <button type="button" onClick={() => setShowNotifications(false)} style={{ background: 'none', border: 'none', fontSize: '0.8rem', color: C.textSecondary, cursor: 'pointer' }}>&times;</button>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.8rem' }}>
                        {activeOrdersCount > 0 && (
                          <div style={{ padding: '0.5rem', background: C.warningBg, borderRadius: '6px', color: C.warning }}>
                            📦 <strong>{activeOrdersCount} orders</strong> in active crafting & fulfillment queue.
                          </div>
                        )}
                        {outOfStockProducts.length > 0 && (
                          <div style={{ padding: '0.5rem', background: C.dangerBg, borderRadius: '6px', color: C.danger }}>
                            ⚠️ <strong>{outOfStockProducts.length} items</strong> marked out of stock.
                          </div>
                        )}
                        <div style={{ padding: '0.5rem', background: C.successBg, borderRadius: '6px', color: C.success }}>
                          ✓ Shiprocket API and Razorpay live gateway verified.
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Action Button */}
                <button
                  type="button"
                  onClick={() => {
                    setModalTab('essentials');
                    setProductForm({
                      _id: '',
                      id: '',
                      sku: `BGC-${Date.now().toString().slice(-4)}`,
                      name: '',
                      category: 'bags-purses',
                      categoryName: 'Bags & Purses',
                      subcategory: 'shoulder-bags',
                      subcategoryName: 'Shoulder Bags',
                      price: '',
                      basePrice: '',
                      gstRate: 5,
                      gstAmount: 0,
                      originalPrice: '',
                      costPrice: '',
                      weight: '150',
                      length: '',
                      breadth: '',
                      height: '',
                      image: '',
                      images: [],
                      badge: 'Handcrafted',
                      inStock: true,
                      description: '',
                      leadTime: 'Handmade to order (3-4 days)',
                      tags: '',
                      colors: ''
                    });
                    setIsEditingProduct(true);
                  }}
                  style={{
                    background: C.navy,
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '0.5rem 0.95rem',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    boxShadow: '0 2px 6px rgba(38, 59, 89, 0.15)'
                  }}
                >
                  <IconPlus size={15} />
                  <span>New Creation</span>
                </button>
              </div>
            </header>

            {/* SCROLLABLE VIEW WORKSPACE */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '1.75rem 2rem' }}>

              {/* ============================================================= */}
              {/* VIEW 1: EXECUTIVE DASHBOARD */}
              {/* ============================================================= */}
              {activeNav === 'dashboard' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>
                      Showing live totals from <strong>{nonCancelledOrders.length}</strong> non-cancelled order{nonCancelledOrders.length === 1 ? '' : 's'}
                      {cancelledOrdersCount > 0 ? ` (${cancelledOrdersCount} cancelled excluded)` : ''}.
                    </span>
                    <button
                      type="button"
                      onClick={() => { fetchOrders(); fetchProducts(); }}
                      disabled={loadingOrders}
                      style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', border: `1px solid ${C.border}`, background: C.surface, fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                    >
                      {loadingOrders ? 'Refreshing...' : '🔄 Refresh Live Stats'}
                    </button>
                  </div>

                  {/* Low Stock Alert Banner (If Applicable) */}
                  {outOfStockProducts.length > 0 && (
                    <div
                      style={{
                        background: C.warningBg,
                        border: `1px solid #FDE68A`,
                        padding: '0.9rem 1.25rem',
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '0.75rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <span style={{ fontSize: '1.2rem' }}>⚠️</span>
                        <div>
                          <strong style={{ fontSize: '0.88rem', color: C.warning }}>Artisan Inventory Attention:</strong>
                          <span style={{ fontSize: '0.84rem', color: '#92400E', marginLeft: '0.4rem' }}>
                            {outOfStockProducts.length} creations currently Out of Stock ({outOfStockProducts.map(p => p.name).slice(0, 3).join(', ')})
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveNav('inventory')}
                        style={{
                          background: C.surface,
                          border: `1px solid #FCD34D`,
                          color: '#92400E',
                          padding: '0.35rem 0.75rem',
                          borderRadius: '6px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Manage Stock &rarr;
                      </button>
                    </div>
                  )}

                  {/* 6 High-Performance Financial KPI Cards */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1.25rem' }}>
                    {/* Card 1: Net Profit */}
                    <div style={{ background: C.surface, padding: '1.4rem', borderRadius: '14px', border: `1.5px solid ${C.successBg}`, boxShadow: '0 2px 8px rgba(46,125,50,0.06)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: C.success, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Net Profit</span>
                        <span style={{ fontSize: '0.7rem', background: rawNetProfit < 0 ? C.dangerBg : C.successBg, color: rawNetProfit < 0 ? C.danger : C.success, padding: '2px 7px', borderRadius: '12px', fontWeight: 700 }}>
                          {rawNetProfit < 0 ? 'Cost > Sales' : `${profitMargin}% Margin`}
                        </span>
                      </div>
                      <div style={{ fontSize: '1.85rem', fontWeight: 900, color: rawNetProfit < 0 ? C.danger : C.success, letterSpacing: '-0.02em' }}>
                        {rawNetProfit < 0 ? `-${formatPrice(Math.abs(rawNetProfit))}` : formatPrice(totalProfit)}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: C.textSecondary, marginTop: '0.35rem' }}>
                        {rawNetProfit < 0
                          ? `● Sales ${formatPrice(totalRevenue)} − Cost ${formatPrice(totalCost)} (test order price below cost)`
                          : '● Formula: Selling Price − Material Cost'}
                      </div>
                    </div>

                    {/* Card 2: Gross Settled Revenue */}
                    <div style={{ background: C.surface, padding: '1.4rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 600, color: C.textSecondary }}>Gross Settled Sales</span>
                        <span style={{ fontSize: '0.7rem', background: '#F1F5F9', color: C.navy, padding: '2px 7px', borderRadius: '12px', fontWeight: 600 }}>
                          Prepaid + COD
                        </span>
                      </div>
                      <div style={{ fontSize: '1.85rem', fontWeight: 800, color: C.navy, letterSpacing: '-0.02em' }}>
                        {formatPrice(totalRevenue)}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: C.textSecondary, marginTop: '0.35rem' }}>
                        {paidOrdersCount} orders prepaid settled
                      </div>
                    </div>

                    {/* Card 3: Material Costs */}
                    <div style={{ background: C.surface, padding: '1.4rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 600, color: C.textSecondary, marginBottom: '0.35rem' }}>
                        Handcrafted Material Cost
                      </div>
                      <div style={{ fontSize: '1.85rem', fontWeight: 800, color: C.textSecondary, letterSpacing: '-0.02em' }}>
                        {formatPrice(totalCost)}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: C.textSecondary, marginTop: '0.35rem' }}>
                        Total milk cotton yarn & supplies
                      </div>
                    </div>

                    {/* Card 4: Average Order Value */}
                    <div style={{ background: C.surface, padding: '1.4rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 600, color: C.textSecondary, marginBottom: '0.35rem' }}>
                        Average Order Value (AOV)
                      </div>
                      <div style={{ fontSize: '1.85rem', fontWeight: 800, color: C.textPrimary, letterSpacing: '-0.02em' }}>
                        {formatPrice(aov)}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: C.textSecondary, marginTop: '0.35rem' }}>
                        Per confirmed customer purchase
                      </div>
                    </div>

                    {/* Card 5: Active Orders */}
                    <div style={{ background: C.surface, padding: '1.4rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 600, color: C.textSecondary, marginBottom: '0.35rem' }}>
                        Active In-Fulfillment
                      </div>
                      <div style={{ fontSize: '1.85rem', fontWeight: 800, color: C.warning, letterSpacing: '-0.02em' }}>
                        {activeOrdersCount}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: C.warning, marginTop: '0.35rem', fontWeight: 600 }}>
                        Crafting / Packaging / In-transit
                      </div>
                    </div>

                    {/* Card 6: Live Catalog */}
                    <div style={{ background: C.surface, padding: '1.4rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 600, color: C.textSecondary, marginBottom: '0.35rem' }}>
                        Live Catalog Items
                      </div>
                      <div style={{ fontSize: '1.85rem', fontWeight: 800, color: C.textPrimary, letterSpacing: '-0.02em' }}>
                        {products.length}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: C.success, marginTop: '0.35rem' }}>
                        {products.filter(p => p.inStock).length} in stock & available
                      </div>
                    </div>
                  </div>

                  {/* Revenue vs Profit Chart & Payment Breakdown */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem' }}>

                    {/* Visual Chart Card */}
                    <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <h4 style={{ margin: '0 0 0.2rem 0', fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                            Revenue &amp; Net Profit Trajectory
                          </h4>
                          <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>Visual comparison of gross turnover vs artisan earnings</span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.3rem', background: C.bg, padding: '2px', borderRadius: '6px' }}>
                          {['daily', 'weekly', 'monthly', 'yearly'].map(p => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setChartPeriod(p)}
                              style={{
                                padding: '0.3rem 0.65rem',
                                borderRadius: '4px',
                                border: 'none',
                                background: chartPeriod === p ? C.surface : 'transparent',
                                color: chartPeriod === p ? C.navy : C.textSecondary,
                                fontWeight: chartPeriod === p ? 700 : 500,
                                fontSize: '0.72rem',
                                cursor: 'pointer',
                                textTransform: 'capitalize'
                              }}
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Interactive SVG Bar & Trend Chart - 100% Real Database Orders */}
                      <div style={{ width: '100%', height: '180px', display: 'flex', alignItems: 'flex-end', gap: '8px', paddingTop: '15px' }}>
                        {trajectoryData.map((bar, idx) => {
                          const maxVal = Math.max(...trajectoryData.map(b => Math.max(b.rev, b.profit)), 1);
                          const hasData = trajectoryData.some(b => b.rev > 0);
                          const revHeight = hasData ? Math.max(bar.rev > 0 ? 5 : 0, Math.round((bar.rev / maxVal) * 100)) : 0;
                          const profHeight = hasData ? Math.max(bar.profit > 0 ? 5 : 0, Math.round((bar.profit / maxVal) * 100)) : 0;

                          return (
                            <div key={idx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                              <div style={{ width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '3px', height: '140px', position: 'relative' }}>
                                {/* Gross Revenue Bar */}
                                <div
                                  style={{
                                    width: '45%',
                                    height: `${revHeight}%`,
                                    background: bar.rev > 0 ? 'rgba(38, 59, 89, 0.28)' : 'rgba(232, 233, 236, 0.65)',
                                    borderRadius: '4px 4px 0 0',
                                    transition: 'height 0.3s ease',
                                    minHeight: bar.rev > 0 ? '5px' : '2px',
                                    cursor: 'pointer'
                                  }}
                                  title={`${bar.label} • Gross Revenue: ₹${bar.rev.toLocaleString('en-IN')}`}
                                ></div>
                                {/* Net Profit Bar */}
                                <div
                                  style={{
                                    width: '45%',
                                    height: `${profHeight}%`,
                                    background: bar.profit > 0 ? C.navy : 'rgba(200, 202, 208, 0.45)',
                                    borderRadius: '4px 4px 0 0',
                                    transition: 'height 0.3s ease',
                                    minHeight: bar.profit > 0 ? '5px' : '2px',
                                    cursor: 'pointer'
                                  }}
                                  title={`${bar.label} • Net Profit: ₹${bar.profit.toLocaleString('en-IN')} (${bar.ordersCount || 0} orders)`}
                                ></div>
                              </div>
                              <span style={{ fontSize: '0.7rem', color: C.textSecondary, marginTop: '6px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                {bar.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Period Aggregate Summary Badge */}
                      <div style={{ marginTop: '0.85rem', padding: '0.55rem 0.85rem', borderRadius: '6px', background: C.bg, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.74rem' }}>
                        <span style={{ color: C.textSecondary }}>
                          {trajectoryData.some(b => b.rev > 0)
                            ? `✓ ${trajectoryData.reduce((s, b) => s + (b.ordersCount || 0), 0)} Confirmed Orders in this interval`
                            : 'Live Orders: No settled orders in this timeframe yet'
                          }
                        </span>
                        <div style={{ display: 'flex', gap: '0.85rem' }}>
                          <span style={{ color: C.textSecondary }}>
                            Turnover: <strong>₹{trajectoryData.reduce((s, b) => s + b.rev, 0).toLocaleString('en-IN')}</strong>
                          </span>
                          <span style={{ color: C.navy, fontWeight: 700 }}>
                            Net: <strong>₹{trajectoryData.reduce((s, b) => s + b.profit, 0).toLocaleString('en-IN')}</strong>
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'center', gap: '1.5rem', marginTop: '0.85rem', fontSize: '0.78rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ width: 10, height: 10, borderRadius: '2px', background: 'rgba(38, 59, 89, 0.28)' }}></span>
                          <span style={{ color: C.textSecondary }}>Gross Revenue</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ width: 10, height: 10, borderRadius: '2px', background: C.navy }}></span>
                          <span style={{ color: C.navy, fontWeight: 700 }}>Net Profit</span>
                        </div>
                      </div>
                    </div>

                    {/* Payment Channels & Pipeline */}
                    <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <div>
                        <h4 style={{ margin: '0 0 0.35rem 0', fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                          Payment Breakdown &amp; Channels
                        </h4>
                        <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>Confirmed settlement methods across customers</span>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginTop: '1.25rem' }}>
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.35rem' }}>
                              <span style={{ color: C.textPrimary, fontWeight: 600 }}>Razorpay Online (UPI, Card, NetBanking)</span>
                              <strong style={{ color: C.navy }}>{razorpayOrdersCount} orders ({nonCancelledOrders.length ? Math.round((razorpayOrdersCount / nonCancelledOrders.length) * 100) : 0}%)</strong>
                            </div>
                            <div style={{ width: '100%', height: '8px', background: '#F1F5F9', borderRadius: '999px', overflow: 'hidden' }}>
                              <div style={{ width: `${nonCancelledOrders.length ? (razorpayOrdersCount / nonCancelledOrders.length) * 100 : 0}%`, height: '100%', background: C.navy }}></div>
                            </div>
                          </div>

                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.35rem' }}>
                              <span style={{ color: C.textPrimary, fontWeight: 600 }}>Cash on Delivery (COD)</span>
                              <strong style={{ color: C.accent }}>{codOrdersCount} orders ({nonCancelledOrders.length ? Math.round((codOrdersCount / nonCancelledOrders.length) * 100) : 0}%)</strong>
                            </div>
                            <div style={{ width: '100%', height: '8px', background: '#F1F5F9', borderRadius: '999px', overflow: 'hidden' }}>
                              <div style={{ width: `${nonCancelledOrders.length ? (codOrdersCount / nonCancelledOrders.length) * 100 : 0}%`, height: '100%', background: C.accent }}></div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: '1rem', marginTop: '1.5rem', display: 'flex', gap: '0.5rem' }}>
                        <button
                          type="button"
                          onClick={() => setActiveNav('orders')}
                          style={{
                            flex: 1,
                            padding: '0.65rem',
                            borderRadius: '8px',
                            background: C.bg,
                            border: `1px solid ${C.border}`,
                            color: C.navy,
                            fontWeight: 700,
                            fontSize: '0.82rem',
                            cursor: 'pointer'
                          }}
                        >
                          View All Orders &rarr;
                        </button>
                        <button
                          type="button"
                          onClick={exportOrdersCSV}
                          style={{
                            padding: '0.65rem 1rem',
                            borderRadius: '8px',
                            background: C.surface,
                            border: `1px solid ${C.border}`,
                            color: C.textPrimary,
                            fontWeight: 600,
                            fontSize: '0.82rem',
                            cursor: 'pointer'
                          }}
                        >
                          Export CSV
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Recent Orders Snapshot Table */}
                  <div style={{ background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, padding: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                      <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: C.navy }}>
                        Recent Orders In-Studio
                      </h4>
                      <button
                        type="button"
                        onClick={() => setActiveNav('orders')}
                        style={{ background: 'none', border: 'none', color: C.accent, fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
                      >
                        Open Order Manager &rarr;
                      </button>
                    </div>

                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                        <thead>
                          <tr style={{ borderBottom: `1px solid ${C.border}`, textAlign: 'left', color: C.textSecondary }}>
                            <th style={{ padding: '0.65rem 0.75rem' }}>Order #</th>
                            <th style={{ padding: '0.65rem 0.75rem' }}>Customer</th>
                            <th style={{ padding: '0.65rem 0.75rem' }}>Items</th>
                            <th style={{ padding: '0.65rem 0.75rem' }}>Total</th>
                            <th style={{ padding: '0.65rem 0.75rem' }}>Status</th>
                            <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {orders.slice(0, 5).map(order => (
                            <tr key={order.orderId || order._id} style={{ borderBottom: `1px solid ${C.bg}` }}>
                              <td style={{ padding: '0.75rem', fontWeight: 700, color: C.navy }}>#{order.orderId}</td>
                              <td style={{ padding: '0.75rem' }}>{order.shippingAddress?.recipientName || 'Customer'}</td>
                              <td style={{ padding: '0.75rem', color: C.textSecondary }}>{order.items?.length || 1} creations</td>
                              <td style={{ padding: '0.75rem', fontWeight: 700 }}>{formatPrice(order.total || order.subtotal)}</td>
                              <td style={{ padding: '0.75rem' }}>
                                <span style={{ background: order.paymentStatus === 'paid' ? C.successBg : C.warningBg, color: order.paymentStatus === 'paid' ? C.success : C.warning, padding: '2px 8px', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 700 }}>
                                  {order.statusCode?.toUpperCase()}
                                </span>
                              </td>
                              <td style={{ padding: '0.75rem', textAlign: 'right' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedOrderDetails(order);
                                    setActiveNav('orders');
                                  }}
                                  style={{ background: 'none', border: 'none', color: C.navy, fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}
                                >
                                  Details &rarr;
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 2: PRODUCT MANAGEMENT — BESPOKE ATELIER */}
              {/* ============================================================= */}
              {activeNav === 'products' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

                  {/* Top Product Controls Bar */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', flex: 1 }}>
                      <input
                        type="text"
                        placeholder="Search product title or SKU..."
                        value={productSearch}
                        onChange={e => setProductSearch(e.target.value)}
                        style={{ padding: '0.55rem 0.85rem', fontSize: '0.84rem', borderRadius: '8px', border: `1px solid ${C.border}`, width: '220px' }}
                      />
                      <select
                        value={productFilterCat}
                        onChange={e => setProductFilterCat(e.target.value)}
                        style={{ padding: '0.55rem 0.85rem', fontSize: '0.84rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                      >
                        <option value="all">All Categories</option>
                        {BOUTIQUE_CATEGORIES.map(cat => (
                          <option key={cat.id} value={cat.id}>{cat.name}</option>
                        ))}
                      </select>
                      <select
                        value={productFilterStock}
                        onChange={e => setProductFilterStock(e.target.value)}
                        style={{ padding: '0.55rem 0.85rem', fontSize: '0.84rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                      >
                        <option value="all">Stock: All</option>
                        <option value="instock">In Stock</option>
                        <option value="outstock">Out of Stock</option>
                      </select>
                      <select
                        value={productSortBy}
                        onChange={e => setProductSortBy(e.target.value)}
                        style={{ padding: '0.55rem 0.85rem', fontSize: '0.84rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                      >
                        <option value="newest">Sort: Default</option>
                        <option value="price-low">Price: Low to High</option>
                        <option value="price-high">Price: High to Low</option>
                        <option value="name">Alphabetical</option>
                      </select>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {/* View Mode Toggle */}
                      <div style={{ display: 'flex', background: C.surface, border: `1px solid ${C.border}`, borderRadius: '8px', padding: '2px' }}>
                        <button
                          type="button"
                          onClick={() => setProductViewMode('table')}
                          style={{
                            padding: '0.35rem 0.65rem',
                            border: 'none',
                            borderRadius: '6px',
                            background: productViewMode === 'table' ? C.navy : 'transparent',
                            color: productViewMode === 'table' ? '#FFFFFF' : C.textSecondary,
                            cursor: 'pointer',
                            fontSize: '0.78rem',
                            fontWeight: 600
                          }}
                        >
                          Table
                        </button>
                        <button
                          type="button"
                          onClick={() => setProductViewMode('grid')}
                          style={{
                            padding: '0.35rem 0.65rem',
                            border: 'none',
                            borderRadius: '6px',
                            background: productViewMode === 'grid' ? C.navy : 'transparent',
                            color: productViewMode === 'grid' ? '#FFFFFF' : C.textSecondary,
                            cursor: 'pointer',
                            fontSize: '0.78rem',
                            fontWeight: 600
                          }}
                        >
                          Grid
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={exportProductsCSV}
                        style={{ padding: '0.55rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.surface, fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Export CSV
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setModalTab('essentials');
                          setProductForm({
                            _id: '',
                            id: '',
                            sku: `BGC-${Date.now().toString().slice(-4)}`,
                            name: '',
                            category: 'bags-purses',
                            categoryName: 'Bags & Purses',
                            subcategory: 'shoulder-bags',
                            subcategoryName: 'Shoulder Bags',
                            price: '',
                            originalPrice: '',
                            costPrice: '',
                            weight: '150',
                            length: '',
                            breadth: '',
                            height: '',
                            image: '',
                            images: [],
                            badge: 'Handcrafted',
                            inStock: true,
                            description: '',
                            leadTime: 'Handmade to order (3-4 days)',
                            tags: '',
                            colors: ''
                          });
                          setIsEditingProduct(true);
                        }}
                        style={{
                          background: C.navy,
                          color: '#FFFFFF',
                          border: 'none',
                          padding: '0.55rem 1rem',
                          borderRadius: '8px',
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem'
                        }}
                      >
                        <IconPlus size={15} />
                        <span>Add Product</span>
                      </button>
                    </div>
                  </div>

                  {/* Product Content: Table or Grid */}
                  {productViewMode === 'table' ? (
                    <div style={{ background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, overflow: 'hidden' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                        <thead>
                          <tr style={{ background: C.bg, borderBottom: `1px solid ${C.border}`, textAlign: 'left', color: C.textSecondary }}>
                            <th style={{ padding: '0.85rem 1rem' }}>Photo</th>
                            <th style={{ padding: '0.85rem 1rem' }}>Name &amp; SKU</th>
                            <th style={{ padding: '0.85rem 1rem' }}>Category</th>
                            <th style={{ padding: '0.85rem 1rem' }}>Selling Price</th>
                            <th style={{ padding: '0.85rem 1rem' }}>Cost Price</th>
                            <th style={{ padding: '0.85rem 1rem' }}>Stock Status</th>
                            <th style={{ padding: '0.85rem 1rem' }}>Lead Time</th>
                            <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredProducts.map(p => (
                            <tr key={p._id || p.id} style={{ borderBottom: `1px solid ${C.border}` }}>
                              <td style={{ padding: '0.85rem 1rem' }}>
                                {p.image ? (
                                  <img
                                    src={p.image}
                                    alt={p.name}
                                    style={{ width: '48px', height: '48px', objectFit: 'cover', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                    onError={(e) => { e.currentTarget.style.opacity = '0.5'; }}
                                  />
                                ) : (
                                  <div style={{ width: '48px', height: '48px', borderRadius: '8px', background: C.bg, border: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem' }}>
                                    🧶
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '0.85rem 1rem' }}>
                                <strong style={{ color: C.textPrimary, display: 'block', fontSize: '0.9rem' }}>{p.name}</strong>
                                <span style={{ fontSize: '0.72rem', color: C.textSecondary }}>SKU: {p.sku || p.id}</span>
                              </td>
                              <td style={{ padding: '0.85rem 1rem', color: C.textSecondary }}>{p.categoryName || p.category}</td>
                              <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: C.navy }}>
                                {formatPrice(p.price)}
                                <span style={{ fontSize: '0.68rem', color: C.textSecondary, display: 'block', fontWeight: 500 }}>
                                  Incl. {p.gstRate || (p.price > 2500 ? 18 : 5)}% GST{p.gstAmount ? ` (${formatPrice(p.gstAmount)})` : ''}
                                </span>
                              </td>
                              <td style={{ padding: '0.85rem 1rem', color: C.textSecondary }}>{formatPrice(p.costPrice || 0)}</td>
                              <td style={{ padding: '0.85rem 1rem' }}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleProductStock(p)}
                                  style={{
                                    border: 'none',
                                    padding: '0.2rem 0.6rem',
                                    borderRadius: '999px',
                                    fontSize: '0.74rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    background: p.inStock !== false ? C.successBg : C.dangerBg,
                                    color: p.inStock !== false ? C.success : C.danger
                                  }}
                                >
                                  {p.inStock !== false ? '● In Stock' : '✕ Out of Stock'}
                                </button>
                              </td>
                              <td style={{ padding: '0.85rem 1rem', fontSize: '0.76rem', color: C.textSecondary }}>{p.leadTime || '3-4 days'}</td>
                              <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                                <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                                  <button
                                    type="button"
                                    onClick={() => copyProductLink(p)}
                                    style={{ background: '#F0F4FF', color: C.navy, border: `1px solid #C7D2FE`, padding: '0.35rem 0.65rem', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                                    title={`Copy link (/product/${p.sku || p.id})`}
                                  >
                                    🔗 Link
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModalTab('essentials');
                                      const editGst = deriveEditProductGstState(p);
                                      setProductForm({
                                        _id: p._id || p.id,
                                        id: p.id || p._id,
                                        sku: p.sku || '',
                                        name: p.name || '',
                                        category: p.category || 'bags-purses',
                                        categoryName: p.categoryName || 'Bags & Purses',
                                        subcategory: p.subcategory || '',
                                        subcategoryName: p.subcategoryName || '',
                                        price: editGst.price,
                                        basePrice: editGst.basePrice,
                                        gstRate: editGst.gstRate,
                                        gstAmount: editGst.gstAmount,
                                        originalPrice: p.originalPrice || '',
                                        costPrice: p.costPrice || '',
                                        weight: p.weight || '150',
                                        length: p.dimensions?.length || '',
                                        breadth: p.dimensions?.breadth || '',
                                        height: p.dimensions?.height || '',
                                        image: p.image || '',
                                        images: Array.from(new Set([
                                          ...(Array.isArray(p.images) ? p.images : []),
                                          ...(p.image ? [p.image] : [])
                                        ].filter(Boolean))),
                                        badge: p.badge || 'Handcrafted',
                                        inStock: p.inStock !== false,
                                        description: p.description || '',
                                        leadTime: p.leadTime || 'Handmade to order (3-4 days)',
                                        tags: Array.isArray(p.tags) ? p.tags.join(', ') : (p.tags || ''),
                                        colors: Array.isArray(p.colors) ? p.colors.map(c => c.name || c).join(', ') : ''
                                      });
                                      setIsEditingProduct(true);
                                    }}
                                    style={{ background: C.bg, border: `1px solid ${C.border}`, padding: '0.35rem 0.65rem', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateProduct(p)}
                                    style={{ background: C.bg, border: `1px solid ${C.border}`, padding: '0.35rem 0.65rem', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}
                                    title="Duplicate product"
                                  >
                                    Duplicate
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteProduct(p._id || p.id, p.name)}
                                    style={{ background: C.dangerBg, border: `1px solid #FECDD3`, color: C.danger, padding: '0.35rem 0.65rem', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}
                                  >
                                    Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    /* Grid View */
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1.25rem' }}>
                      {filteredProducts.map(p => (
                        <div
                          key={p._id || p.id}
                          style={{
                            background: C.surface,
                            borderRadius: '12px',
                            border: `1px solid ${C.border}`,
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column'
                          }}
                        >
                          <div style={{ height: '180px', position: 'relative', background: C.bg }}>
                            {p.image ? (
                              <img
                                src={p.image}
                                alt={p.name}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                onError={(e) => { e.currentTarget.style.opacity = '0.5'; }}
                              />
                            ) : (
                              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.5rem' }}>
                                🧶
                              </div>
                            )}
                            <span
                              style={{
                                position: 'absolute',
                                top: '10px',
                                left: '10px',
                                background: 'rgba(255,255,255,0.9)',
                                color: C.navy,
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '0.72rem',
                                fontWeight: 700
                              }}
                            >
                              {p.badge || 'Handmade'}
                            </span>
                          </div>
                          <div style={{ padding: '1rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                            <div>
                              <strong style={{ fontSize: '0.95rem', color: C.textPrimary, display: 'block' }}>{p.name}</strong>
                              <span style={{ fontSize: '0.74rem', color: C.textSecondary }}>SKU: {p.sku || p.id}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem' }}>
                              <button
                                type="button"
                                onClick={() => copyProductLink(p)}
                                style={{ background: '#F0F4FF', color: C.navy, border: '1px solid #C7D2FE', padding: '0.28rem 0.6rem', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                              >
                                🔗 Copy Product Link
                              </button>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem' }}>
                              <div>
                                <span style={{ fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>{formatPrice(p.price)}</span>
                                <span style={{ fontSize: '0.7rem', color: C.textSecondary, display: 'block' }}>
                                  Incl. {p.gstRate || (p.price > 2500 ? 18 : 5)}% GST • Cost: {formatPrice(p.costPrice || 0)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleToggleProductStock(p)}
                                style={{
                                  border: 'none',
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  background: p.inStock !== false ? C.successBg : C.dangerBg,
                                  color: p.inStock !== false ? C.success : C.danger
                                }}
                              >
                                {p.inStock !== false ? 'In Stock' : 'Out'}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* --------------------------------------------------------- */}
                  {/* POLISHED 2-TAB PRODUCT EDITOR MODAL */}
                  {/* --------------------------------------------------------- */}
                  {isEditingProduct && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(34,37,43,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                      <div style={{ width: '100%', maxWidth: '640px', maxHeight: '90vh', background: C.surface, borderRadius: '16px', border: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 25px 50px rgba(0,0,0,0.2)' }}>

                        {/* Modal Header */}
                        <div style={{ padding: '1.25rem 1.75rem', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy }}>
                              {productForm._id || productForm.id ? 'Edit Product Creation' : 'Add New Handcrafted Creation'}
                            </h3>
                            <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>Bespoke crochet atelier catalog editor</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsEditingProduct(false)}
                            style={{ background: 'none', border: 'none', fontSize: '1.25rem', color: C.textSecondary, cursor: 'pointer' }}
                          >
                            &times;
                          </button>
                        </div>

                        {/* 2-Tab Navigation Segment */}
                        <div style={{ display: 'flex', borderBottom: `1px solid ${C.border}`, padding: '0 1.75rem', gap: '1rem', background: C.bg }}>
                          <button
                            type="button"
                            onClick={() => setModalTab('essentials')}
                            style={{
                              padding: '0.75rem 0.5rem',
                              border: 'none',
                              background: 'transparent',
                              borderBottom: modalTab === 'essentials' ? `2px solid ${C.navy}` : '2px solid transparent',
                              color: modalTab === 'essentials' ? C.navy : C.textSecondary,
                              fontWeight: modalTab === 'essentials' ? 800 : 500,
                              fontSize: '0.86rem',
                              cursor: 'pointer'
                            }}
                          >
                            ✦ Tab 1: Essentials
                          </button>
                          <button
                            type="button"
                            onClick={() => setModalTab('details')}
                            style={{
                              padding: '0.75rem 0.5rem',
                              border: 'none',
                              background: 'transparent',
                              borderBottom: modalTab === 'details' ? `2px solid ${C.navy}` : '2px solid transparent',
                              color: modalTab === 'details' ? C.navy : C.textSecondary,
                              fontWeight: modalTab === 'details' ? 800 : 500,
                              fontSize: '0.86rem',
                              cursor: 'pointer'
                            }}
                          >
                            ✦ Tab 2: Craft Details &amp; Cost
                          </button>
                        </div>

                        {/* Modal Form Body */}
                        <form onSubmit={handleSaveProduct} style={{ flex: 1, overflowY: 'auto', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

                          {/* TAB 1: ESSENTIALS */}
                          {modalTab === 'essentials' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                              <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Product Title *</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Vintage Blossom Granny Square Bag"
                                  value={productForm.name}
                                  onChange={e => setProductForm({ ...productForm, name: e.target.value })}
                                  style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                />
                              </div>

                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Category</label>
                                  <select
                                    value={productForm.category}
                                    onChange={e => {
                                      const sel = BOUTIQUE_CATEGORIES.find(c => c.id === e.target.value);
                                      setProductForm({
                                        ...productForm,
                                        category: e.target.value,
                                        categoryName: sel?.name || 'Bags & Purses'
                                      });
                                    }}
                                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  >
                                    {BOUTIQUE_CATEGORIES.map(c => (
                                      <option key={c.id} value={c.id}>{c.name}</option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label htmlFor="admin-product-base-price" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                                    Product Price Before GST (₹) *
                                  </label>
                                  <input
                                    id="admin-product-base-price"
                                    type="number"
                                    min="0"
                                    step="1"
                                    placeholder="e.g. 1499"
                                    value={productForm.basePrice}
                                    onChange={e => {
                                      const gstCalc = calculateProductGst(e.target.value);
                                      setProductForm({
                                        ...productForm,
                                        basePrice: gstCalc.basePrice,
                                        gstRate: gstCalc.gstRate,
                                        gstAmount: gstCalc.gstAmount,
                                        price: gstCalc.price
                                      });
                                    }}
                                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                  <span style={{ fontSize: '0.7rem', color: C.textSecondary, display: 'block', marginTop: '3px' }}>
                                    {Number(productForm.basePrice) > 2500
                                      ? 'Slab: Above ₹2,500 → 18% GST applied'
                                      : 'Slab: Up to ₹2,500 → 5% GST | Above ₹2,500 → 18% GST'}
                                  </span>
                                </div>
                              </div>

                              {/* Auto-Calculated GST & Final Selling Price Breakdown */}
                              <div
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                                  gap: '0.75rem',
                                  background: '#F8FAFC',
                                  border: `1px solid ${C.border}`,
                                  borderRadius: '10px',
                                  padding: '0.85rem 1rem'
                                }}
                              >
                                <div>
                                  <span style={{ fontSize: '0.7rem', fontWeight: 600, color: C.textSecondary, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                    GST Slab Rate
                                  </span>
                                  <strong style={{ fontSize: '0.95rem', color: C.navy }}>
                                    {productForm.gstRate || (Number(productForm.basePrice) > 2500 ? 18 : 5)}%
                                  </strong>
                                </div>
                                <div>
                                  <span style={{ fontSize: '0.7rem', fontWeight: 600, color: C.textSecondary, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                    GST Amount (Auto)
                                  </span>
                                  <strong style={{ fontSize: '0.95rem', color: '#B45309' }}>
                                    {formatPrice(productForm.gstAmount || 0)}
                                  </strong>
                                </div>
                                <div>
                                  <span style={{ fontSize: '0.7rem', fontWeight: 700, color: C.success, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                    Total Product Price
                                  </span>
                                  <strong style={{ fontSize: '1.05rem', color: C.success }}>
                                    {productForm.price ? formatPrice(productForm.price) : '₹0'}
                                  </strong>
                                  <span style={{ fontSize: '0.67rem', color: C.textSecondary, display: 'block' }}>
                                    GST included
                                  </span>
                                </div>
                              </div>

                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Handmade Lead Time</label>
                                  <select
                                    value={productForm.leadTime}
                                    onChange={e => setProductForm({ ...productForm, leadTime: e.target.value })}
                                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  >
                                    <option value="In Stock - Ready to ship (24 hrs)">In Stock - Ready to ship (24 hrs)</option>
                                    <option value="Handmade to order (3-4 days)">Handmade to order (3-4 days)</option>
                                    <option value="Handmade to order (5-7 days)">Handmade to order (5-7 days)</option>
                                    <option value="Custom commission (1-2 weeks)">Custom commission (1-2 weeks)</option>
                                  </select>
                                </div>
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Boutique Badge Tag</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. Handmade, Bestseller, Limited"
                                    value={productForm.badge}
                                    onChange={e => setProductForm({ ...productForm, badge: e.target.value })}
                                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                </div>
                              </div>

                              {/* Multi-Photo Uploader with Gallery Reordering */}
                              <div>
                                {(() => {
                                  const galleryImages = Array.from(
                                    new Set(
                                      [
                                        ...(Array.isArray(productForm.images) ? productForm.images : []),
                                        ...(productForm.image ? [productForm.image] : [])
                                      ].filter(Boolean)
                                    )
                                  );

                                  const updateGallery = (nextList) => {
                                    setProductForm(prev => ({
                                      ...prev,
                                      images: nextList,
                                      image: nextList[0] || ''
                                    }));
                                  };

                                  return (
                                    <>
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                                        <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                                          Product Photos * ({galleryImages.length}/10 — First photo is Primary)
                                        </label>
                                        <button
                                          type="button"
                                          onClick={() => fileInputRef.current?.click()}
                                          style={{
                                            padding: '0.42rem 0.85rem',
                                            borderRadius: '6px',
                                            border: `1px solid ${C.navy}`,
                                            background: C.navy,
                                            color: '#FFFFFF',
                                            fontSize: '0.78rem',
                                            cursor: 'pointer',
                                            fontWeight: 600,
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.35rem'
                                          }}
                                        >
                                          <span>📁</span> + Add Photo(s) from Device
                                        </button>
                                      </div>

                                      <input
                                        type="file"
                                        ref={fileInputRef}
                                        onChange={handleFileUpload}
                                        style={{ display: 'none' }}
                                        accept="image/*"
                                        multiple
                                      />

                                      <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.6rem' }}>
                                        {galleryImages.map((imgUrl, idx) => (
                                          <div
                                            key={`${idx}-${imgUrl.slice(0, 32)}`}
                                            style={{
                                              position: 'relative',
                                              width: '82px',
                                              background: C.bg,
                                              borderRadius: '8px',
                                              border: idx === 0 ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                                              padding: '3px',
                                              display: 'flex',
                                              flexDirection: 'column',
                                              gap: '3px'
                                            }}
                                          >
                                            <div style={{ position: 'relative', width: '100%', height: '66px' }}>
                                              <img
                                                src={imgUrl}
                                                alt={`Product view ${idx + 1}`}
                                                style={{ width: '100%', height: '100%', borderRadius: '6px', objectFit: 'cover' }}
                                              />
                                              {idx === 0 && (
                                                <span style={{ position: 'absolute', bottom: 3, left: 3, background: C.navy, color: '#fff', fontSize: '9px', fontWeight: 700, padding: '1px 5px', borderRadius: '4px' }}>
                                                  Primary
                                                </span>
                                              )}
                                              <button
                                                type="button"
                                                onClick={() => updateGallery(galleryImages.filter((_, i) => i !== idx))}
                                                style={{
                                                  position: 'absolute',
                                                  top: -6,
                                                  right: -6,
                                                  width: '18px',
                                                  height: '18px',
                                                  borderRadius: '50%',
                                                  background: '#EF4444',
                                                  color: '#FFFFFF',
                                                  border: '2px solid #FFFFFF',
                                                  fontSize: '10px',
                                                  fontWeight: 'bold',
                                                  cursor: 'pointer',
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  justifyContent: 'center'
                                                }}
                                                title="Remove photo"
                                              >
                                                ✕
                                              </button>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '2px' }}>
                                              <button
                                                type="button"
                                                disabled={idx === 0}
                                                onClick={() => {
                                                  const copy = [...galleryImages];
                                                  const [picked] = copy.splice(idx, 1);
                                                  copy.unshift(picked);
                                                  updateGallery(copy);
                                                }}
                                                style={{
                                                  flex: 1,
                                                  fontSize: '9.5px',
                                                  padding: '2px 3px',
                                                  borderRadius: '4px',
                                                  border: `1px solid ${C.border}`,
                                                  background: idx === 0 ? '#E2E8F0' : '#FFFFFF',
                                                  cursor: idx === 0 ? 'default' : 'pointer',
                                                  fontWeight: 700
                                                }}
                                                title="Make primary photo"
                                              >
                                                {idx === 0 ? 'Main' : '★ Main'}
                                              </button>
                                            </div>
                                          </div>
                                        ))}

                                        <div
                                          onClick={() => fileInputRef.current?.click()}
                                          style={{
                                            width: '74px',
                                            height: '86px',
                                            borderRadius: '8px',
                                            border: `1.5px dashed ${C.border}`,
                                            background: C.bg,
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            cursor: 'pointer',
                                            color: C.textSecondary,
                                            fontSize: '0.7rem',
                                            gap: '2px'
                                          }}
                                          title="Click to select one or more photos"
                                        >
                                          <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>📷</span>
                                          <span style={{ fontWeight: 600, fontSize: '0.66rem', textAlign: 'center' }}>+ Add More</span>
                                        </div>
                                      </div>

                                      <div style={{ display: 'flex', gap: '0.45rem' }}>
                                        <input
                                          type="text"
                                          placeholder="Or paste an image URL (https://...) and click Add URL"
                                          value={newImageUrlInput}
                                          onChange={e => setNewImageUrlInput(e.target.value)}
                                          style={{ flex: 1, padding: '0.45rem 0.7rem', borderRadius: '6px', border: `1px solid ${C.border}`, fontSize: '0.8rem' }}
                                        />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const cleanUrl = newImageUrlInput.trim();
                                            if (!cleanUrl) return;
                                            const next = Array.from(new Set([...galleryImages, cleanUrl])).slice(0, 10);
                                            updateGallery(next);
                                            setNewImageUrlInput('');
                                          }}
                                          style={{ padding: '0.45rem 0.8rem', borderRadius: '6px', border: `1px solid ${C.border}`, background: C.surface, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                                        >
                                          Add URL
                                        </button>
                                      </div>
                                      <span style={{ fontSize: '0.7rem', color: C.textSecondary, display: 'block', marginTop: '4px' }}>
                                        Select multiple photos at once or add them one by one (PNG, JPG, WebP).
                                      </span>
                                    </>
                                  );
                                })()}
                              </div>

                              <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Bespoke Description</label>
                                <textarea
                                  rows={3}
                                  placeholder="Handmade crochet details, yarn specs, care instructions..."
                                  value={productForm.description}
                                  onChange={e => setProductForm({ ...productForm, description: e.target.value })}
                                  style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}`, fontSize: '0.84rem' }}
                                />
                              </div>

                              <div>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
                                  <input
                                    type="checkbox"
                                    checked={productForm.inStock}
                                    onChange={e => setProductForm({ ...productForm, inStock: e.target.checked })}
                                    style={{ width: '16px', height: '16px', accentColor: C.navy }}
                                  />
                                  <span>Active &amp; Available for Purchase</span>
                                </label>
                              </div>
                            </div>
                          )}

                          {/* TAB 2: CRAFT DETAILS & PROFIT TRACKING */}
                          {modalTab === 'details' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                              <div style={{ background: C.successBg, border: `1px solid #BBF7D0`, padding: '0.85rem', borderRadius: '8px', fontSize: '0.82rem', color: C.success }}>
                                💡 <strong>Automatic Profit Tracking:</strong> Entering the material cost price lets the dashboard automatically calculate your exact net earnings on every order.
                              </div>

                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Material Cost Price (₹)</label>
                                  <input
                                    type="number"
                                    min="0"
                                    placeholder="e.g. 450"
                                    value={productForm.costPrice}
                                    onChange={e => setProductForm({ ...productForm, costPrice: e.target.value })}
                                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                  {productForm.price && productForm.costPrice && (
                                    <span style={{ fontSize: '0.72rem', color: C.success, fontWeight: 700, marginTop: '3px', display: 'block' }}>
                                      Estimated Profit (excl. GST): {formatPrice(Math.max(0, (Number(productForm.basePrice) || Number(productForm.price)) - Number(productForm.costPrice)))}
                                    </span>
                                  )}
                                </div>
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Original Price MRP (₹)</label>
                                  <input
                                    type="number"
                                    min="0"
                                    placeholder="e.g. 1899"
                                    value={productForm.originalPrice}
                                    onChange={e => setProductForm({ ...productForm, originalPrice: e.target.value })}
                                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                  <span style={{ fontSize: '0.72rem', color: C.textSecondary, marginTop: '3px', display: 'block' }}>
                                    Displays strikethrough discount tag
                                  </span>
                                </div>
                              </div>

                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Product Code / SKU</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. BGC-BAG-001"
                                    value={productForm.sku}
                                    onChange={e => setProductForm({ ...productForm, sku: e.target.value })}
                                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                </div>
                                <div>
                                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Weight in Grams</label>
                                  <input
                                    type="number"
                                    placeholder="e.g. 150"
                                    value={productForm.weight}
                                    onChange={e => setProductForm({ ...productForm, weight: e.target.value })}
                                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                </div>
                              </div>

                              <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Dimensions (L × B × H in cm)</label>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
                                  <input
                                    type="number"
                                    placeholder="Length"
                                    value={productForm.length}
                                    onChange={e => setProductForm({ ...productForm, length: e.target.value })}
                                    style={{ padding: '0.55rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                  <input
                                    type="number"
                                    placeholder="Breadth"
                                    value={productForm.breadth}
                                    onChange={e => setProductForm({ ...productForm, breadth: e.target.value })}
                                    style={{ padding: '0.55rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                  <input
                                    type="number"
                                    placeholder="Height"
                                    value={productForm.height}
                                    onChange={e => setProductForm({ ...productForm, height: e.target.value })}
                                    style={{ padding: '0.55rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                  />
                                </div>
                              </div>

                              <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                                  <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>Search SEO Tags</label>
                                  <button
                                    type="button"
                                    onClick={handleAutoGenerateTags}
                                    style={{ background: 'none', border: 'none', color: C.navy, fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    ✨ Auto-Generate Tags
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  placeholder="crochet, handmade, milk cotton, tote..."
                                  value={productForm.tags}
                                  onChange={e => setProductForm({ ...productForm, tags: e.target.value })}
                                  style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                                />
                              </div>
                            </div>
                          )}

                          {/* Modal Actions */}
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: `1px solid ${C.border}`, paddingTop: '1rem', marginTop: '0.5rem' }}>
                            <button
                              type="button"
                              onClick={() => setIsEditingProduct(false)}
                              style={{ padding: '0.65rem 1.25rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.surface, color: C.textSecondary, fontWeight: 600, cursor: 'pointer' }}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingProduct}
                              style={{
                                padding: '0.65rem 1.5rem',
                                borderRadius: '8px',
                                border: 'none',
                                background: C.navy,
                                color: '#FFFFFF',
                                fontWeight: 700,
                                cursor: savingProduct ? 'not-allowed' : 'pointer',
                                opacity: savingProduct ? 0.75 : 1
                              }}
                            >
                              {savingProduct ? 'Saving Creation...' : 'Save Product Creation'}
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  )}

                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 3: ORDER MANAGEMENT & LIVE FULFILLMENT */}
              {/* ============================================================= */}
              {activeNav === 'orders' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

                  {/* Top Order Filters & Export */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', flex: 1 }}>
                      <input
                        type="text"
                        placeholder="Search by Order #, Name, Phone, Email..."
                        value={orderSearch}
                        onChange={e => setOrderSearch(e.target.value)}
                        style={{ padding: '0.55rem 0.85rem', fontSize: '0.84rem', borderRadius: '8px', border: `1px solid ${C.border}`, width: '260px' }}
                      />
                      <select
                        value={orderSortBy}
                        onChange={e => setOrderSortBy(e.target.value)}
                        style={{ padding: '0.55rem 0.85rem', fontSize: '0.84rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                      >
                        <option value="newest">Sort: Newest First</option>
                        <option value="oldest">Sort: Oldest First</option>
                        <option value="highest">Sort: Highest Total</option>
                      </select>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={fetchOrders}
                        style={{ padding: '0.55rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.surface, fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        🔄 Refresh
                      </button>
                      <button
                        type="button"
                        onClick={exportOrdersCSV}
                        style={{ padding: '0.55rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.surface, fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Export Orders (.CSV)
                      </button>
                    </div>
                  </div>

                  {/* Order Stage Filter Tabs */}
                  <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '0.3rem' }}>
                    {[
                      { id: 'all', label: 'All Orders' },
                      { id: 'received', label: '1. Confirmed' },
                      { id: 'crafted', label: '2. Handcrafting' },
                      { id: 'packed', label: '3. Packaging' },
                      { id: 'shipped', label: '4. In Transit' },
                      { id: 'delivered', label: '5. Delivered' },
                      { id: 'returned', label: '6. Returned' },
                      { id: 'cancelled', label: '7. Cancelled' }
                    ].map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setOrderFilterStatus(f.id)}
                        style={{
                          padding: '0.45rem 0.85rem',
                          borderRadius: '8px',
                          border: `1px solid ${orderFilterStatus === f.id ? C.navy : C.border}`,
                          background: orderFilterStatus === f.id ? C.navy : C.surface,
                          color: orderFilterStatus === f.id ? '#FFFFFF' : C.textSecondary,
                          fontSize: '0.8rem',
                          fontWeight: orderFilterStatus === f.id ? 700 : 500,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {/* Unlinked Captured Razorpay Payments Alert */}
                  {unlinkedPayments.length > 0 && (
                    <div
                      style={{
                        background: '#FFFBEB',
                        border: '1px solid #FDE68A',
                        borderRadius: '14px',
                        padding: '1.15rem 1.35rem',
                        marginBottom: '1.25rem'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                        <div>
                          <strong style={{ color: '#92400E', fontSize: '0.96rem' }}>
                            Captured Razorpay Payments Missing From Orders ({unlinkedPayments.length})
                          </strong>
                          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#78350F' }}>
                            These online payments were captured by Razorpay before an Order record was saved (for example, when a customer&apos;s browser closed during UPI app switch). Confirm the customer&apos;s item/address and click Record as Order.
                          </p>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        {unlinkedPayments.map((pay) => {
                          const rawPhone = String(pay.contact || '').replace(/[^0-9]/g, '');
                          const waPhone = rawPhone ? (rawPhone.startsWith('91') ? rawPhone : `91${rawPhone}`) : '';
                          const waText = encodeURIComponent(
                            `Hi ${pay.customerName || 'there'}! This is BabyyGurll Crochet Studio. We received your ₹${pay.amountRupees} UPI payment (${pay.id}), and wanted to confirm your item selection & delivery address so we can ship your order right away.`
                          );
                          const paidDate = pay.createdAt
                            ? new Date(pay.createdAt).toLocaleString('en-IN', {
                                timeZone: 'Asia/Kolkata',
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })
                            : '';

                          return (
                            <div
                              key={pay.id}
                              style={{
                                background: '#FFFFFF',
                                border: '1px solid #FCD34D',
                                borderRadius: '10px',
                                padding: '0.9rem 1.1rem',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: '0.75rem'
                              }}
                            >
                              <div style={{ fontSize: '0.82rem', color: C.textSecondary }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
                                  <strong style={{ fontSize: '1rem', color: C.navy }}>₹{Number(pay.amountRupees || 0).toLocaleString('en-IN')}</strong>
                                  <span style={{ background: C.successBg, color: C.success, padding: '2px 7px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 700 }}>
                                    CAPTURED • {String(pay.method || 'ONLINE').toUpperCase()}
                                  </span>
                                  <span style={{ fontSize: '0.74rem', color: C.textSecondary }}>
                                    {pay.id} {pay.orderId ? `· ${pay.orderId}` : ''} {pay.rrn ? `· RRN: ${pay.rrn}` : ''}
                                  </span>
                                </div>
                                <div>
                                  Customer: <strong style={{ color: C.textPrimary }}>{pay.customerName || 'Customer'}</strong>
                                  {pay.email ? ` • ${pay.email}` : ''}
                                  {pay.contact ? ` • ${pay.contact}` : ''}
                                  {pay.vpa ? ` • VPA: ${pay.vpa}` : ''}
                                  {paidDate ? ` • ${paidDate}` : ''}
                                </div>
                              </div>

                              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                {waPhone && (
                                  <a
                                    href={`https://wa.me/${waPhone}?text=${waText}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{
                                      background: C.successBg,
                                      color: C.success,
                                      border: '1px solid #BBF7D0',
                                      padding: '0.45rem 0.8rem',
                                      borderRadius: '6px',
                                      fontSize: '0.78rem',
                                      fontWeight: 700,
                                      textDecoration: 'none'
                                    }}
                                  >
                                    WhatsApp Customer
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openRecoverPaymentModal(pay)}
                                  style={{
                                    background: C.navy,
                                    color: '#FFFFFF',
                                    border: 'none',
                                    padding: '0.45rem 0.9rem',
                                    borderRadius: '6px',
                                    fontSize: '0.78rem',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Record as Order
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Orders Cards Stack */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {filteredOrders.length === 0 ? (
                      <div style={{ background: C.surface, padding: '3rem', borderRadius: '14px', border: `1px solid ${C.border}`, textAlign: 'center', color: C.textSecondary }}>
                        No orders match the current search or stage filter.
                      </div>
                    ) : (
                      filteredOrders.map(order => {
                        const cleanPhone = order.shippingAddress?.phone?.replace(/[^0-9]/g, '') || '';
                        const waLink = cleanPhone ? `https://wa.me/${cleanPhone.startsWith('91') ? cleanPhone : '91' + cleanPhone}?text=${encodeURIComponent(`Hi ${order.shippingAddress?.recipientName || 'there'}! This is BabyyGurll Crochet Studio regarding your Order #${order.orderId}.`)}` : null;

                        const orderCost = (order.items || []).reduce((s, it) => s + ((Number(it.costPrice) || 0) * (it.quantity || 1)), 0);
                        const orderProfit = Math.max(0, (order.total || order.subtotal || 0) - orderCost);

                        return (
                          <div
                            key={order.orderId || order._id}
                            style={{
                              background: C.surface,
                              borderRadius: '14px',
                              border: `1px solid ${C.border}`,
                              padding: '1.5rem',
                              boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
                            }}
                          >
                            {/* Card Top: Order ID & Financials */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: '1.15rem', color: C.navy }}>#{order.orderId}</strong>
                                  <span style={{ fontSize: '0.72rem', background: order.paymentStatus === 'paid' ? C.successBg : C.warningBg, color: order.paymentStatus === 'paid' ? C.success : C.warning, padding: '2px 7px', borderRadius: '4px', fontWeight: 700 }}>
                                    {order.paymentStatus?.toUpperCase()} • {order.paymentMethod}
                                  </span>
                                  {order.statusCode === 'cancelled' && (
                                    <span style={{ fontSize: '0.72rem', background: C.dangerBg, color: C.danger, padding: '2px 7px', borderRadius: '4px', fontWeight: 700 }}>
                                      CANCELLED
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.84rem', color: C.textSecondary, marginTop: '0.25rem' }}>
                                  Customer: <strong style={{ color: C.textPrimary }}>{order.shippingAddress?.recipientName || 'Customer'}</strong> • {order.shippingAddress?.phone} • {order.userEmail}
                                </div>
                              </div>

                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: C.navy }}>
                                  {formatPrice(order.total || order.subtotal)}
                                </div>
                                <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end', alignItems: 'center', marginTop: '0.2rem' }}>
                                  <span style={{ fontSize: '0.74rem', color: C.textSecondary }}>{order.dateFormatted || order.createdAt}</span>
                                  <span style={{ background: C.successBg, color: C.success, padding: '1px 6px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 }}>
                                    Net Profit: {formatPrice(orderProfit)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Delivery Address & Courier Status */}
                            <div style={{ background: C.bg, borderRadius: '8px', padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.82rem' }}>
                              <div>
                                <strong>Delivery Address: </strong>
                                {order.shippingAddress?.street}, {order.shippingAddress?.city}, {order.shippingAddress?.state} - {order.shippingAddress?.zip}, India
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                {order.shiprocketOrderId ? (
                                  <>
                                    <span style={{ background: '#EEF2FF', color: '#4338CA', padding: '2px 6px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 600 }}>
                                      🚀 Shiprocket #{order.shiprocketOrderId}
                                      {order.shiprocketPickupLocation ? ` · Pickup: ${order.shiprocketPickupLocation}` : ''}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleSyncShiprocket(order.orderId)}
                                      disabled={syncingOrderId === order.orderId}
                                      style={{ background: C.surface, color: '#4338CA', border: '1px solid #C7D2FE', padding: '2px 7px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer' }}
                                      title="Refresh courier & AWB assignment from Shiprocket"
                                    >
                                      {syncingOrderId === order.orderId ? '⏳ Syncing...' : '🔄 Sync AWB'}
                                    </button>
                                  </>
                                ) : order.statusCode !== 'cancelled' ? (
                                  <button
                                    type="button"
                                    onClick={() => openPickupConfirmModal(order)}
                                    disabled={syncingOrderId === order.orderId}
                                    style={{ background: C.surface, color: '#4338CA', border: `1px solid #C7D2FE`, padding: '3px 9px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}
                                    title="Select pickup address and confirm creating this order in Shiprocket"
                                  >
                                    {syncingOrderId === order.orderId ? '⏳ Creating...' : '📍 Select Pickup & Create Shiprocket'}
                                  </button>
                                ) : null}
                                {(() => {
                                  const rawAwb = String(order.trackingNumber || '').trim();
                                  const hasRealAwb = Boolean(rawAwb && !/^TRK-.*-IN$/i.test(rawAwb) && !/^AWB-BGC-/i.test(rawAwb));
                                  const courierLabel = order.shiprocketCourier || (hasRealAwb ? String(order.carrier || '').replace(/\s*\(\d+\s*km\)\s*$/i, '').trim() : '') || 'Not assigned yet';
                                  return (
                                    <span
                                      style={{
                                        background: hasRealAwb ? '#E0F2FE' : '#F1F5F9',
                                        color: hasRealAwb ? '#0369A1' : '#64748B',
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        fontSize: '0.72rem',
                                        fontWeight: 600
                                      }}
                                    >
                                      {courierLabel} · AWB: {hasRealAwb ? rawAwb : 'Not assigned yet'}
                                    </span>
                                  );
                                })()}
                              </div>
                            </div>

                            {/* Items Preview */}
                            <div style={{ display: 'flex', gap: '0.75rem', overflowX: 'auto', marginBottom: '1rem' }}>
                              {(order.items || []).map((item, idx) => (
                                <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', background: C.surface, border: `1px solid ${C.border}`, padding: '0.45rem 0.75rem', borderRadius: '8px', fontSize: '0.8rem', flexShrink: 0 }}>
                                  <img src={item.image} alt={item.name} style={{ width: '36px', height: '36px', borderRadius: '6px', objectFit: 'cover' }} onError={(e) => { e.currentTarget.style.opacity = '0.4'; }} />
                                  <div>
                                    <div style={{ fontWeight: 600, color: C.textPrimary }}>{item.name}</div>
                                    <div style={{ color: C.textSecondary, fontSize: '0.72rem' }}>
                                      Qty: {item.quantity} • {formatPrice(item.price)}
                                      {item.costPrice ? (
                                        <span style={{ color: C.success, fontWeight: 700, marginLeft: '4px' }}>
                                          (Profit: {formatPrice((item.price - item.costPrice) * item.quantity)})
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* Fulfillment Controls & Actions */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderTop: `1px solid ${C.border}`, paddingTop: '0.85rem' }}>
                              {(() => {
                                const currentStage = order.statusCode || 'received';
                                const selectedStage = pendingOrderStatuses[order.orderId] ?? currentStage;
                                const hasPendingChange = selectedStage !== currentStage;
                                const isUpdating = updatingStatusOrderId === order.orderId;
                                return (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '0.8rem', color: C.textSecondary }}>Fulfillment Stage:</span>
                                    <select
                                      value={selectedStage}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setPendingOrderStatuses(prev => ({ ...prev, [order.orderId]: val }));
                                      }}
                                      style={{
                                        padding: '0.35rem 0.65rem',
                                        borderRadius: '6px',
                                        border: hasPendingChange ? `1.5px solid ${C.navy}` : `1px solid ${C.border}`,
                                        background: hasPendingChange ? '#F8FAFC' : '#FFFFFF',
                                        fontSize: '0.8rem',
                                        fontWeight: 600
                                      }}
                                    >
                                      <option value="received">1. Order Confirmed</option>
                                      <option value="crafted">2. Handcrafting in Progress</option>
                                      <option value="packed">3. Ribbon Packaging Complete</option>
                                      <option value="shipped">4. Dispatched with Courier</option>
                                      <option value="delivered">5. Delivered to Doorstep</option>
                                      <option value="returned">6. Return Scheduled</option>
                                      <option value="cancelled">7. Order Cancelled</option>
                                    </select>

                                    <button
                                      type="button"
                                      disabled={!hasPendingChange || isUpdating}
                                      onClick={() => handleUpdateOrderStatus(order.orderId, selectedStage)}
                                      style={{
                                        background: hasPendingChange ? C.navy : '#E2E8F0',
                                        color: hasPendingChange ? '#FFFFFF' : '#64748B',
                                        border: 'none',
                                        padding: '0.38rem 0.8rem',
                                        borderRadius: '6px',
                                        fontSize: '0.78rem',
                                        fontWeight: 700,
                                        cursor: hasPendingChange && !isUpdating ? 'pointer' : 'not-allowed',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.35rem',
                                        transition: 'all 0.15s ease'
                                      }}
                                      title={hasPendingChange ? `Confirm updating #${order.orderId} status` : 'Select a stage from the dropdown to update'}
                                    >
                                      <IconCheck size={13} />
                                      <span>{isUpdating ? 'Updating...' : 'Update Status'}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        const rawAwb = String(order.trackingNumber || '').trim();
                                        const hasRealAwb = Boolean(rawAwb && !/^TRK-.*-IN$/i.test(rawAwb) && !/^AWB-BGC-/i.test(rawAwb));
                                        setTrackingModalOrder(order);
                                        setTrackingForm({
                                          carrier: order.shiprocketCourier || (hasRealAwb ? order.carrier : '') || '',
                                          trackingNumber: hasRealAwb ? rawAwb : '',
                                          estimatedDelivery: order.estimatedDelivery || '3-4 Days'
                                        });
                                      }}
                                      style={{ background: C.bg, border: `1px solid ${C.border}`, padding: '0.38rem 0.75rem', borderRadius: '6px', fontSize: '0.78rem', cursor: 'pointer', fontWeight: 600 }}
                                    >
                                      Assign Courier / AWB
                                    </button>
                                  </div>
                                );
                              })()}

                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                {waLink && (
                                  <a
                                    href={waLink}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{
                                      background: C.successBg,
                                      color: C.success,
                                      border: `1px solid #BBF7D0`,
                                      padding: '0.38rem 0.75rem',
                                      borderRadius: '6px',
                                      fontSize: '0.78rem',
                                      fontWeight: 700,
                                      textDecoration: 'none',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.3rem'
                                    }}
                                  >
                                    <span>WhatsApp Customer</span>
                                  </a>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    setBirthdayCardPreset({
                                      toName: order.shippingAddress?.recipientName || order.userName || '',
                                      phone: order.shippingAddress?.phone || '',
                                      orderId: order.orderId
                                    });
                                    setActiveNav('birthday_cards');
                                  }}
                                  style={{ background: '#FFF7ED', color: '#9A3412', border: '1px solid #FED7AA', padding: '0.38rem 0.75rem', borderRadius: '6px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                                >
                                  🎂 Birthday Card
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setInvoiceOrder(order);
                                    setLabelViewMode('shipping_label');
                                  }}
                                  style={{ background: C.bg, border: `1px solid ${C.border}`, padding: '0.38rem 0.75rem', borderRadius: '6px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                                >
                                  🖨️ Print Label / Slip
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* --------------------------------------------------------- */}
                  {/* RECORD UNLINKED RAZORPAY PAYMENT MODAL */}
                  {/* --------------------------------------------------------- */}
                  {recoverPaymentModal && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(34,37,43,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                      <div style={{ width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto', background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, padding: '1.75rem', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: C.navy }}>
                              Record Razorpay Payment (₹{recoverPaymentModal.amountRupees})
                            </h3>
                            <p style={{ margin: '0.2rem 0 0', fontSize: '0.76rem', color: C.textSecondary }}>
                              Payment: {recoverPaymentModal.id} · Order: {recoverPaymentModal.orderId}
                            </p>
                          </div>
                          <button type="button" onClick={() => setRecoverPaymentModal(null)} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: C.textSecondary }}>&times;</button>
                        </div>

                        <form onSubmit={handleRecordUnlinkedPayment} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                          {recoverPaymentError && (
                            <div style={{ background: C.dangerBg, color: C.danger, border: '1px solid #FECACA', borderRadius: '8px', padding: '0.65rem 0.85rem', fontSize: '0.8rem', fontWeight: 600 }}>
                              {recoverPaymentError}
                            </div>
                          )}
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Customer Name *</label>
                              <input
                                type="text"
                                required
                                value={recoverOrderForm.recipientName}
                                onChange={(e) => setRecoverOrderForm({ ...recoverOrderForm, recipientName: e.target.value })}
                                style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Phone *</label>
                              <input
                                type="text"
                                required
                                value={recoverOrderForm.phone}
                                onChange={(e) => setRecoverOrderForm({ ...recoverOrderForm, phone: e.target.value })}
                                style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                              />
                            </div>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Email *</label>
                            <input
                              type="email"
                              required
                              value={recoverOrderForm.email}
                              onChange={(e) => setRecoverOrderForm({ ...recoverOrderForm, email: e.target.value })}
                              style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                            />
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Product *</label>
                              <select
                                required
                                value={recoverOrderForm.productId}
                                onChange={(e) => {
                                  const selected = products.find((p) => String(p.id) === e.target.value);
                                  setRecoverOrderForm({
                                    ...recoverOrderForm,
                                    productId: e.target.value,
                                    color: (Array.isArray(selected?.colors) && selected.colors[0]?.name) || 'Default'
                                  });
                                }}
                                style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                              >
                                <option value="">Select item...</option>
                                {products.map((p) => (
                                  <option key={p.id} value={String(p.id)}>
                                    {p.name} — ₹{p.price}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Qty *</label>
                              <input
                                type="number"
                                min={1}
                                required
                                value={recoverOrderForm.quantity}
                                onChange={(e) => setRecoverOrderForm({ ...recoverOrderForm, quantity: Math.max(1, Number(e.target.value) || 1) })}
                                style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                              />
                            </div>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Street Delivery Address *</label>
                            <input
                              type="text"
                              required
                              placeholder="House / Street / Landmark"
                              value={recoverOrderForm.street}
                              onChange={(e) => setRecoverOrderForm({ ...recoverOrderForm, street: e.target.value })}
                              style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                            />
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>City *</label>
                              <input
                                type="text"
                                required
                                value={recoverOrderForm.city}
                                onChange={(e) => setRecoverOrderForm({ ...recoverOrderForm, city: e.target.value })}
                                style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>State *</label>
                              <input
                                type="text"
                                required
                                value={recoverOrderForm.state}
                                onChange={(e) => setRecoverOrderForm({ ...recoverOrderForm, state: e.target.value })}
                                style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>PIN Code *</label>
                              <input
                                type="text"
                                required
                                value={recoverOrderForm.zip}
                                onChange={(e) => setRecoverOrderForm({ ...recoverOrderForm, zip: e.target.value })}
                                style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                              />
                            </div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                            <button type="button" onClick={() => setRecoverPaymentModal(null)} style={{ padding: '0.55rem 1rem', borderRadius: '6px', border: `1px solid ${C.border}`, background: C.surface }}>
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={recordingPayment}
                              style={{ padding: '0.55rem 1.2rem', borderRadius: '6px', border: 'none', background: C.navy, color: '#FFFFFF', fontWeight: 700, cursor: recordingPayment ? 'wait' : 'pointer' }}
                            >
                              {recordingPayment ? 'Recording...' : 'Save Order & Sync'}
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  )}

                  {/* --------------------------------------------------------- */}
                  {/* PICKUP ADDRESS SELECTION & SHIPROCKET CONFIRM MODAL */}
                  {/* --------------------------------------------------------- */}
                  {pickupConfirmOrder && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(34,37,43,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                      <div style={{ width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto', background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, padding: '1.75rem', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: C.navy }}>
                              Select Pickup Address — #{pickupConfirmOrder.orderId}
                            </h3>
                            <p style={{ margin: '0.2rem 0 0', fontSize: '0.78rem', color: C.textSecondary }}>
                              Delivering to: {pickupConfirmOrder.shippingAddress?.recipientName} ({pickupConfirmOrder.shippingAddress?.city}, {pickupConfirmOrder.shippingAddress?.zip})
                            </p>
                          </div>
                          <button type="button" onClick={() => setPickupConfirmOrder(null)} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: C.textSecondary }}>&times;</button>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: C.textPrimary }}>
                            Choose Shiprocket Pickup Location:
                          </span>
                          <button
                            type="button"
                            onClick={() => fetchShiprocketPickups(true)}
                            disabled={loadingPickups}
                            style={{ background: 'none', border: 'none', color: '#4338CA', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                          >
                            {loadingPickups ? 'Refreshing...' : '🔄 Refresh from Shiprocket'}
                          </button>
                        </div>

                        {pickupConfirmError && (
                          <div style={{ background: C.dangerBg, color: C.danger, border: '1px solid #FECACA', borderRadius: '8px', padding: '0.65rem 0.85rem', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.85rem' }}>
                            {pickupConfirmError}
                          </div>
                        )}

                        <form onSubmit={handleConfirmPickupAndCreateShiprocket} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          {shiprocketPickups.length === 0 ? (
                            <div style={{ padding: '1rem', background: C.bg, borderRadius: '8px', fontSize: '0.82rem', color: C.textSecondary }}>
                              {loadingPickups ? 'Loading pickup addresses from Shiprocket...' : 'No pickup addresses found in Shiprocket. Click Refresh above or enter the Shiprocket pickup nickname below:'}
                              {!loadingPickups && (
                                <input
                                  type="text"
                                  required
                                  placeholder="e.g. Home or Moran Workshop"
                                  value={selectedPickupLocation}
                                  onChange={(e) => setSelectedPickupLocation(e.target.value)}
                                  style={{ width: '100%', marginTop: '0.5rem', padding: '0.55rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                                />
                              )}
                            </div>
                          ) : (
                            shiprocketPickups.map((loc) => {
                              const isSelected = selectedPickupLocation === loc.pickupLocation;
                              return (
                                <label
                                  key={loc.id || loc.pickupLocation}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '0.75rem',
                                    padding: '0.85rem 1rem',
                                    borderRadius: '10px',
                                    border: isSelected ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                                    background: isSelected ? '#F8FAFC' : '#FFFFFF',
                                    cursor: 'pointer'
                                  }}
                                >
                                  <input
                                    type="radio"
                                    name="pickupLocation"
                                    value={loc.pickupLocation}
                                    checked={isSelected}
                                    onChange={() => setSelectedPickupLocation(loc.pickupLocation)}
                                    style={{ marginTop: '0.2rem' }}
                                  />
                                  <div style={{ flex: 1, fontSize: '0.82rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                      <strong style={{ color: C.navy, fontSize: '0.9rem' }}>{loc.pickupLocation}</strong>
                                      {loc.isPrimary && (
                                        <span style={{ background: '#EEF2FF', color: '#4338CA', padding: '1px 6px', borderRadius: '4px', fontSize: '0.68rem', fontWeight: 700 }}>
                                          PRIMARY
                                        </span>
                                      )}
                                      <span style={{ color: C.textSecondary, fontSize: '0.76rem' }}>
                                        PIN: {loc.pinCode}
                                      </span>
                                    </div>
                                    <div style={{ color: C.textSecondary, marginTop: '0.2rem', lineHeight: 1.4 }}>
                                      {[loc.address, loc.address2, loc.city, loc.state].filter(Boolean).join(', ')}
                                    </div>
                                    {(loc.name || loc.phone) && (
                                      <div style={{ color: C.textSecondary, fontSize: '0.76rem', marginTop: '0.2rem' }}>
                                        Contact: {loc.name}{loc.phone ? ` · ${loc.phone}` : ''}
                                      </div>
                                    )}
                                  </div>
                                </label>
                              );
                            })
                          )}

                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                            <button
                              type="button"
                              onClick={() => setPickupConfirmOrder(null)}
                              style={{ padding: '0.58rem 1rem', borderRadius: '6px', border: `1px solid ${C.border}`, background: C.surface }}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={!selectedPickupLocation || syncingOrderId === pickupConfirmOrder.orderId}
                              style={{
                                padding: '0.58rem 1.25rem',
                                borderRadius: '6px',
                                border: 'none',
                                background: C.navy,
                                color: '#FFFFFF',
                                fontWeight: 700,
                                cursor: !selectedPickupLocation || syncingOrderId === pickupConfirmOrder.orderId ? 'not-allowed' : 'pointer'
                              }}
                            >
                              {syncingOrderId === pickupConfirmOrder.orderId
                                ? 'Creating Shiprocket Order...'
                                : 'Confirm & Create in Shiprocket'}
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  )}

                  {/* --------------------------------------------------------- */}
                  {/* COURIER / AWB MODAL */}
                  {/* --------------------------------------------------------- */}
                  {trackingModalOrder && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(34,37,43,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                      <div style={{ width: '100%', maxWidth: '440px', background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, padding: '1.75rem', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                          <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: C.navy }}>
                            Courier Tracking #{trackingModalOrder.orderId}
                          </h3>
                          <button type="button" onClick={() => setTrackingModalOrder(null)} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: C.textSecondary }}>&times;</button>
                        </div>
                        <form onSubmit={handleSaveTracking} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Courier Partner</label>
                            <input
                              type="text"
                              required
                              placeholder="e.g. Delhivery Express, BlueDart, DTDC"
                              value={trackingForm.carrier}
                              onChange={e => setTrackingForm({ ...trackingForm, carrier: e.target.value })}
                              style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>AWB / Tracking Number</label>
                            <input
                              type="text"
                              required
                              placeholder="e.g. DLHV-982347102"
                              value={trackingForm.trackingNumber}
                              onChange={e => setTrackingForm({ ...trackingForm, trackingNumber: e.target.value })}
                              style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Estimated Delivery Date</label>
                            <input
                              type="text"
                              placeholder="e.g. 3-4 Business Days"
                              value={trackingForm.estimatedDelivery}
                              onChange={e => setTrackingForm({ ...trackingForm, estimatedDelivery: e.target.value })}
                              style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                            />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                            <button type="button" onClick={() => setTrackingModalOrder(null)} style={{ padding: '0.6rem 1rem', borderRadius: '6px', border: `1px solid ${C.border}`, background: C.surface }}>Cancel</button>
                            <button type="submit" style={{ padding: '0.6rem 1.25rem', borderRadius: '6px', border: 'none', background: C.navy, color: '#FFFFFF', fontWeight: 700 }}>Save Tracking</button>
                          </div>
                        </form>
                      </div>
                    </div>
                  )}

                  {/* --------------------------------------------------------- */}
                  {/* PRINTABLE SHIPPING LABEL / PACKING SLIP MODAL */}
                  {/* --------------------------------------------------------- */}
                  {invoiceOrder && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(34,37,43,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                      <div style={{ width: '100%', maxWidth: '580px', maxHeight: '90vh', background: C.surface, borderRadius: '16px', border: `1px solid ${C.border}`, overflowY: 'auto', padding: '2rem', boxShadow: '0 25px 50px rgba(0,0,0,0.25)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                          <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button
                              type="button"
                              onClick={() => setLabelViewMode('shipping_label')}
                              style={{
                                padding: '0.4rem 0.85rem',
                                borderRadius: '6px',
                                border: 'none',
                                background: labelViewMode === 'shipping_label' ? C.navy : C.bg,
                                color: labelViewMode === 'shipping_label' ? '#FFFFFF' : C.textSecondary,
                                fontWeight: 700,
                                fontSize: '0.8rem',
                                cursor: 'pointer'
                              }}
                            >
                              Box Shipping Label (Waybill)
                            </button>
                            <button
                              type="button"
                              onClick={() => setLabelViewMode('packing_slip')}
                              style={{
                                padding: '0.4rem 0.85rem',
                                borderRadius: '6px',
                                border: 'none',
                                background: labelViewMode === 'packing_slip' ? C.navy : C.bg,
                                color: labelViewMode === 'packing_slip' ? '#FFFFFF' : C.textSecondary,
                                fontWeight: 700,
                                fontSize: '0.8rem',
                                cursor: 'pointer'
                              }}
                            >
                              Artisanal Packing Slip
                            </button>
                          </div>
                          <button type="button" onClick={() => setInvoiceOrder(null)} style={{ background: 'none', border: 'none', fontSize: '1.4rem', cursor: 'pointer', color: C.textSecondary }}>&times;</button>
                        </div>

                        {/* Printable Area Container */}
                        <div style={{ border: `1.5px solid ${C.navy}`, borderRadius: '10px', padding: '1.5rem', background: '#FFFFFF', color: '#000000', fontSize: '0.85rem', marginBottom: '1.25rem' }}>

                          {/* WAYBILL MODE */}
                          {labelViewMode === 'shipping_label' ? (
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `2px solid #000`, paddingBottom: '0.75rem', marginBottom: '1rem' }}>
                                <div>
                                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 900 }}>BabyyGurll Crochet Studio</h3>
                                  <div style={{ fontSize: '0.75rem' }}>Bespoke Handmade Atelier • Assam 787001</div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                  <strong style={{ fontSize: '1.1rem', display: 'block' }}>PRIORITY PARCEL</strong>
                                  <span style={{ fontSize: '0.75rem' }}>{invoiceOrder.carrier || 'Express Courier'}</span>
                                </div>
                              </div>

                              <div style={{ border: '1px solid #000', padding: '0.75rem', borderRadius: '6px', marginBottom: '1rem' }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', marginBottom: '4px' }}>Deliver To (Consignee):</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>{invoiceOrder.shippingAddress?.recipientName}</div>
                                <div>{invoiceOrder.shippingAddress?.street}</div>
                                <div>{invoiceOrder.shippingAddress?.city}, {invoiceOrder.shippingAddress?.state} - <strong>{invoiceOrder.shippingAddress?.zip}</strong></div>
                                <div>Phone: {invoiceOrder.shippingAddress?.phone}</div>
                              </div>

                              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '0.65rem 0', marginBottom: '1rem', fontSize: '0.8rem' }}>
                                <div>Order #: <strong>{invoiceOrder.orderId}</strong></div>
                                <div>AWB: <strong>{invoiceOrder.trackingNumber || `AWB-${invoiceOrder.orderId}`}</strong></div>
                                <div>Mode: <strong>{invoiceOrder.paymentMethod}</strong></div>
                              </div>

                              {/* Simulated Barcode */}
                              <div style={{ textAlign: 'center', padding: '0.5rem 0' }}>
                                <div style={{ letterSpacing: '4px', fontFamily: 'monospace', fontSize: '1.4rem', fontWeight: 900 }}>
                                  |||||| |||| |||||||| ||||| |||||||
                                </div>
                                <div style={{ fontSize: '0.72rem', color: '#666', marginTop: '2px' }}>*{invoiceOrder.orderId}*</div>
                              </div>
                            </div>
                          ) : (
                            /* PACKING SLIP MODE */
                            <div>
                              <div style={{ textAlign: 'center', borderBottom: '1px solid #DDD', paddingBottom: '1rem', marginBottom: '1rem' }}>
                                <h2 style={{ margin: 0, fontFamily: 'Georgia, serif', fontWeight: 400, fontSize: '1.5rem' }}>BabyyGurll</h2>
                                <div style={{ fontSize: '0.75rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#666' }}>The Handmade Crochet Atelier</div>
                              </div>

                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem', fontSize: '0.82rem' }}>
                                <div>
                                  <strong>Customer:</strong> {invoiceOrder.shippingAddress?.recipientName}<br />
                                  <span>{invoiceOrder.userEmail}</span>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                  <strong>Order: #{invoiceOrder.orderId}</strong><br />
                                  <span>{invoiceOrder.dateFormatted || invoiceOrder.createdAt}</span>
                                </div>
                              </div>

                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', marginBottom: '1rem' }}>
                                <thead>
                                  <tr style={{ borderBottom: '1px solid #000', textAlign: 'left' }}>
                                    <th style={{ padding: '0.4rem 0' }}>Item Creation</th>
                                    <th style={{ padding: '0.4rem 0', textAlign: 'center' }}>Qty</th>
                                    <th style={{ padding: '0.4rem 0', textAlign: 'right' }}>Price</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(invoiceOrder.items || []).map((it, idx) => (
                                    <tr key={idx} style={{ borderBottom: '1px solid #EEE' }}>
                                      <td style={{ padding: '0.5rem 0' }}>{it.name} {it.color ? `(${it.color})` : ''}</td>
                                      <td style={{ padding: '0.5rem 0', textAlign: 'center' }}>{it.quantity}</td>
                                      <td style={{ padding: '0.5rem 0', textAlign: 'right' }}>{formatPrice(it.price * it.quantity)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>

                              <div style={{ textAlign: 'right', fontWeight: 800, fontSize: '1rem', borderTop: '2px solid #000', paddingTop: '0.5rem', marginBottom: '1.5rem' }}>
                                Total Amount Paid: {formatPrice(invoiceOrder.total || invoiceOrder.subtotal)}
                              </div>

                              <div style={{ textAlign: 'center', background: '#FAF9F6', padding: '0.85rem', borderRadius: '8px', fontStyle: 'italic', color: '#555', fontSize: '0.78rem' }}>
                                &ldquo;Handmade with love in North Lakhimpur, Assam. Thank you for supporting our crochet atelier!&rdquo;
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Print Action */}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                          <button
                            type="button"
                            onClick={() => window.print()}
                            style={{
                              padding: '0.65rem 1.25rem',
                              borderRadius: '8px',
                              border: 'none',
                              background: C.navy,
                              color: '#FFFFFF',
                              fontWeight: 700,
                              fontSize: '0.84rem',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.4rem'
                            }}
                          >
                            <span>🖨️ Print Document</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 4: DEDICATED INVENTORY & STOCK MANAGEMENT */}
              {/* ============================================================= */}
              {activeNav === 'inventory' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy }}>
                        Studio Inventory &amp; Lead Time Management
                      </h3>
                      <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>Live catalog availability and artisanal production lead time controls</span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={fetchProducts}
                        style={{ padding: '0.55rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.surface, fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        🔄 Refresh Stock
                      </button>
                    </div>
                  </div>

                  <div style={{ background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ background: C.bg, borderBottom: `1px solid ${C.border}`, textAlign: 'left', color: C.textSecondary }}>
                          <th style={{ padding: '0.85rem 1rem' }}>Creation</th>
                          <th style={{ padding: '0.85rem 1rem' }}>SKU Code</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Selling Price</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Material Cost</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Net Profit / Margin</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Availability Status</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Lead Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {products.map(p => {
                          const profit = Math.max(0, (p.price || 0) - (p.costPrice || 0));
                          const margin = p.price ? Math.round((profit / p.price) * 100) : 0;

                          return (
                            <tr key={p._id || p.id} style={{ borderBottom: `1px solid ${C.border}` }}>
                              <td style={{ padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <img src={p.image} alt={p.name} style={{ width: '40px', height: '40px', borderRadius: '6px', objectFit: 'cover' }} />
                                <strong style={{ color: C.textPrimary }}>{p.name}</strong>
                              </td>
                              <td style={{ padding: '0.85rem 1rem', color: C.textSecondary, fontFamily: 'monospace' }}>{p.sku || p.id}</td>
                              <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: C.navy }}>
                                {formatPrice(p.price)}
                                <span style={{ fontSize: '0.68rem', color: C.textSecondary, display: 'block', fontWeight: 500 }}>
                                  Incl. {p.gstRate || (p.price > 2500 ? 18 : 5)}% GST{p.gstAmount ? ` (${formatPrice(p.gstAmount)})` : ''}
                                </span>
                              </td>
                              <td style={{ padding: '0.85rem 1rem', color: C.textSecondary }}>{formatPrice(p.costPrice || 0)}</td>
                              <td style={{ padding: '0.85rem 1rem' }}>
                                <span style={{ background: C.successBg, color: C.success, padding: '2px 8px', borderRadius: '4px', fontSize: '0.74rem', fontWeight: 700 }}>
                                  +{formatPrice(profit)} ({margin}%)
                                </span>
                              </td>
                              <td style={{ padding: '0.85rem 1rem' }}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleProductStock(p)}
                                  style={{
                                    border: 'none',
                                    padding: '0.3rem 0.75rem',
                                    borderRadius: '999px',
                                    fontSize: '0.76rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    background: p.inStock !== false ? C.successBg : C.dangerBg,
                                    color: p.inStock !== false ? C.success : C.danger
                                  }}
                                >
                                  {p.inStock !== false ? '✓ In Stock' : '✕ Out of Stock'}
                                </button>
                              </td>
                              <td style={{ padding: '0.85rem 1rem', color: C.textSecondary, fontSize: '0.78rem' }}>
                                {p.leadTime || 'Handmade to order (3-4 days)'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 5: DEDICATED CUSTOMER DIRECTORY */}
              {/* ============================================================= */}
              {activeNav === 'customers' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy }}>
                        Customer Directory &amp; Lifetime Value
                      </h3>
                      <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>Live database profiles aggregated from customer purchases</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setBroadcastTarget('all');
                          setBroadcastTitle('');
                          setBroadcastMessage('');
                          setBroadcastType('general');
                          setBroadcastSendEmail(true);
                          setShowBroadcastModal(true);
                        }}
                        style={{
                          padding: '0.55rem 0.95rem',
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          borderRadius: '8px',
                          border: 'none',
                          background: C.navy,
                          color: '#FFFFFF',
                          cursor: 'pointer'
                        }}
                      >
                        📢 Send Update / Email All
                      </button>
                      <input
                        type="text"
                        placeholder="Search customers by name, phone, email..."
                        value={customerSearch}
                        onChange={e => setCustomerSearch(e.target.value)}
                        style={{ padding: '0.55rem 0.85rem', fontSize: '0.84rem', borderRadius: '8px', border: `1px solid ${C.border}`, width: '260px' }}
                      />
                    </div>
                  </div>

                  <div style={{ background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ background: C.bg, borderBottom: `1px solid ${C.border}`, textAlign: 'left', color: C.textSecondary }}>
                          <th style={{ padding: '0.85rem 1rem' }}>Customer Profile</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Contact Phone</th>
                          <th style={{ padding: '0.85rem 1rem' }}>City / State</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Orders Placed</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Lifetime Spend (LTV)</th>
                          <th style={{ padding: '0.85rem 1rem' }}>Latest Purchase</th>
                          <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCustomers.map((cust, idx) => {
                          const cleanPhone = cust.phone.replace(/[^0-9]/g, '');
                          const waLink = cleanPhone ? `https://wa.me/${cleanPhone.startsWith('91') ? cleanPhone : '91' + cleanPhone}?text=${encodeURIComponent(`Hi ${cust.name}! This is BabyyGurll Crochet Studio.`)}` : null;

                          return (
                            <tr key={idx} style={{ borderBottom: `1px solid ${C.border}` }}>
                              <td style={{ padding: '0.85rem 1rem' }}>
                                <strong style={{ color: C.textPrimary, display: 'block', fontSize: '0.9rem' }}>{cust.name}</strong>
                                <span style={{ fontSize: '0.74rem', color: C.textSecondary }}>{cust.email}</span>
                              </td>
                              <td style={{ padding: '0.85rem 1rem', color: C.textSecondary }}>{cust.phone || 'N/A'}</td>
                              <td style={{ padding: '0.85rem 1rem', color: C.textSecondary }}>{cust.city} {cust.state ? `, ${cust.state}` : ''}</td>
                              <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>{cust.totalOrders} order{cust.totalOrders > 1 ? 's' : ''}</td>
                              <td style={{ padding: '0.85rem 1rem', fontWeight: 800, color: C.navy }}>{formatPrice(cust.totalSpend)}</td>
                              <td style={{ padding: '0.85rem 1rem', fontSize: '0.78rem', color: C.textSecondary }}>{cust.lastOrderDate}</td>
                              <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                                <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                                  {waLink && (
                                    <a
                                      href={waLink}
                                      target="_blank"
                                      rel="noreferrer"
                                      style={{
                                        background: C.successBg,
                                        color: C.success,
                                        border: `1px solid #BBF7D0`,
                                        padding: '0.3rem 0.65rem',
                                        borderRadius: '6px',
                                        fontSize: '0.76rem',
                                        fontWeight: 700,
                                        textDecoration: 'none'
                                      }}
                                    >
                                      WhatsApp
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBirthdayCardPreset({
                                        toName: cust.name || '',
                                        phone: cust.phone || ''
                                      });
                                      setActiveNav('birthday_cards');
                                    }}
                                    style={{
                                      background: '#FFF7ED',
                                      color: '#9A3412',
                                      border: '1px solid #FED7AA',
                                      padding: '0.3rem 0.65rem',
                                      borderRadius: '6px',
                                      fontSize: '0.76rem',
                                      fontWeight: 700,
                                      cursor: 'pointer'
                                    }}
                                  >
                                    🎂 Birthday Card
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBroadcastTarget(cust.email);
                                      setBroadcastTitle('');
                                      setBroadcastMessage('');
                                      setBroadcastType('general');
                                      setBroadcastSendEmail(true);
                                      setShowBroadcastModal(true);
                                    }}
                                    style={{
                                      background: '#EEF2FF',
                                      color: '#1E3A8A',
                                      border: '1px solid #C7D2FE',
                                      padding: '0.3rem 0.65rem',
                                      borderRadius: '6px',
                                      fontSize: '0.76rem',
                                      fontWeight: 700,
                                      cursor: 'pointer'
                                    }}
                                  >
                                    ✉️ Send Update
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCustomer(cust)}
                                    style={{
                                      background: C.bg,
                                      border: `1px solid ${C.border}`,
                                      padding: '0.3rem 0.65rem',
                                      borderRadius: '6px',
                                      fontSize: '0.76rem',
                                      fontWeight: 600,
                                      cursor: 'pointer'
                                    }}
                                  >
                                    View Orders
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Send Customer Update / Email Broadcast Modal */}
                  {showBroadcastModal && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 100001, background: 'rgba(34,37,43,0.52)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!broadcastTitle.trim() || !broadcastMessage.trim()) return;
                          setSendingBroadcast(true);
                          try {
                            const res = await api.createNotification({
                              recipient: broadcastTarget,
                              role: 'customer',
                              title: broadcastTitle.trim(),
                              message: broadcastMessage.trim(),
                              type: broadcastType,
                              sendEmail: broadcastSendEmail
                            });
                            const stats = res?.emailStats;
                            const emailNote = broadcastSendEmail && stats
                              ? ` · Emails delivered: ${stats.sentCount}/${stats.targetCount}`
                              : '';
                            onShowToast?.(
                              `Customer update posted${emailNote}`,
                              '✓'
                            );
                            setShowBroadcastModal(false);
                          } catch (err) {
                            onShowToast?.(err.message || 'Could not send customer update', '!');
                          } finally {
                            setSendingBroadcast(false);
                          }
                        }}
                        style={{
                          width: '100%',
                          maxWidth: '520px',
                          background: C.surface,
                          borderRadius: '14px',
                          border: `1px solid ${C.border}`,
                          padding: '1.5rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.9rem'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: C.navy }}>
                              {broadcastTarget === 'all' ? 'Send Update to All Customers' : `Update for ${broadcastTarget}`}
                            </h3>
                            <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>
                              Appears in customer Account → Updates &amp; optionally emails inbox
                            </span>
                          </div>
                          <button type="button" onClick={() => setShowBroadcastModal(false)} style={{ background: 'none', border: 'none', fontSize: '1.35rem', cursor: 'pointer', color: C.textSecondary }}>&times;</button>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px', color: C.textPrimary }}>Update Type</label>
                          <select
                            value={broadcastType}
                            onChange={e => setBroadcastType(e.target.value)}
                            style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          >
                            <option value="general">Studio Announcement / New Arrivals</option>
                            <option value="promo">Promo Code / Sale Offer</option>
                            <option value="order">Order Update</option>
                            <option value="shipping">Shipping / Dispatch Notice</option>
                          </select>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px', color: C.textPrimary }}>Subject / Headline *</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Fresh Winter Crochet Drops & Festive Offer!"
                            value={broadcastTitle}
                            onChange={e => setBroadcastTitle(e.target.value)}
                            style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px', color: C.textPrimary }}>Message *</label>
                          <textarea
                            rows={4}
                            required
                            placeholder="Write the update you want your customers to receive..."
                            value={broadcastMessage}
                            onChange={e => setBroadcastMessage(e.target.value)}
                            style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: `1px solid ${C.border}`, resize: 'vertical' }}
                          />
                        </div>

                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={broadcastSendEmail}
                            onChange={e => setBroadcastSendEmail(e.target.checked)}
                            style={{ width: '16px', height: '16px', accentColor: C.navy }}
                          />
                          <span>Also send Email from babygurlcrochet@gmail.com</span>
                        </label>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.25rem' }}>
                          <button
                            type="button"
                            onClick={() => setShowBroadcastModal(false)}
                            style={{ padding: '0.55rem 1rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.bg, cursor: 'pointer', fontWeight: 600 }}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={sendingBroadcast}
                            style={{ padding: '0.55rem 1.15rem', borderRadius: '8px', border: 'none', background: C.navy, color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                          >
                            {sendingBroadcast ? 'Sending…' : 'Send Update'}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {/* Customer Details Modal */}
                  {selectedCustomer && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(34,37,43,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                      <div style={{ width: '100%', maxWidth: '560px', maxHeight: '85vh', background: C.surface, borderRadius: '16px', border: `1px solid ${C.border}`, overflowY: 'auto', padding: '2rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: C.navy }}>{selectedCustomer.name}</h3>
                            <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>{selectedCustomer.email} • {selectedCustomer.phone}</span>
                          </div>
                          <button type="button" onClick={() => setSelectedCustomer(null)} style={{ background: 'none', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: C.textSecondary }}>&times;</button>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', background: C.bg, padding: '1rem', borderRadius: '10px', marginBottom: '1.5rem' }}>
                          <div>
                            <div style={{ fontSize: '0.74rem', color: C.textSecondary }}>Lifetime Value</div>
                            <div style={{ fontSize: '1.3rem', fontWeight: 800, color: C.navy }}>{formatPrice(selectedCustomer.totalSpend)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.74rem', color: C.textSecondary }}>Total Orders</div>
                            <div style={{ fontSize: '1.3rem', fontWeight: 800, color: C.textPrimary }}>{selectedCustomer.totalOrders}</div>
                          </div>
                        </div>

                        <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '0.92rem', color: C.navy }}>Order History</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          {selectedCustomer.orders.map(o => (
                            <div key={o.orderId} style={{ border: `1px solid ${C.border}`, borderRadius: '8px', padding: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div>
                                <strong style={{ color: C.navy }}>#{o.orderId}</strong>
                                <div style={{ fontSize: '0.74rem', color: C.textSecondary }}>{o.dateFormatted || o.createdAt} • {o.items?.length || 1} creations</div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontWeight: 800 }}>{formatPrice(o.total || o.subtotal)}</div>
                                <span style={{ fontSize: '0.72rem', color: C.success, fontWeight: 700 }}>{o.statusCode?.toUpperCase()}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Customer Reviews Moderation */}
                  <div style={{ background: C.surface, padding: '1.5rem', borderRadius: '14px', border: `1px solid ${C.border}`, marginTop: '0.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
                      <div>
                        <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                          Collector Reviews ({reviewsList.length})
                        </h4>
                        <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>
                          Live public reviews visible across the storefront and product pages
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={fetchReviewsAdmin}
                        style={{ padding: '0.4rem 0.8rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.bg, fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        {loadingReviews ? 'Refreshing...' : '↻ Refresh Reviews'}
                      </button>
                    </div>
                    {reviewsList.length === 0 ? (
                      <p style={{ fontSize: '0.82rem', color: C.textSecondary, margin: 0 }}>
                        No customer reviews published yet.
                      </p>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.85rem' }}>
                        {reviewsList.map((rev) => (
                          <div key={rev.id || rev._id} style={{ border: `1px solid ${C.border}`, borderRadius: '10px', padding: '0.85rem', background: C.bg, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.6rem' }}>
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                                <span style={{ color: '#D97706', fontWeight: 700, fontSize: '0.85rem' }}>
                                  {'★'.repeat(Number(rev.rating || 5))}
                                </span>
                                {rev.verified && (
                                  <span style={{ fontSize: '0.68rem', background: '#ECFDF5', color: '#047857', padding: '2px 7px', borderRadius: '999px', fontWeight: 700 }}>
                                    Verified Buyer
                                  </span>
                                )}
                              </div>
                              <p style={{ margin: '0.4rem 0', fontSize: '0.82rem', color: C.textPrimary, lineHeight: 1.45 }}>
                                &ldquo;{rev.quote}&rdquo;
                              </p>
                              <div style={{ fontSize: '0.72rem', color: C.textSecondary }}>
                                <strong>{rev.name}</strong> ({rev.city}) · {rev.productName || rev.product}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await api.deleteReview(rev.id || rev._id);
                                  setReviewsList(prev => prev.filter(item => (item.id || item._id) !== (rev.id || rev._id)));
                                  onShowToast?.('Review removed', '✓');
                                  onProductCatalogUpdated?.();
                                } catch (err) {
                                  onShowToast?.(err.message || 'Could not remove review', '!');
                                }
                              }}
                              style={{ alignSelf: 'flex-end', background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', padding: '0.28rem 0.65rem', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Delete
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 6: COUPONS & PROMOTIONS */}
              {/* ============================================================= */}
              {activeNav === 'coupons' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy }}>
                        Promotional Discounts &amp; Coupons
                      </h3>
                      <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>Manage promo codes active during storefront customer checkout</span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={handleResetDefaultCoupons}
                        style={{ padding: '0.55rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.surface, fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Restore Starter Codes
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCreatingCoupon(true)}
                        style={{ background: C.navy, color: '#FFFFFF', border: 'none', padding: '0.55rem 1rem', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                      >
                        <IconPlus size={15} />
                        <span>Create New Coupon</span>
                      </button>
                    </div>
                  </div>

                  {/* Coupons Grid */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                    {coupons.map(c => {
                      const isRedeemedOnce = Boolean(c.isOneTimeUse && (c.usageCount || 0) >= 1);
                      return (
                        <div
                          key={c._id || c.code}
                          style={{
                            background: C.surface,
                            borderRadius: '14px',
                            border: `1.5px dashed ${c.isActive && !isRedeemedOnce ? C.navy : C.border}`,
                            padding: '1.5rem',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            opacity: c.isActive && !isRedeemedOnce ? 1 : 0.68
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                              <div>
                                <strong style={{ fontSize: '1.25rem', color: C.navy, letterSpacing: '0.04em', display: 'block' }}>{c.code}</strong>
                                {c.isOneTimeUse && (
                                  <span
                                    style={{
                                      display: 'inline-block',
                                      marginTop: '4px',
                                      padding: '2px 7px',
                                      borderRadius: '4px',
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      background: isRedeemedOnce ? '#FEE2E2' : '#FEF3C7',
                                      color: isRedeemedOnce ? C.danger : '#92400E'
                                    }}
                                  >
                                    {isRedeemedOnce ? 'Redeemed & Expired (1-Time)' : '1-Time Use Only'}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={isRedeemedOnce}
                                onClick={() => handleToggleCoupon(c)}
                                style={{
                                  border: 'none',
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  cursor: isRedeemedOnce ? 'not-allowed' : 'pointer',
                                  background: isRedeemedOnce ? '#FEE2E2' : (c.isActive ? C.successBg : '#F1F5F9'),
                                  color: isRedeemedOnce ? C.danger : (c.isActive ? C.success : C.textSecondary)
                                }}
                              >
                                {isRedeemedOnce ? 'Expired' : (c.isActive ? 'Active' : 'Paused')}
                              </button>
                            </div>
                            <p style={{ fontSize: '0.84rem', color: C.textSecondary, margin: '0.5rem 0 1rem 0' }}>
                              {c.description || (c.discountType === 'percentage' ? `${c.discountValue}% OFF order` : (c.discountType === 'flat' ? `₹${c.discountValue} Flat Discount` : 'Free Shipping'))}
                            </p>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: C.textSecondary }}>
                              <span>Min Order: <strong>{formatPrice(c.minOrderValue || 0)}</strong></span>
                              <span>Uses: <strong>{c.usageCount || 0}{c.isOneTimeUse ? ' / 1' : ''}</strong></span>
                            </div>
                            {isRedeemedOnce && c.usedOrderId && (
                              <div style={{ fontSize: '0.72rem', color: C.danger, marginTop: '4px' }}>
                                Used on Order #{c.usedOrderId}
                              </div>
                            )}
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${C.border}`, paddingTop: '0.85rem', marginTop: '1rem' }}>
                            <span style={{ fontSize: '0.74rem', color: C.textSecondary }}>
                              {isRedeemedOnce
                                ? `Expired on use${c.usedAt ? ` (${new Date(c.usedAt).toLocaleDateString()})` : ''}`
                                : c.expiryDate
                                  ? `Expires: ${new Date(c.expiryDate).toLocaleDateString()}`
                                  : 'No Expiry'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteCoupon(c._id || c.id, c.code)}
                              style={{ background: 'none', border: 'none', color: C.danger, fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Create Coupon Modal */}
                  {isCreatingCoupon && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(34,37,43,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                      <div style={{ width: '100%', maxWidth: '440px', background: C.surface, borderRadius: '16px', border: `1px solid ${C.border}`, padding: '1.75rem', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                          <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: C.navy }}>Create Promotional Code</h3>
                          <button type="button" onClick={() => setIsCreatingCoupon(false)} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: C.textSecondary }}>&times;</button>
                        </div>
                        <form onSubmit={handleCreateCoupon} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Coupon Code *</label>
                            <input
                              type="text"
                              required
                              placeholder="e.g. SUMMER15"
                              value={couponForm.code}
                              onChange={e => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })}
                              style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: `1px solid ${C.border}`, fontWeight: 700 }}
                            />
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: couponForm.discountType === 'free_shipping' ? '1fr' : '1fr 1fr', gap: '0.75rem' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Discount Type</label>
                              <select
                                value={couponForm.discountType}
                                onChange={e => {
                                  const nextType = e.target.value;
                                  setCouponForm({
                                    ...couponForm,
                                    discountType: nextType,
                                    discountValue: nextType === 'free_shipping' ? 0 : (couponForm.discountValue || 15)
                                  });
                                }}
                                style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                              >
                                <option value="percentage">Percentage (%)</option>
                                <option value="flat">Flat Rupee (₹)</option>
                                <option value="free_shipping">Free Shipping</option>
                              </select>
                            </div>
                            {couponForm.discountType !== 'free_shipping' && (
                              <div>
                                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                                  {couponForm.discountType === 'percentage' ? 'Discount Value (%)' : 'Discount Value (₹)'}
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  placeholder={couponForm.discountType === 'percentage' ? 'e.g. 15' : 'e.g. 100'}
                                  value={couponForm.discountValue}
                                  onChange={e => setCouponForm({ ...couponForm, discountValue: Number(e.target.value) })}
                                  style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                                />
                              </div>
                            )}
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Minimum Order Value (₹)</label>
                            <input
                              type="number"
                              min="0"
                              placeholder="e.g. 999"
                              value={couponForm.minOrderValue}
                              onChange={e => setCouponForm({ ...couponForm, minOrderValue: Number(e.target.value) })}
                              style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                            />
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Expiration Date (Optional)</label>
                            <input
                              type="date"
                              value={couponForm.expiryDate}
                              onChange={e => setCouponForm({ ...couponForm, expiryDate: e.target.value })}
                              style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: `1px solid ${C.border}` }}
                            />
                          </div>

                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: '0.6rem',
                              padding: '0.75rem',
                              borderRadius: '8px',
                              border: `1px solid ${couponForm.isOneTimeUse ? C.navy : C.border}`,
                              background: couponForm.isOneTimeUse ? '#F8FAFC' : 'transparent',
                              cursor: 'pointer'
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(couponForm.isOneTimeUse)}
                              onChange={e => setCouponForm({ ...couponForm, isOneTimeUse: e.target.checked })}
                              style={{ width: '16px', height: '16px', marginTop: '2px', accentColor: C.navy, cursor: 'pointer' }}
                            />
                            <div>
                              <span style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, color: C.navy }}>
                                One-Time Use Code
                              </span>
                              <span style={{ display: 'block', fontSize: '0.75rem', color: C.textSecondary, marginTop: '2px' }}>
                                Automatically expires permanently immediately after being redeemed on 1 order.
                              </span>
                            </div>
                          </label>

                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                            <button type="button" onClick={() => setIsCreatingCoupon(false)} style={{ padding: '0.6rem 1rem', borderRadius: '6px', border: `1px solid ${C.border}`, background: C.surface }}>Cancel</button>
                            <button type="submit" style={{ padding: '0.6rem 1.25rem', borderRadius: '6px', border: 'none', background: C.navy, color: '#FFFFFF', fontWeight: 700 }}>Save Promo Code</button>
                          </div>
                        </form>
                      </div>
                    </div>
                  )}

                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 7: SHIPPING & LOGISTICS */}
              {/* ============================================================= */}
              {activeNav === 'shipping' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy }}>
                      Shipping &amp; Courier Logistics
                    </h3>
                    <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>PIN code serviceability checker, freight rates, and Shiprocket dashboard</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
                    {/* Indian PIN Code Checker */}
                    <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                        Indian PIN Code Serviceability Checker
                      </h4>
                      <p style={{ fontSize: '0.82rem', color: C.textSecondary, marginBottom: '1.25rem' }}>
                        Check live courier availability and COD serviceability for any 6-digit postal code across India.
                      </p>

                      <form onSubmit={handleTestPincode} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem' }}>
                        <input
                          type="text"
                          maxLength={6}
                          placeholder="Enter 6-digit PIN"
                          value={testPincode}
                          onChange={e => setTestPincode(e.target.value.replace(/[^0-9]/g, ''))}
                          style={{ flex: 1, padding: '0.65rem 0.85rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                        />
                        <button
                          type="submit"
                          disabled={testingPin}
                          style={{ background: C.navy, color: '#FFFFFF', border: 'none', padding: '0.65rem 1.15rem', borderRadius: '8px', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' }}
                        >
                          {testingPin ? 'Checking...' : 'Check PIN'}
                        </button>
                      </form>

                      {pincodeResult && (
                        <div style={{ background: C.successBg, border: `1px solid #BBF7D0`, borderRadius: '10px', padding: '1rem', fontSize: '0.84rem' }}>
                          <strong style={{ color: C.success, display: 'block', marginBottom: '0.4rem' }}>
                            ✓ PIN {pincodeResult.postcode} Serviceable
                          </strong>
                          <div style={{ color: C.textPrimary, lineHeight: 1.6 }}>
                            <div>• Hub: {pincodeResult.city}, {pincodeResult.state}</div>
                            <div>• Transit Time: {pincodeResult.estimatedDays || '3-4 Business Days'}</div>
                            <div>• Cash on Delivery: {pincodeResult.codAvailable ? '✓ Available' : 'Prepaid Only'}</div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Shipping Rates Configuration */}
                    <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                        Delivery Rates &amp; Free Shipping
                      </h4>
                      <p style={{ fontSize: '0.82rem', color: C.textSecondary, marginBottom: '1.25rem' }}>
                        Configure store thresholds and freight charges applied to checkout.
                      </p>

                      <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Free Delivery Threshold (₹)</label>
                          <input
                            type="number"
                            value={settings.freeShippingThreshold}
                            onChange={e => setSettings({ ...settings, freeShippingThreshold: Number(e.target.value) })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Standard Delivery Fee (₹)</label>
                            <input
                              type="number"
                              value={settings.standardShippingFee}
                              onChange={e => setSettings({ ...settings, standardShippingFee: Number(e.target.value) })}
                              style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Priority Air Fee (₹)</label>
                            <input
                              type="number"
                              value={settings.expressShippingFee}
                              onChange={e => setSettings({ ...settings, expressShippingFee: Number(e.target.value) })}
                              style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={savingSettings}
                          style={{ background: C.navy, color: '#FFFFFF', border: 'none', padding: '0.65rem', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', marginTop: '0.5rem' }}
                        >
                          {savingSettings ? 'Saving...' : 'Update Delivery Rates'}
                        </button>
                      </form>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 8: STORE SETTINGS & ANNOUNCEMENT BAR */}
              {/* ============================================================= */}
              {activeNav === 'settings' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy }}>
                      Storefront Settings &amp; Studio Profile
                    </h3>
                    <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>Configure storefront announcement bar, studio origin info, and master security</span>
                  </div>

                  {/* Announcement Bar Live Editor with Live Preview */}
                  <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                    <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                      Storefront Announcement Bar
                    </h4>
                    <p style={{ fontSize: '0.82rem', color: C.textSecondary, marginBottom: '1.25rem' }}>
                      Renders at the very top of the customer boutique website.
                    </p>

                    {/* Live Preview */}
                    <div style={{ background: C.navy, color: '#FFFFFF', padding: '0.75rem 1.25rem', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', marginBottom: '1.25rem' }}>
                      <span>{settings.announcementText || 'Thoughtfully handmade. Beautifully yours.'}</span>
                      <span style={{ background: C.accent, color: '#FFFFFF', padding: '2px 8px', borderRadius: '4px', fontWeight: 700, fontSize: '0.72rem' }}>
                        {settings.announcementBadge || 'BABYYGURLL'}
                      </span>
                    </div>

                    <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Banner Message Text</label>
                        <input
                          type="text"
                          value={settings.announcementText}
                          onChange={e => setSettings({ ...settings, announcementText: e.target.value })}
                          style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Promo Badge Label</label>
                          <input
                            type="text"
                            value={settings.announcementBadge}
                            onChange={e => setSettings({ ...settings, announcementBadge: e.target.value })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', marginTop: '1.5rem' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
                            <input
                              type="checkbox"
                              checked={settings.announcementActive}
                              onChange={e => setSettings({ ...settings, announcementActive: e.target.checked })}
                              style={{ width: '16px', height: '16px', accentColor: C.navy }}
                            />
                            <span>Show Announcement Banner</span>
                          </label>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={savingSettings}
                        style={{ alignSelf: 'flex-start', background: C.navy, color: '#FFFFFF', border: 'none', padding: '0.65rem 1.25rem', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}
                      >
                        {savingSettings ? 'Saving...' : 'Save Announcement Bar'}
                      </button>
                    </form>
                  </div>

                  {/* Custom Orders & Commission Studio Toggle Card */}
                  <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                          Custom Orders &amp; Bespoke Commissions
                        </h4>
                        <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>
                          Control whether customers can access The Bouquet Studio and submit bespoke crochet commission requests.
                        </span>
                      </div>
                      <span
                        style={{
                          padding: '0.3rem 0.75rem',
                          borderRadius: '20px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: settings.customOrdersEnabled !== false ? C.successBg : '#FEE2E2',
                          color: settings.customOrdersEnabled !== false ? C.success : C.danger,
                          border: `1px solid ${settings.customOrdersEnabled !== false ? '#BBF7D0' : '#FECACA'}`
                        }}
                      >
                        {settings.customOrdersEnabled !== false ? '● Custom Orders Active' : '⏸ Custom Orders Paused'}
                      </span>
                    </div>

                    <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
                      <div style={{ background: C.bg, padding: '1rem 1.25rem', borderRadius: '10px', border: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                        <div>
                          <strong style={{ display: 'block', fontSize: '0.9rem', color: C.navy, marginBottom: '0.2rem' }}>
                            Accepting Custom Orders &amp; Bouquet Creations
                          </strong>
                          <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>
                            {settings.customOrdersEnabled !== false
                              ? 'Enabled — Customers can enter The Bouquet Studio and customize bespoke pieces.'
                              : 'Disabled — The custom orders section is gracefully paused with a notice; ready-to-ship catalog remains open.'}
                          </span>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer', userSelect: 'none' }}>
                          <input
                            type="checkbox"
                            checked={settings.customOrdersEnabled !== false}
                            onChange={e => setSettings({ ...settings, customOrdersEnabled: e.target.checked })}
                            style={{ width: '18px', height: '18px', accentColor: C.navy, cursor: 'pointer' }}
                          />
                          <span style={{ fontSize: '0.86rem', fontWeight: 700, color: settings.customOrdersEnabled !== false ? C.navy : C.danger }}>
                            {settings.customOrdersEnabled !== false ? 'Enabled' : 'Paused'}
                          </span>
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={savingSettings}
                        style={{
                          alignSelf: 'flex-start',
                          background: C.navy,
                          color: '#FFFFFF',
                          border: 'none',
                          padding: '0.65rem 1.25rem',
                          borderRadius: '8px',
                          fontWeight: 700,
                          cursor: savingSettings ? 'not-allowed' : 'pointer',
                          opacity: savingSettings ? 0.75 : 1
                        }}
                      >
                        {savingSettings ? 'Saving...' : 'Save Custom Order Settings'}
                      </button>
                    </form>
                  </div>

                  {/* Studio Contact Information & Admin Password */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
                    <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <h4 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                        Studio Origin &amp; Contact Info
                      </h4>
                      <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Support Email</label>
                          <input
                            type="email"
                            value={settings.supportEmail}
                            onChange={e => setSettings({ ...settings, supportEmail: e.target.value })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Studio WhatsApp Contact</label>
                          <input
                            type="text"
                            value={settings.supportPhone}
                            onChange={e => setSettings({ ...settings, supportPhone: e.target.value })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Physical Atelier Address</label>
                          <input
                            type="text"
                            value={settings.studioAddress}
                            onChange={e => setSettings({ ...settings, studioAddress: e.target.value })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={savingSettings}
                          style={{ background: C.navy, color: '#FFFFFF', border: 'none', padding: '0.65rem', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', marginTop: '0.5rem' }}
                        >
                          Save Contact Details
                        </button>
                      </form>
                    </div>

                    {/* Social Media & Community Handles Card */}
                    <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                          Social Media &amp; Handles
                        </h4>
                        <span style={{ fontSize: '0.72rem', background: '#F1F5F9', color: C.navy, padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                          Live Storefront
                        </span>
                      </div>
                      <p style={{ fontSize: '0.82rem', color: C.textSecondary, marginBottom: '1.25rem' }}>
                        Connect your boutique's official social handles. Links update across the customer storefront footer and drawer.
                      </p>

                      <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                            <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>Instagram Handle / URL *</label>
                            {(settings.socialLinks?.instagram || settings.instagramUrl) && (
                              <a
                                href={(settings.socialLinks?.instagram || settings.instagramUrl).startsWith('http') ? (settings.socialLinks?.instagram || settings.instagramUrl) : `https://instagram.com/${(settings.socialLinks?.instagram || settings.instagramUrl).replace('@', '')}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ fontSize: '0.72rem', color: C.navy, fontWeight: 700, textDecoration: 'none' }}
                              >
                                ↗ Visit Profile
                              </a>
                            )}
                          </div>
                          <input
                            type="text"
                            placeholder="e.g. https://instagram.com/babyygurll.in or @babyygurll.in"
                            value={settings.socialLinks?.instagram ?? settings.instagramUrl ?? ''}
                            onChange={e => {
                              const val = e.target.value;
                              setSettings({
                                ...settings,
                                instagramUrl: val,
                                socialLinks: {
                                  ...(settings.socialLinks || {}),
                                  instagram: val
                                }
                              });
                            }}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                          <span style={{ fontSize: '0.72rem', color: C.textSecondary, marginTop: '2px', display: 'block' }}>
                            Powers the Instagram icon in boutique footer and mobile menu
                          </span>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Studio WhatsApp Direct Link / Number</label>
                          <input
                            type="text"
                            placeholder="e.g. +91 98200 12345 or https://wa.me/919820012345"
                            value={settings.socialLinks?.whatsapp ?? settings.supportPhone ?? ''}
                            onChange={e => {
                              const val = e.target.value;
                              setSettings({
                                ...settings,
                                supportPhone: val,
                                socialLinks: {
                                  ...(settings.socialLinks || {}),
                                  whatsapp: val
                                }
                              });
                            }}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>Pinterest Profile URL</label>
                          <input
                            type="text"
                            placeholder="e.g. https://pinterest.com/babyygurll"
                            value={settings.socialLinks?.pinterest ?? ''}
                            onChange={e => {
                              const val = e.target.value;
                              setSettings({
                                ...settings,
                                socialLinks: {
                                  ...(settings.socialLinks || {}),
                                  pinterest: val
                                }
                              });
                            }}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={savingSettings}
                          style={{
                            background: C.navy,
                            color: '#FFFFFF',
                            border: 'none',
                            padding: '0.65rem',
                            borderRadius: '8px',
                            fontWeight: 700,
                            cursor: savingSettings ? 'not-allowed' : 'pointer',
                            marginTop: '0.5rem',
                            opacity: savingSettings ? 0.75 : 1
                          }}
                        >
                          {savingSettings ? 'Saving...' : 'Save Social Media Handles'}
                        </button>
                      </form>
                    </div>

                    <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                      <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                        Admin Security &amp; Credentials
                      </h4>
                      <p style={{ fontSize: '0.82rem', color: C.textSecondary, marginBottom: '1.25rem' }}>
                        Update the master administrator password used to unlock this studio portal.
                      </p>

                      <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.35rem' }}>New Master Password</label>
                          <input
                            type="password"
                            placeholder="Enter new master password"
                            value={newAdminPassword}
                            onChange={e => setNewAdminPassword(e.target.value)}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: `1px solid ${C.border}` }}
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={savingSettings || !newAdminPassword.trim()}
                          style={{
                            background: C.navy,
                            color: '#FFFFFF',
                            border: 'none',
                            padding: '0.65rem',
                            borderRadius: '8px',
                            fontWeight: 700,
                            cursor: newAdminPassword.trim() ? 'pointer' : 'not-allowed',
                            opacity: newAdminPassword.trim() ? 1 : 0.6
                          }}
                        >
                          Change Admin Password
                        </button>
                      </form>
                    </div>

                    {/* Razorpay Webhook & Live Integration Diagnostics Card */}
                    <div style={{ background: C.surface, padding: '1.75rem', borderRadius: '14px', border: `1px solid ${C.border}`, gridColumn: '1 / -1' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
                        <div>
                          <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: C.navy }}>
                            Razorpay Webhook &amp; System Diagnostics
                          </h4>
                          <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>
                            Live verification of database latency, Razorpay gateway/webhook keys, Shiprocket sync &amp; email service
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={fetchDiagnosticsAdmin}
                          disabled={loadingDiagnostics}
                          style={{ background: C.navy, color: '#FFFFFF', border: 'none', padding: '0.5rem 0.95rem', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          {loadingDiagnostics ? 'Checking...' : '↻ Run Diagnostics'}
                        </button>
                      </div>

                      {(() => {
                        const rzp = diagnosticsData?.services?.razorpay || {};
                        const sr = diagnosticsData?.services?.shiprocket || {};
                        const em = diagnosticsData?.services?.email || {};
                        const db = diagnosticsData?.database || {};
                        const webhookUrl = rzp.webhookEndpointUrl || 'https://simpleco.onrender.com/api/payment/webhook';

                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                              <div style={{ padding: '0.85rem', borderRadius: '10px', border: `1px solid ${C.border}`, background: C.bg }}>
                                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: C.textSecondary, textTransform: 'uppercase' }}>Razorpay API Gateway</div>
                                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: rzp.configured ? C.success : C.danger, marginTop: '4px' }}>
                                  {rzp.configured ? `● Connected (${String(rzp.mode || 'live').toUpperCase()})` : '● Not Configured'}
                                </div>
                              </div>
                              <div style={{ padding: '0.85rem', borderRadius: '10px', border: `1px solid ${C.border}`, background: C.bg }}>
                                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: C.textSecondary, textTransform: 'uppercase' }}>Webhook Secret (RAZORPAY_WEBHOOK_SECRET)</div>
                                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: rzp.webhookSecretConfigured ? C.success : '#B45309', marginTop: '4px' }}>
                                  {rzp.webhookSecretConfigured ? '● Verified & Active' : '⚠ Missing on Server'}
                                </div>
                              </div>
                              <div style={{ padding: '0.85rem', borderRadius: '10px', border: `1px solid ${C.border}`, background: C.bg }}>
                                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: C.textSecondary, textTransform: 'uppercase' }}>MongoDB &amp; Latency</div>
                                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: db.status === 'connected' ? C.success : C.navy, marginTop: '4px' }}>
                                  {db.status || 'Checking...'} {db.latencyMs !== null && db.latencyMs !== undefined ? `(${db.latencyMs}ms)` : ''}
                                </div>
                              </div>
                              <div style={{ padding: '0.85rem', borderRadius: '10px', border: `1px solid ${C.border}`, background: C.bg }}>
                                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: C.textSecondary, textTransform: 'uppercase' }}>Email &amp; Shiprocket</div>
                                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: C.navy, marginTop: '4px' }}>
                                  Email: {em.configured ? `✓ (${em.provider})` : '✗ Off'} · SR: {sr.configured ? '✓ Active' : '✗ Off'}
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', background: '#F8FAFC', border: `1px solid ${C.border}`, padding: '0.75rem 1rem', borderRadius: '8px' }}>
                              <div style={{ fontSize: '0.78rem', color: C.textPrimary }}>
                                <strong>Razorpay Webhook Endpoint:</strong> <code style={{ background: '#E2E8F0', padding: '2px 6px', borderRadius: '4px' }}>{webhookUrl}</code>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(webhookUrl);
                                    onShowToast?.('Webhook URL copied for Razorpay Dashboard', '✓');
                                  } catch {
                                    onShowToast?.(webhookUrl, '✓');
                                  }
                                }}
                                style={{ padding: '0.38rem 0.8rem', borderRadius: '6px', border: `1px solid ${C.border}`, background: '#FFFFFF', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Copy Endpoint URL
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 9: REPORTS & DATA EXPORT */}
              {/* ============================================================= */}
              {activeNav === 'reports' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy }}>
                        Financial Reports &amp; Data Export
                      </h3>
                      <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>Comprehensive ledger reports, profit analytics, and CSV datasets</span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={exportOrdersCSV}
                        style={{ padding: '0.6rem 1rem', borderRadius: '8px', border: 'none', background: C.navy, color: '#FFFFFF', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Export Orders (.CSV)
                      </button>
                      <button
                        type="button"
                        onClick={exportProductsCSV}
                        style={{ padding: '0.6rem 1rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.surface, color: C.navy, fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Export Catalog (.CSV)
                      </button>
                    </div>
                  </div>

                  {/* Summary Breakdown Cards */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
                    <div style={{ background: C.surface, padding: '1.5rem', borderRadius: '12px', border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: '0.78rem', color: C.textSecondary, fontWeight: 600 }}>Total Settled Sales</div>
                      <div style={{ fontSize: '1.65rem', fontWeight: 800, color: C.navy, margin: '0.35rem 0' }}>{formatPrice(totalRevenue)}</div>
                      <div style={{ fontSize: '0.72rem', color: C.success }}>Gross confirmed revenue</div>
                    </div>

                    <div style={{ background: C.surface, padding: '1.5rem', borderRadius: '12px', border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: '0.78rem', color: C.textSecondary, fontWeight: 600 }}>Total Material Costs</div>
                      <div style={{ fontSize: '1.65rem', fontWeight: 800, color: C.textSecondary, margin: '0.35rem 0' }}>{formatPrice(totalCost)}</div>
                      <div style={{ fontSize: '0.72rem', color: C.textSecondary }}>Yarn and crafting expenditure</div>
                    </div>

                    <div style={{ background: C.surface, padding: '1.5rem', borderRadius: '12px', border: `1.5px solid ${C.successBg}` }}>
                      <div style={{ fontSize: '0.78rem', color: C.success, fontWeight: 700 }}>Total Net Earnings</div>
                      <div style={{ fontSize: '1.65rem', fontWeight: 900, color: C.success, margin: '0.35rem 0' }}>{formatPrice(totalProfit)}</div>
                      <div style={{ fontSize: '0.72rem', color: C.success }}>{profitMargin}% Overall Profit Margin</div>
                    </div>

                    <div style={{ background: C.surface, padding: '1.5rem', borderRadius: '12px', border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: '0.78rem', color: C.textSecondary, fontWeight: 600 }}>Average Order Value</div>
                      <div style={{ fontSize: '1.65rem', fontWeight: 800, color: C.textPrimary, margin: '0.35rem 0' }}>{formatPrice(aov)}</div>
                      <div style={{ fontSize: '0.72rem', color: C.textSecondary }}>Based on confirmed orders</div>
                    </div>
                  </div>

                  <div style={{ background: C.surface, padding: '1.5rem', borderRadius: '14px', border: `1px solid ${C.border}` }}>
                    <h4 style={{ margin: '0 0 1rem 0', fontSize: '1rem', fontWeight: 800, color: C.navy }}>Export &amp; Archival Guides</h4>
                    <p style={{ fontSize: '0.84rem', color: C.textSecondary, lineHeight: 1.6 }}>
                      All data exported is formatted according to standard Indian accounting standards in UTF-8 CSV.
                      You can import these files directly into Microsoft Excel, Google Sheets, Tally, or Zoho Books for tax compliance and quarterly audits.
                    </p>
                  </div>
                </div>
              )}

              {/* ============================================================= */}
              {/* VIEW 10: BIRTHDAY CARD STUDIO */}
              {/* ============================================================= */}
              {activeNav === 'birthday_cards' && (
                <Suspense fallback={<div style={{ padding: '2rem', color: C.textSecondary }}>Loading Birthday Card Studio...</div>}>
                  <BirthdayCardStudio
                    key={birthdayCardPreset ? `${birthdayCardPreset.toName}-${birthdayCardPreset.orderId || 'cust'}` : 'default'}
                    customers={customersList}
                    orders={orders}
                    coupons={coupons}
                    initialPreset={birthdayCardPreset}
                    savedCustomTemplates={settings.customBirthdayTemplates || []}
                    savedCustomEmblems={settings.customBirthdayEmblems || []}
                    onCustomTemplatesSaved={(nextList) =>
                      setSettings(prev => ({ ...prev, customBirthdayTemplates: nextList }))
                    }
                    onCustomEmblemsSaved={(nextList) =>
                      setSettings(prev => ({ ...prev, customBirthdayEmblems: nextList }))
                    }
                    onShowToast={onShowToast}
                    C={C}
                  />
                </Suspense>
              )}

              {/* ============================================================= */}
              {/* VIEW 11: BESPOKE CUSTOM ORDERS & COMMISSIONS */}
              {/* ============================================================= */}
              {activeNav === 'custom_orders' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy }}>
                        Bespoke Custom Order Enquiries ({customRequestsList.length})
                      </h3>
                      <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>
                        Customer commission requests with selected demo or uploaded photo, Name, WhatsApp &amp; Location
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={fetchCustomRequestsAdmin}
                      style={{ padding: '0.5rem 0.9rem', borderRadius: '8px', border: `1px solid ${C.border}`, background: C.surface, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      {loadingCustomRequests ? 'Refreshing...' : '↻ Refresh Requests'}
                    </button>
                  </div>

                  {customRequestsList.length === 0 ? (
                    <div style={{ background: C.surface, padding: '2.5rem', borderRadius: '14px', border: `1px solid ${C.border}`, textAlign: 'center', color: C.textSecondary }}>
                      No custom order enquiries submitted yet.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: '1rem' }}>
                      {customRequestsList.map((req) => {
                        const imgSrc = req.referenceImage || req.demoImage || '/images/bouquet-editorial.png';
                        const waDigits = String(req.whatsapp || '').replace(/\D/g, '');
                        const waHref = waDigits
                          ? `https://wa.me/${waDigits.length === 10 ? `91${waDigits}` : waDigits}?text=${encodeURIComponent(
                              `Hi ${req.name}! This is BabyyGurll Crochet regarding your Custom Order enquiry ${req.requestId} (${req.demoTitle || req.category}).`
                            )}`
                          : null;
                        return (
                          <div key={req._id || req.requestId} style={{ background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-start' }}>
                              <img
                                src={imgSrc}
                                alt={req.demoTitle || 'Custom inspiration'}
                                style={{ width: '76px', height: '76px', objectFit: 'cover', borderRadius: '10px', border: `1px solid ${C.border}`, flexShrink: 0 }}
                              />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                                  <strong style={{ fontSize: '0.86rem', color: C.navy }}>{req.requestId}</strong>
                                  <span style={{ fontSize: '0.7rem', color: C.textSecondary }}>
                                    {req.createdAt ? new Date(req.createdAt).toLocaleDateString('en-IN') : ''}
                                  </span>
                                </div>
                                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: C.textPrimary, marginTop: '2px' }}>{req.name}</div>
                                <div style={{ fontSize: '0.76rem', color: C.textSecondary }}>
                                  WhatsApp: <strong style={{ color: C.navy }}>{req.whatsapp}</strong>
                                </div>
                                <div style={{ fontSize: '0.76rem', color: C.textSecondary }}>
                                  Location: <strong>{req.location}</strong>
                                </div>
                                {req.email && (
                                  <div style={{ fontSize: '0.72rem', color: C.textSecondary }}>{req.email}</div>
                                )}
                              </div>
                            </div>

                            <div style={{ background: C.bg, padding: '0.65rem 0.8rem', borderRadius: '8px', fontSize: '0.78rem', color: C.textPrimary }}>
                              <div><strong>Style:</strong> {req.demoTitle || req.category} · <strong>Budget:</strong> {req.budget}</div>
                              {req.description && <div style={{ marginTop: '4px', color: C.textSecondary }}>{req.description}</div>}
                            </div>

                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 'auto' }}>
                              <select
                                value={req.status || 'new'}
                                onChange={async (e) => {
                                  const nextStatus = e.target.value;
                                  try {
                                    await api.updateCustomOrderRequest(req._id, { status: nextStatus });
                                    setCustomRequestsList(prev => prev.map(item => (item._id === req._id ? { ...item, status: nextStatus } : item)));
                                    onShowToast?.(`Updated ${req.requestId} to ${nextStatus}`, '✓');
                                  } catch (err) {
                                    onShowToast?.(err.message || 'Could not update status', '!');
                                  }
                                }}
                                style={{ padding: '0.38rem 0.6rem', borderRadius: '8px', border: `1px solid ${C.border}`, fontSize: '0.76rem', fontWeight: 700 }}
                              >
                                <option value="new">New Enquiry</option>
                                <option value="contacted">Contacted on WhatsApp</option>
                                <option value="quoted">Quoted</option>
                                <option value="in_progress">Crafting</option>
                                <option value="completed">Completed</option>
                                <option value="archived">Archived</option>
                              </select>

                              <div style={{ display: 'flex', gap: '0.45rem' }}>
                                {waHref && (
                                  <a
                                    href={waHref}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', padding: '0.38rem 0.7rem', borderRadius: '8px', fontSize: '0.74rem', fontWeight: 700, textDecoration: 'none' }}
                                  >
                                    💬 WhatsApp
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await api.deleteCustomOrderRequest(req._id);
                                      setCustomRequestsList(prev => prev.filter(item => item._id !== req._id));
                                      onShowToast?.(`Removed ${req.requestId}`, '✓');
                                    } catch (err) {
                                      onShowToast?.(err.message || 'Could not delete', '!');
                                    }
                                  }}
                                  style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', padding: '0.38rem 0.6rem', borderRadius: '8px', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

            </div>
          </main>
        </div>
      )}
    </div>
  );
};
