import mongoose, { Schema, Document } from 'mongoose';

export interface IActiveMedia {
  id?: string;
  mediaId?: string;
  title: string;
  category: string;
  duration?: string;
  thumbnail?: string;
  videoUrl?: string;
  description?: string;
  sourceType?: string;
  addedBy?: string;
  addedByUid?: string;
  addedAt?: string;
}

export interface IRoomPlaybackState {
  isPlaying: boolean;
  currentTime: number;
  playbackUpdatedAt: Date;
  playbackRevision: number;
}

export interface IRoom extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  ownerId: string;
  ownerDisplayName: string;
  ownerPhotoURL?: string;
  inviteCode: string;
  visibility: 'public' | 'private';
  theme: 'amber' | 'blue' | 'classic' | 'warm' | 'cyan' | 'violet' | 'emerald' | 'midnight';
  activeMediaId?: string | null;
  activeMedia?: IActiveMedia | null;
  activeMediaTitle?: string | null;
  activeMediaCategory?: string | null;
  activeMediaVideoUrl?: string | null;
  activeMediaThumbnail?: string | null;
  activeMediaDuration?: string | null;
  activeMediaDescription?: string | null;
  activeMediaAddedBy?: string | null;
  activeMediaAddedByUid?: string | null;
  isPlaying: boolean;
  currentTime: number;
  playbackUpdatedAt: Date;
  playbackRevision: number;
  queueCounter: number;
  createdAt: Date;
  updatedAt: Date;
}

const RoomSchema = new Schema<IRoom>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    ownerDisplayName: {
      type: String,
      default: 'Room Host',
    },
    ownerPhotoURL: {
      type: String,
      default: '',
    },
    inviteCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    visibility: {
      type: String,
      enum: ['public', 'private'],
      default: 'public',
      index: true,
    },
    theme: {
      type: String,
      enum: ['amber', 'blue', 'classic', 'warm', 'cyan', 'violet', 'emerald', 'midnight'],
      default: 'amber',
    },
    activeMediaId: {
      type: String,
      default: null,
    },
    activeMedia: {
      id: String,
      mediaId: String,
      title: String,
      category: String,
      duration: String,
      thumbnail: String,
      videoUrl: String,
      description: String,
      sourceType: String,
      addedBy: String,
      addedByUid: String,
      addedAt: String,
    },
    activeMediaTitle: { type: String, default: null },
    activeMediaCategory: { type: String, default: null },
    activeMediaVideoUrl: { type: String, default: null },
    activeMediaThumbnail: { type: String, default: null },
    activeMediaDuration: { type: String, default: null },
    activeMediaDescription: { type: String, default: null },
    activeMediaAddedBy: { type: String, default: null },
    activeMediaAddedByUid: { type: String, default: null },
    isPlaying: {
      type: Boolean,
      default: false,
    },
    currentTime: {
      type: Number,
      default: 0,
    },
    playbackUpdatedAt: {
      type: Date,
      default: Date.now,
    },
    playbackRevision: {
      type: Number,
      default: 0,
    },
    queueCounter: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : '';
        return ret;
      },
    },
  }
);

// Compound indexes
RoomSchema.index({ visibility: 1, createdAt: -1 });

export const RoomModel: mongoose.Model<IRoom> = (mongoose.models.Room as mongoose.Model<IRoom>) || mongoose.model<IRoom>('Room', RoomSchema);
export default RoomModel;
