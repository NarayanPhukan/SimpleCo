const { EventEmitter } = require('events');
const Notification = require('../models/Notification');
const User = require('../models/User');
const Order = require('../models/Order');
const { sendCustomerUpdateEmail } = require('../services/emailService');

const notificationBus = new EventEmitter();
notificationBus.setMaxListeners(200);

function emitLiveNotification(notif) {
  if (!notif) return;
  try {
    const payload = typeof notif.toObject === 'function' ? notif.toObject() : notif;
    notificationBus.emit('created', payload);
  } catch (_) {}
}

// Internal helper to create notifications directly from server-side events
exports.createNotificationInternal = async ({ recipient, role, title, message, type = 'general', data = {} }) => {
  try {
    const finalRole = role || (recipient === 'admin' ? 'admin' : 'customer');
    const finalRecipient = (recipient || (finalRole === 'admin' ? 'admin' : 'all')).trim().toLowerCase();

    const notif = await Notification.create({
      recipient: finalRecipient,
      role: finalRole,
      title,
      message,
      type,
      data,
      isRead: false,
      createdAt: new Date()
    });
    emitLiveNotification(notif);
    return notif;
  } catch (err) {
    console.warn('[Notification] Failed to create internal notification:', err.message);
    return null;
  }
};

// @desc    Get notifications for user or admin
// @route   GET /api/notifications
exports.getNotifications = async (req, res) => {
  try {
    const { role, userEmail, limit = 50 } = req.query;
    const isAdmin = req.authUser?.role === 'admin';
    let query = {};

    if (role === 'admin') {
      if (!req.authUser) {
        return res.status(401).json({ success: false, message: 'Admin authentication required.' });
      }
      if (!isAdmin) {
        return res.status(403).json({ success: false, message: 'Admin privileges required.' });
      }
      query = {
        $or: [
          { role: 'admin' },
          { recipient: 'admin' }
        ]
      };
    } else if (userEmail || req.authUser?.email) {
      const requestedEmail = String(userEmail || req.authUser?.email || '').trim().toLowerCase();
      if (requestedEmail && requestedEmail !== 'guest@babyygurll.in' && requestedEmail !== 'all') {
        if (!req.authUser) {
          return res.status(401).json({ success: false, message: 'Authentication required to view personal notifications.' });
        }
        if (!isAdmin && requestedEmail !== req.authUser.email) {
          return res.status(403).json({ success: false, message: 'Forbidden: cannot access another user notifications' });
        }
        query = {
          $or: [
            { recipient: requestedEmail },
            { recipient: 'all' },
            { role: 'all' }
          ]
        };
      } else {
        query = {
          $or: [
            { recipient: 'all' },
            { role: 'all' }
          ]
        };
      }
    } else {
      query = {
        $or: [
          { recipient: 'all' },
          { role: 'all' }
        ]
      };
    }

    const docs = await Notification.find(query);
    const sorted = (docs || []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const limited = sorted.slice(0, parseInt(limit, 10) || 50);
    const unreadCount = sorted.filter(n => !n.isRead).length;

    res.json({
      success: true,
      count: limited.length,
      unreadCount,
      data: limited
    });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create a new notification (Admin broadcast or targeted) + optional customer email delivery
// @route   POST /api/notifications
exports.createNotification = async (req, res) => {
  try {
    const { recipient, role, title, message, type = 'general', data = {}, sendEmail = false, ctaLabel, ctaUrl } = req.body;
    if (!title || !message) {
      return res.status(400).json({ success: false, message: 'Title and message are required' });
    }

    const finalRole = role || (recipient === 'admin' ? 'admin' : 'customer');
    const finalRecipient = (recipient || (finalRole === 'admin' ? 'admin' : 'all')).trim().toLowerCase();

    const notif = await Notification.create({
      recipient: finalRecipient,
      role: finalRole,
      title: title.trim(),
      message: message.trim(),
      type,
      data,
      isRead: false,
      createdAt: new Date()
    });
    emitLiveNotification(notif);

    let emailStats = { requested: Boolean(sendEmail), sentCount: 0, targetCount: 0 };

    if (sendEmail && finalRole !== 'admin') {
      try {
        const recipientsMap = new Map();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (finalRecipient === 'all') {
          const [users, orders] = await Promise.all([
            User.find({}).catch(() => []),
            Order.find({}).catch(() => [])
          ]);
          for (const u of users || []) {
            const em = String(u?.email || '').trim().toLowerCase();
            if (em && emailRegex.test(em) && !em.startsWith('guest@')) {
              recipientsMap.set(em, u.name || '');
            }
          }
          for (const o of orders || []) {
            const em = String(o?.userEmail || o?.shippingAddress?.email || '').trim().toLowerCase();
            if (em && emailRegex.test(em) && !em.startsWith('guest@') && !recipientsMap.has(em)) {
              recipientsMap.set(em, o?.shippingAddress?.recipientName || '');
            }
          }
        } else if (emailRegex.test(finalRecipient)) {
          const u = await User.findOne({ email: finalRecipient }).catch(() => null);
          recipientsMap.set(finalRecipient, u?.name || '');
        }

        const targets = Array.from(recipientsMap.entries()).slice(0, 100);
        emailStats.targetCount = targets.length;

        const results = await Promise.all(
          targets.map(([to, name]) =>
            sendCustomerUpdateEmail({
              to,
              name,
              title: title.trim(),
              message: message.trim(),
              ctaLabel: ctaLabel || undefined,
              ctaUrl: ctaUrl || undefined
            }).catch(() => ({ sent: false }))
          )
        );
        emailStats.sentCount = results.filter(r => r && r.sent).length;
      } catch (mailErr) {
        console.warn('[Notification] Customer update email batch note:', mailErr.message);
      }
    }

    res.status(201).json({ success: true, data: notif, emailStats });
  } catch (error) {
    console.error('Error creating notification:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Mark single notification as read
// @route   PATCH /api/notifications/:id/read
exports.markAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    let notif = await Notification.findById(id);
    if (!notif) {
      notif = await Notification.findOne({ _id: id });
    }
    if (!notif) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    const isAdmin = req.authUser?.role === 'admin';
    const isOwner = notif.recipient === req.authUser?.email || notif.recipient === 'all' || notif.role === 'all';
    if (!isAdmin && !isOwner) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    notif.isRead = true;
    notif.readAt = new Date();
    await notif.save();

    res.json({ success: true, data: notif });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Mark all notifications as read for current role / user
// @route   POST /api/notifications/read-all
exports.markAllAsRead = async (req, res) => {
  try {
    const { role, userEmail } = req.body;
    const isAdmin = req.authUser?.role === 'admin';
    let query = { isRead: false };

    if (role === 'admin') {
      if (!isAdmin) {
        return res.status(403).json({ success: false, message: 'Admin privileges required.' });
      }
      query.$or = [{ role: 'admin' }, { recipient: 'admin' }];
    } else if (userEmail || req.authUser?.email) {
      const email = String(userEmail || req.authUser.email).trim().toLowerCase();
      if (!isAdmin && email !== req.authUser.email) {
        return res.status(403).json({ success: false, message: 'Forbidden' });
      }
      query.$or = [{ recipient: email }, { recipient: 'all' }, { role: 'all' }];
    }

    const docs = await Notification.find(query);
    const now = new Date();
    for (const doc of docs) {
      doc.isRead = true;
      doc.readAt = now;
      await doc.save();
    }

    res.json({ success: true, message: 'All notifications marked as read', count: docs.length });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete a notification
// @route   DELETE /api/notifications/:id
exports.deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    let deleted = await Notification.findByIdAndDelete(id);
    if (!deleted) {
      deleted = await Notification.findOneAndDelete({ _id: id });
    }
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    res.status(200).json({ success: true, message: 'Notification removed successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Real-time SSE stream for instant background Android/Web notifications
// @route   GET /api/notifications/stream
exports.streamNotifications = async (req, res) => {
  const { role, userEmail } = req.query;
  const isAdmin = req.authUser?.role === 'admin';
  const requestedEmail = String(userEmail || req.authUser?.email || '').trim().toLowerCase();

  if (role === 'admin') {
    if (!req.authUser) return res.status(401).json({ success: false, message: 'Admin authentication required.' });
    if (!isAdmin) return res.status(403).json({ success: false, message: 'Admin privileges required.' });
  } else if (requestedEmail && requestedEmail !== 'guest@babyygurll.in' && requestedEmail !== 'all') {
    if (!req.authUser) return res.status(401).json({ success: false, message: 'Authentication required.' });
    if (!isAdmin && requestedEmail !== req.authUser.email) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`: connected\n\n`);

  const matchesClient = (notif) => {
    const nRole = String(notif.role || '').toLowerCase();
    const nRecip = String(notif.recipient || '').toLowerCase();
    if (role === 'admin') {
      return nRole === 'admin' || nRecip === 'admin';
    }
    if (nRole === 'all' || nRecip === 'all') return true;
    if (requestedEmail && requestedEmail !== 'guest@babyygurll.in' && requestedEmail !== 'all') {
      return nRecip === requestedEmail;
    }
    return false;
  };

  const onCreated = (notif) => {
    if (matchesClient(notif)) {
      res.write(`event: notification\ndata: ${JSON.stringify(notif)}\n\n`);
    }
  };

  notificationBus.on('created', onCreated);
  const heartbeat = setInterval(() => {
    res.write(`: keepalive ${Date.now()}\n\n`);
  }, 40000);

  req.on('close', () => {
    clearInterval(heartbeat);
    notificationBus.off('created', onCreated);
    res.end();
  });
};

