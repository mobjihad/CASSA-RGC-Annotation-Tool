import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { requireRole } from '../middlewares/rbacMiddleware';
import * as ctrl from '../controllers/statsController';

export const statsRoutes = Router();
statsRoutes.use(authMiddleware);

statsRoutes.get('/me', ctrl.me);
statsRoutes.get('/overview', requireRole('Supervisor', 'Admin'), ctrl.overview);
statsRoutes.get('/per-card', requireRole('Supervisor', 'Admin'), ctrl.perCard);
statsRoutes.get('/researchers', requireRole('Supervisor', 'Admin'), ctrl.researchers);
statsRoutes.get('/events', requireRole('Admin'), ctrl.recentEvents);
