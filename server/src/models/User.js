import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
  phone: { type: String, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['seeker', 'owner', 'admin'], default: 'seeker', index: true },
  status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
  lastLoginAt: Date,
  /** Bumped to invalidate all refresh tokens (logout everywhere, password change, suspension). */
  tokenVersion: { type: Number, default: 0, select: false },
  favorites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Property' }],
}, {
  timestamps: true,
  toJSON: {
    transform(_doc, ret) {
      delete ret.passwordHash; delete ret.tokenVersion; delete ret.__v;
      return ret;
    },
  },
});

export const User = mongoose.model('User', userSchema);
