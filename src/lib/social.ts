/**
 * ROOM — Social & Friendships Service Layer
 * 
 * Powered by MongoDB REST APIs without any Firestore dependencies.
 */

import { api } from './api';
import { UserProfile, Friendship, UserNotification, RoomInvite } from '../types';

/**
 * Deterministic friendship ID generator for a pair of user UIDs
 */
export function getFriendshipId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

/**
 * Generates a clean, unique fallback username from displayName or email
 */
export function generateDefaultUsername(displayName: string | null, email: string | null, uid: string): string {
  const base = (displayName || email?.split('@')[0] || 'member')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 15);
  const suffix = uid.slice(0, 4).toLowerCase();
  return `${base || 'user'}_${suffix}`;
}

/**
 * Ensures the user profile has a stable @username and usernameLower in MongoDB
 */
export async function ensureUserProfileWithUsername(
  user: { uid: string; email: string | null; displayName: string | null; photoURL: string | null },
  extra?: { bio?: string; username?: string }
): Promise<UserProfile> {
  try {
    const existing = await api.users.getProfile(user.uid);
    if (existing) {
      if (extra?.username && existing.username !== extra.username) {
        return await api.users.updateProfile({ username: extra.username, bio: extra.bio });
      }
      return existing;
    }
  } catch {
    // Continue
  }

  const username = extra?.username || generateDefaultUsername(user.displayName, user.email, user.uid);
  return {
    uid: user.uid,
    displayName: user.displayName || 'Room Member',
    photoURL: user.photoURL || '',
    username,
    usernameLower: username.toLowerCase(),
    bio: extra?.bio || '',
    email: user.email,
  };
}

/**
 * Searches users in MongoDB by username or display name
 */
export async function searchUsers(searchQuery: string, _currentUid: string): Promise<UserProfile[]> {
  try {
    return await api.users.searchUsers(searchQuery);
  } catch {
    return [];
  }
}

/**
 * Gets friendship status between two users from MongoDB
 */
export async function getRelationshipStatus(
  currentUid: string,
  targetUid: string
): Promise<{
  status: 'none' | 'pending_sent' | 'pending_received' | 'accepted' | 'rejected' | 'blocked' | 'pending';
  isRequester: boolean;
  friendshipId: string;
}> {
  try {
    const friends = await api.social.getFriends();
    const isFriend = friends.some((f) => f.uid === targetUid);
    if (isFriend) {
      return { status: 'accepted', isRequester: true, friendshipId: getFriendshipId(currentUid, targetUid) };
    }

    const requests = await api.social.getRequests();
    const sentReq = requests.find((r) => r.requesterUid === currentUid && r.recipientUid === targetUid);
    if (sentReq) {
      return { status: 'pending_sent', isRequester: true, friendshipId: sentReq.id };
    }

    const recvReq = requests.find((r) => r.requesterUid === targetUid && r.recipientUid === currentUid);
    if (recvReq) {
      return { status: 'pending_received', isRequester: false, friendshipId: recvReq.id };
    }
  } catch {
    // Fallback to none
  }

  return { status: 'none', isRequester: false, friendshipId: '' };
}

/**
 * Sends a friend request via MongoDB API
 */
export async function sendFriendRequest(
  _requester: { uid: string; displayName: string | null; photoURL: string | null },
  target: string | UserProfile | { uid: string }
): Promise<{ success: boolean; error?: string }> {
  const targetUid = typeof target === 'string' ? target : target.uid;
  try {
    await api.social.sendFriendRequest(targetUid);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to send friend request' };
  }
}

/**
 * Responds to a friend request (accept or reject)
 */
export async function respondToFriendRequest(
  friendshipId: string,
  arg2: 'accept' | 'reject' | string,
  arg3?: 'accept' | 'reject' | string,
  _profile?: any
): Promise<{ success: boolean; error?: string }> {
  const action: 'accept' | 'reject' = (arg2 === 'accept' || arg2 === 'reject')
    ? arg2
    : (arg3 === 'accept' || arg3 === 'reject')
    ? arg3
    : 'accept';
  try {
    await api.social.respondFriendRequest(friendshipId, action);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to respond to request' };
  }
}

/**
 * Removes a friend in MongoDB
 */
export async function removeFriend(_currentUid: string, friendUid: string): Promise<void> {
  await api.social.removeFriend(friendUid);
}

/**
 * Listens to user's friends list
 */
export function listenToUserFriends(
  _currentUid: string,
  onUpdate: (friends: UserProfile[]) => void
): () => void {
  let isMounted = true;
  const fetchFriends = async () => {
    try {
      const friends = await api.social.getFriends();
      if (isMounted) onUpdate(friends);
    } catch {
      // Ignored
    }
  };

  fetchFriends();
  const interval = setInterval(fetchFriends, 10000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

/**
 * Listens to pending friend requests
 */
export function listenToFriendRequests(
  currentUid: string,
  onUpdate: (incomingOrAll: Friendship[], outgoing?: Friendship[]) => void
): () => void {
  let isMounted = true;
  const fetchRequests = async () => {
    try {
      const requests = await api.social.getRequests();
      const incoming = requests.filter((r) => r.recipientUid === currentUid);
      const outgoing = requests.filter((r) => r.requesterUid === currentUid);
      if (isMounted) onUpdate(incoming, outgoing);
    } catch {
      // Ignored
    }
  };

  fetchRequests();
  const interval = setInterval(fetchRequests, 10000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

/**
 * Invites a friend to a room
 */
export async function inviteFriendToRoom(
  _inviter: { uid: string; displayName: string | null; photoURL: string | null },
  recipientUid: string,
  roomOrRoomId: string | { id: string; name: string; inviteCode?: string },
  maybeRoomName?: string,
  maybeInviteCode?: string
): Promise<{ success: boolean; error?: string }> {
  const roomId = typeof roomOrRoomId === 'string' ? roomOrRoomId : roomOrRoomId.id;
  const roomName = typeof roomOrRoomId === 'string' ? (maybeRoomName || 'Room') : roomOrRoomId.name;
  const inviteCode = typeof roomOrRoomId === 'string' ? (maybeInviteCode || 'ROOM') : (roomOrRoomId.inviteCode || 'ROOM');
  try {
    await api.social.sendRoomInvite(recipientUid, roomId, roomName, inviteCode);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to send room invite' };
  }
}

/**
 * Realtime listener for user notifications with unread count
 */
export function listenToNotifications(
  _currentUid: string,
  onUpdate: (notifications: UserNotification[], unreadCount: number) => void
): () => void {
  let isMounted = true;
  const fetchNotifications = async () => {
    try {
      const notifications = await api.social.getNotifications();
      const unreadCount = notifications.filter((n) => !n.read).length;
      if (isMounted) onUpdate(notifications, unreadCount);
    } catch {
      if (isMounted) onUpdate([], 0);
    }
  };

  fetchNotifications();
  const interval = setInterval(fetchNotifications, 10000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

/**
 * Marks a notification as read
 */
export async function markNotificationAsRead(_currentUid: string, notificationId: string): Promise<void> {
  await api.social.markNotificationRead(notificationId);
}

/**
 * Marks all notifications as read
 */
export async function markAllNotificationsAsRead(_currentUid: string): Promise<void> {
  await api.social.markAllNotificationsRead();
}
