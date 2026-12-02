import mongoose from 'mongoose';

const ownerProfileSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  whatsappNumber: { type: String, required: true, match: /^\+[1-9]\d{7,14}$/ },
  verificationStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  rejectionReason: String,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
}, { timestamps: true });

export const OwnerProfile = mongoose.model('OwnerProfile', ownerProfileSchema);
