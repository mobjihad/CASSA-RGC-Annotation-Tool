import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User, IUser } from '../models/User';

export interface AuthedRequest extends Request {
  user?: IUser;
}

interface JwtPayload { sub: string; role: string; }

export async function authMiddleware(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) { res.status(401).json({ error: 'missing token' }); return; }
  const token = header.slice(7);
  let payload: JwtPayload;
  try { payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload; }
  catch { res.status(401).json({ error: 'invalid token' }); return; }

  const user = await User.findById(payload.sub);
  if (!user) { res.status(401).json({ error: 'user not found' }); return; }

  const idleMs = env.IDLE_TIMEOUT_MIN * 60_000;
  if (Date.now() - user.lastActive.getTime() > idleMs) {
    res.status(401).json({ error: 'idle timeout' }); return;
  }
  user.lastActive = new Date();
  await user.save();

  req.user = user;
  next();
}
