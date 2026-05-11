import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { requireRole } from '../middlewares/rbacMiddleware';
import { validate } from '../middlewares/validateInput';
import { supervisorResolveSchema, supervisorGridConfirmSchema } from '../schemas/annotationSchemas';
import * as ctrl from '../controllers/supervisorController';

export const supervisorRoutes = Router();
supervisorRoutes.use(authMiddleware, requireRole('Supervisor', 'Admin'));

supervisorRoutes.get('/dashboard', ctrl.dashboard);
supervisorRoutes.get('/grid/:catalogId', ctrl.gridBatch);
supervisorRoutes.post('/grid/confirm', validate(supervisorGridConfirmSchema), ctrl.gridConfirm);
supervisorRoutes.get('/object/:objectId/details', ctrl.objectDetails);

// Legacy single-object endpoints retained for search-by-id flows
supervisorRoutes.get('/objects/:catalogId', ctrl.nextObject);
supervisorRoutes.get('/annotations/:objectId', ctrl.annotationsForObject);
supervisorRoutes.put('/objects/:objectId/resolve', validate(supervisorResolveSchema), ctrl.resolveObject);

supervisorRoutes.get('/search', ctrl.searchById);
supervisorRoutes.get('/export/:catalogId', ctrl.exportCatalog);
