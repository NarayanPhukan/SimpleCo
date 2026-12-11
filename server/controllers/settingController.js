const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const StoreSetting = require('../models/StoreSetting');

let cachedFirebaseCerts = null;
let cachedFirebaseCertsExpiry = 0;

function decodeBase64UrlJson(segment) {
  const normalized = String(segment || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

async function getFirebasePublicCerts(forceRefresh = false) {
  if (!forceRefresh && cachedFirebaseCerts && Date.now() < cachedFirebaseCertsExpiry) {
    return cachedFirebaseCerts;
  }
  const res = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!res.ok) {
    throw new Error('Could not fetch Google public certificates for token verification');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, parseInt(maxAgeMatch[1], 10)) : 3600;
  cachedFirebaseCerts = await res.json();
  cachedFirebaseCertsExpiry = Date.now() + maxAgeSec * 1000;
  return cachedFirebaseCerts;
}

async function verifyFirebaseIdToken(idToken, expectedProjectId) {
  const parts = String(idToken || '').trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm');
  }

  let certs = await getFirebasePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Invalid token key signature');
  }

  const normalizedSig = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigBuf = Buffer.from(normalizedSig, 'base64');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error('Firebase ID token signature verification failed');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== expectedProjectId || payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error('Firebase token project mismatch');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid Firebase user subject');
  }
  if (!payload.exp || Number(payload.exp) <= nowSec - 60) {
    throw new Error('Google sign-in session expired. Please try again.');
  }
  if (payload.iat && Number(payload.iat) > nowSec + 300) {
    throw new Error('Invalid token issue timestamp');
  }

  return payload;
}

const DEFAULT_CONFIG = {
  key: 'main_store_config',
  storeName: 'BabyyGurll Boutique',
  tagline: 'Bespoke Handmade Crochet Creations',
  announcementText: 'Free delivery across India on all orders • Handcrafted with 100% milk cotton yarn',
  announcementBadge: 'Code: BABYYGURLL for 15% OFF',
  announcementActive: true,
  customOrdersEnabled: true,
  freeShippingThreshold: 0,
  standardShippingFee: 0,
  expressShippingFee: 0,
  supportEmail: 'babygurlcrochet@gmail.com',
  supportPhone: '+91 98200 12345',
  studioAddress: 'North Lakhimpur, Assam 787001',
  socialLinks: {
    instagram: 'https://instagram.com/babyygurll.in',
    pinterest: '',
    facebook: '',
    whatsapp: '+91 98200 12345',
    youtube: ''
  },
  instagramUrl: 'https://instagram.com/babyygurll.in',
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminRazorpayAccountId: '',
  customBirthdayTemplates: [],
  customBirthdayEmblems: [],
  appVersion: {
    latestVersionCode: 26,
    latestVersionName: '1.8.0',
    minRequiredVersionCode: 1,
    releaseNotes: '• Website Atelier Luxury Theme: Ivory linen, artisanal taupe & ink black palette\n• Real-time order shipping tracking & automated dispatch waybills\n• Instant inventory synchronization and live revenue analytics\n• Performance optimizations and enhanced order status controls',
    downloadUrl: 'https://raw.githubusercontent.com/NarayanPhukan/SimpleCo/main/android-admin/babyygurll-admin.apk',
    releaseDate: '2026-11-30',
    critical: false
  },
  customerAppVersion: {
    latestVersionCode: 23,
    latestVersionName: '1.5.0',
    minRequiredVersionCode: 1,
    releaseNotes: '• Website Atelier Luxury Theme: Ivory linen, artisanal taupe & ink black palette\n• Automated Shipping Calculation: Real-time route distance & delivery partner rates\n• Dynamic Checkout: Auto-calculates total amount (Product price + Shipping charge)\n• Enhanced performance and live order tracking',
    downloadUrl: 'https://raw.githubusercontent.com/NarayanPhukan/SimpleCo/main/android-customer/babyygurll-boutique.apk',
    releaseDate: '2026-11-30',
    critical: false
  }
};

let inMemorySettings = JSON.parse(JSON.stringify(DEFAULT_CONFIG));

// In-memory circular buffer for server error detection & diagnostics
const serverErrorLogs = [];
const MAX_ERROR_LOGS = 100;

function logServerError(type, message, details = null) {
  const entry = {
    id: 'err_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    timestamp: new Date().toISOString(),
    type,
    message,
    details: details ? (typeof details === 'object' ? JSON.stringify(details) : String(details)) : null
  };
  serverErrorLogs.unshift(entry);
  if (serverErrorLogs.length > MAX_ERROR_LOGS) {
    serverErrorLogs.pop();
  }
  return entry;
}

