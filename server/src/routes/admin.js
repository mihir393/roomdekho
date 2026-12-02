import { Hono } from 'hono';
import { z } from 'zod';
import { body, query, params } from '../lib/validate.js';
import { text, uuid, pageQuery, email, password, phone } from '../lib/schemas.js';
import { notFound, AppError, badRequest } from '../lib/errors.js';
import { escapeLike } from '../lib/text.js';
import { limits } from '../lib/rateLimit.js';
import { logActivity } from '../lib/activity.js';
import { toUser, toProperty, toRoom, asDate } from '../lib/mappers.js';
import { requireAuth, requireRole } from '../middleware/core.js';
import { authenticate, createAccount } from '../auth/index.js';
import { issueSession } from '../services/session.js';

const r = new Hono();

/* Separate admin login. Rejects non-admin users. */
r.post('/auth/login', async (c) => {
  const b = await body(c, z.object({ email, password: z.string().min(1).max(128) }));
  await limits.login(c, b.email);
  const sql = c.get('sql');
  const user = await authenticate(c.get('cfg'), sql, b.email, b.password);
  if (user.role !== 'admin') throw new AppError(403, 'NOT_ADMIN', 'This login is for platform admins only');
  await logActivity(sql, user.id, 'admin.login', 'User', user.id);
  return c.json(await issueSession(c, user));
});

// Everything below requires role = admin.
// (Routes registered above this line, like the admin login, are not affected.)
r.use('*', requireAuth, requireRole('admin'));

const idParam = z.object({ id: uuid });
const decision = z.object({
  decision: z.enum(['approve', 'reject']),
  reason: text(500).optional(),
}).refine((d) => d.decision === 'approve' || (d.reason && d.reason.length >= 3), { path: ['reason'], message: 'A reason is required when rejecting' });

const like = (q) => `%${escapeLike(q)}%`;
const paged = (page, limit) => ({ limit, offset: (page - 1) * limit });

/* ---------- stats ---------- */
r.get('/stats', async (c) => {
  const sql = c.get('sql');
  const [[u], ownerRows, propRows, [beds], [inq], series] = await Promise.all([
    sql`select count(*) filter (where role = 'seeker')::int as seekers, count(*) filter (where status = 'suspended')::int as suspended from users`,
    sql`select verification_status as k, count(*)::int as n from owner_profiles group by 1`,
    sql`select case when is_removed then 'removed' when submitted_at is null then 'draft' else verification_status end as k,
          count(*)::int as n, count(*) filter (where is_published and not is_removed)::int as published
        from properties group by 1`,
    sql`select coalesce(sum(total_beds), 0)::int as total, coalesce(sum(available_beds), 0)::int as available from room_types where is_active`,
    sql`select count(*) filter (where created_at >= now() - interval '7 days')::int as last7,
               count(*) filter (where created_at >= now() - interval '30 days')::int as last30,
               (select count(*)::int from reports where status = 'open') as open_reports
        from inquiries`,
    sql`select to_char(d, 'YYYY-MM-DD') as date,
          (select count(*)::int from properties p where p.created_at >= d and p.created_at < d + interval '1 day') as listings,
          (select count(*)::int from inquiries i where i.created_at >= d and i.created_at < d + interval '1 day') as inquiries
        from generate_series((now() at time zone 'utc')::date - 29, (now() at time zone 'utc')::date, interval '1 day') as d
        order by d`,
  ]);
  const owners = { pending: 0, approved: 0, rejected: 0 };
  for (const x of ownerRows) owners[x.k] = x.n;
  const properties = { draft: 0, pending: 0, approved: 0, rejected: 0, removed: 0 };
  let published = 0; let notRemoved = 0;
  for (const x of propRows) {
    properties[x.k] = x.n;
    published += x.published;
    if (x.k !== 'removed') notRemoved += x.n;
  }
  return c.json({
    seekers: u.seekers,
    owners: { ...owners, total: owners.pending + owners.approved + owners.rejected },
    properties: { ...properties, published, unpublished: notRemoved - published },
    beds,
    inquiries: { last7: inq.last7, last30: inq.last30 },
    pendingApprovals: owners.pending + properties.pending,
    openReports: inq.open_reports,
    suspendedUsers: u.suspended,
    series,
  });
});

