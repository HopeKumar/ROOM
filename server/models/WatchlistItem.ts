import mongoose, { Schema, Document } from 'mongoose';

export interface IWatchlistItem extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  mediaId: string;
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
  orderIndex: number;
  createdAt: Date;
}

const WatchlistItemSchema = new Schema<IWatchlistItem>(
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
    orderIndex: {
      type: Number,
      default: 0,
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
        return ret;
      },
    },
  }
);

WatchlistItemSchema.index({ roomId: 1, orderIndex: 1 });

export const WatchlistItemModel: mongoose.Model<IWatchlistItem> = (mongoose.models.WatchlistItem as mongoose.Model<IWatchlistItem>) || mongoose.model<IWatchlistItem>('WatchlistItem', WatchlistItemSchema);
export default WatchlistItemModel;
