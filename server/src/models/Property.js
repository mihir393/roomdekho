import mongoose from 'mongoose';
import { AMENITIES, GENDER_PREFERENCES, CHARGE_FREQUENCIES } from '@roomdekho/shared';

const imageSchema = new mongoose.Schema({ url: { type: String, required: true }, publicId: { type: String, required: true } }, { _id: false });

const propertySchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  slug: { type: String, required: true, unique: true },
  description: { type: String, default: '', maxlength: 5000 },
  address: {
    line1: { type: String, required: true, maxlength: 200 },
    locality: { type: String, required: true, maxlength: 100 },
    city: { type: String, required: true, maxlength: 80 },
    state: { type: String, required: true, maxlength: 80 },
    pincode: { type: String, required: true, match: /^\d{6}$/ },
  },
  location: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true }, // [lng, lat]
  },
  genderPreference: { type: String, enum: GENDER_PREFERENCES, required: true },
  amenities: [{ type: String, enum: AMENITIES }],
  houseRules: [{ type: String, maxlength: 200 }],
  additionalCharges: [new mongoose.Schema({
    label: { type: String, required: true, maxlength: 60 },
    amount: { type: Number, required: true, min: 0 },
    frequency: { type: String, enum: CHARGE_FREQUENCIES, required: true },
  }, { _id: false })],
  images: { type: [imageSchema], default: [] },
  isPublished: { type: Boolean, default: false },
  verificationStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  rejectionReason: String,
  /** True once the owner submits the property for review (drafts are not in the admin queue). */
  submittedAt: Date,
  isRemoved: { type: Boolean, default: false },
  removedReason: String,
  viewCount: { type: Number, default: 0 },
  inquiryCount: { type: Number, default: 0 },
  /** Denormalised from active room types, for rent filters and price sorting. */
  minRent: { type: Number, default: null },
  roomCategories: [{ type: String }],
  totalBeds: { type: Number, default: 0 },
  availableBeds: { type: Number, default: 0 },
  /** Shortest minimum stay among active rooms (for the duration filter). */
  minStayMonths: { type: Number, default: null },
}, { timestamps: true });

propertySchema.index({ location: '2dsphere' });
propertySchema.index({ name: 'text', 'address.locality': 'text', 'address.city': 'text' }, { weights: { name: 3, 'address.locality': 2, 'address.city': 1 } });
propertySchema.index({ verificationStatus: 1, isPublished: 1, isRemoved: 1 });

export const Property = mongoose.model('Property', propertySchema);
