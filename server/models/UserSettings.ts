import mongoose, { Schema, Document } from 'mongoose';

export interface IUserSettings extends Document {
  _id: mongoose.Types.ObjectId;
  userId: string;
  theme: string;
  volume: number;
  audioInputDeviceId: string;
  audioOutputDeviceId: string;
  videoInputDeviceId: string;
  spatialAudioEnabled: boolean;
  noiseSuppression: boolean;
  notificationsEnabled: boolean;
  updatedAt: Date;
}

const UserSettingsSchema = new Schema<IUserSettings>(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    theme: {
      type: String,
      default: 'dark',
    },
    volume: {
      type: Number,
      default: 80,
    },
    audioInputDeviceId: {
      type: String,
      default: '',
    },
    audioOutputDeviceId: {
      type: String,
      default: '',
    },
    videoInputDeviceId: {
      type: String,
      default: '',
    },
    spatialAudioEnabled: {
      type: Boolean,
      default: true,
    },
    noiseSuppression: {
      type: Boolean,
      default: true,
    },
    notificationsEnabled: {
      type: Boolean,
      default: true,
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

export const UserSettingsModel: mongoose.Model<IUserSettings> = (mongoose.models.UserSettings as mongoose.Model<IUserSettings>) || mongoose.model<IUserSettings>('UserSettings', UserSettingsSchema);
export default UserSettingsModel;
