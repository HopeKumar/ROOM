import mongoose, { Schema, Document } from 'mongoose';

export interface IRoomMember extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  userId: string;
  displayName: string;
  photoURL: string;
  role: 'owner' | 'host' | 'member';
  presence: 'online' | 'offline';
  status: 'online' | 'watching' | 'idle' | 'offline';
  joinedAt: Date;
  lastSeenAt: Date;
}

const RoomMemberSchema = new Schema<IRoomMember>(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: String,
      required: true,
      index: true,
    },
    displayName: {
      type: String,
      default: 'Member',
    },
    photoURL: {
      type: String,
      default: '',
    },
    role: {
      type: String,
      enum: ['owner', 'host', 'member'],
      default: 'member',
    },
    presence: {
      type: String,
      enum: ['online', 'offline'],
      default: 'online',
    },
    status: {
      type: String,
      enum: ['online', 'watching', 'idle', 'offline'],
      default: 'online',
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : '';
        ret.uid = ret.userId;
        return ret;
      },
    },
  }
);

// Prevent duplicate room memberships
RoomMemberSchema.index({ roomId: 1, userId: 1 }, { unique: true });
RoomMemberSchema.index({ roomId: 1, presence: 1, lastSeenAt: -1 });

export const RoomMemberModel: mongoose.Model<IRoomMember> = (mongoose.models.RoomMember as mongoose.Model<IRoomMember>) || mongoose.model<IRoomMember>('RoomMember', RoomMemberSchema);
export default RoomMemberModel;
