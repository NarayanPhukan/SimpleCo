const express = require('express');
const router = express.Router();
const { optionalAuth, requireAdmin } = require('../middleware/authMiddleware');
const {
  getSettings,
  updateSettings,
  verifyAdmin,
  verifyAdminGoogle,
  getAppVersion,
  updateAppVersion,
  downloadApk,
  getSystemDiagnostics,
  reportError,
  clearErrorLogs
} = require('../controllers/settingController');

router.get('/', optionalAuth, getSettings);
router.put('/', requireAdmin, updateSettings);
router.post('/verify-admin', verifyAdmin);
router.post('/verify-admin-google', verifyAdminGoogle);

// Auto-Update Detection & Direct APK Distribution
router.get('/app-version', getAppVersion);
router.put('/app-version', requireAdmin, updateAppVersion);
router.get('/download-apk', downloadApk);

// Error Detection & System Diagnostics
router.get('/diagnostics', requireAdmin, getSystemDiagnostics);
router.post('/report-error', reportError);
router.post('/clear-error-logs', requireAdmin, clearErrorLogs);

module.exports = router;
