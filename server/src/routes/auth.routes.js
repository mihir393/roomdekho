import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, OwnerProfile } from '../models/index.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { loginLimiter, registerLimiter } from '../middleware/rateLimits.js';
import { AppError, ah, unauthorized } from '../utils/AppError.js';
import { text, email, password, phone } from '../utils/schemas.js';
import { signAccessToken, setRefreshCookie, clearRefreshCookie, verifyRefresh, REFRESH_COOKIE } from '../utils/tokens.js';
import { logActivity } from '../utils/activity.js';
import { env } from '../config/env.js';

const router = Router();

const seekerSchema = z.object({
  name: text(80, 2), email, phone: phone.optional().or(z.literal('').transform(() => undefined)), password,
});
const ownerSchema = z.object({
  name: text(80, 2), email, phone, whatsappNumber: phone, password,
});
const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password').max(128) });

/** Shape returned to clients: never includes the hash or token version. */
export async function publicUser(user) {
  const u = user.toJSON ? user.toJSON() : { ...user };
  delete u.passwordHash; delete u.tokenVersion;
  if (user.role === 'owner') {
    const profile = await OwnerProfile.findOne({ userId: user._id }).lean();
    if (profile) {
      u.ownerProfile = {
        whatsappNumber: profile.whatsappNumber,
        verificationStatus: profile.verificationStatus,
        rejectionReason: profile.rejectionReason,
        reviewedAt: profile.reviewedAt,
      };
    }
  }
  return u;
}

async function issueSession(res, user) {
  setRefreshCookie(res, user);
  return { accessToken: signAccessToken(user), user: await publicUser(user) };
}

router.post('/register', registerLimiter, validate({ body: seekerSchema }), ah(async (req, res) => {
  const { name, email: mail, phone: ph, password: pw } = req.body;
  if (await User.exists({ email: mail })) throw new AppError(409, 'CONFLICT', 'An account with this email already exists', { email: 'Already registered' });
  const user = await User.create({ name, email: mail, phone: ph, passwordHash: await bcrypt.hash(pw, env.bcryptCost), role: 'seeker', lastLoginAt: new Date() });
  res.status(201).json(await issueSession(res, user));
}));

router.post('/register-owner', registerLimiter, validate({ body: ownerSchema }), ah(async (req, res) => {
  const { name, email: mail, phone: ph, whatsappNumber, password: pw } = req.body;
  if (await User.exists({ email: mail })) throw new AppError(409, 'CONFLICT', 'An account with this email already exists', { email: 'Already registered' });
  const user = await User.create({ name, email: mail, phone: ph, passwordHash: await bcrypt.hash(pw, env.bcryptCost), role: 'owner', lastLoginAt: new Date() });
  try {
    await OwnerProfile.create({ userId: user._id, whatsappNumber, verificationStatus: 'pending' });
  } catch (err) {
    await User.deleteOne({ _id: user._id });
    throw err;
  }
  await logActivity(user._id, 'owner.registered', 'User', user._id);
  res.status(201).json(await issueSession(res, user));
}));

let DUMMY;
/** Compared against when the email is unknown, so response time does not reveal which emails exist. */
const dummyHash = () => (DUMMY ||= bcrypt.hashSync('not-a-real-password-1', env.bcryptCost));

/** Shared credential check used by both the main and admin login endpoints. */
export async function authenticate(mail, pw) {
  const user = await User.findOne({ email: mail }).select('+passwordHash +tokenVersion');
  const ok = user ? await bcrypt.compare(pw, user.passwordHash) : await bcrypt.compare(pw, dummyHash());
  if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  if (user.status !== 'active') throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended. Contact support.');
  user.lastLoginAt = new Date();
  await user.save();
  return user;
}

router.post('/login', loginLimiter, validate({ body: loginSchema }), ah(async (req, res) => {
  const user = await authenticate(req.body.email, req.body.password);
  if (user.role === 'admin') throw new AppError(403, 'USE_ADMIN_LOGIN', 'Admins must sign in through the admin panel');
  res.json(await issueSession(res, user));
}));

router.post('/refresh', ah(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw unauthorized('No active session');
  let payload;
  try { payload = verifyRefresh(token); } catch { clearRefreshCookie(res); throw unauthorized('Session expired'); }
  const user = await User.findById(payload.sub).select('+tokenVersion');
  if (!user || (user.tokenVersion || 0) !== payload.tv) { clearRefreshCookie(res); throw unauthorized('Session expired'); }
  if (user.status !== 'active') { clearRefreshCookie(res); throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended.'); }
  res.json(await issueSession(res, user));
}));

router.post('/logout', ah(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (token) {
    try {
      const payload = verifyRefresh(token);
      await User.updateOne({ _id: payload.sub, tokenVersion: payload.tv }, { $inc: { tokenVersion: 1 } });
    } catch { /* already invalid */ }
  }
  clearRefreshCookie(res);
  res.json({ ok: true });
}));

router.get('/me', requireAuth, ah(async (req, res) => {
  res.json({ user: await publicUser(req.user) });
}));

router.patch('/me', requireAuth, validate({ body: z.object({
  name: text(80, 2).optional(),
  phone: phone.optional(),
}) }), ah(async (req, res) => {
  Object.assign(req.user, req.body);
  await req.user.save();
  res.json({ user: await publicUser(req.user) });
}));

router.post('/change-password', requireAuth, validate({ body: z.object({
  currentPassword: z.string().min(1).max(128), newPassword: password,
}) }), ah(async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash +tokenVersion');
  if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Current password is incorrect', { currentPassword: 'Incorrect password' });
  }
  user.passwordHash = await bcrypt.hash(req.body.newPassword, env.bcryptCost);
  user.tokenVersion = (user.tokenVersion || 0) + 1; // signs out other sessions
  await user.save();
  res.json(await issueSession(res, user));
}));

export default router;
