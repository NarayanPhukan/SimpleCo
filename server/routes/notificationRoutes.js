const express = require('express');
const router = express.Router();
const { requireAuth, requireAdmin } = require('../middleware/authMiddleware');
const notificationController = require('../controllers/notificationController');

// List notifications (authenticated user or admin)
router.get('/', requireAuth, notificationController.getNotifications);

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

