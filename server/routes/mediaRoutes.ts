import { Router } from 'express';
import { MediaItemRepository } from '../repositories/mediaItemRepository';
import { MediaService } from '../services/mediaService';
import { requireAuth, AuthenticatedRequest } from '../middleware/authMiddleware';

const router = Router();

// GET /api/media/user (List current user's uploaded media library)
router.get('/user', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const items = await MediaItemRepository.findByOwner(req.user!.uid);
    return res.json({ items });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch media library' });
  }
});

// GET /api/media/:mediaId
router.get('/:mediaId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const roomId = req.query.roomId as string | undefined;
    const authResult = await MediaService.authorizeMediaAccess({
      mediaId: req.params.mediaId,
      authenticatedUid: req.user!.uid,
      roomIdHint: roomId,
    });

    if (!authResult.authorized) {
      return res.status(authResult.status).json({ error: authResult.error || 'Unauthorized access to media' });
    }

    const item = authResult.mediaDoc;
    return res.json({ item: item.toJSON ? item.toJSON() : item, media: item.toJSON ? item.toJSON() : item });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch media item' });
  }
});

// POST /api/media/metadata (Register newly uploaded media metadata in MongoDB)
router.post('/metadata', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { title, storagePath, downloadUrl, fileName, mimeType, sizeBytes, category, duration } = req.body;
    if (!title || !storagePath) {
      return res.status(400).json({ error: 'Title and storagePath are required' });
    }

    const item = await MediaItemRepository.create({
      ownerId: req.user!.uid,
      title: title.trim(),
      storagePath,
      downloadUrl: downloadUrl || '',
      fileName: fileName || 'video.mp4',
      mimeType: mimeType || 'video/mp4',
      sizeBytes: sizeBytes || 0,
      category: category || 'Movie',
      duration: duration || '0:00',
      processingStatus: 'ready', // Default ready or uploaded
      streamingProtocol: 'direct',
    });

    return res.status(201).json({ item: item.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to save media metadata' });
  }
});

// DELETE /api/media/:mediaId
router.delete('/:mediaId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const success = await MediaItemRepository.delete(req.params.mediaId, req.user!.uid);
    if (!success) {
      return res.status(404).json({ error: 'Media not found or not owned by caller' });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to delete media' });
  }
});

// POST /api/media/share-to-room
router.post('/share-to-room', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { roomId, mediaId } = req.body;
    if (!roomId || !mediaId) {
      return res.status(400).json({ error: 'roomId and mediaId are required' });
    }

    const result = await MediaService.shareToRoom({
      roomId,
      mediaId,
      authenticatedUid: req.user!.uid,
    });

    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to share media to room' });
  }
});

// POST /api/media/unshare-from-room
router.post('/unshare-from-room', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { roomId, mediaId } = req.body;
    if (!roomId || !mediaId) {
      return res.status(400).json({ error: 'roomId and mediaId are required' });
    }

    const result = await MediaService.unshareFromRoom({
      roomId,
      mediaId,
      authenticatedUid: req.user!.uid,
    });

    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to unshare media from room' });
  }
});

export default router;
