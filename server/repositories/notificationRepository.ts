import { NotificationModel, INotification } from '../models/Notification';

export class NotificationRepository {
  static async create(data: Partial<INotification>): Promise<INotification> {
    return NotificationModel.create({
      ...data,
      read: false,
      createdAt: new Date(),
    });
  }

  static async findByUser(userId: string, limit = 50): Promise<INotification[]> {
    return NotificationModel.find({ targetUserId: userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  static async markAsRead(notificationId: string, userId: string): Promise<boolean> {
    const res = await NotificationModel.updateOne(
      { _id: notificationId, targetUserId: userId },
      { read: true, readAt: new Date() }
    );
    return res.modifiedCount > 0;
  }

  static async markAllAsRead(userId: string): Promise<number> {
    const res = await NotificationModel.updateMany(
      { targetUserId: userId, read: false },
      { read: true, readAt: new Date() }
    );
    return res.modifiedCount;
  }

  static async count(): Promise<number> {
    return NotificationModel.countDocuments();
  }
}

