import { GroupVoteModel, IGroupVote } from '../models/GroupVote';
import { GroupVoteResponseModel, IGroupVoteResponse } from '../models/GroupVoteResponse';

export class VoteRepository {
  static async findActiveSession(roomId: string): Promise<IGroupVote | null> {
    return GroupVoteModel.findOne({ roomId, status: 'active' }).sort({ createdAt: -1 });
  }

  static async createSession(data: Partial<IGroupVote>): Promise<IGroupVote> {
    // Close any previous active sessions in the room
    await GroupVoteModel.updateMany({ roomId: data.roomId, status: 'active' }, { status: 'closed' });

    const endsInSeconds = data.endsInSeconds || 60;
    const endsAt = new Date(Date.now() + endsInSeconds * 1000);

    return GroupVoteModel.create({
      ...data,
      status: 'active',
      endsInSeconds,
      endsAt,
      totalVotes: 0,
      createdAt: new Date(),
    });
  }

  static async endSession(roomId: string, sessionId?: string): Promise<boolean> {
    const query: any = { roomId, status: 'active' };
    if (sessionId) query._id = sessionId;
    const res = await GroupVoteModel.updateMany(query, { status: 'ended' });
    return res.modifiedCount > 0;
  }

  static async castVote(params: {
    sessionId: string;
    roomId: string;
    userId: string;
    userDisplayName: string;
    optionId: string;
  }): Promise<{ success: boolean; session?: IGroupVote | null; error?: string }> {
    const { sessionId, roomId, userId, userDisplayName, optionId } = params;

    // Check if user has already voted
    const existing = await GroupVoteResponseModel.findOne({ sessionId, userId });
    if (existing) {
      return { success: false, error: 'User has already voted in this session' };
    }

    // Record response
    await GroupVoteResponseModel.create({
      sessionId,
      roomId,
      userId,
      userDisplayName,
      optionId,
      createdAt: new Date(),
    });

    // Update vote session option count
    const session = await GroupVoteModel.findById(sessionId);
    if (!session) {
      return { success: false, error: 'Session not found' };
    }

    const optIndex = session.options.findIndex((o) => o.id === optionId);
    if (optIndex !== -1) {
      session.options[optIndex].votes = (session.options[optIndex].votes || 0) + 1;
      if (!session.options[optIndex].voterUids) session.options[optIndex].voterUids = [];
      if (!session.options[optIndex].voterNames) session.options[optIndex].voterNames = [];
      session.options[optIndex].voterUids!.push(userId);
      session.options[optIndex].voterNames!.push(userDisplayName);
      session.totalVotes = (session.totalVotes || 0) + 1;
      await session.save();
    }

    return { success: true, session };
  }

  static async findUserVote(sessionId: string, userId: string): Promise<IGroupVoteResponse | null> {
    return GroupVoteResponseModel.findOne({ sessionId, userId });
  }

  static async count(): Promise<number> {
    return GroupVoteModel.countDocuments();
  }
}

