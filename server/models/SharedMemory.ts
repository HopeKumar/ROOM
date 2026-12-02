import mongoose, { Schema, Document } from 'mongoose';

export interface ISharedMemoryComment {
  id: string;
  author: string;
  avatar: string;
  text: string;
  timestamp: string;
}

export interface ISharedMemory extends Document {
  _id: mongoose.Types.ObjectId;
  userId: string;
  roomId?: string;
  imageUrl: string;
  title: string;
  date: string;
  roomName: string;
  location?: string;
  cameraDetails?: string;
  tags: string[];
  likesCount: number;
  comments: ISharedMemoryComment[];
  createdAt: Date;
}

const SharedMemoryCommentSchema = new Schema<ISharedMemoryComment>(
  {
    id: { type: String, required: true },
    author: { type: String, required: true },
    avatar: { type: String, default: '' },
    text: { type: String, required: true },
    timestamp: { type: String, default: '' },
  },
  { _id: false }
);

const SharedMemorySchema = new Schema<ISharedMemory>(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    roomId: {
      type: String,
      default: '',
    },
    imageUrl: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    date: {
      type: String,
      default: () => new Date().toISOString().split('T')[0],
    },
    roomName: {
      type: String,
      default: 'Lobby',
    },
    location: {
      type: String,
      default: '',
    },
    cameraDetails: {
      type: String,
      default: '',
    },
    tags: {
      type: [String],
      default: [],
    },
    likesCount: {
      type: Number,
      default: 0,
    },
    comments: {
      type: [SharedMemoryCommentSchema],
      default: [],
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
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

SharedMemorySchema.index({ createdAt: -1 });

export const SharedMemoryModel: mongoose.Model<ISharedMemory> = (mongoose.models.SharedMemory as mongoose.Model<ISharedMemory>) || mongoose.model<ISharedMemory>('SharedMemory', SharedMemorySchema);
export default SharedMemoryModel;
