const { verifyAuthToken } = require('../utils/authToken');

function extractToken(req) {
  const authHeader = String(req.headers?.authorization || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  const altHeader = String(req.headers?.['x-auth-token'] || '').trim();
  if (altHeader) return altHeader;
  return '';
}

function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (token) {
    const user = verifyAuthToken(token);
    if (user) {
      req.authUser = user;
    }
  }
  next();
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  const user = token ? verifyAuthToken(token) : null;
  if (!user) {
    return res.status(401).json({
      success: false,
      code: 'AUTH_REQUIRED',
      message: 'Authentication required. Please sign in again.'
    });
  }
  req.authUser = user;
  next();
}

function requireAdmin(req, res, next) {
  const token = extractToken(req);
  const user = token ? verifyAuthToken(token) : null;
  if (!user) {
    return res.status(401).json({
      success: false,
      code: 'AUTH_REQUIRED',
      message: 'Admin sign-in required. Please sign in to the Studio Portal.'
    });
  }
  if (user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      code: 'ADMIN_REQUIRED',
      message: 'Administrator privileges required for this action.'
    });
  }
  req.authUser = user;
  next();
}

module.exports = {
  extractToken,
  optionalAuth,
  requireAuth,
  requireAdmin
};
