import { UserSessionModel, IUserSession } from '../models/UserSession';

export class UserSessionRepository {
  static async createSession(data: {
    userId: string;
    refreshTokenHash: string;
    userAgent?: string;
    ipAddress?: string;
    expiresAt: Date;
  }): Promise<IUserSession> {
    return UserSessionModel.create({
      ...data,
      isValid: true,
      createdAt: new Date(),
      lastUsedAt: new Date(),
    });
  }

  static async findValidSession(userId: string, refreshTokenHash: string): Promise<IUserSession | null> {
    return UserSessionModel.findOne({
      userId,
      refreshTokenHash,
      isValid: true,
      expiresAt: { $gt: new Date() },
    });
  }

  static async touchSession(sessionId: string): Promise<void> {
    await UserSessionModel.findByIdAndUpdate(sessionId, { lastUsedAt: new Date() });
  }

  static async revokeSession(sessionId: string): Promise<void> {
    await UserSessionModel.findByIdAndUpdate(sessionId, { isValid: false });
  }

  static async revokeAllUserSessions(userId: string): Promise<void> {
    await UserSessionModel.updateMany({ userId }, { isValid: false });
  }
}

