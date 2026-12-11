const express = require('express');
const router = express.Router();
const { requireAuth, requireAdmin, optionalAuth } = require('../middleware/authMiddleware');
const notificationController = require('../controllers/notificationController');

// List & stream notifications (optionalAuth allows public studio announcements for guests; private/admin require auth)
router.get('/', optionalAuth, notificationController.getNotifications);
router.get('/stream', optionalAuth, notificationController.streamNotifications);

// Create / broadcast notification (Admin only)
router.post('/', requireAdmin, notificationController.createNotification);

// Mark all as read (authenticated user or admin)
router.post('/read-all', requireAuth, notificationController.markAllAsRead);
router.put('/read-all', requireAuth, notificationController.markAllAsRead);

// Mark individual notification as read (authenticated owner or admin)
router.patch('/:id/read', requireAuth, notificationController.markAsRead);
router.put('/:id/read', requireAuth, notificationController.markAsRead);

// Delete notification (Admin only)
router.delete('/:id', requireAdmin, notificationController.deleteNotification);

module.exports = router;