/* ---------- owners ---------- */
r.get('/owners', async (c) => {
  const { status, q, page, limit } = query(c, z.object({
    status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
    q: z.string().trim().max(100).optional(), ...pageQuery, limit: pageQuery.limit.default(25),
  }));
  const sql = c.get('sql');
  const where = sql`u.role = 'owner'
    ${status !== 'all' ? sql`and op.verification_status = ${status}` : sql``}
    ${q ? sql`and (u.name ilike ${like(q)} or u.email ilike ${like(q)} or u.phone ilike ${like(q)})` : sql``}`;
  const { offset } = paged(page, limit);
  const [rows, [{ total }]] = await Promise.all([
    sql`select op.*, u.name, u.email, u.phone, u.status, u.created_at as user_created_at, u.last_login_at,
          (select count(*)::int from properties p where p.owner_id = u.id) as property_count
        from owner_profiles op join users u on u.id = op.user_id
        where ${where}
        order by op.created_at ${status === 'pending' ? sql`asc` : sql`desc`}
        limit ${limit} offset ${offset}`,
    sql`select count(*)::int as total from owner_profiles op join users u on u.id = op.user_id where ${where}`,
  ]);
  return c.json({
    items: rows.map((o) => ({
      _id: o.user_id, userId: o.user_id, whatsappNumber: o.whatsapp_number, verificationStatus: o.verification_status,
      rejectionReason: o.rejection_reason, reviewedAt: asDate(o.reviewed_at), createdAt: asDate(o.created_at),
      user: { _id: o.user_id, name: o.name, email: o.email, phone: o.phone, status: o.status, createdAt: asDate(o.user_created_at), lastLoginAt: asDate(o.last_login_at) },
      propertyCount: o.property_count,
    })),
    total, page, pages: Math.ceil(total / limit),
  });
});

r.patch('/owners/:id/verify', async (c) => {
  const { id } = params(c, idParam); // the owner's user id
  const b = await body(c, decision);
  const sql = c.get('sql');
  const approve = b.decision === 'approve';
  const [p] = await sql`
    update owner_profiles set verification_status = ${approve ? 'approved' : 'rejected'},
      rejection_reason = ${approve ? null : b.reason}, reviewed_by = ${c.get('user').id}, reviewed_at = now()
    where user_id = ${id} returning *`;
  if (!p) throw notFound('Owner not found');
  await logActivity(sql, c.get('user').id, approve ? 'owner.approved' : 'owner.rejected', 'User', id, { reason: b.reason });
  return c.json({ ownerProfile: { userId: p.user_id, verificationStatus: p.verification_status, rejectionReason: p.rejection_reason, reviewedAt: asDate(p.reviewed_at) } });
});

/* ---------- properties ---------- */
r.get('/properties', async (c) => {
  const { status, q, city, ownerId, owner, page, limit } = query(c, z.object({
    status: z.enum(['pending', 'approved', 'rejected', 'draft', 'removed', 'all']).default('all'),
    q: z.string().trim().max(100).optional(),
    city: z.string().trim().max(80).optional(),
    ownerId: uuid.optional(),
    owner: z.string().trim().max(100).optional(),
    ...pageQuery, limit: pageQuery.limit.default(25),
  }));
  const sql = c.get('sql');
  let st = sql``;
  if (status === 'removed') st = sql`and p.is_removed`;
  else if (status === 'draft') st = sql`and not p.is_removed and p.submitted_at is null`;
  else if (status !== 'all') st = sql`and not p.is_removed and p.verification_status = ${status} and p.submitted_at is not null`;
  const where = sql`true ${st}
    ${q ? sql`and (p.name ilike ${like(q)} or p.locality ilike ${like(q)} or p.slug ilike ${like(q)})` : sql``}
    ${city ? sql`and lower(p.city) = lower(${city})` : sql``}
    ${ownerId ? sql`and p.owner_id = ${ownerId}` : sql``}
    ${owner ? sql`and (u.name ilike ${like(owner)} or u.email ilike ${like(owner)})` : sql``}`;
  const [rows, [{ total }]] = await Promise.all([
    sql`select p.*, u.name as owner_name, u.email as owner_email, u.status as owner_status
        from properties p join users u on u.id = p.owner_id
        where ${where}
        order by p.submitted_at ${status === 'pending' ? sql`asc` : sql`desc`} nulls last, p.updated_at desc
        limit ${limit} offset ${(page - 1) * limit}`,
    sql`select count(*)::int as total from properties p join users u on u.id = p.owner_id where ${where}`,
  ]);
  return c.json({
    items: rows.map((p) => ({ ...toProperty(p, { moderation: true }), owner: { _id: p.owner_id, name: p.owner_name, email: p.owner_email, status: p.owner_status } })),
    total, page, pages: Math.ceil(total / limit),
  });
});

