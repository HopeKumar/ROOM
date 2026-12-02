import { Router } from 'express';
import { SocialService } from '../services/socialService';
import { RoomInviteRepository } from '../repositories/roomInviteRepository';
import { requireAuth, AuthenticatedRequest } from '../middleware/authMiddleware';

const router = Router();

// ================= FRIENDS =================

// GET /api/friends
router.get('/friends', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const friends = await SocialService.getUserFriends(req.user!.uid);
    return res.json({ friends });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch friends' });
  }
});

// GET /api/friends/requests
router.get('/friends/requests', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const requests = await SocialService.getPendingRequests(req.user!.uid);
    return res.json({ requests });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch friend requests' });
  }
});

// POST /api/friends/request
router.post('/friends/request', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { targetUserId } = req.body;
    if (!targetUserId) {
      return res.status(400).json({ error: 'targetUserId is required' });
    }

    const friendship = await SocialService.sendFriendRequest(req.user!.uid, targetUserId);
    return res.status(201).json({ friendship: friendship.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to send friend request' });
  }
});

// POST /api/friends/respond or /api/friends/respond/:friendshipId
router.post(['/friends/respond', '/friends/respond/:friendshipId'], requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const friendshipId = req.params.friendshipId || req.body.friendshipId;
    const { action } = req.body;
    if (!friendshipId || (action !== 'accept' && action !== 'reject')) {
      return res.status(400).json({ error: 'Valid friendshipId and action ("accept" or "reject") required' });
    }

    const updated = await SocialService.respondToFriendRequest(friendshipId, req.user!.uid, action);
    return res.json({ friendship: updated?.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to respond to friend request' });
  }
});

// DELETE /api/friends/:friendId
router.delete('/friends/:friendId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const removed = await SocialService.removeFriend(req.user!.uid, req.params.friendId);
    return res.json({ success: removed });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to remove friend' });
  }
});

// ================= INVITES =================

// GET /api/invites
router.get('/invites', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const invites = await RoomInviteRepository.findPendingForUser(req.user!.uid);
    return res.json({ invites });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch room invites' });
  }
});

// POST /api/invites
router.post('/invites', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { recipientId, roomId, roomName, inviteCode } = req.body;
    if (!recipientId || !roomId || !inviteCode) {
      return res.status(400).json({ error: 'recipientId, roomId, and inviteCode are required' });
    }

    const invite = await SocialService.inviteFriendToRoom({
      inviterId: req.user!.uid,
      recipientId,
      roomId,
      roomName: roomName || 'Room',
      inviteCode,
    });
    return res.status(201).json({ invite: invite.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to send room invite' });
  }
});

// POST /api/invites/:inviteId/respond
router.post('/invites/:inviteId/respond', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { action } = req.body;
    const status = action === 'accept' ? 'accepted' : 'declined';
    const invite = await RoomInviteRepository.updateStatus(req.params.inviteId, req.user!.uid, status);
    return res.json({ invite: invite?.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to respond to invite' });
  }
});

// ================= NOTIFICATIONS =================

// GET /api/notifications
router.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const notifications = await SocialService.getUserNotifications(req.user!.uid);
    return res.json({ notifications });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch notifications' });
  }
});

// PUT /api/notifications/:id/read
router.put('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const success = await SocialService.markNotificationRead(req.params.id, req.user!.uid);
    return res.json({ success });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to mark notification as read' });
  }
});

// PUT /api/notifications/read-all
router.put('/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const count = await SocialService.markAllNotificationsRead(req.user!.uid);
    return res.json({ count });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to mark all notifications as read' });
  }
});

export default router;
