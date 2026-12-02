import mongoose, { Schema, Document } from 'mongoose';

export interface IRoomInvite extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  roomName: string;
  inviterId: string;
  inviterName: string;
  inviterAvatar: string;
  recipientId: string;
  inviteCode: string;
  status: 'pending' | 'accepted' | 'expired' | 'declined';
  expiresAt: Date;
  createdAt: Date;
}

const RoomInviteSchema = new Schema<IRoomInvite>(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    roomName: {
      type: String,
      default: 'Room',
    },
    inviterId: {
      type: String,
      required: true,
      index: true,
    },
    inviterName: {
      type: String,
      default: 'A friend',
    },
    inviterAvatar: {
      type: String,
      default: '',
    },
    recipientId: {
      type: String,
      required: true,
      index: true,
    },
    inviteCode: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'expired', 'declined'],
      default: 'pending',
      index: true,
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days default
    },
    createdAt: {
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
        ret.inviterUid = ret.inviterId;
        ret.recipientUid = ret.recipientId;
        return ret;
      },
    },
  }
);

RoomInviteSchema.index({ recipientId: 1, status: 1, createdAt: -1 });

export const RoomInviteModel: mongoose.Model<IRoomInvite> = (mongoose.models.RoomInvite as mongoose.Model<IRoomInvite>) || mongoose.model<IRoomInvite>('RoomInvite', RoomInviteSchema);
export default RoomInviteModel;