/** Full preview of a listing as the public would see it, plus moderation fields. */
r.get('/properties/:id', async (c) => {
  const { id } = params(c, idParam);
  const sql = c.get('sql');
  const [p] = await sql`
    select p.*, u.name as owner_name, u.email as owner_email, u.phone as owner_phone, u.status as owner_status,
      op.verification_status as owner_verification, op.whatsapp_number,
      (select count(*)::int from reports r where r.property_id = p.id and r.status = 'open') as open_reports
    from properties p join users u on u.id = p.owner_id left join owner_profiles op on op.user_id = p.owner_id
    where p.id = ${id}`;
  if (!p) throw notFound('Property not found');
  const rooms = await sql`select * from room_types where property_id = ${p.id} order by rent_per_month`;
  return c.json({
    property: {
      ...toProperty(p, { moderation: true }),
      owner: {
        _id: p.owner_id, name: p.owner_name, email: p.owner_email, phone: p.owner_phone, status: p.owner_status,
        verificationStatus: p.owner_verification, whatsappNumber: p.whatsapp_number,
      },
    },
    rooms: rooms.map(toRoom),
    openReports: p.open_reports,
  });
});

r.patch('/properties/:id/verify', async (c) => {
  const { id } = params(c, idParam);
  const b = await body(c, decision);
  const sql = c.get('sql');
  const approve = b.decision === 'approve';
  const [p] = await sql`
    update properties set verification_status = ${approve ? 'approved' : 'rejected'},
      rejection_reason = ${approve ? null : b.reason}, submitted_at = coalesce(submitted_at, now())
    where id = ${id} returning *`;
  if (!p) throw notFound('Property not found');
  await logActivity(sql, c.get('user').id, approve ? 'property.approved' : 'property.rejected', 'Property', p.id, { name: p.name, reason: b.reason });
  return c.json({ property: toProperty(p, { moderation: true }) });
});

r.patch('/properties/:id/remove', async (c) => {
  const { id } = params(c, idParam);
  const b = await body(c, z.object({ remove: z.boolean().default(true), reason: text(500).optional() })
    .refine((x) => !x.remove || (x.reason && x.reason.length >= 3), { path: ['reason'], message: 'A reason is required' }));
  const sql = c.get('sql');
  const [p] = await sql`
    update properties set is_removed = ${b.remove}, removed_reason = ${b.remove ? b.reason : null}
    where id = ${id} returning *`;
  if (!p) throw notFound('Property not found');
  await logActivity(sql, c.get('user').id, b.remove ? 'property.removed' : 'property.restored', 'Property', p.id, { name: p.name, reason: b.reason });
  return c.json({ property: toProperty(p, { moderation: true }) });
});

/* ---------- users ---------- */
r.get('/users', async (c) => {
  const { q, role, status, page, limit } = query(c, z.object({
    q: z.string().trim().max(100).optional(),
    role: z.enum(['seeker', 'owner', 'admin']).optional(),
    status: z.enum(['active', 'suspended']).optional(),
    ...pageQuery, limit: pageQuery.limit.default(25),
  }));
  const sql = c.get('sql');
  const where = sql`true
    ${role ? sql`and u.role = ${role}` : sql``}
    ${status ? sql`and u.status = ${status}` : sql``}
    ${q ? sql`and (u.name ilike ${like(q)} or u.email ilike ${like(q)} or u.phone ilike ${like(q)})` : sql``}`;
  const [rows, [{ total }]] = await Promise.all([
    sql`select u.*, op.verification_status as owner_verification from users u left join owner_profiles op on op.user_id = u.id
        where ${where} order by u.created_at desc limit ${limit} offset ${(page - 1) * limit}`,
    sql`select count(*)::int as total from users u where ${where}`,
  ]);
  return c.json({
    items: rows.map((u) => ({ ...toUser(u), ...(u.role === 'owner' && { ownerVerification: u.owner_verification }) })),
    total, page, pages: Math.ceil(total / limit),
  });
});

r.patch('/users/:id/status', async (c) => {
  const { id } = params(c, idParam);
  const b = await body(c, z.object({ status: z.enum(['active', 'suspended']), reason: text(500).optional() }));
  const sql = c.get('sql');
  if (id === c.get('user').id) throw badRequest('You cannot change your own status');
  // Suspending also revokes refresh tokens.
  const [user] = await sql`
    update users set status = ${b.status},
      token_version = token_version + ${b.status === 'suspended' ? 1 : 0}
    where id = ${id} returning *`;
  if (!user) throw notFound('User not found');
  await logActivity(sql, c.get('user').id, b.status === 'suspended' ? 'user.suspended' : 'user.reactivated', 'User', user.id, { email: user.email, reason: b.reason });
  return c.json({ user: toUser(user) });
});

