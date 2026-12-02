import mongoose, { Schema, Document } from 'mongoose';

export interface IUserSession extends Document {
  _id: mongoose.Types.ObjectId;
  userId: string;
  refreshTokenHash: string;
  userAgent?: string;
  ipAddress?: string;
  isValid: boolean;
  expiresAt: Date;
  createdAt: Date;
  lastUsedAt: Date;
}

const UserSessionSchema = new Schema<IUserSession>(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    refreshTokenHash: {
      type: String,
      required: true,
      index: true,
    },
    userAgent: {
      type: String,
      default: '',
    },
    ipAddress: {
      type: String,
      default: '',
    },
    isValid: {
      type: Boolean,
      default: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 }, // MongoDB TTL Index auto-deletes expired sessions!
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : '';
        delete ret.refreshTokenHash;
        return ret;
      },
    },
  }
);

UserSessionSchema.index({ userId: 1, isValid: 1 });

export const UserSessionModel: mongoose.Model<IUserSession> = (mongoose.models.UserSession as mongoose.Model<IUserSession>) || mongoose.model<IUserSession>('UserSession', UserSessionSchema);
export default UserSessionModel;
