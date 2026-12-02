import mongoose, { Schema, Document } from 'mongoose';

export interface IFriendship extends Document {
  _id: mongoose.Types.ObjectId;
  requesterId: string;
  recipientId: string;
  users: string[];
  status: 'pending' | 'accepted' | 'rejected' | 'blocked';
  createdAt: Date;
  updatedAt: Date;
}

const FriendshipSchema = new Schema<IFriendship>(
  {
    requesterId: {
      type: String,
      required: true,
      index: true,
    },
    recipientId: {
      type: String,
      required: true,
      index: true,
    },
    users: {
      type: [String],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'blocked'],
      default: 'pending',
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : '';
        ret.requesterUid = ret.requesterId;
        ret.recipientUid = ret.recipientId;
        return ret;
      },
    },
  }
);

// Unique normalized user pair index: ensures userA and userB have only one friendship record
FriendshipSchema.index({ requesterId: 1, recipientId: 1 }, { unique: true });
FriendshipSchema.index({ users: 1, status: 1 });

export const FriendshipModel: mongoose.Model<IFriendship> = (mongoose.models.Friendship as mongoose.Model<IFriendship>) || mongoose.model<IFriendship>('Friendship', FriendshipSchema);
export default FriendshipModel;
