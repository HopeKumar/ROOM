import { Router } from 'express';
import { UserRepository } from '../repositories/userRepository';
import { UserSettingsRepository } from '../repositories/userSettingsRepository';
import { requireAuth, AuthenticatedRequest } from '../middleware/authMiddleware';

const router = Router();

// GET /api/users/profile/me
router.get('/profile/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = await UserRepository.findById(req.user!.uid);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user: user.toJSON(), profile: user.toJSON() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch user' });
  }
});

// GET /api/users/profile/:userId
router.get('/profile/:userId', async (req, res) => {
  try {
    const user = await UserRepository.findById(req.params.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ profile: user.toJSON() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch user' });
  }
});

// PUT /api/users/profile
router.put('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.uid;
    const { displayName, photoURL, bio, username } = req.body;

    const updates: any = {};
    if (displayName) updates.displayName = displayName;
    if (photoURL !== undefined) updates.photoURL = photoURL;
    if (bio !== undefined) updates.bio = bio;

    if (username) {
      const cleanUsername = username.trim();
      const existing = await UserRepository.findByUsernameLower(cleanUsername.toLowerCase());
      if (existing && existing._id.toString() !== userId) {
        return res.status(400).json({ error: 'Username is already taken' });
      }
      updates.username = cleanUsername;
      updates.usernameLower = cleanUsername.toLowerCase();
    }

    const updated = await UserRepository.update(userId, updates);
    return res.json({ profile: updated?.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to update profile' });
  }
});

// GET /api/users/search
router.get('/search', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const query = (req.query.q as string) || '';
    const users = await UserRepository.searchUsers(query, req.user!.uid);
    return res.json({ users });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Search failed' });
  }
});

// GET /api/users/check-username/:username
router.get('/check-username/:username', async (req, res) => {
  try {
    const username = req.params.username.trim().toLowerCase();
    const existing = await UserRepository.findByUsernameLower(username);
    return res.json({ available: !existing });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Check username failed' });
  }
});

// GET /api/users/settings
router.get('/settings', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const settings = await UserSettingsRepository.findByUserId(req.user!.uid);
    return res.json({ settings: settings?.toJSON() || {} });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch settings' });
  }
});

// PUT /api/users/settings
router.put('/settings', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const settings = await UserSettingsRepository.upsert(req.user!.uid, req.body);
    return res.json({ settings: settings.toJSON() });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to update settings' });
  }
});

// POST /api/users/grant-admin (Convenient for invigilator / demo role toggle)
router.post('/grant-admin', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = await UserRepository.update(req.user!.uid, { role: 'admin' });
    return res.json({ success: true, user: user?.toJSON() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to grant admin' });
  }
});

export default router;
