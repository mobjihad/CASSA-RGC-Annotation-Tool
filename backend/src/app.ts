import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { errorHandler } from './middlewares/errorHandler';
import { authRoutes } from './routes/authRoutes';
import { adminRoutes } from './routes/adminRoutes';
import { researcherRoutes } from './routes/researcherRoutes';
import { supervisorRoutes } from './routes/supervisorRoutes';
import { imageRoutes } from './routes/imageRoutes';
import { statsRoutes } from './routes/statsRoutes';
import { typesRoutes } from './routes/typesRoutes';
import { exportRoutes } from './routes/exportRoutes';

export function createApp(): Express {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/auth', rateLimit({ windowMs: 60_000, max: 30 }), authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/researcher', researcherRoutes);
  app.use('/api/supervisor', supervisorRoutes);
  app.use('/api/images', imageRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/types', typesRoutes);
  app.use('/api/export', exportRoutes);

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.use(errorHandler);
  return app;
}
