import mongoose, { Schema, Document } from 'mongoose';

export interface IGroupVoteResponse extends Document {
  _id: mongoose.Types.ObjectId;
  sessionId: string;
  roomId: string;
  userId: string;
  userDisplayName: string;
  optionId: string;
  createdAt: Date;
}

const GroupVoteResponseSchema = new Schema<IGroupVoteResponse>(
  {
    sessionId: {
      type: String,
      required: true,
      index: true,
    },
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
    userDisplayName: {
      type: String,
      default: 'Member',
    },
    optionId: {
      type: String,
      required: true,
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
        return ret;
      },
    },
  }
);

// Prevent duplicate votes by the same user in a session
GroupVoteResponseSchema.index({ sessionId: 1, userId: 1 }, { unique: true });

export const GroupVoteResponseModel: mongoose.Model<IGroupVoteResponse> = (mongoose.models.GroupVoteResponse as mongoose.Model<IGroupVoteResponse>) || mongoose.model<IGroupVoteResponse>('GroupVoteResponse', GroupVoteResponseSchema);
export default GroupVoteResponseModel;
