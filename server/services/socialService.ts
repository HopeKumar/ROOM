import { UserRepository } from '../repositories/userRepository';
import { FriendshipRepository } from '../repositories/friendshipRepository';
import { NotificationRepository } from '../repositories/notificationRepository';
import { RoomInviteRepository } from '../repositories/roomInviteRepository';
import { AuditLogRepository } from '../repositories/auditLogRepository';
import { IUser } from '../models/User';
import { IFriendship } from '../models/Friendship';
import { INotification } from '../models/Notification';
import { IRoomInvite } from '../models/RoomInvite';

export class SocialService {
  static async searchUsers(query: string, currentUserId: string): Promise<IUser[]> {
    return UserRepository.searchUsers(query, currentUserId);
  }

  static async sendFriendRequest(requesterId: string, recipientId: string): Promise<IFriendship> {
    if (requesterId === recipientId) {
      throw new Error('You cannot send a friend request to yourself');
    }

    const recipient = await UserRepository.findById(recipientId);
    if (!recipient) {
      throw new Error('Recipient user not found');
    }

    const existing = await FriendshipRepository.findBetween(requesterId, recipientId);
    if (existing) {
      if (existing.status === 'accepted') {
        throw new Error('You are already friends with this user');
      }
      if (existing.status === 'pending') {
        throw new Error('A friend request between these users already exists');
      }
    }

    const requester = await UserRepository.findById(requesterId);
    const requesterName = requester?.displayName || 'A member';
    const requesterAvatar = requester?.photoURL || '';

    const friendship = await FriendshipRepository.sendRequest(requesterId, recipientId);

    // Create notification for recipient
    await NotificationRepository.create({
      targetUserId: recipientId,
      actorUserId: requesterId,
      actorName: requesterName,
      actorAvatar: requesterAvatar,
      type: 'friend_request',
      title: 'New Friend Request',
      body: `${requesterName} sent you a friend request`,
      relatedEntityId: friendship._id.toString(),
    });

    await AuditLogRepository.log({
      userId: requesterId,
      action: 'FRIEND_REQUEST_SENT',
      collectionName: 'friendships',
      documentId: friendship._id.toString(),
      details: { recipientId },
    });

    return friendship;
  }

  static async respondToFriendRequest(
    friendshipId: string,
    recipientId: string,
    action: 'accept' | 'reject'
  ): Promise<IFriendship | null> {
    const { FriendshipModel } = await import('../models/Friendship');
    const friendship = await FriendshipModel.findById(friendshipId);
    if (!friendship) {
      throw new Error('Friend request not found');
    }

    if (friendship.recipientId !== recipientId) {
      throw new Error('Unauthorized to respond to this friend request');
    }

    const status = action === 'accept' ? 'accepted' : 'rejected';
    friendship.status = status;
    await friendship.save();

    if (status === 'accepted') {
      const recipient = await UserRepository.findById(recipientId);
      const recipientName = recipient?.displayName || 'A member';

      await NotificationRepository.create({
        targetUserId: friendship.requesterId,
        actorUserId: recipientId,
        actorName: recipientName,
        actorAvatar: recipient?.photoURL || '',
        type: 'friend_request_accepted',
        title: 'Friend Request Accepted',
        body: `${recipientName} accepted your friend request`,
        relatedEntityId: friendship._id.toString(),
      });
    }

    await AuditLogRepository.log({
      userId: recipientId,
      action: `FRIEND_REQUEST_${action.toUpperCase()}`,
      collectionName: 'friendships',
      documentId: friendshipId,
    });

    return friendship;
  }

  static async removeFriend(userIdA: string, userIdB: string): Promise<boolean> {
    const removed = await FriendshipRepository.remove(userIdA, userIdB);
    await AuditLogRepository.log({
      userId: userIdA,
      action: 'FRIEND_REMOVED',
      collectionName: 'friendships',
      details: { friendId: userIdB },
    });
    return removed;
  }

  static async getUserFriends(userId: string): Promise<IUser[]> {
    const friendships = await FriendshipRepository.findFriends(userId);
    const friendIds = friendships.map((f) =>
      f.requesterId === userId ? f.recipientId : f.requesterId
    );

    if (friendIds.length === 0) return [];
    const { UserModel } = await import('../models/User');
    return UserModel.find({ _id: { $in: friendIds } }).lean();
  }

  static async getPendingRequests(userId: string): Promise<IFriendship[]> {
    return FriendshipRepository.findPendingRequests(userId);
  }

  static async inviteFriendToRoom(params: {
    inviterId: string;
    recipientId: string;
    roomId: string;
    roomName: string;
    inviteCode: string;
  }): Promise<IRoomInvite> {
    const { inviterId, recipientId, roomId, roomName, inviteCode } = params;

    const inviter = await UserRepository.findById(inviterId);
    const inviterName = inviter?.displayName || 'A friend';
    const inviterAvatar = inviter?.photoURL || '';

    const invite = await RoomInviteRepository.create({
      roomId,
      roomName,
      inviterId,
      inviterName,
      inviterAvatar,
      recipientId,
      inviteCode,
    });

    await NotificationRepository.create({
      targetUserId: recipientId,
      actorUserId: inviterId,
      actorName: inviterName,
      actorAvatar: inviterAvatar,
      type: 'room_invite',
      title: 'Room Invitation',
      body: `${inviterName} invited you to join ${roomName}`,
      roomId,
      roomName,
      inviteCode,
      relatedEntityId: invite._id.toString(),
    });

    await AuditLogRepository.log({
      userId: inviterId,
      action: 'ROOM_INVITE_SENT',
      collectionName: 'roomInvites',
      documentId: invite._id.toString(),
      details: { roomId, recipientId },
    });

    return invite;
  }

  static async getUserNotifications(userId: string): Promise<INotification[]> {
    return NotificationRepository.findByUser(userId);
  }

  static async markNotificationRead(notificationId: string, userId: string): Promise<boolean> {
    return NotificationRepository.markAsRead(notificationId, userId);
  }

  static async markAllNotificationsRead(userId: string): Promise<number> {
    return NotificationRepository.markAllAsRead(userId);
  }
}
