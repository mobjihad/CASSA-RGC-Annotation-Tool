import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGO_URI: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default('15m'),
  IDLE_TIMEOUT_MIN: z.coerce.number().int().positive().default(15),
  SEED_ADMIN_USERNAME: z.string().default('mobjihad'),
  SEED_ADMIN_PASSWORD: z.string().default('@jihad123@'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('info')
});

export const env = schema.parse(process.env);
export type Env = typeof env;
