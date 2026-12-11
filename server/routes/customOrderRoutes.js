const express = require('express');
const router = express.Router();
const { optionalAuth, requireAdmin } = require('../middleware/authMiddleware');
const {
  createCustomRequest,
  getCustomRequests,
  updateCustomRequestStatus,
  deleteCustomRequest
} = require('../controllers/customOrderController');

router.post('/', optionalAuth, createCustomRequest);
router.get('/', requireAdmin, getCustomRequests);
router.patch('/:id', requireAdmin, updateCustomRequestStatus);
router.delete('/:id', requireAdmin, deleteCustomRequest);

module.exports = router;
