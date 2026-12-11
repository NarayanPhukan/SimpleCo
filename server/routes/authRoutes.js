const express = require('express');
const router = express.Router();
const { requireAuth, requireAdmin } = require('../middleware/authMiddleware');
const {
  register,
  login,
  googleLogin,
  getMe,
  updateProfile,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
  forgotPassword,
  sendOtp,
  verifyOtp,
  resetPassword,
  getEmailStatus,
  sendTestEmail,
  sendContactMessage
} = require('../controllers/authController');

router.post('/register', register);
router.post('/login', login);
router.post('/google', googleLogin);
router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/reset-password', resetPassword);
router.post('/forgot-password', forgotPassword);
router.get('/email-status', getEmailStatus);
router.post('/test-email', requireAdmin, sendTestEmail);
router.post('/contact', sendContactMessage);
router.get('/me', requireAuth, getMe);
router.put('/profile', requireAuth, updateProfile);

// Saved Addresses Endpoints
router.post('/addresses', requireAuth, addAddress);
router.put('/addresses/:id', requireAuth, updateAddress);
router.delete('/addresses/:id', requireAuth, deleteAddress);
router.patch('/addresses/:id/default', requireAuth, setDefaultAddress);

module.exports = router;
