import mongoose, { Schema, Document } from 'mongoose';

export interface IMessage extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  senderId: string;
  senderDisplayName: string;
  senderPhotoURL: string;
  sender: string;
  avatar: string;
  message: string;
  text: string;
  messageType: 'text' | 'system' | 'reaction';
  isAI: boolean;
  createdAt: Date;
  editedAt?: Date | null;
  deletedAt?: Date | null;
}

const MessageSchema = new Schema<IMessage>(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    senderId: {
      type: String,
      required: true,
      index: true,
    },
    senderDisplayName: {
      type: String,
      default: 'Member',
    },
    senderPhotoURL: {
      type: String,
      default: '',
    },
    sender: {
      type: String,
      default: 'Member',
    },
    avatar: {
      type: String,
      default: '',
    },
    message: {
      type: String,
      required: true,
      maxlength: 2000,
    },
    text: {
      type: String,
      default: '',
    },
    messageType: {
      type: String,
      enum: ['text', 'system', 'reaction'],
      default: 'text',
    },
    isAI: {
      type: Boolean,
      default: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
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
        if (!ret.text) ret.text = ret.message;
        if (!ret.sender) ret.sender = ret.senderDisplayName;
        if (!ret.avatar) ret.avatar = ret.senderPhotoURL;
        ret.timestamp = ret.createdAt ? new Date(ret.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
        return ret;
      },
    },
  }
);

// Fast chronological retrieval by roomId
MessageSchema.index({ roomId: 1, createdAt: 1 });

export const MessageModel: mongoose.Model<IMessage> = (mongoose.models.Message as mongoose.Model<IMessage>) || mongoose.model<IMessage>('Message', MessageSchema);
export default MessageModel;
