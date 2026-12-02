import { ActivityLog } from '../models/index.js';

/** Records an action for the admin activity log. Never throws. */
export async function logActivity(actorId, action, targetType, targetId, meta) {
  try {
    await ActivityLog.create({ actorId, action, targetType, targetId, meta });
  } catch (err) {
    console.error('activity log failed', err.message);
  }
}
