import mongoose from 'mongoose';
import { UserModel, IUser } from '../models/User';

export class UserRepository {
  static async findById(id: string): Promise<IUser | null> {
    if (mongoose.Types.ObjectId.isValid(id)) {
      return UserModel.findById(id);
    }
    // Also try finding by usernameLower or string
    return UserModel.findOne({ _id: id });
  }

  static async findByEmail(email: string): Promise<IUser | null> {
    return UserModel.findOne({ email: email.toLowerCase().trim() });
  }

  static async findByUsernameLower(usernameLower: string): Promise<IUser | null> {
    return UserModel.findOne({ usernameLower: usernameLower.toLowerCase().trim() });
  }

  static async create(data: Partial<IUser>): Promise<IUser> {
    const user = new UserModel({
      ...data,
      email: data.email?.toLowerCase().trim(),
      usernameLower: (data.usernameLower || data.username || '').toLowerCase().trim(),
      lastActiveAt: new Date(),
    });
    return user.save();
  }

  static async update(id: string, updates: Partial<IUser>): Promise<IUser | null> {
    if (updates.email) updates.email = updates.email.toLowerCase().trim();
    if (updates.username) updates.usernameLower = updates.username.toLowerCase().trim();
    return UserModel.findByIdAndUpdate(id, updates, { new: true });
  }

  static async updateLastActive(id: string): Promise<void> {
    await UserModel.findByIdAndUpdate(id, { lastActiveAt: new Date() });
  }

  static async searchUsers(query: string, currentUserId: string, limit = 20): Promise<IUser[]> {
    const clean = query.trim().toLowerCase().replace(/^@/, '');
    if (!clean) return [];

    const regex = new RegExp(`^${clean}`, 'i');
    return UserModel.find({
      $and: [
        { _id: { $ne: currentUserId } },
        {
          $or: [
            { usernameLower: regex },
            { displayName: { $regex: clean, $options: 'i' } },
          ],
        },
      ],
    })
      .limit(limit)
      .lean();
  }

  static async count(): Promise<number> {
    return UserModel.countDocuments();
  }
}

