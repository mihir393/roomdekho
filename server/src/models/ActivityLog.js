import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  action: { type: String, required: true, index: true },
  targetType: { type: String, index: true },
  targetId: mongoose.Schema.Types.ObjectId,
  meta: mongoose.Schema.Types.Mixed,
}, { timestamps: true });

activityLogSchema.index({ createdAt: -1 });

export const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);