// Helper to get settings document from MongoDB or memory
async function resolveSettingsDoc() {
  if (mongoose.connection.readyState === 1) {
    try {
      let doc = await StoreSetting.findOne({ key: 'main_store_config' });
      if (!doc) {
        doc = await StoreSetting.create(DEFAULT_CONFIG);
      } else {
        let changed = false;

        // Auto-upgrade admin appVersion if DEFAULT_CONFIG defines a newer release
        const currentAdminCode = doc.appVersion?.latestVersionCode || 0;
        if (!doc.appVersion || DEFAULT_CONFIG.appVersion.latestVersionCode > currentAdminCode ||
            (doc.appVersion.downloadUrl && doc.appVersion.downloadUrl.includes('babyygurll-boutique'))) {
          doc.appVersion = {
            ...(doc.appVersion ? (doc.appVersion.toObject ? doc.appVersion.toObject() : doc.appVersion) : {}),
            latestVersionCode: Math.max(DEFAULT_CONFIG.appVersion.latestVersionCode, currentAdminCode),
            latestVersionName: DEFAULT_CONFIG.appVersion.latestVersionName,
            releaseNotes: DEFAULT_CONFIG.appVersion.releaseNotes,
            downloadUrl: DEFAULT_CONFIG.appVersion.downloadUrl,
            releaseDate: DEFAULT_CONFIG.appVersion.releaseDate,
            critical: DEFAULT_CONFIG.appVersion.critical || false
          };
          changed = true;
        }

        // Auto-upgrade customerAppVersion if DEFAULT_CONFIG defines a newer release
        const currentCustCode = doc.customerAppVersion?.latestVersionCode || 0;
        if (!doc.customerAppVersion || DEFAULT_CONFIG.customerAppVersion.latestVersionCode > currentCustCode) {
          doc.customerAppVersion = {
            ...(doc.customerAppVersion ? (doc.customerAppVersion.toObject ? doc.customerAppVersion.toObject() : doc.customerAppVersion) : {}),
            latestVersionCode: Math.max(DEFAULT_CONFIG.customerAppVersion.latestVersionCode, currentCustCode),
            latestVersionName: DEFAULT_CONFIG.customerAppVersion.latestVersionName,
            releaseNotes: DEFAULT_CONFIG.customerAppVersion.releaseNotes,
            downloadUrl: DEFAULT_CONFIG.customerAppVersion.downloadUrl,
            releaseDate: DEFAULT_CONFIG.customerAppVersion.releaseDate,
            critical: DEFAULT_CONFIG.customerAppVersion.critical || false
          };
          changed = true;
        }

        // Sync admin credentials from environment if provided
        const envAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
        const envAdminPassword = process.env.ADMIN_PASSWORD || '';

        if (envAdminEmail && doc.adminEmail !== envAdminEmail) {
          doc.adminEmail = envAdminEmail;
          changed = true;
        }

        if (envAdminPassword && doc.adminPassword !== envAdminPassword) {
          doc.adminPassword = envAdminPassword;
          changed = true;
        }

        if (changed) {
          if (doc.markModified) {
            doc.markModified('appVersion');
            doc.markModified('customerAppVersion');
            doc.markModified('adminEmail');
            doc.markModified('adminPassword');
          }
          await doc.save();
        }
      }
      return { doc, isMongoose: true };
    } catch (e) {
      logServerError('SETTINGS_DB_FALLBACK', e.message);
    }
  }
  return { doc: inMemorySettings, isMongoose: false };
}

