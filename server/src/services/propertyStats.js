import { Property, RoomType } from '../models/index.js';

/** Recomputes denormalised room data on a property (lowest rent, categories, beds, min stay). */
export async function refreshPropertyRoomStats(propertyId) {
  const rooms = await RoomType.find({ propertyId, isActive: true }).lean();
  const update = {
    minRent: rooms.length ? Math.min(...rooms.map((r) => r.rentPerMonth)) : null,
    roomCategories: [...new Set(rooms.map((r) => r.category))],
    totalBeds: rooms.reduce((s, r) => s + r.totalBeds, 0),
    availableBeds: rooms.reduce((s, r) => s + r.availableBeds, 0),
    minStayMonths: rooms.length ? Math.min(...rooms.map((r) => r.minDurationMonths)) : null,
  };
  await Property.updateOne({ _id: propertyId }, { $set: update });
  return update;
}
