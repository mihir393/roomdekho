import { toUser } from '../lib/mappers.js';
import { signAccessToken, signLocalRefresh, setRefreshCookie } from '../lib/tokens.js';

/** Shape returned to clients: never includes credentials or the token version. */
export async function publicUser(sql, user) {
  const u = toUser(user);
  if (user.role === 'owner') {
    const [p] = await sql`select whatsapp_number, verification_status, rejection_reason, reviewed_at from owner_profiles where user_id = ${user.id}`;
    if (p) {
      u.ownerProfile = {
        whatsappNumber: p.whatsapp_number,
        verificationStatus: p.verification_status,
        rejectionReason: p.rejection_reason,
        reviewedAt: p.reviewed_at,
      };
    }
  }
  return u;
}

/** Sets the httpOnly refresh cookie and returns { accessToken, user }. */
export async function issueSession(c, user) {
  const cfg = c.get('cfg');
  setRefreshCookie(c, cfg, await signLocalRefresh(cfg, user));
  return { accessToken: await signAccessToken(cfg, user), user: await publicUser(c.get('sql'), user) };
}
