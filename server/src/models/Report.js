import mongoose from 'mongoose';
import { REPORT_REASONS, REPORT_STATUSES } from '@roomdekho/shared';

const reportSchema = new mongoose.Schema({
  propertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true, index: true },
  reporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reporterEmail: { type: String, lowercase: true, trim: true },
  reason: { type: String, enum: REPORT_REASONS, required: true },
  details: { type: String, maxlength: 1000, default: '' },
  status: { type: String, enum: REPORT_STATUSES, default: 'open', index: true },
  adminNote: { type: String, maxlength: 1000 },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export const Report = mongoose.model('Report', reportSchema);
