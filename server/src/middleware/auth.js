import { User, OwnerProfile } from '../models/index.js';
import { verifyAccess } from '../utils/tokens.js';
import { unauthorized, forbidden, AppError, ah } from '../utils/AppError.js';

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

async function loadUser(token) {
  const payload = verifyAccess(token);
  const user = await User.findById(payload.sub);
  if (!user) throw unauthorized('Your session has expired. Please log in again.');
  if (user.status !== 'active') throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended.');
  return user;
}

/** Requires a valid access token for an active user. Suspended users are rejected even with a valid token. */
export const requireAuth = ah(async (req, _res, next) => {
  const token = bearer(req);
  if (!token) throw unauthorized();
  try {
    req.user = await loadUser(token);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(401, 'TOKEN_INVALID', 'Your session has expired. Please log in again.');
  }
  next();
});

/** Attaches req.user when a valid token is present, otherwise continues anonymously. */
export const optionalAuth = ah(async (req, _res, next) => {
  const token = bearer(req);
  if (token) {
    try { req.user = await loadUser(token); } catch { req.user = undefined; }
  }
  next();
});

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
  next();
};

/** Loads the owner's profile onto req.ownerProfile. */
export const loadOwnerProfile = ah(async (req, _res, next) => {
  req.ownerProfile = await OwnerProfile.findOne({ userId: req.user._id });
  if (!req.ownerProfile) throw forbidden('Owner profile not found');
  next();
});

/** Owners must be approved by an admin before creating, editing or publishing listings. */
export const requireApprovedOwner = (req, _res, next) => {
  if (req.ownerProfile?.verificationStatus !== 'approved') {
    return next(new AppError(403, 'OWNER_NOT_APPROVED', 'Your account is awaiting admin approval. You can add properties once approved.'));
  }
  next();
};
