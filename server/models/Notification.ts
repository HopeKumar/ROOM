import mongoose, { Schema, Document } from 'mongoose';

export interface INotification extends Document {
  _id: mongoose.Types.ObjectId;
  targetUserId: string;
  actorUserId: string;
  actorName: string;
  actorAvatar: string;
  type: 'friend_request' | 'friend_request_accepted' | 'room_invite' | 'friend_joined_room' | 'system';
  title: string;
  body: string;
  relatedEntityId?: string;
  roomId?: string;
  roomName?: string;
  inviteCode?: string;
  read: boolean;
  readAt?: Date | null;
  createdAt: Date;
  expiresAt?: Date | null;
}

const NotificationSchema = new Schema<INotification>(
  {
    targetUserId: {
      type: String,
      required: true,
      index: true,
    },
    actorUserId: {
      type: String,
      required: true,
    },
    actorName: {
      type: String,
      default: '',
    },
    actorAvatar: {
      type: String,
      default: '',
    },
    type: {
      type: String,
      enum: ['friend_request', 'friend_request_accepted', 'room_invite', 'friend_joined_room', 'system'],
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    body: {
      type: String,
      required: true,
    },
    relatedEntityId: {
      type: String,
      default: '',
    },
    roomId: {
      type: String,
      default: '',
    },
    roomName: {
      type: String,
      default: '',
    },
    inviteCode: {
      type: String,
      default: '',
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: false,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : '';
        ret.targetUid = ret.targetUserId;
        ret.actorUid = ret.actorUserId;
        return ret;
      },
    },
  }
);

// Compound index for querying user notifications in reverse chronological order
NotificationSchema.index({ targetUserId: 1, read: 1, createdAt: -1 });

export const NotificationModel: mongoose.Model<INotification> = (mongoose.models.Notification as mongoose.Model<INotification>) || mongoose.model<INotification>('Notification', NotificationSchema);
export default NotificationModel;
