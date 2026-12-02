import { Router } from 'express';
import { DatabaseExplorerService } from '../services/databaseExplorerService';
import { requireAuth, requireAdmin, AuthenticatedRequest } from '../middleware/authMiddleware';
import { UserRepository } from '../repositories/userRepository';

const router = Router();

// POST /api/admin/database/elevate-demo-admin (Allows demo user to claim admin role for project demonstration/invigilation)
router.post('/elevate-demo-admin', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.uid;
    await UserRepository.update(userId, { role: 'admin' });
    const user = await UserRepository.findById(userId);
    return res.json({ success: true, message: 'Granted admin role for invigilation', user: user?.toJSON() });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to elevate to admin' });
  }
});

// Protect all admin database explorer routes with requireAdmin
router.use(requireAdmin);

// GET /api/admin/database/overview
router.get('/overview', async (_req: AuthenticatedRequest, res) => {
  try {
    const overview = await DatabaseExplorerService.getOverviewStats();
    return res.json(overview);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch database overview' });
  }
});

// GET /api/admin/database/collections
router.get('/collections', async (_req: AuthenticatedRequest, res) => {
  try {
    const collections = await DatabaseExplorerService.getCollections();
    return res.json({ collections });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch collections' });
  }
});

// GET /api/admin/database/documents
router.get('/documents', async (req: AuthenticatedRequest, res) => {
  try {
    const { collectionName, page, limit, search, sortField, sortOrder } = req.query;
    if (!collectionName || typeof collectionName !== 'string') {
      return res.status(400).json({ error: 'Valid collectionName parameter is required' });
    }

    const result = await DatabaseExplorerService.getDocuments({
      collectionName,
      page: page ? parseInt(page as string) : 1,
      limit: limit ? parseInt(limit as string) : 20,
      search: typeof search === 'string' ? search : '',
      sortField: typeof sortField === 'string' ? sortField : 'createdAt',
      sortOrder: (sortOrder === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc',
    });

    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to fetch documents' });
  }
});

// GET /api/admin/database/relationships
router.get('/relationships', async (req: AuthenticatedRequest, res) => {
  try {
    const { type, entityId } = req.query;
    if (!type || typeof type !== 'string') {
      return res.status(400).json({ error: 'Relationship type parameter is required' });
    }

    const data = await DatabaseExplorerService.getRelationshipData(type, typeof entityId === 'string' ? entityId : undefined);
    return res.json({ relationshipType: type, data });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch relationship data' });
  }
});

// GET /api/admin/database/data-dictionary
router.get('/data-dictionary', async (_req: AuthenticatedRequest, res) => {
  try {
    const dictionary = DatabaseExplorerService.getDataDictionary();
    return res.json({ dictionary });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch data dictionary' });
  }
});

// GET /api/admin/database/audit-logs
router.get('/audit-logs', async (req: AuthenticatedRequest, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const skip = parseInt(req.query.skip as string) || 0;
    const logs = await DatabaseExplorerService.getAuditLogs(limit, skip);
    return res.json({ logs });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch audit logs' });
  }
});

export default router;
