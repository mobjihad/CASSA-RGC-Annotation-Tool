import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  captchaToken: z.string().min(1),
  captchaAnswer: z.string().min(1)
});

export const createUserSchema = z.object({
  username: z.string().min(3).max(64),
  password: z.string().min(6).max(128),
  role: z.enum(['Researcher', 'Supervisor', 'Admin']),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional()
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean()
});

export const resetPasswordSchema = z.object({
  password: z.string().min(6).max(128)
});
