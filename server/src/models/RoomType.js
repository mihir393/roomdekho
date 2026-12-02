import mongoose from 'mongoose';
import { AMENITIES, ROOM_CATEGORIES } from '@roomdekho/shared';

const imageSchema = new mongoose.Schema({ url: { type: String, required: true }, publicId: { type: String, required: true } }, { _id: false });

const roomTypeSchema = new mongoose.Schema({
  propertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true, index: true },
  category: { type: String, enum: ROOM_CATEGORIES, required: true },
  title: { type: String, required: true, maxlength: 80 },
  rentPerMonth: { type: Number, required: true, min: 500, max: 200000 },
  securityDeposit: { type: Number, default: 0, min: 0, max: 500000 },
  minDurationMonths: { type: Number, default: 1, min: 1, max: 12 },
  totalBeds: { type: Number, required: true, min: 0 },
  availableBeds: {
    type: Number, required: true, min: 0,
    validate: { validator(v) { return v <= this.totalBeds; }, message: 'availableBeds cannot exceed totalBeds' },
  },
  amenities: [{ type: String, enum: AMENITIES }],
  images: { type: [imageSchema], default: [] },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

export const RoomType = mongoose.model('RoomType', roomTypeSchema);
