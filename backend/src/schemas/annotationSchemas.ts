import { z } from 'zod';

const point = z.object({ x: z.number(), y: z.number() });

export const gridSelectionsSchema = z.object({
  catalogId: z.string().min(1),
  selections: z.array(z.object({ objectId: z.string().min(1), proposedTypeId: z.string().min(1) })).min(1)
});

export const drawAnnotationSchema = z.object({
  catalogId: z.string().min(1),
  objectId: z.string().min(1),
  proposedTypeId: z.string().min(1),
  coordinates: z.object({ core: point, tail1: point.nullable().optional(), tail2: point.nullable().optional() }).nullable()
});

export const confirmBatchSchema = z.object({
  catalogId: z.string().min(1),
  annotations: z.array(z.object({
    objectDocId: z.string().min(1),
    proposedTypeId: z.string().min(1),
    coordinates: z.object({
      core: point.nullable(),
      tail1: point.nullable().optional(),
      tail2: point.nullable().optional()
    }).nullable()
  })).min(1)
});

export const supervisorResolveSchema = z.object({
  finalTypeId: z.string().min(1),
  coordinates: z
    .object({ core: point, tail1: point.nullable().optional(), tail2: point.nullable().optional() })
    .nullable()
    .optional()
});

export const supervisorGridConfirmSchema = z.object({
  catalogId: z.string().min(1),
  resolutions: z.array(z.object({
    objectDocId: z.string().min(1),
    finalTypeId: z.string().min(1),
    coordinates: z.object({ core: point, tail1: point.nullable().optional(), tail2: point.nullable().optional() }).nullable(),
    comment: z.string().max(2000).nullable(),
    usedAverage: z.boolean()
  })).min(1)
});
