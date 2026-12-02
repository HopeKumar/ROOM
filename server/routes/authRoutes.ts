import { Router } from 'express';
import { AuthService } from '../services/authService';
import { requireAuth, AuthenticatedRequest } from '../middleware/authMiddleware';
import { UserRepository } from '../repositories/userRepository';

const router = Router();

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { email, password, displayName, username } = req.body;
    if (!email || !password || !displayName) {
      return res.status(400).json({ error: 'Email, password, and display name are required' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '';
    const result = await AuthService.register({
      email,
      password,
      displayName,
      username,
      ipAddress,
    });

    return res.status(201).json({
      user: result.user.toJSON(),
      token: result.accessToken,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      tokens: { accessToken: result.accessToken, refreshToken: result.refreshToken },
    });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Registration failed' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '';
    const userAgent = req.headers['user-agent'] || '';

    const result = await AuthService.login({
      email,
      password,
      ipAddress,
      userAgent,
    });

    return res.json({
      user: result.user.toJSON(),
      token: result.accessToken,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      tokens: { accessToken: result.accessToken, refreshToken: result.refreshToken },
    });
  } catch (err: any) {
    return res.status(401).json({ error: err.message || 'Authentication failed' });
  }
});

// POST /api/auth/refresh
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token is required' });
    }

    const result = await AuthService.refreshToken(refreshToken);
    return res.json(result);
  } catch (err: any) {
    return res.status(401).json({ error: err.message || 'Token refresh failed' });
  }
});

// POST /api/auth/logout
router.post('/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.uid;
    const { refreshToken } = req.body;
    await AuthService.logout(userId, refreshToken);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Logout failed' });
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }
    const result = await AuthService.requestPasswordReset(email);
    return res.json({
      success: true,
      message: 'Password reset link sent (in development: token generated)',
      token: result.token,
    });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Password reset request failed' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Token and new password are required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }
    await AuthService.confirmPasswordReset(token, newPassword);
    return res.json({ success: true, message: 'Password has been reset successfully' });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Password reset failed' });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = await UserRepository.findById(req.user!.uid);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user: user.toJSON() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch user profile' });
  }
});

export default router;
