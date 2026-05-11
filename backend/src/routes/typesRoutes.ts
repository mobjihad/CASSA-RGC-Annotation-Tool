import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware';
import { ObjectType } from '../models/ObjectType';

export const typesRoutes = Router();
typesRoutes.use(authMiddleware);

typesRoutes.get('/', async (_req, res) => {
  res.json(await ObjectType.find().lean());
});