// @desc    Get store settings (public config)
// @route   GET /api/settings
exports.getSettings = async (req, res) => {
  try {
    const { doc, isMongoose } = await resolveSettingsDoc();
    const safeSettings = isMongoose ? doc.toObject() : { ...doc };
    delete safeSettings.adminPassword;

    // Guarantee customerAppVersion is always attached
    if (!safeSettings.customerAppVersion || !safeSettings.customerAppVersion.latestVersionCode) {
      safeSettings.customerAppVersion = DEFAULT_CONFIG.customerAppVersion;
    }
    if (!safeSettings.socialLinks) {
      safeSettings.socialLinks = DEFAULT_CONFIG.socialLinks;
    }
    if (!safeSettings.instagramUrl) {
      safeSettings.instagramUrl = DEFAULT_CONFIG.instagramUrl;
    }
    if (safeSettings.customOrdersEnabled === undefined) {
      safeSettings.customOrdersEnabled = true;
    }

    res.json({ success: true, data: safeSettings });
  } catch (error) {
    logServerError('SETTINGS_FETCH_ERROR', error.message, error.stack);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update store settings (Admin)
// @route   PUT /api/settings
exports.updateSettings = async (req, res) => {
  try {
    const { doc, isMongoose } = await resolveSettingsDoc();
    if (isMongoose) {
      Object.assign(doc, req.body);
      if (req.body.socialLinks) {
        doc.markModified('socialLinks');
      }
      if (req.body.customBirthdayTemplates !== undefined) {
        doc.markModified('customBirthdayTemplates');
      }
      if (req.body.customBirthdayEmblems !== undefined) {
        doc.markModified('customBirthdayEmblems');
      }
      await doc.save();
      const safe = doc.toObject();
      delete safe.adminPassword;
      return res.json({
        success: true,
        message: 'Studio settings updated successfully',
        data: safe
      });
    } else {
      Object.assign(inMemorySettings, req.body);
      const safe = { ...inMemorySettings };
      delete safe.adminPassword;
      return res.json({
        success: true,
        message: 'Studio settings updated in memory',
        data: safe
      });
    }
  } catch (error) {
    logServerError('SETTINGS_UPDATE_ERROR', error.message, error.stack);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Verify admin credentials
// @route   POST /api/settings/verify-admin
exports.verifyAdmin = async (req, res) => {
  try {
    const { password, email } = req.body;
    const { doc } = await resolveSettingsDoc();
    const configuredPassword = process.env.ADMIN_PASSWORD || doc?.adminPassword || '';
    const configuredEmail = (process.env.ADMIN_EMAIL || doc?.adminEmail || '').trim().toLowerCase();

    if (!configuredPassword) {
      return res.status(500).json({
        success: false,
        message: 'Admin password is not configured on the server environment.'
      });
    }

    const cleanInputPassword = password ? String(password).trim() : '';
    const cleanInputEmail = email ? String(email).trim().toLowerCase() : '';

    const passwordMatches = cleanInputPassword === configuredPassword;
    const emailMatches = !configuredEmail || !cleanInputEmail || cleanInputEmail === configuredEmail;

    if (passwordMatches && emailMatches) {
      return res.json({
        success: true,
        message: 'Admin verified successfully',
        admin: { email: configuredEmail || cleanInputEmail }
      });
    }
    return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
  } catch (error) {
    logServerError('AUTH_VERIFY_ERROR', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Verify admin Google Sign-In Firebase ID token against allowlist
// @route   POST /api/settings/verify-admin-google
exports.verifyAdminGoogle = async (req, res) => {
  try {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      return res.status(400).json({ success: false, message: 'Google ID token is required.' });
    }

    const expectedProjectId = (
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      'babygurl-crochet-dev'
    ).trim();

    let payload;
    try {
      payload = await verifyFirebaseIdToken(idToken, expectedProjectId);
    } catch (verifyErr) {
      return res.status(401).json({
        success: false,
        message: verifyErr.message || 'Could not verify Google authentication token.'
      });
    }

    const cleanEmail = String(payload.email || '').trim().toLowerCase();
    if (!cleanEmail || payload.email_verified !== true) {
      return res.status(401).json({
        success: false,
        message: 'A verified Google email address is required.'
      });
    }

    const { doc } = await resolveSettingsDoc();
    const envGoogleEmails = String(process.env.ADMIN_GOOGLE_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const configuredEmail = String(process.env.ADMIN_EMAIL || doc?.adminEmail || '').trim().toLowerCase();
    const allowedAdminEmails = new Set([
      'babygurlcrochet@gmail.com',
      ...envGoogleEmails,
      ...(configuredEmail ? [configuredEmail] : [])
    ]);

    if (!allowedAdminEmails.has(cleanEmail)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. ${cleanEmail} is not authorized for Studio Management Portal.`
      });
    }

    return res.json({
      success: true,
      message: 'Admin Google account verified successfully',
      admin: {
        email: cleanEmail,
        name: payload.name || 'BabyyGurll Studio',
        picture: payload.picture || ''
      }
    });
  } catch (error) {
    logServerError('ADMIN_GOOGLE_VERIFY_ERROR', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get app version and auto-update configuration
// @route   GET /api/settings/app-version
exports.getAppVersion = async (req, res) => {
  try {
    const { doc } = await resolveSettingsDoc();
    const isCustomer = req.query.app === 'customer';
    let versionInfo = isCustomer
      ? (doc?.customerAppVersion ? (doc.customerAppVersion.toObject ? doc.customerAppVersion.toObject() : doc.customerAppVersion) : DEFAULT_CONFIG.customerAppVersion)
      : (doc?.appVersion ? (doc.appVersion.toObject ? doc.appVersion.toObject() : doc.appVersion) : DEFAULT_CONFIG.appVersion);

    // Safeguard: Ensure served version is never lower than the latest DEFAULT_CONFIG defined in codebase
    const targetConfig = isCustomer ? DEFAULT_CONFIG.customerAppVersion : DEFAULT_CONFIG.appVersion;
    if (targetConfig && targetConfig.latestVersionCode > (versionInfo?.latestVersionCode || 0)) {
      versionInfo = targetConfig;
    }

    res.json({
      success: true,
      data: versionInfo
    });
  } catch (error) {
    logServerError('APP_VERSION_ERROR', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update app version target (Admin)
// @route   PUT /api/settings/app-version
exports.updateAppVersion = async (req, res) => {
  try {
    const { doc, isMongoose } = await resolveSettingsDoc();
    const isCustomer = req.query.app === 'customer' || req.body.isCustomer === true || req.body.app === 'customer';
    const targetKey = isCustomer ? 'customerAppVersion' : 'appVersion';
    if (isMongoose) {
      doc[targetKey] = {
        ...(doc[targetKey] ? (doc[targetKey].toObject ? doc[targetKey].toObject() : doc[targetKey]) : DEFAULT_CONFIG[targetKey]),
        ...req.body
      };
      doc.markModified(targetKey);
      await doc.save();
      return res.json({
        success: true,
        message: `${targetKey} release manifest updated`,
        data: doc[targetKey]
      });
    } else {
      inMemorySettings[targetKey] = {
        ...inMemorySettings[targetKey],
        ...req.body
      };
      return res.json({
        success: true,
        message: `${targetKey} release manifest updated in memory`,
        data: inMemorySettings[targetKey]
      });
    }
  } catch (error) {
    logServerError('APP_VERSION_UPDATE_ERROR', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Run full system diagnostics & error check
// @route   GET /api/settings/diagnostics
exports.getSystemDiagnostics = async (req, res) => {
  try {
    const startTime = Date.now();
    let dbStatus = 'in-memory';
    let dbLatencyMs = null;

    try {
      if (mongoose.connection.readyState === 1) {
        dbStatus = 'connected';
        if (mongoose.connection.db) {
          await mongoose.connection.db.admin().ping();
          dbLatencyMs = Date.now() - startTime;
        }
      } else if (mongoose.connection.readyState === 2) {
        dbStatus = 'connecting';
      } else {
        dbStatus = 'embedded-in-memory';
        dbLatencyMs = 1;
      }
    } catch (e) {
      dbStatus = 'error: ' + e.message;
      logServerError('DB_PING_ERROR', e.message);
    }

    const hasRazorpay = !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    const hasShiprocket = !!(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);
    const mem = process.memoryUsage();

    res.json({
      success: true,
      data: {
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        serverStatus: 'healthy',
        database: {
          status: dbStatus,
          readyState: mongoose.connection.readyState,
          latencyMs: dbLatencyMs,
          host: mongoose.connection.host || 'embedded-in-memory'
        },
        services: {
          razorpay: {
            configured: hasRazorpay,
            mode: (process.env.RAZORPAY_KEY_ID || '').startsWith('rzp_live') ? 'live' : 'test'
          },
          shiprocket: {
            configured: hasShiprocket,
            account: process.env.SHIPROCKET_EMAIL || 'not_configured'
          },
          firebase: {
            projectId: process.env.FIREBASE_PROJECT_ID || 'babygurl-crochet-dev',
            configured: true
          }
        },
        environment: {
          nodeVersion: process.version,
          platform: process.platform,
          memoryUsageMb: Math.round(mem.heapUsed / 1024 / 1024),
          totalHeapMb: Math.round(mem.heapTotal / 1024 / 1024)
        },
        recentErrors: serverErrorLogs.slice(0, 30)
      }
    });
  } catch (error) {
    logServerError('DIAGNOSTICS_ERROR', error.message, error.stack);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Report error from client or Android app
// @route   POST /api/settings/report-error
exports.reportError = (req, res) => {
  try {
    const { type = 'CLIENT_ERROR', message = 'Unknown error', details = null } = req.body;
    const entry = logServerError(type, message, details);
    res.json({ success: true, logged: entry });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Clear server error logs
// @route   POST /api/settings/clear-error-logs
exports.clearErrorLogs = (req, res) => {
  serverErrorLogs.length = 0;
  res.json({ success: true, message: 'Diagnostics error logs cleared successfully' });
};

// @desc    Download the latest Android APK directly
// @route   GET /api/settings/download-apk
exports.downloadApk = (req, res) => {
  const possiblePaths = [
    path.join(__dirname, '../../android-admin/babyygurll-admin.apk'),
    path.join(__dirname, '../../android-admin/app/build/outputs/apk/debug/app-debug.apk'),
    path.join(process.cwd(), 'android-admin/babyygurll-admin.apk')
  ];

  for (const apkPath of possiblePaths) {
    if (fs.existsSync(apkPath)) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="BabyyGurll-Admin.apk"');
      return res.sendFile(path.resolve(apkPath));
    }
  }

  // Direct raw APK download fallback without going to GitHub web UI
  res.redirect('https://raw.githubusercontent.com/NarayanPhukan/SimpleCo/main/android-admin/babyygurll-admin.apk');
};
