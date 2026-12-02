import { Request, Response, NextFunction } from 'express';
import { AuthService, TokenPayload } from '../services/authService';
import { extractBearerToken } from '../security';

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
  auth?: {
    uid: string;
    sub: string;
    email: string;
    displayName: string;
    role: 'user' | 'standard' | 'admin';
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const payload = AuthService.verifyAccessToken(token);
  if (!payload || !payload.uid) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  req.user = payload;
  req.auth = {
    uid: payload.uid,
    sub: payload.uid,
    email: payload.email,
    displayName: payload.displayName,
    role: payload.role,
  };

  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Admin privilege required' });
    }
    next();
  });
}
