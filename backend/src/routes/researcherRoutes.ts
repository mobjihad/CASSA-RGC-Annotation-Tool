import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { requireRole } from '../middlewares/rbacMiddleware';
import { validate } from '../middlewares/validateInput';
import { gridSelectionsSchema, drawAnnotationSchema, confirmBatchSchema } from '../schemas/annotationSchemas';
import * as ctrl from '../controllers/researcherController';

export const researcherRoutes = Router();
researcherRoutes.use(authMiddleware, requireRole('Researcher', 'Admin'));

researcherRoutes.get('/dashboard', ctrl.dashboard);
researcherRoutes.get('/batch/:catalogId', ctrl.nextBatch);
researcherRoutes.post('/annotations/grid', validate(gridSelectionsSchema), ctrl.saveGridSelections);
researcherRoutes.post('/annotations/draw', validate(drawAnnotationSchema), ctrl.saveDrawAnnotation);
researcherRoutes.post('/batch/confirm', validate(confirmBatchSchema), ctrl.confirmBatch);
