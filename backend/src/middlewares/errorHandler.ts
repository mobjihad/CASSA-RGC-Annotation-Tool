import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const message = err instanceof Error ? err.message : 'internal error';
  logger.error(`unhandled: ${err instanceof Error ? err.stack : String(err)}`);
  res.status(500).json({ error: message });
}
