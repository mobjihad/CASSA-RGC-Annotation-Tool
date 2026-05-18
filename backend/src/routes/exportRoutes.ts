import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { requireRole } from '../middlewares/rbacMiddleware';
import * as ctrl from '../controllers/exportController';

export const exportRoutes = Router();
exportRoutes.use(authMiddleware, requireRole('Supervisor', 'Admin'));

exportRoutes.get('/overview', ctrl.overview);

// Card-level export — one table per Catalog, all final-types merged
exportRoutes.get('/:catalogId/rows', ctrl.cardRows);
exportRoutes.post('/:catalogId', ctrl.exportCard);
exportRoutes.get('/:catalogId/download', ctrl.downloadCard);

// Legacy per-type endpoints (kept for compatibility; not used by the Export UI)
exportRoutes.get('/:catalogId/:typeName/rows', ctrl.rows);
exportRoutes.post('/:catalogId/:typeName', ctrl.exportBucket);
exportRoutes.get('/:catalogId/:typeName/download', ctrl.downloadBucket);
