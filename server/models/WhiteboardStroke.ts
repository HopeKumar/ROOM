import mongoose, { Schema, Document } from 'mongoose';

export interface IWhiteboardPoint {
  x: number;
  y: number;
}

export interface IWhiteboardStroke extends Document {
  _id: mongoose.Types.ObjectId;
  roomId: string;
  strokeId?: string;
  userId: string;
  displayName: string;
  color: string;
  width: number;
  tool: 'pen' | 'eraser';
  points: IWhiteboardPoint[];
  createdAt: number;
}

const WhiteboardPointSchema = new Schema<IWhiteboardPoint>(
  {
    x: { type: Number, required: true },
    y: { type: Number, required: true },
  },
  { _id: false }
);

const WhiteboardStrokeSchema = new Schema<IWhiteboardStroke>(
  {
    roomId: {
      type: String,
      required: true,
      index: true,
    },
    strokeId: {
      type: String,
      default: '',
    },
    userId: {
      type: String,
      required: true,
    },
    displayName: {
      type: String,
      default: 'Member',
    },
    color: {
      type: String,
      required: true,
      default: '#ffffff',
    },
    width: {
      type: Number,
      required: true,
      default: 3,
    },
    tool: {
      type: String,
      enum: ['pen', 'eraser'],
      default: 'pen',
    },
    points: {
      type: [WhiteboardPointSchema],
      default: [],
    },
    createdAt: {
      type: Number,
      default: () => Date.now(),
      index: true,
    },
  },
  {
    timestamps: false,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret.strokeId || (ret._id ? ret._id.toString() : '');
        return ret;
      },
    },
  }
);

WhiteboardStrokeSchema.index({ roomId: 1, createdAt: 1 });

export const WhiteboardStrokeModel: mongoose.Model<IWhiteboardStroke> = (mongoose.models.WhiteboardStroke as mongoose.Model<IWhiteboardStroke>) || mongoose.model<IWhiteboardStroke>('WhiteboardStroke', WhiteboardStrokeSchema);
export default WhiteboardStrokeModel;
