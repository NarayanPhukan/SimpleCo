const express = require('express');
const router = express.Router();
const {
  register,
  login,
  googleLogin,
  getMe,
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
router.post('/test-email', sendTestEmail);
router.post('/contact', sendContactMessage);
router.get('/me', getMe);

// Saved Addresses Endpoints
router.post('/addresses', addAddress);
router.put('/addresses/:id', updateAddress);
router.delete('/addresses/:id', deleteAddress);
router.patch('/addresses/:id/default', setDefaultAddress);

module.exports = router;
