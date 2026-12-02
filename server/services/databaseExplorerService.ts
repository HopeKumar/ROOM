import mongoose from 'mongoose';
import { getDatabaseHealth } from '../database/connection';
import { AuditLogRepository } from '../repositories/auditLogRepository';
import {
  UserModel,
  RoomModel,
  RoomMemberModel,
  MessageModel,
  FriendshipModel,
  RoomInviteModel,
  NotificationModel,
  MediaItemModel,
  MediaShareModel,
  WatchlistItemModel,
  PlaybackQueueItemModel,
  GroupVoteModel,
  GroupVoteResponseModel,
  WhiteboardStrokeModel,
  StickyNoteModel,
  SharedMemoryModel,
  UserSettingsModel,
  UserSessionModel,
  AuditLogModel,
} from '../models';

export interface CollectionSummary {
  name: string;
  displayName: string;
  documentCount: number;
  storageSizeBytes: number;
  indexCount: number;
  lastUpdated: string | null;
}

export class DatabaseExplorerService {
  private static registeredModels: Record<string, mongoose.Model<any>> = {
    users: UserModel,
    rooms: RoomModel,
    roomMembers: RoomMemberModel,
    messages: MessageModel,
    friendships: FriendshipModel,
    roomInvites: RoomInviteModel,
    notifications: NotificationModel,
    mediaItems: MediaItemModel,
    mediaShares: MediaShareModel,
    watchlists: WatchlistItemModel,
    playbackQueues: PlaybackQueueItemModel,
    groupVotes: GroupVoteModel,
    groupVoteResponses: GroupVoteResponseModel,
    whiteboardStrokes: WhiteboardStrokeModel,
    stickyNotes: StickyNoteModel,
    sharedMemories: SharedMemoryModel,
    userSettings: UserSettingsModel,
    userSessions: UserSessionModel,
    auditLogs: AuditLogModel,
  };

  static async getOverviewStats(): Promise<{
    databaseName: string;
    connectionStatus: string;
    connected: boolean;
    host: string | null;
    totalCollections: number;
    totalDocuments: number;
    totalUsers: number;
    totalRooms: number;
    totalMessages: number;
    totalMediaRecords: number;
    totalFriendships: number;
    totalNotifications: number;
    storageStats: {
      dataSize: number;
      storageSize: number;
      indexSize: number;
    };
    lastSuccessfulOperation: any;
  }> {
    const health = getDatabaseHealth();
    const db = mongoose.connection.db;

    let totalDocs = 0;
    const modelKeys = Object.keys(this.registeredModels);

    const counts = await Promise.all([
      UserModel.countDocuments().catch(() => 0),
      RoomModel.countDocuments().catch(() => 0),
      MessageModel.countDocuments().catch(() => 0),
      MediaItemModel.countDocuments().catch(() => 0),
      FriendshipModel.countDocuments().catch(() => 0),
      NotificationModel.countDocuments().catch(() => 0),
      ...modelKeys.map((key) => this.registeredModels[key].countDocuments().catch(() => 0)),
    ]);

    const totalUsers = counts[0];
    const totalRooms = counts[1];
    const totalMessages = counts[2];
    const totalMediaRecords = counts[3];
    const totalFriendships = counts[4];
    const totalNotifications = counts[5];

    // Sum document counts across all registered collections
    totalDocs = counts.slice(6).reduce((acc, curr) => acc + curr, 0);

    let storageStats = { dataSize: 0, storageSize: 0, indexSize: 0 };
    if (db) {
      try {
        const stats = await db.stats();
        storageStats = {
          dataSize: stats.dataSize || 0,
          storageSize: stats.storageSize || 0,
          indexSize: stats.indexSize || 0,
        };
      } catch {
        // Fallback gracefully if db.stats() is restricted
      }
    }

    const recentLogs = await AuditLogRepository.findRecent(1, 0);
    const lastSuccessfulOperation = recentLogs.find((l) => l.status === 'success') || null;

    return {
      databaseName: health.dbName,
      connectionStatus: health.state,
      connected: health.connected,
      host: health.host,
      totalCollections: modelKeys.length,
      totalDocuments: totalDocs,
      totalUsers,
      totalRooms,
      totalMessages,
      totalMediaRecords,
      totalFriendships,
      totalNotifications,
      storageStats,
      lastSuccessfulOperation,
    };
  }

