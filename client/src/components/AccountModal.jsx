import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api } from '../services/api';
import { IconPackage, IconUser, IconRefresh, IconArrowRight, IconCheck, IconTruck, IconSparkles, IconPrinter, IconGift, IconEye, IconEyeOff, IconClose } from './Icons';
import { PrintReceiptModal } from './PrintReceiptModal';

export const AccountModal = ({ isOpen, onClose, onOpenAddressModal, onShowToast }) => {
  const { user, login, register, logout, forgotPassword, deleteAddress, setDefaultAddress } = useAuth();
  const { formatPrice, yarnPoints, redeemYarnPoints } = useCart();

  // Top-level account contents: 'orders', 'address', 'rewards', 'logout'
  const [activeNav, setActiveNav] = useState('orders');

  // Sub-categories inside orders: 'in-progress', 'delivered', 'return', 'cancelled'
  const [orderSubtab, setOrderSubtab] = useState('in-progress');

  // ID of the in-progress order currently displaying expanded live tracking
  const [expandedTrackId, setExpandedTrackId] = useState(null);

  // Active order to print receipt
  const [printingOrder, setPrintingOrder] = useState(null);

  // Auth mode if user is not logged in: 'login', 'register', or 'forgot'
  const [authMode, setAuthMode] = useState('login');
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register form state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Forgot password form state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);

  // Fetch orders whenever user is logged in and modal opens
  const fetchUserOrders = async () => {
    if (!user?.email) return;
    try {
      setLoadingOrders(true);
      const res = await api.getOrders(user.email);
      const list = res.data || [];
      setOrders(list);
      setLoadingOrders(false);

      // Auto-expand first in-progress order if none selected
      const inProg = list.filter(o => o.statusCode !== 'delivered' && o.statusCode !== 'returned' && o.statusCode !== 'cancelled');
      if (inProg.length > 0 && !expandedTrackId) {
        setExpandedTrackId(inProg[0].orderId);
      }
    } catch (err) {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (user && user.isLoggedIn) {
      fetchUserOrders();
    }
  }, [user, isOpen]);

  // Lock body scroll and handle Escape key for full-screen portal
  useEffect(() => {
    if (isOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e) => {
        if (e.key === 'Escape') onClose();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    const res = await login(loginEmail, loginPassword);
    if (res.success) {
      onShowToast(`Welcome back, ${res.user.name}`, '✓');
      setActiveNav('orders');
    } else {
      onShowToast(res.message, '!');
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    const res = await register({
      name: regName,
      email: regEmail,
      phone: regPhone,
      password: regPassword
    });
    if (res.success) {
      onShowToast('Account created successfully', '✓');
      setActiveNav('orders');
    } else {
      onShowToast(res.message, '!');
    }
  };

  const handleLogout = () => {
    logout();
    onShowToast('Signed out successfully', '✓');
    setActiveNav('orders');
  };

  const handleAdvanceStage = async (orderId) => {
    try {
      const res = await api.advanceOrderStage(orderId);
      if (res.data) {
        setOrders(prev => prev.map(o => o.orderId === orderId ? res.data : o));
        if (res.data.statusStage === 4) {
          onShowToast(`Order #${orderId} marked as delivered`, '✓');
          // Switch to delivered subtab so user can see it right away
          setOrderSubtab('delivered');
        } else {
          onShowToast(`Order #${orderId} updated: ${res.data.statusLabel}`, '✓');
        }
      }
    } catch (err) {
      onShowToast('Could not advance order stage', '!');
    }
  };

  const handleInitiateReturn = async (orderId) => {
    const reason = window.prompt(
      `Request Return for Order #${orderId}:\nPlease state your reason (e.g. Size/Color exchange, Changed mind):`,
      'Exchange for Sage Green colorway'
    );
    if (!reason || !reason.trim()) return;

    try {
      const res = await api.requestReturn(orderId, reason.trim());
      if (res.data) {
        setOrders(prev => prev.map(o => o.orderId === orderId ? res.data : o));
        onShowToast(`Return request submitted for #${orderId}`, '✓');
        setOrderSubtab('return');
      }
    } catch (err) {
      onShowToast(err.message || 'Could not process return request', '!');
    }
  };

  const handleCancelOrder = async (orderId) => {
    const reason = window.prompt(
      `Cancel Order #${orderId}?\nPlease state your cancellation reason (e.g. Changed mind, Placed duplicate order, Need alternate size):`,
      'Changed mind / Placed by mistake'
    );
    if (!reason || !reason.trim()) return;

    try {
      const res = await api.cancelOrder(orderId, reason.trim());
      if (res.data) {
        setOrders(prev => prev.map(o => o.orderId === orderId ? res.data : o));
        onShowToast(`Order #${orderId} has been cancelled`, '✓');
        setOrderSubtab('cancelled');
      }
    } catch (err) {
      onShowToast(err.message || 'Could not cancel order', '!');
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (!forgotEmail || !forgotEmail.trim()) {
      onShowToast('Please enter your registered email address', '!');
      return;
    }
    if (forgotNewPassword.length < 6) {
      onShowToast('New password must be at least 6 characters', '!');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      onShowToast('Passwords do not match. Please verify.', '!');
      return;
    }

    try {
      setForgotLoading(true);
      const res = await forgotPassword(forgotEmail.trim(), forgotNewPassword);
      setForgotLoading(false);
      if (res.success) {
        onShowToast('Password reset successfully! Please sign in.', '✓');
        setLoginEmail(forgotEmail.trim());
        setLoginPassword('');
        setForgotNewPassword('');
        setForgotConfirmPassword('');
        setAuthMode('login');
      } else {
        onShowToast(res.message || 'Password reset failed', '!');
      }
    } catch (err) {
      setForgotLoading(false);
      onShowToast(err.message || 'Password reset failed', '!');
    }
  };

  // Filter orders by sub-category
  const inProgressOrders = orders.filter(o => o.statusCode !== 'delivered' && o.statusCode !== 'returned' && o.statusCode !== 'cancelled');
  const returnOrders = orders.filter(o => o.statusCode === 'returned');
  const deliveredOrders = orders.filter(o => o.statusCode === 'delivered');
  const cancelledOrders = orders.filter(o => o.statusCode === 'cancelled');

  const initials = user?.name ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) : 'BG';

  return (
    <div className="full-screen-account-page" role="dialog" aria-modal="true" aria-label="Customer Account Portal">
      {/* Top Sticky Header */}
      <header className="account-page-topbar">
        <div className="account-page-brand">
          <div className="account-page-brand-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3c-4.97 0-9 4.03-9 9 0 2.12.74 4.07 1.97 5.61L12 21l7.03-3.39A8.97 8.97 0 0 0 21 12c0-4.97-4.03-9-9-9z"></path>
              <path d="M12 7a5 5 0 0 0-5 5c0 1.93.98 3.63 2.47 4.63"></path>
            </svg>
          </div>
          <div className="account-page-brand-text">
            <span className="account-brand-title">
              BabyyGurll <span style={{ color: 'var(--primary)' }}>Crochet</span>
            </span>
            <span className="account-brand-subtitle">Customer Account & Orders</span>
          </div>
        </div>

        <button 
          className="btn-back-to-store" 
          onClick={onClose}
          aria-label="Back to Storefront"
        >
          <span className="back-arrow-icon" style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}>
            <IconArrowRight size={14} />
          </span>
          <span className="back-text-label">Back to Store</span>
        </button>
      </header>

      {/* Main Account Portal Container */}
      <main className="account-page-container">
        {/* Logged In View */}
        {user?.isLoggedIn ? (
          <div>
            {/* User Profile Header Banner */}
            <div className="profile-hero">
              <div className="profile-hero-left">
                <div className="profile-avatar-large">{initials}</div>
                <div className="profile-info">
                  <h3>{user.name}</h3>
                  <p>{user.email} {user.phone ? `• Mobile: ${user.phone}` : ''}</p>
                  <span className="tier-badge">{user.memberTier || 'VIP Member'}</span>
                </div>
              </div>

              {/* Profile Quick Stats */}
              <div className="profile-quick-stats">
                <div className="quick-stat-box">
                  <div className="quick-stat-val">{orders.length}</div>
                  <div className="quick-stat-label">Total Orders</div>
                </div>
                <div className="quick-stat-box">
                  <div className="quick-stat-val" style={{ color: 'var(--primary)' }}>{inProgressOrders.length}</div>
                  <div className="quick-stat-label">In-Progress</div>
                </div>
                <div className="quick-stat-box">
                  <div className="quick-stat-val">{user.savedAddresses ? user.savedAddresses.length : 0}</div>
                  <div className="quick-stat-label">Saved Addresses</div>
                </div>
              </div>
            </div>

            {/* Account Page Contents Navigation: Orders, Address, Logout */}
            <div className="account-main-nav" role="tablist">
              <button 
                className={`account-nav-btn ${activeNav === 'orders' ? 'active' : ''}`}
                onClick={() => setActiveNav('orders')}
                role="tab"
                aria-selected={activeNav === 'orders'}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
              >
                <IconPackage size={16} />
                <span>Orders</span>
              </button>
              <button 
                className={`account-nav-btn ${activeNav === 'address' ? 'active' : ''}`}
                onClick={() => setActiveNav('address')}
                role="tab"
                aria-selected={activeNav === 'address'}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
              >
                <IconUser size={16} />
                <span>Addresses</span>
              </button>
              <button 
                className={`account-nav-btn ${activeNav === 'rewards' ? 'active' : ''}`}
                onClick={() => setActiveNav('rewards')}
                role="tab"
                aria-selected={activeNav === 'rewards'}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
              >
                <IconSparkles size={16} />
                <span>Yarn Points ({yarnPoints})</span>
              </button>
              <button 
                className="account-nav-btn logout-nav-btn"
                onClick={handleLogout}
                title="Log out of your account"
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
              >
                <IconArrowRight size={16} />
                <span>Sign Out</span>
              </button>
            </div>

            {/* ========================================================
                TAB 1: ORDERS (in-progress, return, delivered)
               ======================================================== */}
            {activeNav === 'orders' && (
              <div className="account-orders-section">
                {/* Order Sub-tabs */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                  <div className="order-subtabs-bar" style={{ marginBottom: 0 }}>
                    <button 
                      className={`order-subtab-pill ${orderSubtab === 'all' ? 'active' : ''}`}
                      onClick={() => setOrderSubtab('all')}
                    >
                      <span>All</span>
                      <span className="subtab-count-badge">{orders.length}</span>
                    </button>
                    <button 
                      className={`order-subtab-pill ${orderSubtab === 'in-progress' ? 'active' : ''}`}
                      onClick={() => setOrderSubtab('in-progress')}
                    >
                      <span>In-Progress</span>
                      <span className="subtab-count-badge">{inProgressOrders.length}</span>
                    </button>
                    <button 
                      className={`order-subtab-pill ${orderSubtab === 'delivered' ? 'active' : ''}`}
                      onClick={() => setOrderSubtab('delivered')}
                    >
                      <span>Delivered</span>
                      <span className="subtab-count-badge">{deliveredOrders.length}</span>
                    </button>
                    <button 
                      className={`order-subtab-pill ${orderSubtab === 'return' ? 'active' : ''}`}
                      onClick={() => setOrderSubtab('return')}
                    >
                      <span>Return</span>
                      <span className="subtab-count-badge">{returnOrders.length}</span>
                    </button>
                    <button 
                      className={`order-subtab-pill ${orderSubtab === 'cancelled' ? 'active' : ''}`}
                      onClick={() => setOrderSubtab('cancelled')}
                    >
                      <span>Cancelled</span>
                      <span className="subtab-count-badge">{cancelledOrders.length}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      fetchUserOrders();
                      onShowToast('Orders list refreshed', '✓');
                    }}
                    style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '20px', padding: '0.4rem 0.85rem', fontSize: '0.78rem', color: '#475569', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}
                  >
                    <IconRefresh size={13} />
                    <span>Refresh</span>
                  </button>
                </div>

                {loadingOrders && (
                  <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--text-muted)' }}>
                    <div style={{ width: '28px', height: '28px', border: '2px solid #E2E8F0', borderTopColor: 'var(--primary)', borderRadius: '50%', margin: '0 auto', animation: 'spin 0.8s linear infinite' }}></div>
                    <p style={{ marginTop: '0.75rem', fontSize: '0.88rem' }}>Loading your orders...</p>
                  </div>
                )}

                {/* Subtab Content: ALL / IN-PROGRESS */}
                {(orderSubtab === 'all' || orderSubtab === 'in-progress') && (
                  <div className="orders-list-container">
                    {(orderSubtab === 'all' ? orders : inProgressOrders).length === 0 ? (
                      <div className="empty-subtab-box">
                        <div className="empty-icon" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <IconPackage size={36} />
                        </div>
                        <h4>{orderSubtab === 'all' ? 'No Orders Found' : 'No In-Progress Orders'}</h4>
                        <p>{orderSubtab === 'all' ? 'You have not placed any orders yet. Discover our handmade crochet collection!' : "You don't have any orders currently being crafted or in transit."}</p>
                      </div>
                    ) : (
                      (orderSubtab === 'all' ? orders : inProgressOrders).map((ord) => {
                        const isExpanded = expandedTrackId === ord.orderId;
                        const totalSteps = ord.timeline?.length || 5;
                        const progressWidth = Math.min(84, (ord.statusStage / (totalSteps - 1)) * 84);

                        return (
                          <div key={ord.orderId} className="in-progress-order-block">
                            <div className="order-header-meta">
                              <div>
                                <span className="order-number-badge">Order #{ord.orderId}</span>
                                <span className="order-placed-date">Placed {ord.dateFormatted}</span>
                              </div>
                              <span className={`tracker-status-pill status-pill-${ord.statusCode}`}>
                                {ord.statusLabel}
                              </span>
                            </div>

                            {/* Items List */}
                            <div className="order-items-snippet">
                              {ord.items && ord.items.map((item, i) => (
                                <div key={i} className="order-item-mini-row">
                                  <img src={item.image} alt={item.name} className="order-item-mini-img" />
                                  <div className="order-item-mini-info">
                                    <div className="mini-name">{item.name}</div>
                                    <div className="mini-sub">{item.color} • Qty {item.quantity}</div>
                                  </div>
                                  <div className="mini-price">{formatPrice(item.price * item.quantity)}</div>
                                </div>
                              ))}
                            </div>

                            <div className="order-meta-footer">
                              {ord.trackingNumber &&
                                !/^TRK-.*-IN$/i.test(String(ord.trackingNumber).trim()) &&
                                !/^AWB-BGC-/i.test(String(ord.trackingNumber).trim()) &&
                                (ord.shiprocketCourier || ord.carrier) &&
                                ord.estimatedDelivery && (
                                  <div className="est-delivery-text">
                                    Est. Delivery: <strong>{ord.estimatedDelivery}</strong>
                                  </div>
                                )}
                              <div className="order-grand-total">
                                Total: <strong>{formatPrice(ord.total)}</strong>
                              </div>
                            </div>

                            {/* ========================================================
                                ACTION BUTTONS UNDER ORDER ITEM
                               ======================================================== */}
                            <div className="in-progress-btn-wrapper" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                              <button 
                                className={`btn-track-in-progress ${isExpanded ? 'active' : ''}`}
                                onClick={() => setExpandedTrackId(isExpanded ? null : ord.orderId)}
                                aria-expanded={isExpanded}
                                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
                              >
                                <IconTruck size={15} />
                                <span>{isExpanded ? 'Hide Order Details' : 'View Order Details & Tracking'}</span>
                              </button>
                              <button 
                                type="button"
                                className="btn-delivered-action invoice"
                                onClick={() => setPrintingOrder(ord)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                              >
                                <IconPrinter size={13} />
                                <span>Receipt & Care Guide</span>
                              </button>
                            </div>

                            {/* EXPANDED LIVE ORDER DETAILS CONTAINER (Only place Cancel appears) */}
                            {isExpanded && (
                              <div className="inline-live-tracking-panel">
                                <div className="tracking-courier-banner">
                                  <div>
                                    <span className="courier-badge">Order Details</span>
                                    <div className="courier-name">Tracked Express Delivery</div>
                                    <div className="waybill-code">Waybill / Tracking: <code>{ord.trackingNumber}</code></div>
                                  </div>
                                  <button 
                                    className="btn-sim-advance-inline"
                                    onClick={() => handleAdvanceStage(ord.orderId)}
                                    title="Simulate next tracking stage"
                                  >
                                    Advance Stage
                                  </button>
                                </div>

                                {/* Step-by-Step Progress Timeline */}
                                <div className="inline-stepper">
                                  <div className="inline-stepper-line-bg"></div>
                                  <div 
                                    className="inline-stepper-line-fill" 
                                    style={{ width: `${progressWidth}%` }}
                                  ></div>

                                  {ord.timeline && ord.timeline.map((step, idx) => {
                                    const isDone = step.completed;
                                    const isCurrent = step.current;
                                    return (
                                      <div 
                                        key={idx} 
                                        className={`inline-step-node ${isDone ? 'completed' : ''} ${isCurrent ? 'current' : ''}`}
                                      >
                                        <div className="step-node-bubble">
                                          {isDone && !isCurrent && idx < ord.statusStage ? '✓' : (idx + 1)}
                                        </div>
                                        <div className="step-node-label">{step.title}</div>
                                        <div className="step-node-time">{step.time}</div>
                                      </div>
                                    );
                                  })}
                                </div>

                                <div className="tracking-destination-strip">
                                  <span><strong>Delivery Destination:</strong> {ord.shippingAddress?.recipientName}, {ord.shippingAddress?.street}, {ord.shippingAddress?.city}, {ord.shippingAddress?.state} {ord.shippingAddress?.zip}</span>
                                </div>

                                {/* Order Financial & Payment Info */}
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', background: '#F8FAFC', padding: '0.75rem 1rem', borderRadius: '8px', border: '1px solid #E2E8F0', marginTop: '0.75rem', fontSize: '0.82rem' }}>
                                  <div>
                                    <span style={{ color: '#64748B' }}>Payment: </span>
                                    <strong style={{ color: '#0F172A' }}>{ord.paymentMethod || 'Razorpay Online'}</strong>
                                    <span style={{ marginLeft: '0.5rem', padding: '0.15rem 0.45rem', borderRadius: '4px', background: ord.paymentStatus === 'paid' ? '#DCFCE7' : '#FEF3C7', color: ord.paymentStatus === 'paid' ? '#166534' : '#92400E', fontWeight: 600, fontSize: '0.75rem' }}>
                                      {(ord.paymentStatus || 'paid').toUpperCase()}
                                    </span>
                                  </div>
                                  <div style={{ color: '#0F172A', fontWeight: 700 }}>
                                    Total: {formatPrice(ord.total)}
                                  </div>
                                </div>

                                {/* CANCEL ORDER BUTTON ONLY IN ORDER DETAILS */}
                                {ord.statusCode !== 'cancelled' && ord.statusCode !== 'delivered' && (
                                  <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px dashed #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                                    <div style={{ fontSize: '0.8rem', color: '#64748B', maxWidth: '380px' }}>
                                      Need to cancel? If paid online via Razorpay, a 100% full refund of {formatPrice(ord.total)} will be issued back to your source account / UPI.
                                    </div>
                                    <button 
                                      type="button"
                                      className="btn-cancel-order"
                                      onClick={() => handleCancelOrder(ord.orderId)}
                                      title={`Cancel Order #${ord.orderId}`}
                                    >
                                      Cancel Order
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* Subtab Content: RETURN */}
                {orderSubtab === 'return' && (
                  <div className="orders-list-container">
                    {returnOrders.length === 0 ? (
                      <div className="empty-subtab-box">
                        <div className="empty-icon" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <IconRefresh size={36} />
                        </div>
                        <h4>No Return or Exchange Requests</h4>
                        <p>All your crochet treasures are happily loved! If you ever need to exchange an item, you can initiate a return from the Delivered tab.</p>
                      </div>
                    ) : (
                      returnOrders.map((ord) => (
                        <div key={ord.orderId} className="return-order-block">
                          <div className="order-header-meta">
                            <div>
                              <span className="order-number-badge">Order #{ord.orderId}</span>
                              <span className="order-placed-date">Return Logged: {ord.returnDate || ord.dateFormatted}</span>
                            </div>
                            <span className="return-status-badge">
                              {ord.statusLabel || 'Return In Progress'}
                            </span>
                          </div>

                          <div className="order-items-snippet">
                            {ord.items && ord.items.map((item, i) => (
                              <div key={i} className="order-item-mini-row">
                                <img src={item.image} alt={item.name} className="order-item-mini-img" />
                                <div className="order-item-mini-info">
                                  <div className="mini-name">{item.name}</div>
                                  <div className="mini-sub">{item.color} • Qty {item.quantity}</div>
                                </div>
                                <div className="mini-price">{formatPrice(item.price * item.quantity)}</div>
                              </div>
                            ))}
                          </div>

                          <div className="return-spec-box">
                            <div className="spec-row">
                              <span className="spec-title">Reason for Return:</span>
                              <span className="spec-value">{ord.returnReason || 'Exchange for alternate crochet design'}</span>
                            </div>
                            <div className="spec-row">
                              <span className="spec-title">Refund Settlement:</span>
                              <span className="spec-value refund-highlight">{ord.returnStatus || `Full refund of ${formatPrice(ord.total)} credited to UPI`}</span>
                            </div>
                            <div className="spec-row">
                              <span className="spec-title">Reverse Logistics:</span>
                              <span className="spec-value">Doorstep Reverse Pickup (Sealed parcel collected)</span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Subtab Content: DELIVERED */}
                {orderSubtab === 'delivered' && (
                  <div className="orders-list-container">
                    {deliveredOrders.length === 0 ? (
                      <div className="empty-subtab-box">
                        <div className="empty-icon" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <IconPackage size={36} />
                        </div>
                        <h4>No Delivered Orders Yet</h4>
                        <p>When in-progress packages arrive at your doorstep, they will appear here with invoice receipts and return options.</p>
                      </div>
                    ) : (
                      deliveredOrders.map((ord) => (
                        <div key={ord.orderId} className="delivered-order-block">
                          <div className="order-header-meta">
                            <div>
                              <span className="order-number-badge">Order #{ord.orderId}</span>
                              <span className="order-placed-date">
                                {ord.trackingNumber && (ord.shiprocketCourier || ord.carrier) && ord.estimatedDelivery
                                  ? ord.estimatedDelivery
                                  : `Delivered ${ord.dateFormatted}`}
                              </span>
                            </div>
                            <span className="delivered-status-badge">
                              Delivered to Doorstep
                            </span>
                          </div>

                          <div className="order-items-snippet">
                            {ord.items && ord.items.map((item, i) => (
                              <div key={i} className="order-item-mini-row">
                                <img src={item.image} alt={item.name} className="order-item-mini-img" />
                                <div className="order-item-mini-info">
                                  <div className="mini-name">{item.name}</div>
                                  <div className="mini-sub">{item.color} • Qty {item.quantity}</div>
                                </div>
                                <div className="mini-price">{formatPrice(item.price * item.quantity)}</div>
                              </div>
                            ))}
                          </div>

                          <div className="delivered-actions-footer">
                            <div className="order-grand-total">
                              Paid Total: <strong>{formatPrice(ord.total)}</strong>
                            </div>
                            <div className="delivered-btns">
                              <button 
                                className="btn-delivered-action invoice"
                                onClick={() => setPrintingOrder(ord)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                              >
                                <IconPrinter size={13} />
                                <span>Receipt & Care Guide</span>
                              </button>
                              <button 
                                className="btn-delivered-action return"
                                onClick={() => handleInitiateReturn(ord.orderId)}
                              >
                                Request Return
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Subtab Content: CANCELLED */}
                {orderSubtab === 'cancelled' && (
                  <div className="orders-list-container">
                    {cancelledOrders.length === 0 ? (
                      <div className="empty-subtab-box">
                        <div className="empty-icon" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <IconPackage size={36} />
                        </div>
                        <h4>No Cancelled Orders</h4>
                        <p>You do not have any cancelled orders. All your handmade crochet orders are active or delivered.</p>
                      </div>
                    ) : (
                      cancelledOrders.map((ord) => (
                        <div key={ord.orderId} className="cancelled-order-block">
                          <div className="order-header-meta">
                            <div>
                              <span className="order-number-badge">Order #{ord.orderId}</span>
                              <span className="order-placed-date">Placed {ord.dateFormatted} • Cancelled {ord.cancelledAt || 'Recently'}</span>
                            </div>
                            <span className="cancelled-status-badge">
                              Order Cancelled
                            </span>
                          </div>

                          <div className="order-items-snippet">
                            {ord.items && ord.items.map((item, i) => (
                              <div key={i} className="order-item-mini-row">
                                <img src={item.image} alt={item.name} className="order-item-mini-img" />
                                <div className="order-item-mini-info">
                                  <div className="mini-name">{item.name}</div>
                                  <div className="mini-sub">{item.color} • Qty {item.quantity}</div>
                                </div>
                                <div className="mini-price">{formatPrice(item.price * item.quantity)}</div>
                              </div>
                            ))}
                          </div>

                          <div className="cancelled-spec-box">
                            <div className="spec-row">
                              <span className="spec-title">Reason for Cancellation:</span>
                              <span className="spec-value">{ord.cancelReason || 'Customer requested order cancellation'}</span>
                            </div>
                            <div className="spec-row">
                              <span className="spec-title">Settlement & Refund:</span>
                              <span className="spec-value refund-highlight">
                                {ord.paymentStatus === 'refund_pending'
                                  ? `Full refund of ${formatPrice(ord.total)} initiated to original payment source (UPI / Card settlement in 2-3 business days)`
                                  : 'No payment charged (Cash on Delivery)'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ========================================================
                TAB 2: ADDRESS (Saved Addresses Manager)
               ======================================================== */}
            {activeNav === 'address' && (
              <div className="account-address-section">
                <div className="addresses-header">
                  <h4>Saved Delivery Addresses</h4>
                  <button className="btn-add-address" onClick={() => onOpenAddressModal(null)}>
                    + Add New Address
                  </button>
                </div>

                <div className="addresses-grid">
                  {(!user.savedAddresses || user.savedAddresses.length === 0) ? (
                    <div style={{ gridColumn: '1 / -1', padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-warm)', borderRadius: 'var(--radius-md)', border: '1px dashed var(--border-card)' }}>
                      No saved addresses found. Click "+ Add New Address" above to save shipping info!
                    </div>
                  ) : (
                    user.savedAddresses.map((addr) => {
                      const id = addr._id || addr.id;
                      return (
                        <div key={id} className={`address-card ${addr.isDefault ? 'is-default' : ''}`}>
                          <div>
                            <div className="address-card-top">
                              <span className="addr-label-badge">{addr.label || 'Home'}</span>
                              {addr.isDefault && <span className="default-pill">DEFAULT</span>}
                            </div>
                            <div className="addr-recipient">{addr.recipientName}</div>
                            <div className="addr-street">
                              {addr.street}<br />
                              {addr.city}, {addr.state} {addr.zip}, {addr.country}
                            </div>
                            <div className="addr-phone">Phone: {addr.phone}</div>
                          </div>
                          <div className="addr-actions">
                            {!addr.isDefault && (
                              <button 
                                className="addr-action-btn" 
                                onClick={async () => {
                                  await setDefaultAddress(id);
                                  onShowToast('Default address updated', '✓');
                                }}
                              >
                                Make Default
                              </button>
                            )}
                            <button className="addr-action-btn" onClick={() => onOpenAddressModal(addr)}>
                              Edit
                            </button>
                            <button 
                              className="addr-action-btn delete" 
                              onClick={async () => {
                                if (window.confirm('Are you sure you want to delete this address?')) {
                                  await deleteAddress(id);
                                  onShowToast('Address deleted', '✓');
                                }
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ========================================================
                TAB 3: YARN POINTS & REWARDS (Stitch Club Loyalty Engine)
               ======================================================== */}
            {activeNav === 'rewards' && (
              <div className="account-rewards-section">
                {/* Rewards Balance Banner */}
                <div className="rewards-balance-card">
                  <div className="rewards-balance-left">
                    <span className="rewards-badge-pill">
                      <IconSparkles size={13} />
                      <span>Stitch Club Member</span>
                    </span>
                    <div className="rewards-points-row">
                      <span className="rewards-number">{yarnPoints}</span>
                      <span className="rewards-unit">Yarn Points</span>
                    </div>
                    <p className="rewards-sub">
                      Earn 10 points for every ₹100 spent • Redeem anytime for discounts
                    </p>
                  </div>

                  <div className="rewards-tier-badge-box">
                    <span className="tier-tag">Current Tier</span>
                    <h4 className="tier-name">
                      {yarnPoints >= 1000 ? 'Crochet Queen 👑' : yarnPoints >= 500 ? 'Needle Crafter 🪡' : 'Babyy Stitcher 🌸'}
                    </h4>
                    <div className="tier-progress-wrap">
                      <div className="tier-progress-bar">
                        <div 
                          className="tier-progress-fill" 
                          style={{ 
                            width: `${yarnPoints >= 1000 ? 100 : yarnPoints >= 500 ? ((yarnPoints - 500) / 500) * 100 : (yarnPoints / 500) * 100}%` 
                          }}
                        />
                      </div>
                      <span className="tier-progress-text">
                        {yarnPoints >= 1000 ? 'Max tier unlocked!' : yarnPoints >= 500 ? `${1000 - yarnPoints} pts to Crochet Queen` : `${500 - yarnPoints} pts to Needle Crafter`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Redeemable Perks Grid */}
                <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', margin: '1.5rem 0 1rem 0', color: 'var(--text-dark)' }}>
                  Redeem Your Yarn Points
                </h4>
                <div className="rewards-vouchers-grid">
                  {/* Voucher 1: ₹100 off */}
                  <div className="reward-voucher-card">
                    <div className="voucher-icon-box">🎟️</div>
                    <div className="voucher-details">
                      <h5>₹100 Off Cart Coupon</h5>
                      <p>Instant flat discount applied to your current or next order.</p>
                      <span className="voucher-cost">100 Points</span>
                    </div>
                    <button 
                      className="btn btn-primary btn-sm"
                      disabled={yarnPoints < 100}
                      onClick={() => {
                        const success = redeemYarnPoints(100, {
                          code: 'STITCH100',
                          discountFlat: 100,
                          label: '₹100 Off Stitch Club Voucher'
                        });
                        if (success) {
                          onShowToast('Redeemed! ₹100 voucher applied to your cart 🎟️', '✓');
                        } else {
                          onShowToast('Not enough yarn points!', '!');
                        }
                      }}
                    >
                      {yarnPoints >= 100 ? 'Redeem Voucher' : 'Need 100 Pts'}
                    </button>
                  </div>

                  {/* Voucher 2: Free Shipping */}
                  <div className="reward-voucher-card">
                    <div className="voucher-icon-box">🚚</div>
                    <div className="voucher-details">
                      <h5>Free Pan-India Express Delivery</h5>
                      <p>Waive standard or priority express shipping across India.</p>
                      <span className="voucher-cost">150 Points</span>
                    </div>
                    <button 
                      className="btn btn-primary btn-sm"
                      disabled={yarnPoints < 150}
                      onClick={() => {
                        const success = redeemYarnPoints(150, {
                          code: 'FREESHIP',
                          freeShipping: true,
                          label: 'Free Express Air Delivery'
                        });
                        if (success) {
                          onShowToast('Redeemed! Free shipping voucher applied to bag 🚚', '✓');
                        } else {
                          onShowToast('Not enough yarn points!', '!');
                        }
                      }}
                    >
                      {yarnPoints >= 150 ? 'Redeem Free Ship' : 'Need 150 Pts'}
                    </button>
                  </div>

                  {/* Voucher 3: 15% off */}
                  <div className="reward-voucher-card">
                    <div className="voucher-icon-box">🎀</div>
                    <div className="voucher-details">
                      <h5>15% Off Handcrafted Pieces</h5>
                      <p>Exclusive Stitch Club percentage discount on catalog items.</p>
                      <span className="voucher-cost">200 Points</span>
                    </div>
                    <button 
                      className="btn btn-primary btn-sm"
                      disabled={yarnPoints < 200}
                      onClick={() => {
                        const success = redeemYarnPoints(200, {
                          code: 'BABYYGURLL',
                          discountPercent: 15,
                          label: '15% Off VIP Collector Perk'
                        });
                        if (success) {
                          onShowToast('Redeemed! 15% off coupon applied to bag 🎀', '✓');
                        } else {
                          onShowToast('Not enough yarn points!', '!');
                        }
                      }}
                    >
                      {yarnPoints >= 200 ? 'Redeem 15% Off' : 'Need 200 Pts'}
                    </button>
                  </div>
                </div>

                {/* Ways to Earn Points */}
                <div className="ways-to-earn-box">
                  <h5 style={{ fontFamily: 'var(--font-serif)', marginBottom: '0.75rem', color: 'var(--text-dark)' }}>
                    Ways to Earn More Points
                  </h5>
                  <div className="earn-ways-grid">
                    <div className="earn-way-item">
                      <span className="earn-ico">🛒</span>
                      <div>
                        <strong>Adopt Creations</strong>
                        <p>10 points for every ₹100 spent on any handmade piece</p>
                      </div>
                    </div>
                    <div className="earn-way-item">
                      <span className="earn-ico">⭐</span>
                      <div>
                        <strong>Write a Photo Review</strong>
                        <p>50 points when you post a review with a snapshot</p>
                      </div>
                    </div>
                    <div className="earn-way-item">
                      <span className="earn-ico">🎂</span>
                      <div>
                        <strong>Birthday Celebration</strong>
                        <p>100 bonus points deposited automatically every year</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Authentication Screen (if not logged in) */
          <div className="auth-portal-card">
            <div className="auth-portal-header">
              <div className="auth-portal-icon-bubble">
                {authMode === 'forgot' ? <IconRefresh size={26} /> : <IconUser size={26} />}
              </div>
              <h3 className="auth-portal-title">
                {authMode === 'forgot' ? 'Reset Account Password' : authMode === 'login' ? 'Welcome Back' : 'Create Customer Account'}
              </h3>
              <p className="auth-portal-subtitle">
                {authMode === 'forgot'
                  ? 'Enter your registered email and choose a new secure password.'
                  : authMode === 'login'
                  ? 'Sign in to track orders, manage addresses, and view invoices.'
                  : 'Join the BabyyGurll VIP Club for 10% off & exclusive order tracking.'}
              </p>
            </div>

            {authMode !== 'forgot' && (
              <div className="auth-tab-bar" role="tablist">
                <button 
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'login'}
                  className={`auth-tab-btn ${authMode === 'login' ? 'active' : ''}`}
                  onClick={() => setAuthMode('login')}
                >
                  Sign In
                </button>
                <button 
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'register'}
                  className={`auth-tab-btn ${authMode === 'register' ? 'active' : ''}`}
                  onClick={() => setAuthMode('register')}
                >
                  Create Account
                </button>
              </div>
            )}

            {authMode === 'forgot' ? (
              <form onSubmit={handleForgotSubmit} className="form-grid">
                <div className="form-group">
                  <label className="form-label" htmlFor="forgotEmail">Registered Email Address</label>
                  <input 
                    type="email" 
                    id="forgotEmail" 
                    className="form-input" 
                    autoComplete="email" 
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    required 
                    placeholder="name@example.com"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="forgotNewPass">New Password (min. 6 characters)</label>
                  <div className="password-input-wrapper">
                    <input 
                      type={showPassword ? 'text' : 'password'} 
                      id="forgotNewPass" 
                      className="form-input" 
                      autoComplete="new-password" 
                      required 
                      placeholder="••••••••"
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                    />
                    <button 
                      type="button" 
                      className="password-toggle-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                    </button>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="forgotConfirmPass">Confirm New Password</label>
                  <input 
                    type={showPassword ? 'text' : 'password'} 
                    id="forgotConfirmPass" 
                    className="form-input" 
                    autoComplete="new-password" 
                    required 
                    placeholder="••••••••"
                    value={forgotConfirmPassword}
                    onChange={(e) => setForgotConfirmPassword(e.target.value)}
                  />
                </div>
                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  disabled={forgotLoading}
                  style={{ marginTop: '0.5rem', width: '100%', padding: '0.85rem' }}
                >
                  {forgotLoading ? 'Updating Password...' : 'Reset Password & Sign In'}
                </button>
                <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                  <button 
                    type="button" 
                    className="auth-back-btn"
                    onClick={() => setAuthMode('login')}
                  >
                    &larr; Back to Sign In
                  </button>
                </div>
              </form>
            ) : authMode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="form-grid">
                <div className="form-group">
                  <label className="form-label" htmlFor="accEmail">Email Address</label>
                  <input 
                    type="email" 
                    id="accEmail" 
                    className="form-input" 
                    autoComplete="email" 
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    required 
                    placeholder="name@example.com"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <label className="form-label" htmlFor="accPass" style={{ marginBottom: 0 }}>Password</label>
                    <button 
                      type="button" 
                      className="auth-forgot-link" 
                      onClick={() => {
                        setForgotEmail(loginEmail);
                        setAuthMode('forgot');
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="password-input-wrapper">
                    <input 
                      type={showPassword ? 'text' : 'password'} 
                      id="accPass" 
                      className="form-input" 
                      autoComplete="current-password" 
                      required 
                      placeholder="Enter password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                    />
                    <button 
                      type="button" 
                      className="password-toggle-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                    </button>
                  </div>
                </div>
                <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem', width: '100%', padding: '0.85rem' }}>
                  Sign In to Account
                </button>
                <div className="auth-switch-prompt">
                  Don't have an account?{' '}
                  <button 
                    type="button" 
                    className="auth-switch-link"
                    onClick={() => setAuthMode('register')}
                  >
                    Create Account
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="form-grid">
                <div className="form-group">
                  <label className="form-label" htmlFor="regName">Full Name</label>
                  <input 
                    type="text" 
                    id="regName" 
                    className="form-input" 
                    autoComplete="name" 
                    required 
                    placeholder="e.g. Priya Sharma"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="regEmail">Email Address</label>
                  <input 
                    type="email" 
                    id="regEmail" 
                    className="form-input" 
                    autoComplete="email" 
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    required 
                    placeholder="priya@example.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="regPhone">Mobile Number (India)</label>
                  <div className="phone-field-wrapper">
                    <span className="phone-prefix">+91</span>
                    <input 
                      type="tel" 
                      id="regPhone" 
                      className="form-input phone-input" 
                      autoComplete="tel" 
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={10}
                      required 
                      placeholder="9876543210"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value.replace(/[^0-9]/g, ''))}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="regPass">Create Password</label>
                  <div className="password-input-wrapper">
                    <input 
                      type={showPassword ? 'text' : 'password'} 
                      id="regPass" 
                      className="form-input" 
                      autoComplete="new-password" 
                      required 
                      placeholder="Min. 6 characters"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                    />
                    <button 
                      type="button" 
                      className="password-toggle-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                    </button>
                  </div>
                </div>
                <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem', width: '100%', padding: '0.85rem' }}>
                  Create Account & Join VIP Club
                </button>
                <div className="auth-switch-prompt">
                  Already have an account?{' '}
                  <button 
                    type="button" 
                    className="auth-switch-link"
                    onClick={() => setAuthMode('login')}
                  >
                    Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </main>

      {/* Printable Receipt & Care Guide Modal */}
      <PrintReceiptModal 
        order={printingOrder}
        isOpen={Boolean(printingOrder)}
        onClose={() => setPrintingOrder(null)}
      />
    </div>
  );
};
