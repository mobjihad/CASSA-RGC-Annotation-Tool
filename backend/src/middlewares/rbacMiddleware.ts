import { Response, NextFunction } from 'express';
import { AuthedRequest } from './authMiddleware';
import { UserRole } from '../models/User';

export function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'forbidden' }); return;
    }
    next();
  };
}
