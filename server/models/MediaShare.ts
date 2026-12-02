import mongoose, { Schema, Document } from 'mongoose';

export interface IMediaShare extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  mediaId: string;
  ownerId: string;
  sharedBy: string;
  active: boolean;
  createdAt: Date;
  revokedAt?: Date | null;
}

const MediaShareSchema = new Schema<IMediaShare>(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    mediaId: {
      type: String,
      required: true,
      index: true,
    },
    ownerId: {
      type: String,
      required: true,
    },
    sharedBy: {
      type: String,
      required: true,
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    revokedAt: {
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
        return ret;
      },
    },
  }
);

MediaShareSchema.index({ roomId: 1, mediaId: 1 });
MediaShareSchema.index({ roomId: 1, active: 1 });

export const MediaShareModel: mongoose.Model<IMediaShare> = (mongoose.models.MediaShare as mongoose.Model<IMediaShare>) || mongoose.model<IMediaShare>('MediaShare', MediaShareSchema);
export default MediaShareModel;
