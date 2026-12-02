/** Records an action for the admin activity log. Never throws. */
export async function logActivity(sql, actorId, action, targetType, targetId, meta) {
  try {
    await sql`insert into activity_logs (actor_id, action, target_type, target_id, meta)
      values (${actorId || null}, ${action}, ${targetType || null}, ${targetId || null}, ${meta ? sql.json(meta) : null})`;
  } catch (err) {
    console.error('activity log failed', err.message);
  }
}
