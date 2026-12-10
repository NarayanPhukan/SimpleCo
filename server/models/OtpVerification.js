const crypto = require('crypto');
const mongoose = require('mongoose');
const { getDBState } = require('../config/db');

const otpSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    purpose: {
      type: String,
      enum: ['register', 'login', 'checkout', 'tracking', 'reset'],
      default: 'reset'
    },
    otp: { type: String, required: true },
    verified: { type: Boolean, default: false },
    verificationToken: { type: String, default: '' },
    attempts: { type: Number, default: 0 },
    orderId: { type: String, default: '' },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
  },
  { timestamps: true }
);

const MongooseOtp = mongoose.models.OtpVerification || mongoose.model('OtpVerification', otpSchema);
const memoryOtpMap = new Map();

const VALID_PURPOSES = new Set(['register', 'login', 'checkout', 'tracking', 'reset']);

function normalizePurpose(purpose) {
  const p = String(purpose || 'reset').trim().toLowerCase();
  return VALID_PURPOSES.has(p) ? p : 'reset';
}

function makeKey(email, purpose) {
  return `${normalizePurpose(purpose)}:${String(email || '').trim().toLowerCase()}`;
}

async function createOrUpdateOtp({ email, purpose = 'reset', otp, orderId = '', ttlMs = 10 * 60 * 1000 }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPurpose = normalizePurpose(purpose);
  const key = makeKey(cleanEmail, cleanPurpose);
  const expiresAt = new Date(Date.now() + ttlMs);

  const payload = {
    key,
    email: cleanEmail,
    purpose: cleanPurpose,
    otp: String(otp),
    verified: false,
    verificationToken: '',
    attempts: 0,
    orderId: String(orderId || '').trim().toUpperCase(),
    expiresAt
  };

  const { isConnected } = getDBState();
  if (isConnected) {
    try {
      await MongooseOtp.findOneAndUpdate(
        { key },
        { $set: payload },
        { upsert: true, new: true }
      );
      return payload;
    } catch (err) {
      console.warn('[OTP Store] MongoDB fallback to memory:', err.message);
    }
  }

  memoryOtpMap.set(key, payload);
  return payload;
}

async function getRecord(key) {
  const { isConnected } = getDBState();
  if (isConnected) {
    try {
      const doc = await MongooseOtp.findOne({ key });
      if (doc) return doc;
    } catch (_) {}
  }
  return memoryOtpMap.get(key) || null;
}

async function saveRecord(key, record) {
  const { isConnected } = getDBState();
  if (isConnected && typeof record.save === 'function') {
    try {
      await record.save();
      return;
    } catch (_) {}
  }
  memoryOtpMap.set(key, record);
}

async function deleteRecord(key) {
  const { isConnected } = getDBState();
  if (isConnected) {
    try {
      await MongooseOtp.deleteOne({ key });
    } catch (_) {}
  }
  memoryOtpMap.delete(key);
}

async function verifyOtpCode({ email, otp, purpose = 'reset' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPurpose = normalizePurpose(purpose);
  const key = makeKey(cleanEmail, cleanPurpose);
  const record = await getRecord(key);

  if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
    await deleteRecord(key);
    return {
      valid: false,
      message: 'Verification code has expired. Please request a new code.'
    };
  }

  if ((record.attempts || 0) >= 6) {
    await deleteRecord(key);
    return {
      valid: false,
      message: 'Too many incorrect attempts. Please request a new verification code.'
    };
  }

  if (String(record.otp).trim() !== String(otp || '').trim()) {
    record.attempts = (record.attempts || 0) + 1;
    await saveRecord(key, record);
    return {
      valid: false,
      message: 'Invalid verification code. Please check your email and try again.'
    };
  }

  const verificationToken = crypto.randomBytes(24).toString('hex');
  record.verified = true;
  record.verificationToken = verificationToken;
  await saveRecord(key, record);

  return {
    valid: true,
    verificationToken,
    email: record.email,
    purpose: cleanPurpose,
    orderId: record.orderId || ''
  };
}

async function isOtpTokenValid({ email, purpose = 'reset', token = '', otp = '' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPurpose = normalizePurpose(purpose);
  const key = makeKey(cleanEmail, cleanPurpose);
  const record = await getRecord(key);

  if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
    return {
      valid: false,
      message: 'Verification has expired. Please request and verify a new OTP.'
    };
  }

  if (token) {
    if (!record.verified || !record.verificationToken || record.verificationToken !== String(token).trim()) {
      return {
        valid: false,
        message: 'Verification token is invalid. Please verify your email OTP again.'
      };
    }
    return { valid: true, email: record.email, purpose: cleanPurpose, orderId: record.orderId || '' };
  }

  if (otp) {
    if (String(record.otp).trim() !== String(otp).trim() && !record.verified) {
      return {
        valid: false,
        message: 'Invalid verification code. Please check and try again.'
      };
    }
    return { valid: true, email: record.email, purpose: cleanPurpose, orderId: record.orderId || '' };
  }

  if (record.verified) {
    return { valid: true, email: record.email, purpose: cleanPurpose, orderId: record.orderId || '' };
  }

  return {
    valid: false,
    message: 'Please complete email OTP verification first.'
  };
}

async function consumeVerifiedOtp({ email, purpose = 'reset', token = '', otp = '' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPurpose = normalizePurpose(purpose);
  const key = makeKey(cleanEmail, cleanPurpose);
  const record = await getRecord(key);

  if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
    await deleteRecord(key);
    return {
      valid: false,
      message: 'Verification has expired. Please request and verify a new OTP.'
    };
  }

  if (token) {
    if (!record.verified || !record.verificationToken || record.verificationToken !== String(token).trim()) {
      return {
        valid: false,
        message: 'Verification token is invalid. Please verify your email OTP again.'
      };
    }
    await deleteRecord(key);
    return { valid: true, email: record.email, purpose: cleanPurpose, orderId: record.orderId || '' };
  }

  if (otp) {
    if (String(record.otp).trim() !== String(otp).trim() && !record.verified) {
      return {
        valid: false,
        message: 'Invalid verification code. Please check and try again.'
      };
    }
    await deleteRecord(key);
    return { valid: true, email: record.email, purpose: cleanPurpose, orderId: record.orderId || '' };
  }

  if (record.verified) {
    await deleteRecord(key);
    return { valid: true, email: record.email, purpose: cleanPurpose, orderId: record.orderId || '' };
  }

  return {
    valid: false,
    message: 'Please complete email OTP verification first.'
  };
}

module.exports = {
  normalizePurpose,
  createOrUpdateOtp,
  verifyOtpCode,
  isOtpTokenValid,
  consumeVerifiedOtp,
  deleteOtpRecord: deleteRecord
};
