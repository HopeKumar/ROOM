import { FriendshipModel, IFriendship } from '../models/Friendship';

export class FriendshipRepository {
  static async findBetween(userIdA: string, userIdB: string): Promise<IFriendship | null> {
    return FriendshipModel.findOne({
      $or: [
        { requesterId: userIdA, recipientId: userIdB },
        { requesterId: userIdB, recipientId: userIdA },
      ],
    });
  }

  static async sendRequest(requesterId: string, recipientId: string): Promise<IFriendship> {
    const existing = await this.findBetween(requesterId, recipientId);
    if (existing) {
      if (existing.status === 'accepted') {
        return existing;
      }
      existing.status = 'pending';
      existing.requesterId = requesterId;
      existing.recipientId = recipientId;
      return existing.save();
    }

    return FriendshipModel.create({
      requesterId,
      recipientId,
      users: [requesterId, recipientId].sort(),
      status: 'pending',
    });
  }

  static async updateStatus(
    friendshipId: string,
    status: 'accepted' | 'rejected' | 'blocked'
  ): Promise<IFriendship | null> {
    return FriendshipModel.findByIdAndUpdate(friendshipId, { status }, { new: true });
  }

  static async remove(userIdA: string, userIdB: string): Promise<boolean> {
    const res = await FriendshipModel.deleteOne({
      $or: [
        { requesterId: userIdA, recipientId: userIdB },
        { requesterId: userIdB, recipientId: userIdA },
      ],
    });
    return res.deletedCount > 0;
  }

  static async findFriends(userId: string): Promise<IFriendship[]> {
    return FriendshipModel.find({
      users: userId,
      status: 'accepted',
    }).lean();
  }

  static async findPendingRequests(userId: string): Promise<IFriendship[]> {
    return FriendshipModel.find({
      recipientId: userId,
      status: 'pending',
    }).lean();
  }

  static async count(): Promise<number> {
    return FriendshipModel.countDocuments();
  }
}

