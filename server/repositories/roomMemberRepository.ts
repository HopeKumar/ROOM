import { RoomMemberModel, IRoomMember } from '../models/RoomMember';

export class RoomMemberRepository {
  static async findMembers(roomId: string): Promise<IRoomMember[]> {
    return RoomMemberModel.find({ roomId })
      .sort({ presence: -1, lastSeenAt: -1 })
      .lean();
  }

  static async findMembership(roomId: string, userId: string): Promise<IRoomMember | null> {
    return RoomMemberModel.findOne({ roomId, userId });
  }

  static async upsertMembership(data: {
    roomId: string;
    userId: string;
    displayName: string;
    photoURL?: string;
    role?: 'owner' | 'member';
    presence?: 'online' | 'offline';
    status?: 'online' | 'watching' | 'idle' | 'offline';
  }): Promise<IRoomMember> {
    return RoomMemberModel.findOneAndUpdate(
      { roomId: data.roomId, userId: data.userId },
      {
        $set: {
          displayName: data.displayName || 'Member',
          photoURL: data.photoURL || '',
          role: data.role || 'member',
          presence: data.presence || 'online',
          status: data.status || 'online',
          lastSeenAt: new Date(),
        },
        $setOnInsert: {
          joinedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );
  }

  static async updatePresence(
    roomId: string,
    userId: string,
    presence: 'online' | 'offline',
    status?: 'online' | 'watching' | 'idle' | 'offline'
  ): Promise<IRoomMember | null> {
    const update: any = {
      presence,
      lastSeenAt: new Date(),
    };
    if (status) update.status = status;

    return RoomMemberModel.findOneAndUpdate(
      { roomId, userId },
      { $set: update },
      { new: true }
    );
  }

  static async removeMember(roomId: string, userId: string): Promise<boolean> {
    const result = await RoomMemberModel.deleteOne({ roomId, userId });
    return result.deletedCount > 0;
  }

  static async findUserRoomIds(userId: string): Promise<string[]> {
    const memberships = await RoomMemberModel.find({ userId }).select('roomId').lean();
    return memberships.map((m) => m.roomId);
  }

  static async count(): Promise<number> {
    return RoomMemberModel.countDocuments();
  }
}

