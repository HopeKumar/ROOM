import { AuditLogModel, IAuditLog } from '../models/AuditLog';

export class AuditLogRepository {
  static async log(entry: {
    userId?: string | null;
    action: string;
    collectionName: string;
    documentId?: string | null;
    status?: 'success' | 'failure';
    executionDurationMs?: number;
    details?: Record<string, any>;
    ipAddress?: string;
  }): Promise<IAuditLog> {
    try {
      return await AuditLogModel.create({
        userId: entry.userId || null,
        action: entry.action,
        collectionName: entry.collectionName,
        documentId: entry.documentId || null,
        status: entry.status || 'success',
        executionDurationMs: entry.executionDurationMs || 0,
        details: entry.details || {},
        ipAddress: entry.ipAddress || '',
        createdAt: new Date(),
      });
    } catch (err) {
      console.error('AuditLog failure (non-blocking):', err);
      return null as any;
    }
  }

  static async findRecent(limit = 50, skip = 0): Promise<IAuditLog[]> {
    return AuditLogModel.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();
  }

  static async count(): Promise<number> {
    return AuditLogModel.countDocuments();
  }
}

