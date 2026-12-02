import mongoose, { Schema, Document } from 'mongoose';

export interface IPlaybackQueueItem extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  mediaId: string;
  position: number;
  media: Record<string, any>;
  title: string;
  category: string;
  duration: string;
  thumbnail: string;
  videoUrl: string;
  description: string;
  sourceType: string;
  addedBy: string;
  addedByUid: string;
  addedByAvatar: string;
  addedAt: string;
  createdAt: Date;
}

const PlaybackQueueItemSchema = new Schema<IPlaybackQueueItem>(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    mediaId: {
      type: String,
      required: true,
    },
    position: {
      type: Number,
      required: true,
      index: true,
    },
    media: {
      type: Schema.Types.Mixed,
      default: {},
    },
    title: {
      type: String,
      required: true,
    },
    category: {
      type: String,
      default: 'Movie',
    },
    duration: {
      type: String,
      default: '0:00',
    },
    thumbnail: {
      type: String,
      default: '',
    },
    videoUrl: {
      type: String,
      default: '',
    },
    description: {
      type: String,
      default: '',
    },
    sourceType: {
      type: String,
      default: 'custom',
    },
    addedBy: {
      type: String,
      default: 'Member',
    },
    addedByUid: {
      type: String,
      default: '',
    },
    addedByAvatar: {
      type: String,
      default: '',
    },
    addedAt: {
      type: String,
      default: '',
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

PlaybackQueueItemSchema.index({ roomId: 1, position: 1 });

export const PlaybackQueueItemModel: mongoose.Model<IPlaybackQueueItem> = (mongoose.models.PlaybackQueueItem as mongoose.Model<IPlaybackQueueItem>) || mongoose.model<IPlaybackQueueItem>('PlaybackQueueItem', PlaybackQueueItemSchema);
export default PlaybackQueueItemModel;
