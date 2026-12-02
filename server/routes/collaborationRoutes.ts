import { Router } from 'express';
import { WatchlistRepository } from '../repositories/watchlistRepository';
import { QueueRepository } from '../repositories/queueRepository';
import { VoteRepository } from '../repositories/voteRepository';
import { WhiteboardRepository } from '../repositories/whiteboardRepository';
import { StickyNoteRepository } from '../repositories/stickyNoteRepository';
import { SharedMemoryRepository } from '../repositories/sharedMemoryRepository';
import { requireAuth, AuthenticatedRequest } from '../middleware/authMiddleware';

const router = Router();

// ================= WATCHLIST =================

router.get('/watchlists/:roomId', async (req, res) => {
  try {
    const items = await WatchlistRepository.findByRoom(req.params.roomId);
    return res.json({ items });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch watchlist' });
  }
});

router.post('/watchlists/:roomId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const item = await WatchlistRepository.addItem({
      ...req.body,
      roomId: req.params.roomId,
      addedBy: req.user!.displayName,
      addedByUid: req.user!.uid,
      addedAt: new Date().toLocaleDateString(),
    });
    return res.status(201).json({ item: item.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to add to watchlist' });
  }
});

router.delete('/watchlists/:roomId/:itemId', requireAuth, async (req, res) => {
  try {
    const success = await WatchlistRepository.removeItem(req.params.roomId, req.params.itemId);
    return res.json({ success });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to remove from watchlist' });
  }
});

// ================= PLAYBACK QUEUE =================

router.get('/queues/:roomId', async (req, res) => {
  try {
    const items = await QueueRepository.findByRoom(req.params.roomId);
    return res.json({ items });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch queue' });
  }
});

router.post('/queues/:roomId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const item = await QueueRepository.addItem({
      ...req.body,
      roomId: req.params.roomId,
      addedBy: req.user!.displayName,
      addedByUid: req.user!.uid,
      addedAt: new Date().toLocaleDateString(),
    });
    return res.status(201).json({ item: item.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to add to queue' });
  }
});

router.delete('/queues/:roomId/:itemId', requireAuth, async (req, res) => {
  try {
    const success = await QueueRepository.removeItem(req.params.roomId, req.params.itemId);
    return res.json({ success });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to remove from queue' });
  }
});

router.post('/queues/:roomId/advance', requireAuth, async (req, res) => {
  try {
    const item = await QueueRepository.advanceQueue(req.params.roomId);
    return res.json({ nextItem: item });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to advance queue' });
  }
});

router.put('/queues/:roomId/:itemId/position', requireAuth, async (req, res) => {
  try {
    const { position } = req.body;
    await QueueRepository.updatePosition(req.params.roomId, req.params.itemId, position);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to reorder queue' });
  }
});

// ================= POLLS & VOTING =================

router.get('/polls/:roomId', async (req, res) => {
  try {
    const session = await VoteRepository.findActiveSession(req.params.roomId);
    return res.json({ session: session ? session.toJSON() : null });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch polls' });
  }
});

router.post('/polls/:roomId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { question, options, endsInSeconds } = req.body;
    if (!question || !options || !Array.isArray(options)) {
      return res.status(400).json({ error: 'Question and options array are required' });
    }

    const session = await VoteRepository.createSession({
      roomId: req.params.roomId,
      question,
      options,
      endsInSeconds: endsInSeconds || 60,
    });
    return res.status(201).json({ session: session.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to create poll' });
  }
});

