import mongoose, { Schema, Document } from 'mongoose';

export interface IStickyNote extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  userId: string;
  text: string;
  color: string;
  x: number;
  y: number;
  createdAt: Date;
  updatedAt: Date;
}

const StickyNoteSchema = new Schema<IStickyNote>(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: String,
      required: true,
    },
    text: {
      type: String,
      required: true,
      maxlength: 1000,
    },
    color: {
      type: String,
      default: 'bg-yellow-200',
    },
    x: {
      type: Number,
      default: 100,
    },
    y: {
      type: Number,
      default: 100,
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

StickyNoteSchema.index({ roomId: 1, createdAt: 1 });

export const StickyNoteModel: mongoose.Model<IStickyNote> = (mongoose.models.StickyNote as mongoose.Model<IStickyNote>) || mongoose.model<IStickyNote>('StickyNote', StickyNoteSchema);
export default StickyNoteModel;
