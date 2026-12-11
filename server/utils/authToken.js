const crypto = require('crypto');

function getAuthSecret() {
  if (process.env.JWT_SECRET && String(process.env.JWT_SECRET).trim()) {
    return String(process.env.JWT_SECRET).trim();
  }
  const entropy = [
    process.env.SESSION_SECRET || '',
    process.env.ADMIN_PASSWORD || '',
    process.env.MONGODB_URI || '',
    process.env.RAZORPAY_KEY_SECRET || '',
    'babyygurll-crochet-jwt-v1'
  ].join(':');
  return crypto.createHash('sha256').update(entropy).digest('hex');
}

function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(segment) {
  const normalized = String(segment || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signAuthToken({ sub = '', email = '', role = 'customer', name = '' } = {}, ttlSeconds = 7 * 24 * 60 * 60) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanRole = role === 'admin' ? 'admin' : 'customer';
  const nowSec = Math.floor(Date.now() / 1000);

  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    sub: String(sub || cleanEmail),
    email: cleanEmail,
    role: cleanRole,
    name: String(name || ''),
    iat: nowSec,
    exp: nowSec + Math.max(60, Number(ttlSeconds) || 7 * 24 * 3600)
  };

  const encodedHeader = toBase64Url(JSON.stringify(header));
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(signingInput)
    .digest();

  return `${signingInput}.${toBase64Url(sig)}`;
}

function verifyAuthToken(token) {
  try {
    const raw = String(token || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 3) return null;
    const [encodedHeader, encodedPayload, encodedSig] = parts;

    const header = JSON.parse(fromBase64Url(encodedHeader));
    if (header.alg !== 'HS256') return null;

    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const expectedSig = toBase64Url(
      crypto.createHmac('sha256', getAuthSecret()).update(signingInput).digest()
    );

    const a = Buffer.from(encodedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const payload = JSON.parse(fromBase64Url(encodedPayload));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || Number(payload.exp) <= nowSec) {
      return null;
    }

    return {
      sub: String(payload.sub || ''),
      email: String(payload.email || '').trim().toLowerCase(),
      role: payload.role === 'admin' ? 'admin' : 'customer',
      name: String(payload.name || '')
    };
  } catch (_) {
    return null;
  }
}

module.exports = {
  signAuthToken,
  verifyAuthToken
};
