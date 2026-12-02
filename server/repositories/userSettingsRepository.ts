import { UserSettingsModel, IUserSettings } from '../models/UserSettings';

export class UserSettingsRepository {
  static async findByUserId(userId: string): Promise<IUserSettings | null> {
    return UserSettingsModel.findOne({ userId });
  }

  static async upsert(userId: string, settings: Partial<IUserSettings>): Promise<IUserSettings> {
    return UserSettingsModel.findOneAndUpdate(
      { userId },
      { $set: { ...settings, updatedAt: new Date() } },
      { upsert: true, new: true }
    );
  }

  static async count(): Promise<number> {
    return UserSettingsModel.countDocuments();
  }
}

