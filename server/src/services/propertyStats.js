/** Recomputes denormalised room data on a property (lowest rent, categories, beds, min stay). */
export async function refreshPropertyRoomStats(sql, propertyId) {
  await sql`
    update properties p set
      min_rent = s.min_rent,
      room_categories = coalesce(s.cats, '{}'),
      total_beds = coalesce(s.total, 0),
      available_beds = coalesce(s.avail, 0),
      min_stay_months = s.min_stay
    from (
      select min(rent_per_month) as min_rent, array_agg(distinct category) as cats,
             sum(total_beds)::int as total, sum(available_beds)::int as avail, min(min_duration_months) as min_stay
      from room_types where property_id = ${propertyId} and is_active
    ) s
    where p.id = ${propertyId}`;
}
