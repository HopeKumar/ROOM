import mongoose, { Schema, Document } from 'mongoose';

export interface IMediaItem extends Document {
  _id: mongoose.Types.ObjectId;
  ownerId: string;
  title: string;
  description: string;
  category: string;
  fileName: string;
  sourceType: string;
  storagePath: string;
  downloadUrl: string;
  videoUrl?: string | null;
  processingStatus: 'uploading' | 'uploaded' | 'processing' | 'ready' | 'failed' | 'cancelled';
  processingJobId?: string | null;
  processingVersion: number;
  thumbnailPath?: string | null;
  thumbnailUrl?: string | null;
  manifestPath?: string | null;
  manifestUrl?: string | null;
  streamingProtocol: 'hls' | 'direct';
  availableQualities: string[];
  duration?: string | null;
  durationSeconds?: number | null;
  sizeBytes?: number | null;
  mimeType?: string | null;
  processingError?: string | null;
  processingStartedAt?: Date | null;
  processingCompletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const MediaItemSchema = new Schema<IMediaItem>(
  {
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    category: {
      type: String,
      default: 'Movie',
    },
    fileName: {
      type: String,
      default: '',
    },
    sourceType: {
      type: String,
      default: 'uploaded',
    },
    storagePath: {
      type: String,
      required: true,
    },
    downloadUrl: {
      type: String,
      default: '',
    },
    videoUrl: {
      type: String,
      default: '',
    },
    processingStatus: {
      type: String,
      enum: ['uploading', 'uploaded', 'processing', 'ready', 'failed', 'cancelled'],
      default: 'uploading',
      index: true,
    },
    processingJobId: {
      type: String,
      default: null,
    },
    processingVersion: {
      type: Number,
      default: 1,
    },
    thumbnailPath: {
      type: String,
      default: null,
    },
    thumbnailUrl: {
      type: String,
      default: null,
    },
    manifestPath: {
      type: String,
      default: null,
    },
    manifestUrl: {
      type: String,
      default: null,
    },
    streamingProtocol: {
      type: String,
      enum: ['hls', 'direct'],
      default: 'hls',
    },
    availableQualities: {
      type: [String],
      default: [],
    },
    duration: {
      type: String,
      default: '0:00',
    },
    durationSeconds: {
      type: Number,
      default: 0,
    },
    sizeBytes: {
      type: Number,
      default: 0,
    },
    mimeType: {
      type: String,
      default: 'video/mp4',
    },
    processingError: {
      type: String,
      default: null,
    },
    processingStartedAt: {
      type: Date,
      default: null,
    },
    processingCompletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : '';
        ret.ownerUid = ret.ownerId;
        ret.status = ret.processingStatus;
        return ret;
      },
    },
  }
);

MediaItemSchema.index({ ownerId: 1, createdAt: -1 });

export const MediaItemModel: mongoose.Model<IMediaItem> = (mongoose.models.MediaItem as mongoose.Model<IMediaItem>) || mongoose.model<IMediaItem>('MediaItem', MediaItemSchema);
export default MediaItemModel;
