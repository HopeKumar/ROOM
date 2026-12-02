import { Router } from 'express';
import { RoomService } from '../services/roomService';
import { RoomRepository } from '../repositories/roomRepository';
import { RoomMemberRepository } from '../repositories/roomMemberRepository';
import { requireAuth, AuthenticatedRequest } from '../middleware/authMiddleware';

const router = Router();

// GET /api/rooms/public
router.get('/public', async (_req, res) => {
  try {
    const rooms = await RoomService.findPublicRooms();
    return res.json({ rooms });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch public rooms' });
  }
});

// GET /api/rooms/user
router.get('/user', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const rooms = await RoomService.findUserRooms(req.user!.uid);
    return res.json({ rooms });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch user rooms' });
  }
});

// POST /api/rooms
router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { name, visibility, theme } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Room name is required' });
    }

    const result = await RoomService.createRoom({
      ownerId: req.user!.uid,
      name: name.trim(),
      visibility: visibility || 'public',
      theme: theme || 'amber',
      ownerDisplayName: req.user!.displayName,
      ownerPhotoURL: '',
    });

    return res.status(201).json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Room creation failed' });
  }
});

// GET /api/rooms/:roomIdOrCode
router.get('/:roomIdOrCode', async (req, res) => {
  try {
    const room = await RoomService.getRoom(req.params.roomIdOrCode);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    return res.json({ room: room.toJSON() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch room' });
  }
});

// PUT /api/rooms/:roomId
router.put('/:roomId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const room = await RoomRepository.findById(req.params.roomId);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    if (room.ownerId !== req.user!.uid) {
      return res.status(403).json({ error: 'Only the room owner can update room settings' });
    }

    const { name, visibility, theme } = req.body;
    const updates: any = {};
    if (name) updates.name = name.trim();
    if (visibility) updates.visibility = visibility;
    if (theme) updates.theme = theme;

    const updated = await RoomRepository.update(room._id.toString(), updates);
    return res.json({ room: updated?.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to update room' });
  }
});

// POST /api/rooms/:roomId/join
router.post('/:roomId/join', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await RoomService.joinRoom({
      roomId: req.params.roomId,
      userId: req.user!.uid,
      displayName: req.user!.displayName,
      photoURL: '',
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to join room' });
  }
});

// POST /api/rooms/:roomId/leave
router.post('/:roomId/leave', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await RoomService.leaveRoom(req.params.roomId, req.user!.uid);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to leave room' });
  }
});

// GET /api/rooms/:roomId/members
router.get('/:roomId/members', async (req, res) => {
  try {
    const members = await RoomMemberRepository.findMembers(req.params.roomId);
    return res.json({ members });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch members' });
  }
});

// PUT /api/rooms/:roomId/presence
router.put('/:roomId/presence', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { presence = 'online', status } = req.body;
    const member = await RoomService.updatePresence(req.params.roomId, req.user!.uid, presence, status);
    return res.json({ member });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to update presence' });
  }
});

// POST /api/rooms/:roomId/playback
router.post('/:roomId/playback', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { isPlaying, currentTime, revision } = req.body;
    const room = await RoomService.updatePlayback(
      req.params.roomId,
      req.user!.uid,
      !!isPlaying,
      typeof currentTime === 'number' ? currentTime : 0,
      typeof revision === 'number' ? revision : Date.now()
    );
    return res.json({ room });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to update playback' });
  }
});

// POST /api/rooms/:roomId/active-media
router.post('/:roomId/active-media', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { activeMedia, revision } = req.body;
    const room = await RoomService.setActiveMedia(
      req.params.roomId,
      req.user!.uid,
      activeMedia,
      typeof revision === 'number' ? revision : Date.now()
    );
    return res.json({ room });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to update active media' });
  }
});

export default router;
