import { Router } from 'express';
import { MessageRepository } from '../repositories/messageRepository';
import { requireAuth, AuthenticatedRequest } from '../middleware/authMiddleware';

const router = Router();

// GET /api/messages/:roomId
router.get('/:roomId', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 100;
    const messages = await MessageRepository.findByRoom(req.params.roomId, limit);
    return res.json({ messages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch messages' });
  }
});

// POST /api/messages/:roomId
router.post('/:roomId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { text, message, messageType, isAI } = req.body;
    const content = message || text;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Message content cannot be empty' });
    }

    const newMessage = await MessageRepository.create({
      roomId: req.params.roomId,
      senderId: req.user!.uid,
      senderDisplayName: req.user!.displayName,
      senderPhotoURL: '',
      message: content.trim(),
      text: content.trim(),
      messageType: messageType || 'text',
      isAI: !!isAI,
    });

    return res.status(201).json({ message: newMessage.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to send message' });
  }
});

// DELETE /api/messages/:messageId
router.delete('/:messageId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await MessageRepository.delete(req.params.messageId);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to delete message' });
  }
});

export default router;

