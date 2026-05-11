import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { requireRole } from '../middlewares/rbacMiddleware';
import { validate } from '../middlewares/validateInput';
import { createUserSchema, updateUserStatusSchema, resetPasswordSchema } from '../schemas/userSchemas';
import { createTypeSchema, updateTypeSchema, createCatalogSchema, updateReviewersSchema, updateCatalogSchema } from '../schemas/catalogSchemas';
import * as ctrl from '../controllers/adminController';

export const adminRoutes = Router();
adminRoutes.use(authMiddleware, requireRole('Admin'));

adminRoutes.get('/users', ctrl.listUsers);
adminRoutes.post('/users', validate(createUserSchema), ctrl.createUser);
adminRoutes.delete('/users/:id', ctrl.deleteUser);
adminRoutes.put('/users/:id/status', validate(updateUserStatusSchema), ctrl.setUserActive);
adminRoutes.get('/users/:id/password', ctrl.viewPasswordHash);
adminRoutes.put('/users/:id/password', validate(resetPasswordSchema), ctrl.resetPassword);
adminRoutes.get('/reviewer-pool', ctrl.reviewerPool);

adminRoutes.get('/types', ctrl.listTypes);
adminRoutes.post('/types', validate(createTypeSchema), ctrl.createType);
adminRoutes.put('/types/:id', validate(updateTypeSchema), ctrl.updateType);
adminRoutes.delete('/types/:id', ctrl.deleteType);

adminRoutes.get('/catalogs', ctrl.listCatalogs);
adminRoutes.post('/catalogs', validate(createCatalogSchema), ctrl.createCatalog);
adminRoutes.put('/catalogs/:id', validate(updateCatalogSchema), ctrl.updateCatalog);
adminRoutes.get('/catalogs/:id/lock-state', ctrl.catalogLockState);
adminRoutes.put('/catalogs/:id/reviewers', validate(updateReviewersSchema), ctrl.updateReviewers);
adminRoutes.delete('/catalogs/:id', ctrl.deleteCatalog);
adminRoutes.post('/catalogs/:id/new-review', ctrl.triggerNewReview);
