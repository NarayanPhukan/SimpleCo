const express = require('express');
const router = express.Router();
const { optionalAuth, requireAdmin } = require('../middleware/authMiddleware');
const { getReviews, createReview, deleteReview } = require('../controllers/reviewController');

router.get('/', optionalAuth, getReviews);
router.post('/', optionalAuth, createReview);
router.delete('/:id', requireAdmin, deleteReview);

module.exports = router;
