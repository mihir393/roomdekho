import { Hono } from 'hono';
import { z } from 'zod';
import { params } from '../lib/validate.js';
import { uuid } from '../lib/schemas.js';
import { notFound } from '../lib/errors.js';
import { toCard, toInquiry } from '../lib/mappers.js';
import { requireAuth, requireRole } from '../middleware/core.js';

/** Seeker account features: saved favourites and own inquiry history. */
const r = new Hono();
r.use('*', requireAuth, requireRole('seeker'));

const pid = z.object({ propertyId: uuid });

r.get('/favorites', async (c) => {
  const sql = c.get('sql');
  const me = c.get('user');
  // Only favourites that are still publicly visible are returned; ids include all saved ones.
  const [items, ids] = await Promise.all([
    sql`select pp.* from favorites f join public_properties pp on pp.id = f.property_id where f.user_id = ${me.id} order by f.created_at desc`,
    sql`select property_id from favorites where user_id = ${me.id}`,
  ]);
  return c.json({ items: items.map(toCard), ids: ids.map((x) => x.property_id) });
});

r.post('/favorites/:propertyId', async (c) => {
  const { propertyId } = params(c, pid);
  const sql = c.get('sql');
  const [p] = await sql`select id from public_properties where id = ${propertyId}`;
  if (!p) throw notFound('Listing not found');
  await sql`insert into favorites (user_id, property_id) values (${c.get('user').id}, ${p.id}) on conflict do nothing`;
  return c.json({ ok: true });
});

r.delete('/favorites/:propertyId', async (c) => {
  const { propertyId } = params(c, pid);
  await c.get('sql')`delete from favorites where user_id = ${c.get('user').id} and property_id = ${propertyId}`;
  return c.json({ ok: true });
});

r.get('/inquiries', async (c) => {
  const items = await c.get('sql')`
    select i.*, p.name as property_name, p.slug as property_slug, p.locality as property_locality, p.city as property_city,
      rt.title as room_title, rt.category as room_category
    from inquiries i
    left join properties p on p.id = i.property_id
    left join room_types rt on rt.id = i.room_type_id
    where i.seeker_id = ${c.get('user').id}
    order by i.created_at desc limit 100`;
  return c.json({ items: items.map(toInquiry) });
});

export default r;
