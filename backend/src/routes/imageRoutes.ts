import { Router } from 'express';
//import { authMiddleware } from '../middlewares/authMiddleware';
import { streamObjectPng } from '../services/imageService';

export const imageRoutes = Router();
//imageRoutes.use(authMiddleware);

imageRoutes.get('/:objectId', async (req, res) => {
  await streamObjectPng(req.params.objectId, res);
});
