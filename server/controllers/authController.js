const crypto = require('crypto');
const User = require('../models/User');
const Order = require('../models/Order');
const { verifyFirebaseIdToken } = require('../utils/firebaseAuthVerifier');
const { signAuthToken } = require('../utils/authToken');

function sanitizeUser(user) {
  if (!user) return user;
  const obj = typeof user.toObject === 'function' ? user.toObject() : { ...user };
  delete obj.password;
  return obj;
}

const ADMIN_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

function isConfiguredAdminEmail(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return false;
  const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const envGoogleEmails = String(process.env.ADMIN_GOOGLE_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const allowed = new Set([
    'babygurlcrochet@gmail.com',
    ...envGoogleEmails,
    ...(adminEmail ? [adminEmail] : [])
  ]);
  return allowed.has(cleanEmail);
}

function buildUserAuthToken(user, isAdmin = false) {
  const cleanEmail = String(user?.email || '').trim().toLowerCase();
  const isAdminRole = Boolean(isAdmin || user?.memberTier === 'Master Artisan & Admin');
  return signAuthToken(
    {
      sub: String(user?._id || cleanEmail),
      email: cleanEmail,
      role: isAdminRole ? 'admin' : 'customer',
      name: user?.name || ''
    },
    isAdminRole ? ADMIN_TOKEN_TTL_SECONDS : undefined
  );
}

function isAuthorizedForEmail(req, targetEmail) {
  if (!req.authUser) return false;
  if (req.authUser.role === 'admin') return true;
  return req.authUser.email === String(targetEmail || '').trim().toLowerCase();
}
const {
  sendOtpEmail,
  sendWelcomeEmail,
  sendEmail,
  getEmailStatus: getMailServiceStatus
} = require('../services/emailService');
const {
  normalizePurpose,
  createOrUpdateOtp,
  verifyOtpCode,
  consumeVerifiedOtp,
  deleteOtpRecord
} = require('../models/OtpVerification');

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function ensureSingleDefaultAddress(user) {
  if (!user || !Array.isArray(user.savedAddresses) || user.savedAddresses.length === 0) {
    return false;
  }
  const defaultIndices = [];
  user.savedAddresses.forEach((addr, idx) => {
    if (addr && addr.isDefault) {
      defaultIndices.push(idx);
    }
  });
  const keepIdx = defaultIndices.length > 0 ? defaultIndices[defaultIndices.length - 1] : 0;
  let changed = false;
  user.savedAddresses.forEach((addr, idx) => {
    if (!addr) return;
    const shouldBeDefault = idx === keepIdx;
    if (Boolean(addr.isDefault) !== shouldBeDefault) {
      addr.isDefault = shouldBeDefault;
      changed = true;
    }
  });
  if (changed && typeof user.markModified === 'function') {
    user.markModified('savedAddresses');
  }
  return changed;
}

// @desc    Register a new user
// @route   POST /api/auth/register
exports.register = async (req, res) => {
  try {
    const { name, email, phone, password, otp, verificationToken, requireOtp } = req.body;
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ success: false, message: 'A valid email address is required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    let user = await User.findOne({ email: cleanEmail });
    if (user) {
      return res.status(400).json({ success: false, message: 'User already exists with this email' });
    }

    if (requireOtp || otp || verificationToken) {
      const otpCheck = await consumeVerifiedOtp({
        email: cleanEmail,
        purpose: 'register',
        token: verificationToken,
        otp
      });
      if (!otpCheck.valid) {
        return res.status(400).json({ success: false, message: otpCheck.message });
      }
    }

    user = await User.create({
      name: name || 'Customer',
      email: cleanEmail,
      phone: phone || '',
      password: password || '123456',
      memberTier: 'VIP Collector Club',
      memberSince: new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
      savedAddresses: []
    });

    sendWelcomeEmail({ to: user.email, name: user.name }).catch((err) => {
      console.warn('[Email] Welcome email skipped:', err.message);
    });

    const safeUser = sanitizeUser(user);
    const token = buildUserAuthToken(user, false);

    res.status(201).json({
      success: true,
      message: 'Account created and email verified successfully!',
      token,
      data: safeUser,
      user: safeUser
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Login user
// @route   POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { email, password, otp, verificationToken, requireOtp, otpOnly } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || '';

    let user = await findUserByEmailOrPhone(cleanEmail);

    // Seamless admin auto-provisioning / sync for storefront login when configured
    const isAdminCredentials = Boolean(
      adminEmail && adminPassword && cleanEmail === adminEmail && password === adminPassword
    );
    const isAdminEmailOtpOnly = Boolean(
      otpOnly && adminEmail && cleanEmail === adminEmail
    );

    if (isAdminCredentials || isAdminEmailOtpOnly) {
      if (!user) {
        user = await User.create({
          name: 'Store Administrator',
          email: cleanEmail,
          phone: '',
          password: adminPassword,
          memberTier: 'Master Artisan & Admin',
          memberSince: 'Founding Member',
          savedAddresses: []
        });
      } else if (isAdminCredentials && user.password !== adminPassword) {
        user.password = adminPassword;
        if (typeof user.save === 'function') {
          await user.save();
        } else {
          await User.findOneAndUpdate({ email: cleanEmail }, { password: adminPassword });
        }
      }

      if (requireOtp || otp || verificationToken || otpOnly) {
        const otpCheck = await consumeVerifiedOtp({
          email: user.email,
          purpose: 'login',
          token: verificationToken,
          otp
        });
        if (!otpCheck.valid) {
          return res.status(400).json({ success: false, message: otpCheck.message });
        }
      }

      if (ensureSingleDefaultAddress(user) && typeof user.save === 'function') {
        await user.save();
      }

      const safeAdmin = sanitizeUser(user);
      const token = buildUserAuthToken(user, true);

      return res.json({
        success: true,
        message: 'Logged in successfully as Administrator',
        token,
        data: safeAdmin,
        user: safeAdmin,
        isAdmin: true
      });
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'No account found with this email' });
    }

    if (!otpOnly && user.password !== password) {
      return res.status(401).json({ success: false, message: 'Incorrect password' });
    }

    if (requireOtp || otp || verificationToken || otpOnly) {
      const otpCheck = await consumeVerifiedOtp({
        email: user.email,
        purpose: 'login',
        token: verificationToken,
        otp
      });
      if (!otpCheck.valid) {
        return res.status(400).json({ success: false, message: otpCheck.message });
      }
    }

    if (ensureSingleDefaultAddress(user) && typeof user.save === 'function') {
      await user.save();
    }

    const safeUser = sanitizeUser(user);
    const isAdminUser = Boolean(
      user?.memberTier === 'Master Artisan & Admin' || isConfiguredAdminEmail(cleanEmail)
    );
    const token = buildUserAuthToken(user, isAdminUser);

    res.json({
      success: true,
      message: 'Logged in successfully',
      token,
      data: safeUser,
      user: safeUser,
      isAdmin: isAdminUser
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Sign in or auto-register customer using verified Google Firebase ID token
// @route   POST /api/auth/google
exports.googleLogin = async (req, res) => {
  try {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      return res.status(400).json({ success: false, message: 'Google ID token is required' });
    }

    let payload;
    try {
      payload = await verifyFirebaseIdToken(idToken);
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

    let user = await User.findOne({ email: cleanEmail });
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const displayName = String(payload.name || '').trim() || cleanEmail.split('@')[0];
      user = await User.create({
        name: displayName,
        email: cleanEmail,
        phone: '',
        password: crypto.randomBytes(24).toString('hex'),
        memberTier: 'Boutique Collectors',
        memberSince: new Date().toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          month: 'long',
          year: 'numeric'
        }),
        savedAddresses: []
      });

      sendWelcomeEmail({ to: user.email, name: user.name }).catch((err) => {
        console.warn('[Email] Google welcome email skipped:', err.message);
      });
    } else if (ensureSingleDefaultAddress(user) && typeof user.save === 'function') {
      await user.save();
    }

    const isAdmin = Boolean(
      isConfiguredAdminEmail(cleanEmail) || user?.memberTier === 'Master Artisan & Admin'
    );
    const safeUser = sanitizeUser(user);
    const token = buildUserAuthToken(user, isAdmin);

    return res.json({
      success: true,
      isNewUser,
      message: isNewUser ? 'Account created with Google! Welcome to BabyyGurll.' : 'Signed in with Google',
      token,
      data: safeUser,
      user: safeUser,
      isAdmin
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get user profile with addresses
// @route   GET /api/auth/me
exports.getMe = async (req, res) => {
  try {
    const email = (req.query.email || req.authUser?.email || '').trim().toLowerCase() || null;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email query parameter required' });
    }
    if (!isAuthorizedForEmail(req, email)) {
      return res.status(403).json({ success: false, message: 'Forbidden: cannot access another customer account' });
    }
    let user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }
    if (ensureSingleDefaultAddress(user) && typeof user.save === 'function') {
      await user.save();
    }
    const safeUser = sanitizeUser(user);
    res.json({
      success: true,
      data: safeUser,
      user: safeUser
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Add a saved address
// @route   POST /api/auth/addresses
exports.addAddress = async (req, res) => {
  try {
    const { email, address } = req.body;
    const targetEmail = email || req.authUser?.email;
    if (!targetEmail) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!isAuthorizedForEmail(req, cleanEmail)) {
      return res.status(403).json({ success: false, message: 'Forbidden: cannot modify another customer addresses' });
    }
    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const nextAddress = { ...(address || {}) };
    if (nextAddress.isDefault || user.savedAddresses.length === 0) {
      user.savedAddresses.forEach((a) => { a.isDefault = false; });
      nextAddress.isDefault = true;
    }

    user.savedAddresses.push(nextAddress);
    ensureSingleDefaultAddress(user);
    if (typeof user.markModified === 'function') {
      user.markModified('savedAddresses');
    }
    await user.save();

    res.status(201).json({ success: true, data: user.savedAddresses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update a saved address
// @route   PUT /api/auth/addresses/:id
exports.updateAddress = async (req, res) => {
  try {
    const { email, address } = req.body;
    const targetEmail = email || req.authUser?.email;
    if (!targetEmail) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!isAuthorizedForEmail(req, cleanEmail)) {
      return res.status(403).json({ success: false, message: 'Forbidden: cannot modify another customer addresses' });
    }
    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const addr = typeof user.savedAddresses.id === 'function'
      ? user.savedAddresses.id(req.params.id)
      : user.savedAddresses.find((a) => String(a._id) === String(req.params.id));
    if (!addr) {
      return res.status(404).json({ success: false, message: 'Address not found' });
    }

    if (address && address.isDefault) {
      user.savedAddresses.forEach((a) => { a.isDefault = false; });
    }

    Object.assign(addr, address);
    ensureSingleDefaultAddress(user);
    if (typeof user.markModified === 'function') {
      user.markModified('savedAddresses');
    }
    await user.save();

    res.json({ success: true, data: user.savedAddresses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete a saved address
// @route   DELETE /api/auth/addresses/:id
exports.deleteAddress = async (req, res) => {
  try {
    const email = (req.query.email || req.authUser?.email || '').trim().toLowerCase() || null;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email query parameter required' });
    }
    if (!isAuthorizedForEmail(req, email)) {
      return res.status(403).json({ success: false, message: 'Forbidden: cannot delete another customer addresses' });
    }
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const target = typeof user.savedAddresses.id === 'function'
      ? user.savedAddresses.id(req.params.id)
      : user.savedAddresses.find((a) => String(a._id) === String(req.params.id));
    const wasDefault = target?.isDefault;
    if (typeof user.savedAddresses.pull === 'function') {
      user.savedAddresses.pull({ _id: req.params.id });
    } else {
      user.savedAddresses = user.savedAddresses.filter((a) => String(a._id) !== String(req.params.id));
    }

    if (wasDefault && user.savedAddresses.length > 0) {
      user.savedAddresses[0].isDefault = true;
    }
    ensureSingleDefaultAddress(user);
    if (typeof user.markModified === 'function') {
      user.markModified('savedAddresses');
    }

    await user.save();
    res.json({ success: true, data: user.savedAddresses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Set address as default
// @route   PATCH /api/auth/addresses/:id/default
exports.setDefaultAddress = async (req, res) => {
  try {
    const { email } = req.body;
    const targetEmail = email || req.authUser?.email;
    if (!targetEmail) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!isAuthorizedForEmail(req, cleanEmail)) {
      return res.status(403).json({ success: false, message: 'Forbidden: cannot modify another customer addresses' });
    }
    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const targetExists = user.savedAddresses.some((a) => String(a._id) === String(req.params.id));
    if (!targetExists) {
      return res.status(404).json({ success: false, message: 'Address not found' });
    }

    user.savedAddresses.forEach((a) => {
      a.isDefault = (String(a._id) === String(req.params.id));
    });
    ensureSingleDefaultAddress(user);
    if (typeof user.markModified === 'function') {
      user.markModified('savedAddresses');
    }

    await user.save();
    res.json({ success: true, data: user.savedAddresses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Helper to find user by email or mobile number
async function findUserByEmailOrPhone(input) {
  if (!input) return null;
  const clean = input.trim().toLowerCase();
  const digits = clean.replace(/\D/g, '');
  const orConditions = [{ email: clean }, { phone: clean }];
  if (digits.length >= 10) {
    orConditions.push({ phone: { $regex: digits.slice(-10) } });
  }
  return await User.findOne({ $or: orConditions });
}

// Helper: check if order belongs to email
function orderMatchesEmail(order, cleanEmail) {
  if (!order || !cleanEmail) return false;
  const target = cleanEmail.trim().toLowerCase();
  const uEmail = String(order.userEmail || '').trim().toLowerCase();
  const sEmail = String(order.shippingAddress?.email || '').trim().toLowerCase();
  return uEmail === target || sEmail === target;
}

// @desc    Send OTP to email for register, login, checkout, tracking, or password reset
// @route   POST /api/auth/send-otp
exports.sendOtp = async (req, res) => {
  try {
    const { email, purpose = 'reset', password, name, orderId } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email address is required' });
    }

    const cleanPurpose = normalizePurpose(purpose);
    const cleanInput = email.trim().toLowerCase();
    let targetEmail = cleanInput;
    let recipientName = name ? String(name).trim() : '';

    if (cleanPurpose === 'register') {
      if (!isValidEmail(cleanInput)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
      }
      const existing = await User.findOne({ email: cleanInput });
      if (existing) {
        return res.status(400).json({ success: false, message: 'An account already exists with this email. Please sign in instead.' });
      }
    } else if (cleanPurpose === 'login') {
      const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
      const adminPassword = process.env.ADMIN_PASSWORD || '';
      let user = await findUserByEmailOrPhone(cleanInput);

      if (adminEmail && adminPassword && cleanInput === adminEmail && password === adminPassword) {
        if (!user) {
          user = await User.create({
            name: 'Store Administrator',
            email: cleanInput,
            phone: '',
            password: adminPassword,
            memberTier: 'Master Artisan & Admin',
            memberSince: 'Founding Member',
            savedAddresses: []
          });
        }
      }

      if (!user) {
        return res.status(404).json({ success: false, message: 'No account found with this email' });
      }
      if (password !== undefined && password !== '' && user.password !== password) {
        if (!(adminEmail && cleanInput === adminEmail && password === adminPassword)) {
          return res.status(401).json({ success: false, message: 'Incorrect password' });
        }
      }
      targetEmail = user.email;
      recipientName = recipientName || user.name || '';
    } else if (cleanPurpose === 'checkout') {
      if (!isValidEmail(cleanInput)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid delivery email address for verification' });
      }
      const user = await User.findOne({ email: cleanInput });
      if (user && !recipientName) recipientName = user.name || '';
    } else if (cleanPurpose === 'tracking') {
      if (!isValidEmail(cleanInput)) {
        return res.status(400).json({ success: false, message: 'Please enter the email address associated with your order to receive an OTP' });
      }
      const cleanOrderId = String(orderId || '').trim().replace(/^#/, '').toUpperCase();
      if (cleanOrderId) {
        const order = await Order.findOne({
          $or: [
            { orderId: cleanOrderId },
            { orderId: new RegExp(`^${cleanOrderId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
          ]
        });
        if (!order || !orderMatchesEmail(order, cleanInput)) {
          return res.status(404).json({
            success: false,
            message: `No orders found matching Order #${cleanOrderId} and ${cleanInput}.`
          });
        }
        recipientName = recipientName || order.shippingAddress?.recipientName || '';
      } else {
        const emailRegex = new RegExp(`^${cleanInput.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
        const matches = await Order.find({
          $or: [{ userEmail: emailRegex }, { 'shippingAddress.email': emailRegex }]
        });
        const verifiedMatches = (matches || []).filter((o) => orderMatchesEmail(o, cleanInput));
        if (!verifiedMatches.length) {
          return res.status(404).json({
            success: false,
            message: `No orders found for ${cleanInput}.`
          });
        }
        recipientName = recipientName || verifiedMatches[0].shippingAddress?.recipientName || '';
      }
    } else {
      const user = await findUserByEmailOrPhone(cleanInput);
      if (!user) {
        return res.status(404).json({ success: false, message: 'No registered account found with this email or mobile' });
      }
      targetEmail = user.email;
      recipientName = recipientName || user.name || '';
    }

    // Generate secure 6-digit OTP
    const otp = crypto.randomInt(100000, 999999).toString();
    await createOrUpdateOtp({
      email: targetEmail,
      purpose: cleanPurpose,
      otp,
      orderId,
      ttlMs: cleanPurpose === 'checkout' ? 60 * 60 * 1000 : 10 * 60 * 1000
    });

    const emailResult = await sendOtpEmail({
      to: targetEmail,
      otp,
      purpose: cleanPurpose,
      recipientName,
      orderId
    });

    console.log(
      `[AUTH OTP] (${cleanPurpose}) -> ${targetEmail} | delivered=${Boolean(emailResult.sent)} provider=${emailResult.provider}`
    );

    if (!emailResult.sent) {
      await deleteOtpRecord(`${cleanPurpose}:${targetEmail}`);
      return res.status(503).json({
        success: false,
        emailSent: false,
        emailFailed: true,
        sellerEmail: (process.env.EMAIL_FROM || 'babygurlcrochet@gmail.com').trim(),
        message: 'Unable to send email. Please contact the seller.',
        ...(emailResult.error ? { emailError: emailResult.error } : {})
      });
    }

    res.json({
      success: true,
      email: targetEmail,
      purpose: cleanPurpose,
      emailSent: true,
      emailConfigured: true,
      provider: emailResult.provider,
      message: `6-digit verification code sent to ${targetEmail}`
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Verify OTP
// @route   POST /api/auth/verify-otp
exports.verifyOtp = async (req, res) => {
  try {
    const { email, otp, purpose = 'reset' } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Email and 6-digit OTP code are required' });
    }

    const cleanPurpose = normalizePurpose(purpose);
    const cleanInput = email.trim().toLowerCase();
    let targetEmail = cleanInput;
    if (cleanPurpose === 'login' || cleanPurpose === 'reset') {
      const user = await findUserByEmailOrPhone(cleanInput);
      if (user?.email) targetEmail = user.email;
    }

    const result = await verifyOtpCode({
      email: targetEmail,
      otp,
      purpose: cleanPurpose
    });

    if (!result.valid) {
      return res.status(400).json({ success: false, message: result.message });
    }

    res.json({
      success: true,
      verified: true,
      email: result.email,
      purpose: result.purpose,
      verificationToken: result.verificationToken,
      message: 'Email verified successfully!'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Reset password using verified OTP
// @route   POST /api/auth/reset-password
exports.resetPassword = async (req, res) => {
  try {
    const { email, otp, verificationToken, newPassword } = req.body;
    if (!email || !newPassword) {
      return res.status(400).json({ success: false, message: 'Email/mobile and new password are required' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }

    const cleanInput = email.trim().toLowerCase();
    const user = await findUserByEmailOrPhone(cleanInput);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User account not found' });
    }

    const otpCheck = await consumeVerifiedOtp({
      email: user.email,
      purpose: 'reset',
      token: verificationToken,
      otp
    });
    if (!otpCheck.valid) {
      return res.status(400).json({ success: false, message: otpCheck.message });
    }

    user.password = newPassword;
    await user.save();

    res.json({
      success: true,
      message: 'Password reset successfully! You can now sign in with your new password.',
      data: user,
      user: user
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get email system configuration status
// @route   GET /api/auth/email-status
exports.getEmailStatus = async (req, res) => {
  res.json({
    success: true,
    ...getMailServiceStatus()
  });
};

// @desc    Send a test email (for verifying SMTP / Resend configuration)
// @route   POST /api/auth/test-email
exports.sendTestEmail = async (req, res) => {
  try {
    const to = (req.body?.to || process.env.EMAIL_FROM || 'babygurlcrochet@gmail.com').trim();
    if (!isValidEmail(to)) {
      return res.status(400).json({ success: false, message: 'Valid recipient email ("to") is required' });
    }
    const result = await sendEmail({
      to,
      subject: 'BabyyGurll Crochet Email System Test',
      html: '<p>Your <strong>BabyyGurll Crochet</strong> transactional email &amp; OTP system is connected and working properly.</p>',
      text: 'Your BabyyGurll Crochet transactional email & OTP system is connected and working properly.'
    });
    res.json({
      success: Boolean(result.sent || !result.error),
      ...result
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Send customer Contact Us inquiry to store inbox (babygurlcrochet@gmail.com)
// @route   POST /api/auth/contact
exports.sendContactMessage = async (req, res) => {
  try {
    const { name, email, topic, message } = req.body || {};
    if (!email || !isValidEmail(email) || !message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Valid email address and message are required' });
    }

    const storeInbox = (process.env.EMAIL_FROM || 'babygurlcrochet@gmail.com').trim();
    const esc = (v) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const safeName = esc(name || 'Customer');
    const safeEmail = esc(email.trim());
    const safeTopic = esc(topic || 'General Inquiry');
    const safeMessage = esc(message).replace(/\n/g, '<br />');

    const result = await sendEmail({
      to: storeInbox,
      subject: `[BabyyGurll Contact] ${topic || 'Message'} from ${name || email.trim()}`,
      html: `<div style="font-family:sans-serif;color:#202020;line-height:1.6;">
        <h3>New Customer Message</h3>
        <p><strong>Name:</strong> ${safeName}<br/>
        <strong>Email:</strong> ${safeEmail}<br/>
        <strong>Topic:</strong> ${safeTopic}</p>
        <div style="padding:14px;background:#faf9f5;border:1px solid #e4ddd3;border-radius:6px;">${safeMessage}</div>
      </div>`,
      text: `New Contact Message\nName: ${name || 'Customer'}\nEmail: ${email.trim()}\nTopic: ${topic || 'General'}\n\n${message}`
    });

    res.json({
      success: true,
      emailSent: Boolean(result.sent),
      message: result.sent
        ? `Thank you! Your message has been sent to ${storeInbox}.`
        : `Thank you! Message logged for ${storeInbox}.`
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Forgot / Reset password (Legacy Direct)
// @route   POST /api/auth/forgot-password
exports.forgotPassword = async (req, res) => {
  try {
    const { email, newPassword } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email address or mobile number is required' });
    }

    const cleanInput = email.trim().toLowerCase();
    const user = await findUserByEmailOrPhone(cleanInput);
    if (!user) {
      return res.status(404).json({ success: false, message: 'No registered account found with this email or mobile' });
    }

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }

    user.password = newPassword;
    await user.save();

    res.json({
      success: true,
      message: 'Password reset successfully. Please sign in with your new password.',
      data: user,
      user: user
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update authenticated user profile (name / phone)
// @route   PUT /api/auth/profile
// @access  Private
exports.updateProfile = async (req, res) => {
  try {
    const cleanEmail = String(req.authUser?.email || '').trim().toLowerCase();
    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }
    const { name, phone } = req.body || {};
    if (typeof name === 'string' && name.trim()) {
      user.name = name.trim().slice(0, 100);
    }
    if (typeof phone === 'string') {
      user.phone = phone.trim().slice(0, 30);
    }
    await user.save();
    const safeUser = typeof user.toJSON === 'function' ? user.toJSON() : { ...user };
    delete safeUser.password;
    res.json({
      success: true,
      message: 'Profile updated successfully',
      user: safeUser,
      data: safeUser
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
