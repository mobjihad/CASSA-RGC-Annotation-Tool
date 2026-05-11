import mongoose from 'mongoose';
import { env } from './env';
import { logger } from '../utils/logger';

export async function connectDb(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGO_URI);
  logger.info(`mongo connected: ${env.MONGO_URI}`);
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}
