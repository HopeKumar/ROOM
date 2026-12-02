import { RoomInviteModel, IRoomInvite } from '../models/RoomInvite';

export class RoomInviteRepository {
  static async create(data: Partial<IRoomInvite>): Promise<IRoomInvite> {
    return RoomInviteModel.create({
      ...data,
      status: 'pending',
      createdAt: new Date(),
    });
  }

  static async findPendingForUser(recipientId: string): Promise<IRoomInvite[]> {
    return RoomInviteModel.find({
      recipientId,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .lean();
  }

  static async updateStatus(
    inviteId: string,
    recipientId: string,
    status: 'accepted' | 'declined' | 'expired'
  ): Promise<IRoomInvite | null> {
    return RoomInviteModel.findOneAndUpdate(
      { _id: inviteId, recipientId },
      { status },
      { new: true }
    );
  }

  static async count(): Promise<number> {
    return RoomInviteModel.countDocuments();
  }
}