router.post('/polls/:roomId/nominate', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { title, category, videoUrl } = req.body;
    let session = await VoteRepository.findActiveSession(req.params.roomId);
    if (!session) {
      session = await VoteRepository.createSession({
        roomId: req.params.roomId,
        question: 'What video should we stream next?',
        options: [],
        endsInSeconds: 120,
      });
    }
    const newOption = {
      id: `opt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      title: title || 'Nominated Candidate',
      category: category || 'General',
      videoUrl: videoUrl || '',
      votes: 0,
    };
    session.options.push(newOption as any);
    await session.save();
    return res.status(201).json({ session: session.toJSON(), option: newOption });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to nominate candidate' });
  }
});

router.post('/polls/:roomId/vote', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { sessionId, optionId } = req.body;
    if (!sessionId || !optionId) {
      return res.status(400).json({ error: 'sessionId and optionId are required' });
    }

    const result = await VoteRepository.castVote({
      sessionId,
      roomId: req.params.roomId,
      userId: req.user!.uid,
      userDisplayName: req.user!.displayName,
      optionId,
    });

    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({ session: result.session ? result.session.toJSON() : null });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to cast vote' });
  }
});

router.post('/polls/:roomId/end', requireAuth, async (req, res) => {
  try {
    const { sessionId } = req.body;
    const success = await VoteRepository.endSession(req.params.roomId, sessionId);
    return res.json({ success });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to end poll' });
  }
});

// ================= WHITEBOARD =================

router.get('/whiteboard/:roomId', async (req, res) => {
  try {
    const strokes = await WhiteboardRepository.findByRoom(req.params.roomId);
    return res.json({ strokes });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch whiteboard strokes' });
  }
});

router.post('/whiteboard/:roomId/stroke', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const stroke = await WhiteboardRepository.saveStroke({
      ...req.body,
      roomId: req.params.roomId,
      userId: req.user!.uid,
      displayName: req.user!.displayName,
    });
    return res.status(201).json({ stroke: stroke.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to save stroke' });
  }
});

router.delete('/whiteboard/:roomId/stroke/:strokeId', requireAuth, async (req, res) => {
  try {
    const success = await WhiteboardRepository.deleteStroke(req.params.roomId, req.params.strokeId);
    return res.json({ success });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to delete stroke' });
  }
});

router.delete('/whiteboard/:roomId/clear', requireAuth, async (req, res) => {
  try {
    const count = await WhiteboardRepository.clearStrokes(req.params.roomId);
    return res.json({ count });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to clear whiteboard' });
  }
});

// ================= STICKY NOTES =================

router.get('/sticky-notes/:roomId', async (req, res) => {
  try {
    const notes = await StickyNoteRepository.findByRoom(req.params.roomId);
    return res.json({ notes });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch sticky notes' });
  }
});

router.post('/sticky-notes/:roomId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const note = await StickyNoteRepository.create({
      ...req.body,
      roomId: req.params.roomId,
      userId: req.user!.uid,
    });
    return res.status(201).json({ note: note.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to create sticky note' });
  }
});

router.put('/sticky-notes/:roomId/:noteId', requireAuth, async (req, res) => {
  try {
    const note = await StickyNoteRepository.update(req.params.noteId, req.params.roomId, req.body);
    return res.json({ note: note?.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to update sticky note' });
  }
});

router.delete('/sticky-notes/:roomId/:noteId', requireAuth, async (req, res) => {
  try {
    const success = await StickyNoteRepository.delete(req.params.noteId, req.params.roomId);
    return res.json({ success });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to delete sticky note' });
  }
});

// ================= SHARED MEMORIES =================

router.get('/memories', async (_req, res) => {
  try {
    const memories = await SharedMemoryRepository.findAll();
    return res.json({ memories });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch memories' });
  }
});

router.post('/memories', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const memory = await SharedMemoryRepository.create({
      ...req.body,
      userId: req.user!.uid,
    });
    return res.status(201).json({ memory: memory.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to add memory' });
  }
});

router.post('/memories/:id/comments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { text } = req.body;
    const memory = await SharedMemoryRepository.addComment(req.params.id, {
      author: req.user!.displayName,
      avatar: '',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    return res.json({ memory: memory?.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to add comment' });
  }
});

router.post('/memories/:id/like', async (req, res) => {
  try {
    const memory = await SharedMemoryRepository.incrementLikes(req.params.id);
    return res.json({ memory: memory?.toJSON() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to like memory' });
  }
});

export default router;
