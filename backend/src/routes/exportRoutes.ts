import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { requireRole } from '../middlewares/rbacMiddleware';
import * as ctrl from '../controllers/exportController';

export const exportRoutes = Router();
exportRoutes.use(authMiddleware, requireRole('Supervisor', 'Admin'));

exportRoutes.get('/overview', ctrl.overview);
exportRoutes.get('/:catalogId/:typeName/rows', ctrl.rows);
exportRoutes.post('/:catalogId/:typeName', ctrl.exportBucket);
exportRoutes.get('/:catalogId/:typeName/download', ctrl.downloadBucket);
