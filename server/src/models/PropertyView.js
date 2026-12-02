import mongoose from 'mongoose';

/** Daily view counter per property, used for the 30-day "popular" ranking. */
const propertyViewSchema = new mongoose.Schema({
  propertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true },
  day: { type: String, required: true }, // YYYY-MM-DD (UTC)
  count: { type: Number, default: 0 },
}, { timestamps: true });

propertyViewSchema.index({ propertyId: 1, day: 1 }, { unique: true });
propertyViewSchema.index({ day: 1 });

export const PropertyView = mongoose.model('PropertyView', propertyViewSchema);
