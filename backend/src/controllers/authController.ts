import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User';
import { env } from '../config/env';
import { issueChallenge, verifyChallenge } from '../services/captchaService';
import { AuthedRequest } from '../middlewares/authMiddleware';

export async function getCaptcha(_req: Request, res: Response): Promise<void> {
  res.json(issueChallenge());
}

export async function login(req: Request, res: Response): Promise<void> {
  const { username, password, captchaToken, captchaAnswer } = req.body as Record<string, string>;
  if (!verifyChallenge(captchaToken, captchaAnswer)) { res.status(400).json({ error: 'invalid captcha' }); return; }

  const user = await User.findOne({ username });
  if (!user) { res.status(401).json({ error: 'invalid credentials' }); return; }
  const ok = await bcrypt.compare(password, user.password);
  if (!ok) { res.status(401).json({ error: 'invalid credentials' }); return; }

  user.lastActive = new Date();
  await user.save();
  const token = jwt.sign({ sub: String(user._id), role: user.role }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions);
  res.json({ token, user: { id: user._id, username: user.username, role: user.role, isActive: user.isActive, colorHex: user.colorHex } });
}

export async function logout(req: AuthedRequest, res: Response): Promise<void> {
  if (req.user) {
    req.user.lastActive = new Date(0);
    await req.user.save();
  }
  res.json({ ok: true });
}

export async function refresh(req: AuthedRequest, res: Response): Promise<void> {
  if (!req.user) { res.status(401).json({ error: 'unauthorized' }); return; }
  const token = jwt.sign({ sub: String(req.user._id), role: req.user.role }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions);
  res.json({ token });
}