/** Further admins are created by an existing admin (no public admin signup). */
r.post('/admins', async (c) => {
  const b = await body(c, z.object({ name: text(80, 2), email, password, phone: phone.optional() }));
  const sql = c.get('sql');
  const admin = await createAccount(c.get('cfg'), sql, { ...b, role: 'admin' });
  await sql`update users set last_login_at = null where id = ${admin.id}`;
  await logActivity(sql, c.get('user').id, 'admin.created', 'User', admin.id, { email: admin.email });
  return c.json({ user: toUser({ ...admin, last_login_at: null }) }, 201);
});

/* ---------- reports ---------- */
r.get('/reports', async (c) => {
  const { status, page, limit } = query(c, z.object({
    status: z.enum(['open', 'reviewed', 'action_taken', 'dismissed', 'all']).default('open'), ...pageQuery, limit: pageQuery.limit.default(25),
  }));
  const sql = c.get('sql');
  const where = status === 'all' ? sql`true` : sql`r.status = ${status}`;
  const [rows, [{ total }]] = await Promise.all([
    sql`select r.*, p.name as p_name, p.slug as p_slug, p.locality as p_locality, p.city as p_city, p.is_removed as p_removed,
          ru.name as reporter_name, ru.email as reporter_user_email, au.name as resolver_name
        from reports r
        left join properties p on p.id = r.property_id
        left join users ru on ru.id = r.reporter_id
        left join users au on au.id = r.resolved_by
        where ${where} order by r.created_at desc limit ${limit} offset ${(page - 1) * limit}`,
    sql`select count(*)::int as total from reports r where ${where}`,
  ]);
  return c.json({
    items: rows.map((x) => ({
      _id: x.id, reason: x.reason, details: x.details, status: x.status, adminNote: x.admin_note,
      reporterEmail: x.reporter_email, createdAt: asDate(x.created_at), updatedAt: asDate(x.updated_at),
      propertyId: x.p_name != null ? { _id: x.property_id, name: x.p_name, slug: x.p_slug, address: { locality: x.p_locality, city: x.p_city }, isRemoved: x.p_removed } : null,
      reporterId: x.reporter_id ? { _id: x.reporter_id, name: x.reporter_name, email: x.reporter_user_email } : null,
      resolvedBy: x.resolved_by ? { _id: x.resolved_by, name: x.resolver_name } : null,
    })),
    total, page, pages: Math.ceil(total / limit),
  });
});

r.patch('/reports/:id', async (c) => {
  const { id } = params(c, idParam);
  const b = await body(c, z.object({ status: z.enum(['open', 'reviewed', 'action_taken', 'dismissed']), adminNote: text(1000).optional() }));
  const sql = c.get('sql');
  const [report] = await sql`
    update reports set status = ${b.status}, admin_note = coalesce(${b.adminNote ?? null}, admin_note), resolved_by = ${c.get('user').id}
    where id = ${id} returning *`;
  if (!report) throw notFound('Report not found');
  await logActivity(sql, c.get('user').id, `report.${b.status}`, 'Report', report.id, { propertyId: report.property_id, note: b.adminNote });
  return c.json({ report: { _id: report.id, status: report.status, adminNote: report.admin_note, propertyId: report.property_id } });
});

/* ---------- activity ---------- */
r.get('/activity', async (c) => {
  const { action, targetType, actorRole, page, limit } = query(c, z.object({
    action: z.string().trim().max(60).optional(),
    targetType: z.enum(['User', 'Property', 'RoomType', 'Report']).optional(),
    actorRole: z.enum(['admin', 'owner']).optional(),
    ...pageQuery, limit: pageQuery.limit.default(50),
  }));
  const sql = c.get('sql');
  const where = sql`true
    ${action ? sql`and a.action ilike ${`${escapeLike(action)}%`}` : sql``}
    ${targetType ? sql`and a.target_type = ${targetType}` : sql``}
    ${actorRole ? sql`and u.role = ${actorRole}` : sql``}`;
  const [rows, [{ total }]] = await Promise.all([
    sql`select a.*, u.name as actor_name, u.email as actor_email, u.role as actor_role
        from activity_logs a left join users u on u.id = a.actor_id
        where ${where} order by a.created_at desc limit ${limit} offset ${(page - 1) * limit}`,
    sql`select count(*)::int as total from activity_logs a left join users u on u.id = a.actor_id where ${where}`,
  ]);
  return c.json({
    items: rows.map((a) => ({
      _id: a.id, action: a.action, targetType: a.target_type, targetId: a.target_id, meta: a.meta, createdAt: asDate(a.created_at),
      actorId: a.actor_id,
      actor: a.actor_id ? { _id: a.actor_id, name: a.actor_name, email: a.actor_email, role: a.actor_role } : null,
    })),
    total, page, pages: Math.ceil(total / limit),
  });
});

export default r;
