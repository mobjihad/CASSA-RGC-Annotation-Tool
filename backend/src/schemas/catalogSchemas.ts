import { z } from 'zod';

export const createTypeSchema = z.object({
  name: z.string().min(1).max(32),
  isPathValid: z.boolean().default(true),
  isActive: z.boolean().default(true),
  shortcutKey: z.number().int().min(1).max(9).nullable().optional()
});

export const updateTypeSchema = z.object({
  isActive: z.boolean().optional(),
  isPathValid: z.boolean().optional(),
  shortcutKey: z.number().int().min(1).max(9).nullable().optional()
});

export const createCatalogSchema = z.object({
  name: z.string().min(1).max(64),
  baseTypeId: z.string().min(1).nullable().optional(),
  csvPath: z.string().min(1),
  imagePath: z.string().min(1),
  outputPath: z.string().default(''),
  kind: z.enum(['primary', 'unlabeled']).default('primary'),
  reviewerIds: z.array(z.string()).default([])
});

export const updateReviewersSchema = z.object({
  add: z.array(z.string()).default([]),
  remove: z.array(z.string()).default([])
});

export const newRoundSchema = z.object({
  reviewerIds: z.array(z.string()).default([]),
  outputPath: z.string().default('')
});

export const updateCatalogSchema = z.object({
  outputPath: z.string().optional(),
  csvPath: z.string().optional(),
  imagePath: z.string().optional()
});
