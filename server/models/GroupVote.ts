import mongoose, { Schema, Document } from 'mongoose';

export interface IGroupVoteOption {
  id: string;
  title: string;
  category?: string;
  duration?: string;
  votes: number;
  voters?: string[];
  voterUids?: string[];
  voterNames?: string[];
  thumbnail?: string;
  videoUrl?: string;
  addedBy?: string;
  addedByUid?: string;
}

export interface IGroupVote extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  sessionId?: string;
  question: string;
  totalVotes: number;
  options: IGroupVoteOption[];
  endsInSeconds: number;
  endsAt?: Date | null;
  status: 'active' | 'closed' | 'ended';
  createdAt: Date;
}

const GroupVoteOptionSchema = new Schema<IGroupVoteOption>(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    category: { type: String, default: 'Movie' },
    duration: { type: String, default: '0:00' },
    votes: { type: Number, default: 0 },
    voters: { type: [String], default: [] },
    voterUids: { type: [String], default: [] },
    voterNames: { type: [String], default: [] },
    thumbnail: { type: String, default: '' },
    videoUrl: { type: String, default: '' },
    addedBy: { type: String, default: 'Member' },
    addedByUid: { type: String, default: '' },
  },
  { _id: false }
);

const GroupVoteSchema = new Schema<IGroupVote>(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    sessionId: {
      type: String,
      default: '',
    },
    question: {
      type: String,
      required: true,
    },
    totalVotes: {
      type: Number,
      default: 0,
    },
    options: {
      type: [GroupVoteOptionSchema],
      default: [],
    },
    endsInSeconds: {
      type: Number,
      default: 60,
    },
    endsAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'closed', 'ended'],
      default: 'active',
      index: true,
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
        if (!ret.sessionId) ret.sessionId = ret.id;
        return ret;
      },
    },
  }
);

GroupVoteSchema.index({ roomId: 1, status: 1, createdAt: -1 });

export const GroupVoteModel: mongoose.Model<IGroupVote> = (mongoose.models.GroupVote as mongoose.Model<IGroupVote>) || mongoose.model<IGroupVote>('GroupVote', GroupVoteSchema);
export default GroupVoteModel;
