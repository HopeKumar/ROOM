import { Router } from 'express';
import authRoutes from './authRoutes';
import userRoutes from './userRoutes';
import roomRoutes from './roomRoutes';
import messageRoutes from './messageRoutes';
import socialRoutes from './socialRoutes';
import mediaRoutes from './mediaRoutes';
import collaborationRoutes from './collaborationRoutes';
import adminDatabaseRoutes from './adminDatabaseRoutes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/rooms', roomRoutes);
router.use('/messages', messageRoutes);
router.use('/social', socialRoutes);
router.use('/media', mediaRoutes);
router.use('/collab', collaborationRoutes);
router.use('/admin/database', adminDatabaseRoutes);

export default router;

