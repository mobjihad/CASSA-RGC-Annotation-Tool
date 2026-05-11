import crypto from 'crypto';
import { env } from '../config/env';

export interface Challenge { token: string; question: string; }

export function issueChallenge(): Challenge {
  let a = 1 + Math.floor(Math.random() * 9);
  let b = 1 + Math.floor(Math.random() * 9);
  const op = Math.random() < 0.5 ? '+' : '-';
  if (op === '-' && b > a) { const tmp = a; a = b; b = tmp; }
  const answer = op === '+' ? a + b : a - b;
  const expiresAt = Date.now() + 5 * 60_000;
  const payload = `${answer}.${expiresAt}`;
  const sig = crypto.createHmac('sha256', env.JWT_SECRET).update(payload).digest('hex');
  return { token: `${payload}.${sig}`, question: `${a} ${op} ${b} = ?` };
}

export function verifyChallenge(token: string, answer: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [ansStr, expStr, sig] = parts;
  const expected = crypto.createHmac('sha256', env.JWT_SECRET).update(`${ansStr}.${expStr}`).digest('hex');
  if (expected !== sig) return false;
  if (Date.now() > Number(expStr)) return false;
  return ansStr.trim() === answer.trim();
}
