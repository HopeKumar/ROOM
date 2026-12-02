import mongoose, { Schema, Document } from 'mongoose';

export interface IAuditLog extends Document {
  _id: mongoose.Types.ObjectId;
  userId?: string | null;
  action: string;
  collectionName: string;
  documentId?: string | null;
  targetEntityId?: string | null;
  status: 'success' | 'failure' | 'error';
  executionDurationMs: number;
  details?: Record<string, any>;
  ipAddress?: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    userId: {
      type: String,
      default: null,
      index: true,
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    collectionName: {
      type: String,
      required: true,
      index: true,
    },
    documentId: {
      type: String,
      default: null,
    },
    targetEntityId: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['success', 'failure', 'error'],
      default: 'success',
      index: true,
    },
    executionDurationMs: {
      type: Number,
      default: 0,
    },
    details: {
      type: Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      default: '',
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

// Fast reverse-chronological queries for the database operation monitor
AuditLogSchema.index({ createdAt: -1 });

export const AuditLogModel: mongoose.Model<IAuditLog> = (mongoose.models.AuditLog as mongoose.Model<IAuditLog>) || mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
export default AuditLogModel;