  static async getCollections(): Promise<CollectionSummary[]> {
    const summaries: CollectionSummary[] = [];
    const modelKeys = Object.keys(this.registeredModels);

    for (const key of modelKeys) {
      const model = this.registeredModels[key];
      const count = await model.countDocuments().catch(() => 0);
      const indexes = model.schema.indexes().length + 1; // +1 for _id
      const latestDoc = await model.findOne().sort({ createdAt: -1, updatedAt: -1 }).select('createdAt updatedAt').lean().catch(() => null);

      const lastUpdated = latestDoc?.updatedAt || latestDoc?.createdAt || null;

      summaries.push({
        name: key,
        displayName: model.modelName,
        documentCount: count,
        storageSizeBytes: count * 1024, // Approximation
        indexCount: indexes,
        lastUpdated: lastUpdated ? new Date(lastUpdated).toISOString() : null,
      });
    }

    return summaries;
  }

  static async getDocuments(params: {
    collectionName: string;
    page?: number;
    limit?: number;
    search?: string;
    sortField?: string;
    sortOrder?: 'asc' | 'desc';
  }): Promise<{
    documents: any[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const { collectionName, page = 1, limit = 20, search = '', sortField = 'createdAt', sortOrder = 'desc' } = params;

    const model = this.registeredModels[collectionName];
    if (!model) {
      throw new Error(`Collection "${collectionName}" not found in registered models.`);
    }

    const query: any = {};
    if (search.trim()) {
      const s = search.trim();
      if (mongoose.Types.ObjectId.isValid(s)) {
        query._id = s;
      } else {
        // Try common search fields across models
        query.$or = [
          { name: { $regex: s, $options: 'i' } },
          { username: { $regex: s, $options: 'i' } },
          { email: { $regex: s, $options: 'i' } },
          { title: { $regex: s, $options: 'i' } },
          { text: { $regex: s, $options: 'i' } },
          { message: { $regex: s, $options: 'i' } },
          { inviteCode: { $regex: s, $options: 'i' } },
          { roomId: s },
          { userId: s },
          { ownerId: s },
        ];
      }
    }

    const total = await model.countDocuments(query).catch(() => 0);
    const skip = (page - 1) * limit;

    const sort: any = {};
    sort[sortField] = sortOrder === 'asc' ? 1 : -1;

    let documents = await model
      .find(query)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean()
      .catch(() => []);

    // Sanitize any passwords or sensitive tokens before returning to client
    documents = documents.map((doc: any) => {
      const copy = { ...doc };
      delete copy.passwordHash;
      delete copy.refreshTokenHash;
      delete copy.passwordResetToken;
      delete copy.verificationToken;
      return copy;
    });

    return {
      documents,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  static async getRelationshipData(type: string, entityId?: string): Promise<any> {
    switch (type) {
      case 'user-rooms': {
        const users = await UserModel.find().limit(10).lean();
        const results = await Promise.all(
          users.map(async (u) => {
            const owned = await RoomModel.find({ ownerId: u._id.toString() }).lean();
            const memberRooms = await RoomMemberModel.find({ userId: u._id.toString() }).lean();
            return {
              user: { id: u._id, username: u.username, displayName: u.displayName },
              ownedRoomsCount: owned.length,
              memberRoomsCount: memberRooms.length,
              rooms: owned.map((r) => ({ id: r._id, name: r.name, role: 'owner' })),
            };
          })
        );
        return results;
      }
      case 'room-members': {
        const rooms = await RoomModel.find().limit(10).lean();
        const results = await Promise.all(
          rooms.map(async (r) => {
            const members = await RoomMemberModel.find({ roomId: r._id.toString() }).lean();
            return {
              room: { id: r._id, name: r.name, inviteCode: r.inviteCode },
              memberCount: members.length,
              members: members.map((m) => ({ id: m._id, userId: m.userId, name: m.displayName, role: m.role, status: m.status })),
            };
          })
        );
        return results;
      }
      case 'room-messages': {
        const rooms = await RoomModel.find().limit(10).lean();
        const results = await Promise.all(
          rooms.map(async (r) => {
            const count = await MessageModel.countDocuments({ roomId: r._id.toString() });
            const recent = await MessageModel.find({ roomId: r._id.toString() }).sort({ createdAt: -1 }).limit(5).lean();
            return {
              room: { id: r._id, name: r.name },
              totalMessages: count,
              recentMessages: recent.map((m) => ({ id: m._id, sender: m.senderDisplayName, text: m.message, at: m.createdAt })),
            };
          })
        );
        return results;
      }
      case 'room-mediashares': {
        const rooms = await RoomModel.find().limit(10).lean();
        const results = await Promise.all(
          rooms.map(async (r) => {
            const shares = await MediaShareModel.find({ roomId: r._id.toString(), active: true }).lean();
            return {
              room: { id: r._id, name: r.name },
              activeSharesCount: shares.length,
              shares: shares.map((s) => ({ id: s._id, mediaId: s.mediaId, ownerId: s.ownerId })),
            };
          })
        );
        return results;
      }
      case 'user-media': {
        const users = await UserModel.find().limit(10).lean();
        const results = await Promise.all(
          users.map(async (u) => {
            const media = await MediaItemModel.find({ ownerId: u._id.toString() }).lean();
            return {
              user: { id: u._id, username: u.username, displayName: u.displayName },
              mediaCount: media.length,
              items: media.map((m) => ({ id: m._id, title: m.title, status: m.processingStatus, duration: m.duration })),
            };
          })
        );
        return results;
      }
      case 'user-friendships': {
        const users = await UserModel.find().limit(10).lean();
        const results = await Promise.all(
          users.map(async (u) => {
            const friends = await FriendshipModel.find({ users: u._id.toString(), status: 'accepted' }).lean();
            return {
              user: { id: u._id, username: u.username, displayName: u.displayName },
              friendCount: friends.length,
            };
          })
        );
        return results;
      }
      case 'user-notifications': {
        const users = await UserModel.find().limit(10).lean();
        const results = await Promise.all(
          users.map(async (u) => {
            const count = await NotificationModel.countDocuments({ targetUserId: u._id.toString() });
            const unread = await NotificationModel.countDocuments({ targetUserId: u._id.toString(), read: false });
            return {
              user: { id: u._id, username: u.username, displayName: u.displayName },
              totalNotifications: count,
              unreadCount: unread,
            };
          })
        );
        return results;
      }
      case 'room-playback-queue': {
        const rooms = await RoomModel.find().limit(10).lean();
        const results = await Promise.all(
          rooms.map(async (r) => {
            const queue = await PlaybackQueueItemModel.find({ roomId: r._id.toString() }).sort({ position: 1 }).lean();
            return {
              room: { id: r._id, name: r.name },
              queueLength: queue.length,
              items: queue.map((q) => ({ id: q._id, title: q.title, position: q.position })),
            };
          })
        );
        return results;
      }
      case 'room-polls': {
        const rooms = await RoomModel.find().limit(10).lean();
        const results = await Promise.all(
          rooms.map(async (r) => {
            const polls = await GroupVoteModel.find({ roomId: r._id.toString() }).lean();
            return {
              room: { id: r._id, name: r.name },
              totalPolls: polls.length,
              polls: polls.map((p) => ({ id: p._id, question: p.question, status: p.status, votes: p.totalVotes })),
            };
          })
        );
        return results;
      }
      case 'room-whiteboard': {
        const rooms = await RoomModel.find().limit(10).lean();
        const results = await Promise.all(
          rooms.map(async (r) => {
            const strokesCount = await WhiteboardStrokeModel.countDocuments({ roomId: r._id.toString() });
            const notesCount = await StickyNoteModel.countDocuments({ roomId: r._id.toString() });
            return {
              room: { id: r._id, name: r.name },
              totalStrokes: strokesCount,
              totalStickyNotes: notesCount,
            };
          })
        );
        return results;
      }
      default:
        return [];
    }
  }

  static getDataDictionary(): any[] {
    const list = [
      {
        collectionName: 'users',
        purpose: 'Stores registered platform accounts, profiles, password hashes, and user roles.',
        fields: [
          { name: '_id', type: 'ObjectId', description: 'Unique user identifier' },
          { name: 'username', type: 'String', description: 'Unique handle for social mentions' },
          { name: 'email', type: 'String', description: 'Unique authentication email address' },
          { name: 'passwordHash', type: 'String', description: 'Bcrypt hashed password' },
          { name: 'role', type: 'Enum ("user" | "admin")', description: 'Authorization level' },
          { name: 'accountStatus', type: 'Enum ("active" | "suspended" | "pending")', description: 'Account lifecycle state' },
        ],
        indexes: ['email (unique)', 'usernameLower (unique)', 'role (1)'],
      },
      {
        collectionName: 'rooms',
        purpose: 'Real-time social watch and collaboration rooms, synchronization state, and themes.',
        fields: [
          { name: '_id', type: 'ObjectId', description: 'Unique room identifier' },
          { name: 'name', type: 'String', description: 'Human-readable room title' },
          { name: 'ownerId', type: 'String / ObjectId', description: 'Room creator reference' },
          { name: 'inviteCode', type: 'String', description: 'Unique uppercase 6-character code' },
          { name: 'visibility', type: 'Enum ("public" | "private")', description: 'Join access control' },
          { name: 'playbackState', type: 'Object', description: 'Synchronized media playback offset and revision' },
        ],
        indexes: ['inviteCode (unique)', 'visibility + createdAt (-1)'],
      },
      {
        collectionName: 'roomMembers',
        purpose: 'Room membership records and live presence state.',
        fields: [
          { name: '_id', type: 'ObjectId', description: 'Membership document ID' },
          { name: 'roomId', type: 'String / ObjectId', description: 'Parent room reference' },
          { name: 'userId', type: 'String / ObjectId', description: 'Member user reference' },
          { name: 'presence', type: 'Enum ("online" | "offline")', description: 'Active connection status' },
          { name: 'role', type: 'Enum ("owner" | "member")', description: 'Room-level permissions' },
        ],
        indexes: ['roomId + userId (unique compound)', 'roomId + presence + lastSeenAt'],
      },
      {
        collectionName: 'messages',
        purpose: 'Persistent room chat messages, AI replies, and floating reactions.',
        fields: [
          { name: '_id', type: 'ObjectId', description: 'Message identifier' },
          { name: 'roomId', type: 'String / ObjectId', description: 'Target room reference' },
          { name: 'senderId', type: 'String / ObjectId', description: 'Author user reference' },
          { name: 'message', type: 'String', description: 'Chat text content' },
          { name: 'createdAt', type: 'Date', description: 'Timestamp of creation' },
        ],
        indexes: ['roomId + createdAt (1)'],
      },
      {
        collectionName: 'friendships',
        purpose: 'Bidirectional social relationships and pending requests.',
        fields: [
          { name: '_id', type: 'ObjectId', description: 'Friendship identifier' },
          { name: 'users', type: 'Array<String>', description: 'Sorted user pair array' },
          { name: 'status', type: 'Enum ("pending" | "accepted" | "rejected" | "blocked")', description: 'Relationship state' },
        ],
        indexes: ['requesterId + recipientId (unique)', 'users + status'],
      },
      {
        collectionName: 'mediaItems',
        purpose: 'Private user media metadata, transcoding status, HLS manifests, and storage references.',
        fields: [
          { name: '_id', type: 'ObjectId', description: 'Media identifier' },
          { name: 'ownerId', type: 'String / ObjectId', description: 'Owner reference' },
          { name: 'storagePath', type: 'String', description: 'Private server storage path' },
          { name: 'processingStatus', type: 'Enum ("uploading" | "ready" | "failed")', description: 'FFmpeg pipeline status' },
        ],
        indexes: ['ownerId + createdAt (-1)'],
      },
      {
        collectionName: 'auditLogs',
        purpose: 'Immutable audit trail of application operations and security events.',
        fields: [
          { name: '_id', type: 'ObjectId', description: 'Log entry identifier' },
          { name: 'action', type: 'String', description: 'Operation identifier' },
          { name: 'collectionName', type: 'String', description: 'Target collection' },
          { name: 'status', type: 'Enum ("success" | "failure")', description: 'Outcome' },
          { name: 'createdAt', type: 'Date', description: 'Timestamp' },
        ],
        indexes: ['createdAt (-1)'],
      },
    ];
    return list.map((item) => ({ collection: item.collectionName, ...item }));
  }

  static async getAuditLogs(limit = 50, skip = 0): Promise<any[]> {
    return AuditLogRepository.findRecent(limit, skip);
  }
}
