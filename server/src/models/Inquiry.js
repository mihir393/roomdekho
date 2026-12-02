import mongoose from 'mongoose';

const inquirySchema = new mongoose.Schema({
  propertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true, index: true },
  roomTypeId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoomType', required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  seekerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  seekerName: { type: String, maxlength: 80 },
  seekerPhone: String,
  moveInDate: { type: Date, required: true },
  durationMonths: { type: Number, required: true },
  rentPerMonth: { type: Number, required: true },
  estimatedTotal: { type: Number, required: true },
  channel: { type: String, enum: ['whatsapp'], default: 'whatsapp' },
  waitlist: { type: Boolean, default: false },
  status: { type: String, enum: ['new', 'contacted', 'confirmed', 'closed'], default: 'new' },
}, { timestamps: true });

inquirySchema.index({ createdAt: -1 });

export const Inquiry = mongoose.model('Inquiry', inquirySchema);
