import bcrypt from 'bcryptjs';
import { User } from '../models/User';
import { ObjectType } from '../models/ObjectType';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const DEFAULT_TYPES = [
  { name: 'FR0', isPathValid: true, shortcutKey: 1 },
  { name: 'sFR1', isPathValid: true, shortcutKey: 2 },
  { name: 'sFR2', isPathValid: true, shortcutKey: 3 },
  { name: 'NAT', isPathValid: true, shortcutKey: 4 },
  { name: 'WAT', isPathValid: true, shortcutKey: 5 },
  { name: 'HT', isPathValid: true, shortcutKey: 6 },
  { name: 'Confused', isPathValid: false, shortcutKey: 9 }
];

export async function seedAdmin(): Promise<void> {
  const existing = await User.findOne({ username: env.SEED_ADMIN_USERNAME });
  if (!existing) {
    const hash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 10);
    await User.create({ username: env.SEED_ADMIN_USERNAME, password: hash, role: 'Admin', isActive: true });
    logger.info(`seeded default admin: ${env.SEED_ADMIN_USERNAME}`);
  }
  for (const t of DEFAULT_TYPES) {
    await ObjectType.updateOne({ name: t.name }, { $setOnInsert: { ...t, isActive: true } }, { upsert: true });
  }
}
